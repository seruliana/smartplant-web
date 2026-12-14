export type SensorKey = 'soilMoisture' | 'temperature' | 'humidity' | 'light';

export type PlantPresetId = 'orchid' | 'monstera' | 'basil' | 'ficus' | 'succulent';

export type ControlMode = 'auto' | 'manual';

export type SourceMode = 'simulator' | 'mqtt';

export type MqttStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type LogCategory = 'watering' | 'lighting' | 'alert' | 'system';

export type LogTrigger = 'auto' | 'manual' | 'mqtt' | 'system';

export type SimScenario = 'dry_soil' | 'dark_room' | 'heat_wave' | 'optimal';

export type MetricStatus = 'optimal' | 'warning' | 'critical';

export interface TelemetryReading {
  timestamp: number;
  soilMoisture: number; // 0 - 100 %
  temperature: number; // °C
  humidity: number; // 0 - 100 %
  light: number; // 0 - 5000 lux
  pumpActive: boolean;
  growLightActive: boolean;
}

export interface ActuatorState {
  mode: ControlMode;
  pumpOn: boolean;
  pumpRemainingSec: number;
  growLightOn: boolean;
  lastWateredAt: number | null;
  totalWateringsToday: number;
}

export interface AutomationConfig {
  plantName: string;
  deviceId: string;
  speciesPreset: PlantPresetId;
  soilMin: number;
  soilMax: number;
  pumpDurationSec: number;
  lightMinLux: number;
  lightMaxLux: number;
  lightScheduleStartHour: number;
  lightScheduleEndHour: number;
  tempMin: number;
  tempMax: number;
  humidityMin: number;
  humidityMax: number;
}

export interface ConnectionConfig {
  sourceMode: SourceMode;
  mqttStatus: MqttStatus;
  brokerUrl: string;
  telemetryTopic: string;
  commandTopic: string;
  statusTopic: string;
  clientId: string;
  username: string;
  hasPassword: boolean;
  lastError: string | null;
  lastMessageAt: number | null;
  packetsReceived: number;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  category: LogCategory;
  trigger: LogTrigger;
  messageKey: string;
  params?: Record<string, string | number>;
}

export interface DashboardState {
  telemetry: TelemetryReading;
  history: TelemetryReading[];
  actuators: ActuatorState;
  config: AutomationConfig;
  connection: ConnectionConfig;
  logs: ActivityLogEntry[];
}

export interface PlantPreset {
  id: PlantPresetId;
  scientificName: string;
  defaultNameMn: string;
  defaultNameEn: string;
  soilMin: number;
  soilMax: number;
  pumpDurationSec: number;
  lightMinLux: number;
  lightMaxLux: number;
  lightScheduleStartHour: number;
  lightScheduleEndHour: number;
  tempMin: number;
  tempMax: number;
  humidityMin: number;
  humidityMax: number;
}

export const PLANT_PRESETS: Record<PlantPresetId, PlantPreset> = {
  orchid: {
    id: 'orchid',
    scientificName: 'Phalaenopsis aphrodite',
    defaultNameMn: 'Цахирмаа',
    defaultNameEn: 'Moth Orchid',
    soilMin: 35,
    soilMax: 65,
    pumpDurationSec: 3,
    lightMinLux: 1000,
    lightMaxLux: 2500,
    lightScheduleStartHour: 7,
    lightScheduleEndHour: 19,
    tempMin: 18,
    tempMax: 27,
    humidityMin: 40,
    humidityMax: 70,
  },
  monstera: {
    id: 'monstera',
    scientificName: 'Monstera deliciosa',
    defaultNameMn: 'Монстера Делициоза',
    defaultNameEn: 'Monstera Deliciosa',
    soilMin: 40,
    soilMax: 70,
    pumpDurationSec: 10,
    lightMinLux: 800,
    lightMaxLux: 2600,
    lightScheduleStartHour: 7,
    lightScheduleEndHour: 20,
    tempMin: 18,
    tempMax: 28,
    humidityMin: 50,
    humidityMax: 75,
  },
  basil: {
    id: 'basil',
    scientificName: 'Ocimum basilicum',
    defaultNameMn: 'Амтат Базилик',
    defaultNameEn: 'Sweet Basil',
    soilMin: 50,
    soilMax: 78,
    pumpDurationSec: 12,
    lightMinLux: 1400,
    lightMaxLux: 3600,
    lightScheduleStartHour: 6,
    lightScheduleEndHour: 21,
    tempMin: 20,
    tempMax: 29,
    humidityMin: 45,
    humidityMax: 70,
  },
  ficus: {
    id: 'ficus',
    scientificName: 'Ficus elastica',
    defaultNameMn: 'Фикус Эластика',
    defaultNameEn: 'Rubber Fig',
    soilMin: 35,
    soilMax: 65,
    pumpDurationSec: 8,
    lightMinLux: 900,
    lightMaxLux: 2800,
    lightScheduleStartHour: 7,
    lightScheduleEndHour: 19,
    tempMin: 17,
    tempMax: 27,
    humidityMin: 45,
    humidityMax: 70,
  },
  succulent: {
    id: 'succulent',
    scientificName: 'Crassula ovata',
    defaultNameMn: 'Мөнгөний мод (Суккулент)',
    defaultNameEn: 'Jade Succulent',
    soilMin: 20,
    soilMax: 45,
    pumpDurationSec: 5,
    lightMinLux: 1600,
    lightMaxLux: 4200,
    lightScheduleStartHour: 7,
    lightScheduleEndHour: 20,
    tempMin: 15,
    tempMax: 30,
    humidityMin: 30,
    humidityMax: 55,
  },
};

export type WsServerMessage =
  | { type: 'init'; payload: DashboardState }
  | { type: 'telemetry:update'; payload: TelemetryReading }
  | { type: 'actuator:update'; payload: ActuatorState }
  | { type: 'config:update'; payload: AutomationConfig }
  | { type: 'connection:update'; payload: ConnectionConfig }
  | { type: 'log:append'; payload: ActivityLogEntry }
  | { type: 'logs:reset'; payload: ActivityLogEntry[] };

export function evaluateMetricStatus(
  value: number,
  min: number,
  max: number,
  criticalMargin: number
): MetricStatus {
  if (value < min - criticalMargin || value > max + criticalMargin) {
    return 'critical';
  }
  if (value < min || value > max) {
    return 'warning';
  }
  return 'optimal';
}
