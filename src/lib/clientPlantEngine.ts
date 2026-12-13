import {
  PLANT_PRESETS,
  type ActivityLogEntry,
  type ActuatorState,
  type AutomationConfig,
  type ConnectionConfig,
  type DashboardState,
  type LogCategory,
  type LogTrigger,
  type PlantPresetId,
  type SimScenario,
  type TelemetryReading,
} from '../shared/types';

const CONFIG_STORAGE_KEY = 'smartplant_local_config_v1';
const MAX_HISTORY_POINTS = 600;
const MAX_LOGS = 200;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class ClientPlantEngine {
  private telemetry: TelemetryReading;
  private history: TelemetryReading[] = [];
  private actuators: ActuatorState;
  private config: AutomationConfig;
  private connection: ConnectionConfig;
  private logs: ActivityLogEntry[] = [];

  private simAmbientLight = 1350;
  private simBaseTemp = 23.2;
  private simBaseHumidity = 58.0;
  private lastAutoPumpEndedAt = 0;
  private lastAlertAt: Record<string, number> = {};
  private lastHistoryBucketMs = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(state: DashboardState) => void>();

  constructor() {
    const defaultPreset = PLANT_PRESETS.monstera;
    let savedConfig: Partial<AutomationConfig> = {};
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) savedConfig = JSON.parse(raw) as Partial<AutomationConfig>;
    } catch {
      // ignore storage errors
    }

    this.config = {
      plantName: defaultPreset.defaultNameMn,
      deviceId: 'ESP32-PLANT-01',
      speciesPreset: 'monstera',
      soilMin: defaultPreset.soilMin,
      soilMax: defaultPreset.soilMax,
      pumpDurationSec: defaultPreset.pumpDurationSec,
      lightMinLux: defaultPreset.lightMinLux,
      lightMaxLux: defaultPreset.lightMaxLux,
      lightScheduleStartHour: defaultPreset.lightScheduleStartHour,
      lightScheduleEndHour: defaultPreset.lightScheduleEndHour,
      tempMin: defaultPreset.tempMin,
      tempMax: defaultPreset.tempMax,
      humidityMin: defaultPreset.humidityMin,
      humidityMax: defaultPreset.humidityMax,
      ...savedConfig,
    };

    this.actuators = {
      mode: 'auto',
      pumpOn: false,
      pumpRemainingSec: 0,
      growLightOn: false,
      lastWateredAt: Date.now() - 4.2 * 3600 * 1000,
      totalWateringsToday: 2,
    };

    this.connection = {
      sourceMode: 'simulator',
      mqttStatus: 'disconnected',
      brokerUrl: 'wss://broker.emqx.io:8084/mqtt',
      telemetryTopic: 'smartplant/esp32-01/telemetry',
      commandTopic: 'smartplant/esp32-01/command',
      statusTopic: 'smartplant/esp32-01/status',
      clientId: `smartplant-web-${Math.random().toString(16).slice(2, 8)}`,
      username: '',
      hasPassword: false,
      lastError: null,
      lastMessageAt: Date.now(),
      packetsReceived: 144,
    };

    this.seedInitialHistory();
    this.telemetry = this.history[this.history.length - 1];
    this.seedInitialLogs();
  }

  private seedInitialHistory(): void {
    const now = Date.now();
    const points: TelemetryReading[] = [];
    let soil = 64;
    let temp = 22.0;
    let hum = 59.0;

    for (let i = 144; i >= 1; i--) {
      const ts = now - i * 10 * 60 * 1000;
      const hour = new Date(ts).getHours() + new Date(ts).getMinutes() / 60;
      const daylight = Math.max(0, Math.sin(((hour - 6.5) / 13) * Math.PI));
      const ambientLux = Math.round(120 + daylight * 1950 + Math.sin(i * 0.7) * 85);

      const inSchedule =
        hour >= this.config.lightScheduleStartHour &&
        hour < this.config.lightScheduleEndHour;
      const growLight = inSchedule && ambientLux < this.config.lightMinLux;
      const totalLux = clamp(ambientLux + (growLight ? 1200 : 0), 30, 4800);

      soil -= 0.34 + daylight * 0.14;
      let pump = false;
      if (soil <= this.config.soilMin + 1) {
        soil = this.config.soilMax - 2;
        pump = true;
      }

      temp = round1(21.2 + daylight * 3.4 + Math.sin(i * 0.35) * 0.4);
      hum = round1(
        clamp(62 - daylight * 7 + (pump ? 3.5 : 0) + Math.cos(i * 0.4) * 1.4, 32, 85)
      );

      points.push({
        timestamp: ts,
        soilMoisture: round1(clamp(soil, 12, 95)),
        temperature: temp,
        humidity: hum,
        light: Math.round(totalLux),
        pumpActive: pump,
        growLightActive: growLight,
      });
    }

    const lastBase = points[points.length - 1];
    soil = Math.max(54.8, lastBase.soilMoisture);
    this.simBaseTemp = lastBase.temperature;
    this.simBaseHumidity = lastBase.humidity;
    this.simAmbientLight = Math.max(1150, lastBase.light);

    for (let j = 20; j >= 0; j--) {
      const ts = now - j * 30 * 1000;
      soil = round1(clamp(soil - 0.04, 15, 95));
      const t = round1(this.simBaseTemp + Math.sin(j * 0.4) * 0.2);
      const h = round1(this.simBaseHumidity + Math.cos(j * 0.3) * 0.5);
      const l = Math.round(this.simAmbientLight + Math.sin(j * 0.5) * 28);
      points.push({
        timestamp: ts,
        soilMoisture: soil,
        temperature: t,
        humidity: h,
        light: clamp(l, 20, 4800),
        pumpActive: false,
        growLightActive: false,
      });
    }

    this.history = points.slice(-MAX_HISTORY_POINTS);
    this.lastHistoryBucketMs = now;
  }

  private seedInitialLogs(): void {
    const now = Date.now();
    this.logs = [
      {
        id: makeId(),
        timestamp: now - 12 * 60 * 1000,
        category: 'system',
        trigger: 'system',
        messageKey: 'log.simStarted',
      },
      {
        id: makeId(),
        timestamp: now - 2.4 * 3600 * 1000,
        category: 'lighting',
        trigger: 'auto',
        messageKey: 'log.lightAutoOff',
        params: { lux: 1380 },
      },
      {
        id: makeId(),
        timestamp: now - 4.2 * 3600 * 1000,
        category: 'watering',
        trigger: 'auto',
        messageKey: 'log.pumpAutoComplete',
        params: { duration: this.config.pumpDurationSec, moisture: 68 },
      },
      {
        id: makeId(),
        timestamp: now - 4.21 * 3600 * 1000,
        category: 'watering',
        trigger: 'auto',
        messageKey: 'log.pumpAutoStart',
        params: { moisture: 39, threshold: this.config.soilMin },
      },
      {
        id: makeId(),
        timestamp: now - 7.5 * 3600 * 1000,
        category: 'lighting',
        trigger: 'auto',
        messageKey: 'log.lightAutoOn',
        params: { lux: 420, threshold: this.config.lightMinLux },
      },
    ];
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 2000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public subscribe(listener: (state: DashboardState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  public getState(): DashboardState {
    return {
      telemetry: { ...this.telemetry },
      history: [...this.history],
      actuators: { ...this.actuators },
      config: { ...this.config },
      connection: { ...this.connection },
      logs: [...this.logs],
    };
  }

  private appendLog(
    category: LogCategory,
    trigger: LogTrigger,
    messageKey: string,
    params?: Record<string, string | number>
  ): void {
    const entry: ActivityLogEntry = {
      id: makeId(),
      timestamp: Date.now(),
      category,
      trigger,
      messageKey,
      params,
    };
    this.logs = [entry, ...this.logs].slice(0, MAX_LOGS);
  }

  private tick(): void {
    const now = Date.now();
    let soil = this.telemetry.soilMoisture;
    let temp = this.telemetry.temperature;
    let hum = this.telemetry.humidity;

    if (this.actuators.pumpOn) {
      soil = clamp(soil + 4.8, 0, 98);
      hum = clamp(hum + 0.35, 15, 95);
      this.actuators.pumpRemainingSec = Math.max(0, this.actuators.pumpRemainingSec - 2);

      const reachedTarget =
        this.actuators.mode === 'auto' && soil >= this.config.soilMax;
      if (this.actuators.pumpRemainingSec <= 0 || reachedTarget) {
        this.actuators.pumpOn = false;
        this.actuators.pumpRemainingSec = 0;
        this.actuators.lastWateredAt = now;
        this.lastAutoPumpEndedAt = now;
        this.appendLog(
          'watering',
          this.actuators.mode === 'auto' ? 'auto' : 'manual',
          this.actuators.mode === 'auto' ? 'log.pumpAutoComplete' : 'log.pumpManualStop',
          { moisture: Math.round(soil), duration: this.config.pumpDurationSec }
        );
      }
    } else {
      const evapRate = 0.06 + Math.max(0, temp - 20) * 0.006;
      soil = clamp(soil - evapRate, 5, 98);
    }

    const tempDrift = (this.simBaseTemp - temp) * 0.08 + (Math.random() - 0.5) * 0.16;
    const lightHeat = this.actuators.growLightOn ? 0.04 : 0;
    temp = clamp(temp + tempDrift + lightHeat, 8, 45);

    const humDrift = (this.simBaseHumidity - hum) * 0.07 + (Math.random() - 0.5) * 0.35;
    hum = clamp(hum + humDrift, 15, 95);

    this.simAmbientLight = clamp(
      this.simAmbientLight + (Math.random() - 0.5) * 24,
      40,
      3600
    );

    if (this.actuators.mode === 'auto') {
      if (
        !this.actuators.pumpOn &&
        soil < this.config.soilMin &&
        now - this.lastAutoPumpEndedAt > 15_000
      ) {
        this.actuators.pumpOn = true;
        this.actuators.pumpRemainingSec = this.config.pumpDurationSec;
        this.actuators.totalWateringsToday += 1;
        this.appendLog('watering', 'auto', 'log.pumpAutoStart', {
          moisture: Math.round(soil),
          threshold: this.config.soilMin,
        });
      }

      const shouldLightBeOn = this.simAmbientLight < this.config.lightMinLux;
      if (shouldLightBeOn && !this.actuators.growLightOn) {
        this.actuators.growLightOn = true;
        this.appendLog('lighting', 'auto', 'log.lightAutoOn', {
          lux: Math.round(this.simAmbientLight),
          threshold: this.config.lightMinLux,
        });
      } else if (
        !shouldLightBeOn &&
        this.actuators.growLightOn &&
        this.simAmbientLight > this.config.lightMinLux + 150
      ) {
        this.actuators.growLightOn = false;
        this.appendLog('lighting', 'auto', 'log.lightAutoOff', {
          lux: Math.round(this.simAmbientLight),
        });
      }
    }

    const totalLight = Math.round(
      clamp(this.simAmbientLight + (this.actuators.growLightOn ? 1250 : 0), 20, 4800)
    );

    const reading: TelemetryReading = {
      timestamp: now,
      soilMoisture: round1(soil),
      temperature: round1(temp),
      humidity: round1(hum),
      light: totalLight,
      pumpActive: this.actuators.pumpOn,
      growLightActive: this.actuators.growLightOn,
    };

    this.ingestReading(reading);
    this.emit();
  }

  private ingestReading(reading: TelemetryReading): void {
    this.telemetry = reading;
    this.connection.lastMessageAt = reading.timestamp;
    this.connection.packetsReceived += 1;

    const prev = this.history[this.history.length - 1];
    const shouldPush =
      !prev ||
      reading.timestamp - this.lastHistoryBucketMs >= 6000 ||
      prev.pumpActive !== reading.pumpActive ||
      prev.growLightActive !== reading.growLightActive;

    if (shouldPush) {
      this.history = [...this.history, reading].slice(-MAX_HISTORY_POINTS);
      this.lastHistoryBucketMs = reading.timestamp;
    } else {
      this.history[this.history.length - 1] = reading;
    }

    const now = reading.timestamp;
    if (
      reading.temperature > this.config.tempMax + 2 &&
      now - (this.lastAlertAt.tempHigh ?? 0) > 60_000
    ) {
      this.lastAlertAt.tempHigh = now;
      this.appendLog('alert', 'system', 'log.alertTempHigh', {
        value: reading.temperature,
        max: this.config.tempMax,
      });
    }
    if (
      reading.humidity < this.config.humidityMin - 10 &&
      now - (this.lastAlertAt.humLow ?? 0) > 60_000
    ) {
      this.lastAlertAt.humLow = now;
      this.appendLog('alert', 'system', 'log.alertHumidityLow', {
        value: reading.humidity,
        min: this.config.humidityMin,
      });
    }
  }

  public handleActuatorCommand(cmd: {
    mode?: 'auto' | 'manual';
    pump?: boolean;
    pumpDurationSec?: number;
    growLight?: boolean;
  }): ActuatorState {
    const now = Date.now();
    if (cmd.mode === 'auto' || cmd.mode === 'manual') {
      if (this.actuators.mode !== cmd.mode) {
        this.actuators.mode = cmd.mode;
        this.appendLog(
          'system',
          'manual',
          cmd.mode === 'auto' ? 'log.modeAuto' : 'log.modeManual'
        );
      }
    }

    if (typeof cmd.pump === 'boolean') {
      const duration = clamp(
        Number(cmd.pumpDurationSec) || this.config.pumpDurationSec,
        3,
        60
      );
      if (cmd.pump) {
        this.actuators.pumpOn = true;
        this.actuators.pumpRemainingSec = duration;
        this.actuators.totalWateringsToday += 1;
        this.appendLog('watering', 'manual', 'log.pumpManualStart', { duration });
      } else {
        this.actuators.pumpOn = false;
        this.actuators.pumpRemainingSec = 0;
        this.actuators.lastWateredAt = now;
        this.appendLog('watering', 'manual', 'log.pumpManualStop', {
          moisture: Math.round(this.telemetry.soilMoisture),
        });
      }
    }

    if (typeof cmd.growLight === 'boolean') {
      this.actuators.growLightOn = cmd.growLight;
      if (this.actuators.mode === 'auto') {
        this.actuators.mode = 'manual';
      }
      this.appendLog(
        'lighting',
        'manual',
        cmd.growLight ? 'log.lightManualOn' : 'log.lightManualOff'
      );
    }

    this.emit();
    return { ...this.actuators };
  }

  public updateConfig(patch: Partial<AutomationConfig>): AutomationConfig {
    const next: AutomationConfig = { ...this.config };
    if (typeof patch.plantName === 'string' && patch.plantName.trim()) {
      next.plantName = patch.plantName.trim().slice(0, 48);
    }
    if (typeof patch.deviceId === 'string' && patch.deviceId.trim()) {
      next.deviceId = patch.deviceId.trim().slice(0, 32);
    }
    if (patch.speciesPreset && patch.speciesPreset in PLANT_PRESETS) {
      next.speciesPreset = patch.speciesPreset as PlantPresetId;
    }

    const num = (v: unknown, fallback: number, min: number, max: number) =>
      typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;

    next.soilMin = num(patch.soilMin, next.soilMin, 5, 85);
    next.soilMax = num(patch.soilMax, next.soilMax, next.soilMin + 5, 95);
    next.pumpDurationSec = Math.round(
      num(patch.pumpDurationSec, next.pumpDurationSec, 3, 60)
    );
    next.lightMinLux = Math.round(num(patch.lightMinLux, next.lightMinLux, 100, 3500));
    next.lightMaxLux = Math.round(
      num(patch.lightMaxLux, next.lightMaxLux, next.lightMinLux + 200, 5000)
    );
    next.lightScheduleStartHour = Math.round(
      num(patch.lightScheduleStartHour, next.lightScheduleStartHour, 0, 23)
    );
    next.lightScheduleEndHour = Math.round(
      num(patch.lightScheduleEndHour, next.lightScheduleEndHour, 1, 24)
    );
    next.tempMin = round1(num(patch.tempMin, next.tempMin, 5, 35));
    next.tempMax = round1(num(patch.tempMax, next.tempMax, next.tempMin + 2, 42));
    next.humidityMin = Math.round(num(patch.humidityMin, next.humidityMin, 15, 80));
    next.humidityMax = Math.round(
      num(patch.humidityMax, next.humidityMax, next.humidityMin + 5, 95)
    );

    this.config = next;
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    this.appendLog('system', 'manual', 'log.configUpdated', { plant: next.plantName });
    this.emit();
    return { ...this.config };
  }

  public triggerScenario(scenario: SimScenario): void {
    const now = Date.now();
    let soil = this.telemetry.soilMoisture;
    let temp = this.telemetry.temperature;
    let hum = this.telemetry.humidity;

    if (scenario === 'dry_soil') {
      soil = Math.max(12, this.config.soilMin - 14);
      this.lastAutoPumpEndedAt = 0;
      this.appendLog('alert', 'manual', 'log.scenarioDrySoil', {
        moisture: Math.round(soil),
      });
    } else if (scenario === 'dark_room') {
      this.simAmbientLight = Math.max(80, Math.round(this.config.lightMinLux * 0.25));
      this.appendLog('alert', 'manual', 'log.scenarioDarkRoom', {
        lux: Math.round(this.simAmbientLight),
      });
    } else if (scenario === 'heat_wave') {
      temp = round1(this.config.tempMax + 3.8);
      this.simBaseTemp = temp;
      hum = Math.max(22, this.config.humidityMin - 16);
      this.simBaseHumidity = hum;
      this.appendLog('alert', 'manual', 'log.scenarioHeatWave', {
        temp,
        humidity: hum,
      });
    } else {
      soil = round1((this.config.soilMin + this.config.soilMax) / 2);
      temp = round1((this.config.tempMin + this.config.tempMax) / 2);
      hum = round1((this.config.humidityMin + this.config.humidityMax) / 2);
      this.simBaseTemp = temp;
      this.simBaseHumidity = hum;
      this.simAmbientLight = Math.round(
        (this.config.lightMinLux + this.config.lightMaxLux) / 2
      );
      this.actuators.pumpOn = false;
      this.actuators.pumpRemainingSec = 0;
      this.actuators.growLightOn = false;
      this.appendLog('system', 'manual', 'log.scenarioOptimal');
    }

    const totalLight = Math.round(
      clamp(this.simAmbientLight + (this.actuators.growLightOn ? 1250 : 0), 20, 4800)
    );

    this.ingestReading({
      timestamp: now,
      soilMoisture: round1(soil),
      temperature: round1(temp),
      humidity: round1(hum),
      light: totalLight,
      pumpActive: this.actuators.pumpOn,
      growLightActive: this.actuators.growLightOn,
    });
    this.emit();
  }

  public updateConnection(patch: {
    sourceMode?: 'simulator' | 'mqtt';
    brokerUrl?: string;
    telemetryTopic?: string;
    commandTopic?: string;
    statusTopic?: string;
    clientId?: string;
    username?: string;
    password?: string;
  }): ConnectionConfig {
    if (typeof patch.brokerUrl === 'string' && patch.brokerUrl.trim()) {
      this.connection.brokerUrl = patch.brokerUrl.trim();
    }
    if (typeof patch.telemetryTopic === 'string' && patch.telemetryTopic.trim()) {
      this.connection.telemetryTopic = patch.telemetryTopic.trim();
    }
    if (typeof patch.commandTopic === 'string' && patch.commandTopic.trim()) {
      this.connection.commandTopic = patch.commandTopic.trim();
    }
    if (typeof patch.statusTopic === 'string' && patch.statusTopic.trim()) {
      this.connection.statusTopic = patch.statusTopic.trim();
    }
    if (typeof patch.clientId === 'string' && patch.clientId.trim()) {
      this.connection.clientId = patch.clientId.trim();
    }
    if (typeof patch.username === 'string') {
      this.connection.username = patch.username.trim();
    }
    if (typeof patch.password === 'string' && patch.password.length > 0) {
      this.connection.hasPassword = true;
    }

    if (patch.sourceMode === 'mqtt') {
      this.connection.sourceMode = 'simulator';
      this.connection.mqttStatus = 'disconnected';
      this.connection.lastError =
        'Static hosting (Vercel) дээр локал симулятор горим ажиллана. Бодит MQTT брокер холбохдоо Node.js backend сервер ажиллуулна уу.';
    } else {
      this.connection.sourceMode = 'simulator';
      this.connection.mqttStatus = 'disconnected';
      this.connection.lastError = null;
      this.appendLog('system', 'manual', 'log.switchedToSimulator');
    }
    this.emit();
    return { ...this.connection };
  }

  public clearLogs(): void {
    this.logs = [
      {
        id: makeId(),
        timestamp: Date.now(),
        category: 'system',
        trigger: 'manual',
        messageKey: 'log.logsCleared',
      },
    ];
    this.emit();
  }
}
