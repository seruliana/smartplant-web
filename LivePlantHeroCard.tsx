import { useState } from 'react';
import { Droplets, Sprout, Square } from 'lucide-react';
import { translate, type Language } from './src/i18n/translations';
import { PLANT_IMAGE_PATHS } from './src/lib/plantAssets';
import {
  PLANT_PRESETS,
  evaluateMetricStatus,
  type ActuatorState,
  type AutomationConfig,
  type TelemetryReading,
} from './src/shared/types';

interface PlantHeroCardProps {
  lang: Language;
  telemetry: TelemetryReading;
  actuators: ActuatorState & {live:boolean;pumpBlocked:boolean;ready:boolean;canAuto:boolean;ledReady:boolean;cool:boolean;locked:boolean};
  config: AutomationConfig;
  busy: boolean; onPair:()=>void;
  onTogglePump: () => void;
}

function formatRelativeTime(ts: number | null, lang: Language): string {
  if (!ts) return translate(lang, 'hero.neverWatered');
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return lang === 'mn' ? 'Дөнгөж сая' : 'Just now';
  if (diffMin < 60) {
    return lang === 'mn' ? `${diffMin} мин өмнө` : `${diffMin}m ago`;
  }
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours < 24) {
    return lang === 'mn'
      ? `${hours} цаг ${mins > 0 ? `${mins} мин ` : ''}өмнө`
      : `${hours}h ${mins > 0 ? `${mins}m ` : ''}ago`;
  }
  return new Date(ts).toLocaleDateString(lang === 'mn' ? 'mn-MN' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PlantHeroCard({
  lang,
  telemetry,
  actuators,
  config,
  busy,onPair,
  onTogglePump,
}: PlantHeroCardProps) {
  const [imgError, setImgError] = useState(false);
  const preset = PLANT_PRESETS[config.speciesPreset] ?? PLANT_PRESETS.monstera;
  const imgSrc = PLANT_IMAGE_PATHS[config.speciesPreset] ?? PLANT_IMAGE_PATHS.monstera;

  const statuses = [
    evaluateMetricStatus(telemetry.soilMoisture, config.soilMin, config.soilMax, 12),
    evaluateMetricStatus(telemetry.temperature, config.tempMin, config.tempMax, 3),
    evaluateMetricStatus(telemetry.humidity, config.humidityMin, config.humidityMax, 12),
    evaluateMetricStatus(telemetry.light, config.lightMinLux, config.lightMaxLux, 500),
  ];

  const optimalCount = statuses.filter((s) => s === 'optimal').length;
  const criticalCount = statuses.filter((s) => s === 'critical').length;
  const issueCount = 4 - optimalCount;
  const complete=actuators.live && [telemetry.soilMoisture,telemetry.temperature,telemetry.humidity].every(Number.isFinite);

  const overallTone =
    criticalCount > 0
      ? 'text-red-600 dark:text-red-400'
      : issueCount > 0
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-emerald-700 dark:text-emerald-400';

  const overallGlyph = criticalCount > 0 ? '✖' : issueCount > 0 ? '▲' : '●';

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl overflow-hidden">
      {/* Studio Botanical Image Frame */}
      <div className="lg:col-span-4 relative min-h-[210px] lg:min-h-0 bg-slate-100 dark:bg-[#0E151C] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-[#1F2D3A]">
        {!imgError ? (
          <img
            src={imgSrc}
            alt={config.plantName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-56 lg:h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-56 lg:h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-50 to-slate-100 dark:from-emerald-950/40 dark:to-[#0E151C] text-emerald-700 dark:text-emerald-400 p-6">
            <Sprout className="w-10 h-10 stroke-[1.5]" />
            <span className="text-sm font-medium">{config.plantName}</span>
          </div>
        )}
      </div>

      {/* Primary Plant Summary & Action */}
      <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span className="italic">{preset.scientificName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{config.deviceId}</span>
              <span aria-hidden="true">·</span>
              <span>
                {!actuators.live?"—":actuators.mode === 'auto'
                  ? translate(lang, 'actuators.modeAuto')
                  : translate(lang, 'actuators.modeManual')}
              </span>
            </div>

            <h1 className="text-2xl sm:text-[28px] font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
              {config.plantName}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-sm">
              <span className={`font-medium ${complete?overallTone:'text-slate-500'}`}>
                <span aria-hidden="true" className="mr-1.5 text-xs">
                  {complete?overallGlyph:'●'}
                </span>
                {!complete?(lang==='mn'?'Өгөгдөл хүлээж байна':'Waiting for data'): (lang==='mn'?'Хөрсний чийг ':'Soil ')+telemetry.soilMoisture+'%'}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                ·
              </span>
              <span className="text-slate-600 dark:text-slate-400">
                {!complete?(lang==='mn'?'Холболтоо шалгана уу':'Check connection'):issueCount === 0
                  ? translate(lang, 'hero.allOptimal')
                  : translate(lang, 'hero.needsAttention', { count: issueCount })}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              disabled={actuators.live && !actuators.pumpOn && (busy||actuators.pumpBlocked)}
              onClick={actuators.live?onTogglePump:onPair}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:opacity-60 ${
                actuators.pumpOn
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-[#15803D] hover:bg-[#166534] dark:bg-[#22C55E] dark:hover:bg-[#16A34A] text-white dark:text-[#052E16]'
              }`}
            >
              {actuators.pumpOn ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span>
                    {translate(lang, 'hero.stopPump')}
                  </span>
                </>
              ) : (
                <>
                  <Droplets className="w-4 h-4" />
                  <span>{actuators.live?translate(lang,'hero.waterNow'):(lang==='mn'?'ESP32 холбох':'Pair ESP32')}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Structured Bottom Telemetry Metadata Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-slate-100 dark:border-[#1B2733]">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {translate(lang, 'hero.lastWatered')}
            </p>
            <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {formatRelativeTime(actuators.lastWateredAt, lang)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {translate(lang, 'hero.wateringsToday')}
            </p>
            <p className="mt-1 text-sm font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {actuators.live?actuators.totalWateringsToday:'—'}{' '}
              <span className="font-sans text-xs text-slate-500 dark:text-slate-400">
                {translate(lang, 'hero.timesUnit')}
              </span>
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {translate(lang, 'actuators.pumpTitle')}
            </p>
            <p
              className={`mt-1 text-sm font-medium tabular-nums ${
                actuators.pumpOn
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {!actuators.live?'—':actuators.pumpOn
                ? translate(lang, 'actuators.pumpRunning', {
                    sec: actuators.pumpRemainingSec,
                  })
                : translate(lang, 'actuators.pumpIdle')}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {translate(lang, 'actuators.lightTitle')}
            </p>
            <p
              className={`mt-1 text-sm font-medium ${
                actuators.growLightOn
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {!actuators.live?'—':actuators.growLightOn
                ? translate(lang, 'actuators.lightOn')
                : translate(lang, 'actuators.lightOff')}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
