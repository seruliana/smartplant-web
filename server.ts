import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import mqtt, { type MqttClient } from 'mqtt';
import { WebSocket, WebSocketServer } from 'ws';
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
  type WsServerMessage,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_HISTORY_POINTS = 600;
const MAX_LOGS = 200;

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

class SmartPlantEngine {
  private telemetry: TelemetryReading;
  private history: TelemetryReading[] = [];
  private actuators: ActuatorState;
  private config: AutomationConfig;
  private connection: ConnectionConfig;
  private mqttPassword = '';
  private logs: ActivityLogEntry[] = [];

  private mqttClient: MqttClient | null = null;
  private simAmbientLight = 1350;
  private simBaseTemp = 23.2;
  private simBaseHumidity = 58.0;
  private lastAutoPumpEndedAt = 0;
  private lastAlertAt: Record<string, number> = {};
  private lastHistoryBucketMs = 0;
  private clients = new Set<WebSocket>();
  private simInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    const defaultPreset = PLANT_PRESETS.orchid;
    this.config = {
      plantName: defaultPreset.defaultNameMn,
      deviceId: 'ESP32-PLANT-01',
      speciesPreset: 'orchid',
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
      clientId: `smartplant-web-${crypto.randomBytes(3).toString('hex')}`,
      username: '',
      hasPassword: false,
      lastError: null,
      lastMessageAt: Date.now(),
      packetsReceived: 144,
    };

    this.seedInitialHistory();
    this.telemetry = this.history[this.history.length - 1];
    this.seedInitialLogs();
    this.startSimulatorLoop();
  }

  private seedInitialHistory(): void {
    const now = Date.now();
    // Seed 24h at 10-minute intervals (144 points) + last 15 minutes at 1-minute intervals (15 points)
    const points: TelemetryReading[] = [];
    let soil = 64;
    let temp = 22.0;
    let hum = 59.0;

    for (let i = 144; i >= 1; i--) {
      const ts = now - i * 10 * 60 * 1000;
      const hour = new Date(ts).getHours() + new Date(ts).getMinutes() / 60;
      const daylight = Math.max(0, Math.sin(((hour - 6.5) / 13) * Math.PI));
      const ambientLux = Math.round(120 + daylight * 1950 + (Math.sin(i * 0.7) * 85));

      const inSchedule =
        hour >= this.config.lightScheduleStartHour &&
        hour < this.config.lightScheduleEndHour;
      const growLight = inSchedule && ambientLux < this.config.lightMinLux;
      const totalLux = clamp(ambientLux + (growLight ? 1200 : 0), 30, 4800);

      // Soil gradually dries, jumps up on simulated automatic waterings
      soil -= 0.34 + daylight * 0.14;
      let pump = false;
      if (soil <= this.config.soilMin + 1) {
        soil = this.config.soilMax - 2;
        pump = true;
      }

      temp = round1(21.2 + daylight * 3.4 + Math.sin(i * 0.35) * 0.4);
      hum = round1(clamp(62 - daylight * 7 + (pump ? 3.5 : 0) + Math.cos(i * 0.4) * 1.4, 32, 85));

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

    // Add fine-grained recent readings (last 10 minutes every 30s)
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
        id: crypto.randomUUID(),
        timestamp: now - 12 * 60 * 1000,
        category: 'system',
        trigger: 'system',
        messageKey: 'log.simStarted',
      },
      {
        id: crypto.randomUUID(),
        timestamp: now - 2.4 * 3600 * 1000,
        category: 'lighting',
        trigger: 'auto',
        messageKey: 'log.lightAutoOff',
        params: { lux: 1380 },
      },
      {
        id: crypto.randomUUID(),
        timestamp: now - 4.2 * 3600 * 1000,
        category: 'watering',
        trigger: 'auto',
        messageKey: 'log.pumpAutoComplete',
        params: { duration: this.config.pumpDurationSec, moisture: 68 },
      },
      {
        id: crypto.randomUUID(),
        timestamp: now - 4.21 * 3600 * 1000,
        category: 'watering',
        trigger: 'auto',
        messageKey: 'log.pumpAutoStart',
        params: { moisture: 39, threshold: this.config.soilMin },
      },
      {
        id: crypto.randomUUID(),
        timestamp: now - 7.5 * 3600 * 1000,
        category: 'lighting',
        trigger: 'auto',
        messageKey: 'log.lightAutoOn',
        params: { lux: 420, threshold: this.config.lightMinLux },
      },
    ];
  }

  public addClient(ws: WebSocket): void {
    this.clients.add(ws);
    this.sendToClient(ws, { type: 'init', payload: this.getState() });
    ws.on('close', () => {
      this.clients.delete(ws);
    });
    ws.on('error', () => {
      this.clients.delete(ws);
    });
  }

  private sendToClient(ws: WebSocket, msg: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: WsServerMessage): void {
    const serialized = JSON.stringify(msg);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  public getState(): DashboardState {
    return {
      telemetry: this.telemetry,
      history: this.history,
      actuators: this.actuators,
      config: this.config,
      connection: this.connection,
      logs: this.logs,
    };
  }

  private appendLog(
    category: LogCategory,
    trigger: LogTrigger,
    messageKey: string,
    params?: Record<string, string | number>
  ): void {
    const entry: ActivityLogEntry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      category,
      trigger,
      messageKey,
      params,
    };
    this.logs = [entry, ...this.logs].slice(0, MAX_LOGS);
    this.broadcast({ type: 'log:append', payload: entry });
  }

  private startSimulatorLoop(): void {
    if (this.simInterval) clearInterval(this.simInterval);
    this.simInterval = setInterval(() => {
      if (this.connection.sourceMode !== 'simulator') return;
      this.tickSimulator();
    }, 2000);
  }

  private tickSimulator(): void {
    const now = Date.now();
    let soil = this.telemetry.soilMoisture;
    let temp = this.telemetry.temperature;
    let hum = this.telemetry.humidity;
    let actuatorChanged = false;

    // Water pump physical effect
    if (this.actuators.pumpOn) {
      soil = clamp(soil + 4.8, 0, 98);
      hum = clamp(hum + 0.35, 15, 95);
      this.actuators.pumpRemainingSec = Math.max(0, this.actuators.pumpRemainingSec - 2);
      actuatorChanged = true;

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
      // Natural slow moisture evaporation
      const evapRate = 0.06 + Math.max(0, temp - 20) * 0.006;
      soil = clamp(soil - evapRate, 5, 98);
    }

    // Temperature & humidity gentle micro-climate dynamics
    const tempDrift = (this.simBaseTemp - temp) * 0.08 + (Math.random() - 0.5) * 0.16;
    const lightHeat = this.actuators.growLightOn ? 0.04 : 0;
    temp = clamp(temp + tempDrift + lightHeat, 8, 45);

    const humDrift = (this.simBaseHumidity - hum) * 0.07 + (Math.random() - 0.5) * 0.35;
    hum = clamp(hum + humDrift, 15, 95);

    // Ambient light subtle fluctuation + grow light illumination
    this.simAmbientLight = clamp(
      this.simAmbientLight + (Math.random() - 0.5) * 24,
      40,
      3600
    );

    // Evaluate Automation Rules when in Auto mode
    if (this.actuators.mode === 'auto') {
      // Auto Watering with 15s post-watering cooldown
      if (
        !this.actuators.pumpOn &&
        soil < this.config.soilMin &&
        now - this.lastAutoPumpEndedAt > 15_000
      ) {
        this.actuators.pumpOn = true;
        this.actuators.pumpRemainingSec = this.config.pumpDurationSec;
        this.actuators.totalWateringsToday += 1;
        actuatorChanged = true;
        this.appendLog('watering', 'auto', 'log.pumpAutoStart', {
          moisture: Math.round(soil),
          threshold: this.config.soilMin,
        });
      }

      // Auto Grow Light based on ambient light and schedule (or when user forces dark room test)
      const shouldLightBeOn = this.simAmbientLight < this.config.lightMinLux;
      if (shouldLightBeOn && !this.actuators.growLightOn) {
        this.actuators.growLightOn = true;
        actuatorChanged = true;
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
        actuatorChanged = true;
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

    this.ingestTelemetry(reading, false);
    if (actuatorChanged) {
      this.broadcast({ type: 'actuator:update', payload: this.actuators });
    }
  }

  private ingestTelemetry(reading: TelemetryReading, fromMqtt: boolean): void {
    this.telemetry = reading;
    this.connection.lastMessageAt = reading.timestamp;
    this.connection.packetsReceived += 1;

    // Append to history every 6 seconds or whenever an actuator flips so chart stays crisp without flooding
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

    // Threshold alert logging (debounced 60s per metric)
    const now = reading.timestamp;
    if (
      reading.temperature > this.config.tempMax + 2 &&
      now - (this.lastAlertAt.tempHigh ?? 0) > 60_000
    ) {
      this.lastAlertAt.tempHigh = now;
      this.appendLog('alert', fromMqtt ? 'mqtt' : 'system', 'log.alertTempHigh', {
        value: reading.temperature,
        max: this.config.tempMax,
      });
    }
    if (
      reading.humidity < this.config.humidityMin - 10 &&
      now - (this.lastAlertAt.humLow ?? 0) > 60_000
    ) {
      this.lastAlertAt.humLow = now;
      this.appendLog('alert', fromMqtt ? 'mqtt' : 'system', 'log.alertHumidityLow', {
        value: reading.humidity,
        min: this.config.humidityMin,
      });
    }

    this.broadcast({ type: 'telemetry:update', payload: reading });
    if (fromMqtt) {
      this.broadcast({ type: 'connection:update', payload: this.connection });
    }
  }

  public handleActuatorCommand(body: {
    mode?: 'auto' | 'manual';
    pump?: boolean;
    pumpDurationSec?: number;
    growLight?: boolean;
  }): ActuatorState {
    const now = Date.now();

    if (body.mode === 'auto' || body.mode === 'manual') {
      if (this.actuators.mode !== body.mode) {
        this.actuators.mode = body.mode;
        this.appendLog(
          'system',
          'manual',
          body.mode === 'auto' ? 'log.modeAuto' : 'log.modeManual'
        );
      }
    }

    if (typeof body.pump === 'boolean') {
      const duration = clamp(
        Number(body.pumpDurationSec) || this.config.pumpDurationSec,
        3,
        60
      );
      if (body.pump) {
        this.actuators.pumpOn = true;
        this.actuators.pumpRemainingSec = duration;
        this.actuators.totalWateringsToday += 1;
        this.appendLog('watering', 'manual', 'log.pumpManualStart', {
          duration,
        });
      } else {
        this.actuators.pumpOn = false;
        this.actuators.pumpRemainingSec = 0;
        this.actuators.lastWateredAt = now;
        this.appendLog('watering', 'manual', 'log.pumpManualStop', {
          moisture: Math.round(this.telemetry.soilMoisture),
        });
      }
    }

    if (typeof body.growLight === 'boolean') {
      this.actuators.growLightOn = body.growLight;
      if (this.actuators.mode === 'auto') {
        // Explicit manual toggle switches to manual mode so automation does not immediately revert it
        this.actuators.mode = 'manual';
      }
      this.appendLog(
        'lighting',
        'manual',
        body.growLight ? 'log.lightManualOn' : 'log.lightManualOff'
      );
    }

    // Publish to ESP32 over MQTT if connected
    if (this.connection.sourceMode === 'mqtt' && this.mqttClient?.connected) {
      const commandPayload = JSON.stringify({
        mode: this.actuators.mode,
        pump: this.actuators.pumpOn,
        pumpDurationSec: this.actuators.pumpRemainingSec || this.config.pumpDurationSec,
        growLight: this.actuators.growLightOn,
        timestamp: now,
      });
      this.mqttClient.publish(this.connection.commandTopic, commandPayload, { qos: 1 });
    }

    this.broadcast({ type: 'actuator:update', payload: this.actuators });
    return this.actuators;
  }

  public updateConfig(patch: Partial<AutomationConfig>): AutomationConfig {
    const next: AutomationConfig = { ...this.config };

    if (typeof patch.plantName === 'string' && patch.plantName.trim().length > 0) {
      next.plantName = patch.plantName.trim().slice(0, 48);
    }
    if (typeof patch.deviceId === 'string' && patch.deviceId.trim().length > 0) {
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
    this.appendLog('system', 'manual', 'log.configUpdated', {
      plant: next.plantName,
    });

    if (this.connection.sourceMode === 'mqtt' && this.mqttClient?.connected) {
      this.mqttClient.publish(
        this.connection.commandTopic,
        JSON.stringify({
          type: 'config',
          soilMin: next.soilMin,
          soilMax: next.soilMax,
          pumpDurationSec: next.pumpDurationSec,
          lightMinLux: next.lightMinLux,
        }),
        { qos: 1 }
      );
    }

    this.broadcast({ type: 'config:update', payload: this.config });
    return this.config;
  }

  public triggerScenario(scenario: SimScenario): TelemetryReading {
    if (this.connection.sourceMode !== 'simulator') {
      this.disconnectMqtt();
      this.connection.sourceMode = 'simulator';
      this.connection.mqttStatus = 'disconnected';
      this.connection.lastError = null;
      this.broadcast({ type: 'connection:update', payload: this.connection });
    }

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
      this.simAmbientLight = Math.round((this.config.lightMinLux + this.config.lightMaxLux) / 2);
      this.actuators.pumpOn = false;
      this.actuators.pumpRemainingSec = 0;
      this.actuators.growLightOn = false;
      this.broadcast({ type: 'actuator:update', payload: this.actuators });
      this.appendLog('system', 'manual', 'log.scenarioOptimal');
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

    this.ingestTelemetry(reading, false);
    return reading;
  }

  public updateConnection(body: {
    sourceMode?: 'simulator' | 'mqtt';
    brokerUrl?: string;
    telemetryTopic?: string;
    commandTopic?: string;
    statusTopic?: string;
    clientId?: string;
    username?: string;
    password?: string;
  }): ConnectionConfig {
    if (typeof body.brokerUrl === 'string' && body.brokerUrl.trim()) {
      const cleaned = body.brokerUrl.trim();
      if (!/^(mqtt|mqtts|ws|wss):\/\//i.test(cleaned)) {
        throw new Error('Broker URL must start with mqtt://, mqtts://, ws://, or wss://');
      }
      this.connection.brokerUrl = cleaned;
    }
    if (typeof body.telemetryTopic === 'string' && body.telemetryTopic.trim()) {
      this.connection.telemetryTopic = body.telemetryTopic.trim();
    }
    if (typeof body.commandTopic === 'string' && body.commandTopic.trim()) {
      this.connection.commandTopic = body.commandTopic.trim();
    }
    if (typeof body.statusTopic === 'string' && body.statusTopic.trim()) {
      this.connection.statusTopic = body.statusTopic.trim();
    }
    if (typeof body.clientId === 'string' && body.clientId.trim()) {
      this.connection.clientId = body.clientId.trim();
    }
    if (typeof body.username === 'string') {
      this.connection.username = body.username.trim();
    }
    if (typeof body.password === 'string' && body.password.length > 0) {
      this.mqttPassword = body.password;
      this.connection.hasPassword = true;
    }

    const targetMode = body.sourceMode ?? this.connection.sourceMode;
    this.connection.sourceMode = targetMode;

    if (targetMode === 'simulator') {
      this.disconnectMqtt();
      this.connection.mqttStatus = 'disconnected';
      this.connection.lastError = null;
      this.appendLog('system', 'manual', 'log.switchedToSimulator');
      this.broadcast({ type: 'connection:update', payload: this.connection });
    } else {
      this.connectMqtt();
    }

    return this.connection;
  }

  private disconnectMqtt(): void {
    if (this.mqttClient) {
      try {
        this.mqttClient.removeAllListeners();
        this.mqttClient.end(true);
      } catch {
        // ignore close errors
      }
      this.mqttClient = null;
    }
  }

  private connectMqtt(): void {
    this.disconnectMqtt();
    this.connection.mqttStatus = 'connecting';
    this.connection.lastError = null;
    this.broadcast({ type: 'connection:update', payload: this.connection });

    try {
      const client = mqtt.connect(this.connection.brokerUrl, {
        clientId: this.connection.clientId || `smartplant-${Date.now()}`,
        username: this.connection.username || undefined,
        password: this.mqttPassword || undefined,
        reconnectPeriod: 5000,
        connectTimeout: 8000,
        clean: true,
      });

      this.mqttClient = client;

      client.on('connect', () => {
        if (this.mqttClient !== client) return;
        this.connection.mqttStatus = 'connected';
        this.connection.lastError = null;
        client.subscribe([this.connection.telemetryTopic, this.connection.statusTopic], {
          qos: 0,
        });
        this.appendLog('system', 'mqtt', 'log.mqttConnected', {
          broker: this.connection.brokerUrl,
        });
        this.broadcast({ type: 'connection:update', payload: this.connection });
      });

      client.on('message', (topic, messageBuffer) => {
        if (this.mqttClient !== client) return;
        try {
          const parsed = JSON.parse(messageBuffer.toString('utf8')) as Record<
            string,
            unknown
          >;
          if (topic === this.connection.telemetryTopic) {
            const readNum = (keys: string[], fallback: number, min: number, max: number) => {
              for (const k of keys) {
                if (parsed[k] === null || parsed[k] === undefined) continue;
                const v = Number(parsed[k]);
                if (Number.isFinite(v)) return clamp(v, min, max);
              }
              return fallback;
            };

            const pumpRaw = parsed.pump ?? parsed.pumpOn ?? parsed.pumpActive;
            const lightRaw = parsed.growLight ?? parsed.lightOn ?? parsed.growLightActive;

            if (typeof pumpRaw === 'boolean' || typeof lightRaw === 'boolean') {
              if (typeof pumpRaw === 'boolean') this.actuators.pumpOn = pumpRaw;
              if (typeof lightRaw === 'boolean') this.actuators.growLightOn = lightRaw;
              this.broadcast({ type: 'actuator:update', payload: this.actuators });
            }

            const reading: TelemetryReading = {
              timestamp: Date.now(),
              soilMoisture: round1(
                readNum(['soilMoisture', 'soil', 'moisture'], this.telemetry.soilMoisture, 0, 100)
              ),
              temperature: round1(
                readNum(['temperature', 'temp'], this.telemetry.temperature, -10, 65)
              ),
              humidity: round1(
                readNum(['humidity', 'hum'], this.telemetry.humidity, 0, 100)
              ),
              light: Math.round(
                readNum(['light', 'lux'], this.telemetry.light, 0, 10000)
              ),
              pumpActive: this.actuators.pumpOn,
              growLightActive: this.actuators.growLightOn,
            };

            this.ingestTelemetry(reading, true);
          }
        } catch {
          // Ignore malformed JSON messages from unrelated publishers
        }
      });

      client.on('error', (err) => {
        if (this.mqttClient !== client) return;
        this.connection.mqttStatus = 'error';
        this.connection.lastError = err.message || 'MQTT connection error';
        this.broadcast({ type: 'connection:update', payload: this.connection });
      });

      client.on('offline', () => {
        if (this.mqttClient !== client) return;
        if (this.connection.mqttStatus === 'connected') {
          this.connection.mqttStatus = 'connecting';
          this.broadcast({ type: 'connection:update', payload: this.connection });
        }
      });
    } catch (err) {
      this.connection.mqttStatus = 'error';
      this.connection.lastError =
        err instanceof Error ? err.message : 'Unable to connect to MQTT broker';
      this.broadcast({ type: 'connection:update', payload: this.connection });
    }
  }

  public clearLogs(): ActivityLogEntry[] {
    const entry: ActivityLogEntry = {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      category: 'system',
      trigger: 'manual',
      messageKey: 'log.logsCleared',
    };
    this.logs = [entry];
    this.broadcast({ type: 'logs:reset', payload: this.logs });
    return this.logs;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const engine = new SmartPlantEngine();

  // REST API routes
  app.get('/api/state', (_req, res) => {
    res.json(engine.getState());
  });

  app.post('/api/actuators/command', (req, res) => {
    try {
      const actuators = engine.handleActuatorCommand(req.body ?? {});
      res.json({ ok: true, actuators });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid actuator command',
      });
    }
  });

  app.put('/api/config', (req, res) => {
    try {
      const config = engine.updateConfig(req.body ?? {});
      res.json({ ok: true, config });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid configuration',
      });
    }
  });

  app.put('/api/connection', (req, res) => {
    try {
      const connection = engine.updateConnection(req.body ?? {});
      res.json({ ok: true, connection });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid MQTT configuration',
      });
    }
  });

  app.post('/api/simulator/scenario', (req, res) => {
    const scenario = req.body?.scenario as SimScenario;
    const valid: SimScenario[] = ['dry_soil', 'dark_room', 'heat_wave', 'optimal'];
    if (!valid.includes(scenario)) {
      res.status(400).json({ ok: false, error: 'Invalid simulation scenario' });
      return;
    }
    const telemetry = engine.triggerScenario(scenario);
    res.json({ ok: true, telemetry });
  });

  app.delete('/api/logs', (_req, res) => {
    const logs = engine.clearLogs();
    res.json({ ok: true, logs });
  });

  const server = http.createServer(app);

  // WebSocket server mounted on /ws on port 3000
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    engine.addClient(ws);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Plant server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Smart Plant server:', err);
  process.exit(1);
});
