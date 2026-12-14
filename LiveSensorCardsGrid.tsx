import { translate, type Language } from './src/i18n/translations';
import {
  evaluateMetricStatus,
  type AutomationConfig,
  type MetricStatus,
  type SensorKey,
  type TelemetryReading,
} from './src/shared/types';

interface SensorCardsGridProps {
  lang: Language;
  telemetry: TelemetryReading;
  history: TelemetryReading[];
  config: AutomationConfig;
  selectedSensor: SensorKey;
  onSelectSensor: (key: SensorKey) => void;
}

interface SensorSpec {
  key: SensorKey;
  labelKey: string;
  unit: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  scaleMin: number;
  scaleMax: number;
  criticalMargin: number;
  accentBar: string;
  deltaDecimals: number;
}

function getStatusPresentation(status: MetricStatus, lang: Language) {
  if (status === 'critical') {
    return {
      glyph: '✖',
      text: translate(lang, 'sensor.status.critical'),
      className: 'text-red-600 dark:text-red-400',
    };
  }
  if (status === 'warning') {
    return {
      glyph: '▲',
      text: translate(lang, 'sensor.status.warning'),
      className: 'text-amber-600 dark:text-amber-400',
    };
  }
  return {
    glyph: '●',
    text: translate(lang, 'sensor.status.optimal'),
    className: 'text-emerald-700 dark:text-emerald-400',
  };
}

export function SensorCardsGrid({
  lang,
  telemetry,
  history,
  config,
  selectedSensor,
  onSelectSensor,
}: SensorCardsGridProps) {
  // Reference point roughly 15 minutes ago for delta readout
  const targetTs = telemetry.timestamp - 15 * 60 * 1000;
  let refPoint = history[0] ?? telemetry;
  for (const pt of history) {
    if (pt.timestamp <= targetTs) {
      refPoint = pt;
    } else {
      break;
    }
  }

  const specs: SensorSpec[] = [
    {
      key: 'soilMoisture',
      labelKey: 'sensor.soilMoisture',
      unit: '%',
      value: telemetry.soilMoisture,
      displayValue: telemetry.soilMoisture.toFixed(1),
      min: config.soilMin,
      max: config.soilMax,
      scaleMin: 0,
      scaleMax: 100,
      criticalMargin: 12,
      accentBar: 'bg-sky-600 dark:bg-sky-400',
      deltaDecimals: 1,
    },
    {
      key: 'temperature',
      labelKey: 'sensor.temperature',
      unit: '°C',
      value: telemetry.temperature,
      displayValue: telemetry.temperature.toFixed(1),
      min: config.tempMin,
      max: config.tempMax,
      scaleMin: 5,
      scaleMax: 42,
      criticalMargin: 3,
      accentBar: 'bg-orange-600 dark:bg-orange-400',
      deltaDecimals: 1,
    },
    {
      key: 'humidity',
      labelKey: 'sensor.humidity',
      unit: '%',
      value: telemetry.humidity,
      displayValue: telemetry.humidity.toFixed(1),
      min: config.humidityMin,
      max: config.humidityMax,
      scaleMin: 0,
      scaleMax: 100,
      criticalMargin: 12,
      accentBar: 'bg-teal-600 dark:bg-teal-400',
      deltaDecimals: 1,
    },
    {
      key: 'light',
      labelKey: 'sensor.light',
      unit: 'ADC',
      value: telemetry.light,
      displayValue: Math.round(telemetry.light).toLocaleString(),
      min: config.lightMinLux,
      max: config.lightMaxLux,
      scaleMin: 0,
      scaleMax: 4500,
      criticalMargin: 500,
      accentBar: 'bg-amber-500 dark:bg-amber-400',
      deltaDecimals: 0,
    },
  ];

  return (
    <section
      aria-label="Sensor Telemetry"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      {specs.map((spec) => {
        const status = evaluateMetricStatus(
          spec.value,
          spec.min,
          spec.max,
          spec.criticalMargin
        );
        const valid=Number.isFinite(spec.value);
        const statusUi = !valid||spec.key==='light'?{glyph:'',text:valid?'ADC':'—',className:'text-slate-400'}:getStatusPresentation(status, lang);
        const isSelected = selectedSensor === spec.key;

        const span = spec.scaleMax - spec.scaleMin;
        const pct = Math.min(100, Math.max(0, ((spec.value - spec.scaleMin) / span) * 100));
        const bandLeft = Math.min(100, Math.max(0, ((spec.min - spec.scaleMin) / span) * 100));
        const bandRight = Math.min(100, Math.max(0, ((spec.max - spec.scaleMin) / span) * 100));
        const bandWidth = Math.max(4, bandRight - bandLeft);

        const delta = spec.value - refPoint[spec.key];
        const deltaFormatted =
          (delta > 0 ? '+' : '') +
          (spec.deltaDecimals === 0 ? Math.round(delta).toString() : delta.toFixed(1));

        return (
          <button
            key={spec.key}
            type="button"
            onClick={() => onSelectSensor(spec.key)}
            className={`text-left p-5 rounded-xl bg-white dark:bg-[#111921] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
              isSelected
                ? 'border-emerald-600 dark:border-emerald-500 ring-1 ring-emerald-600/20 dark:ring-emerald-500/25'
                : 'border-slate-200 dark:border-[#1F2D3A] hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            {/* Header Row */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
                {translate(lang, spec.labelKey)}
              </span>
              <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${statusUi.className}`}>
                <span aria-hidden="true" className="mr-1 text-[10px]">
                  {statusUi.glyph}
                </span>
                {statusUi.text}
              </span>
            </div>

            {/* Large Tabular Readout */}
            <div className="mt-3 flex items-baseline">
              <span className="text-3xl font-mono font-semibold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                {valid?spec.displayValue:'—'}
              </span>
              <span className="ml-1.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                {spec.unit}
              </span>
            </div>

            {/* Calibrated Target Band Gauge */}
            <div className="mt-4">
              <div className="relative h-2 rounded-full bg-slate-100 dark:bg-[#192430] overflow-hidden">
                {/* Optimal target band */}
                <div
                  className="absolute inset-y-0 bg-emerald-500/20 dark:bg-emerald-400/20"
                  style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
                />
                {/* Current reading marker bar */}
                <div
                  className={`absolute inset-y-0 left-0 rounded-full transition-all duration-300 ${spec.accentBar}`}
                  style={{ width: `${valid?pct:0}%`, opacity: 0.85 }}
                />
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>
                  {spec.min}–{spec.max} {spec.unit}
                </span>
                <span>
                  {Number.isFinite(delta)&&refPoint.timestamp!==telemetry.timestamp?deltaFormatted+' '+spec.unit:'—'}
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}
