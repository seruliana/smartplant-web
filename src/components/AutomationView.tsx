import { useEffect, useState } from 'react';
import { RotateCcw, Save, Sprout } from 'lucide-react';
import { translate, type Language } from '../i18n/translations';
import { PLANT_IMAGE_PATHS } from '../lib/plantAssets';
import {
  PLANT_PRESETS,
  type AutomationConfig,
  type PlantPresetId,
} from '../shared/types';

interface AutomationViewProps {
  lang: Language;
  config: AutomationConfig;
  busy: boolean;
  onSave: (patch: Partial<AutomationConfig>) => Promise<boolean>;
}

export function AutomationView({
  lang,
  config,
  busy,
  onSave,
}: AutomationViewProps) {
  const [draft, setDraft] = useState<AutomationConfig>(config);
  const [error, setError] = useState<string | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(config);

  const applyPreset = (id: PlantPresetId) => {
    const preset = PLANT_PRESETS[id];
    setError(null);
    setDraft((prev) => ({
      ...prev,
      speciesPreset: id,
      plantName: lang === 'mn' ? preset.defaultNameMn : preset.defaultNameEn,
      soilMin: preset.soilMin,
      soilMax: preset.soilMax,
      pumpDurationSec: preset.pumpDurationSec,
      lightMinLux: preset.lightMinLux,
      lightMaxLux: preset.lightMaxLux,
      lightScheduleStartHour: preset.lightScheduleStartHour,
      lightScheduleEndHour: preset.lightScheduleEndHour,
      tempMin: preset.tempMin,
      tempMax: preset.tempMax,
      humidityMin: preset.humidityMin,
      humidityMax: preset.humidityMax,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      draft.soilMin >= draft.soilMax ||
      draft.lightMinLux >= draft.lightMaxLux ||
      draft.tempMin >= draft.tempMax ||
      draft.humidityMin >= draft.humidityMax ||
      draft.lightScheduleStartHour >= draft.lightScheduleEndHour
    ) {
      setError(translate(lang, 'automation.validationError'));
      return;
    }
    setError(null);
    await onSave(draft);
  };

  const presetList = Object.values(PLANT_PRESETS);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {translate(lang, 'automation.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {translate(lang, 'automation.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!isDirty || busy}
            onClick={() => {
              setDraft(config);
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] hover:bg-slate-50 dark:hover:bg-[#18232E] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{translate(lang, 'automation.reset')}</span>
          </button>

          <button
            type="submit"
            disabled={!isDirty || busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg text-xs font-medium text-white dark:text-[#052E16] bg-[#15803D] hover:bg-[#166534] dark:bg-[#22C55E] dark:hover:bg-[#16A34A] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{translate(lang, 'automation.save')}</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Species Presets */}
      <section className="bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6">
        <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
          {translate(lang, 'automation.presetsTitle')}
        </h2>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {presetList.map((preset) => {
            const active = draft.speciesPreset === preset.id;
            const imgPath = PLANT_IMAGE_PATHS[preset.id];
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`text-left rounded-lg overflow-hidden border transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-600 dark:border-emerald-500 ring-1 ring-emerald-600/20 dark:ring-emerald-500/25 bg-emerald-50/30 dark:bg-emerald-950/15'
                    : 'border-slate-200 dark:border-[#1F2D3A] hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/40 dark:bg-[#0D141B]'
                }`}
              >
                <div className="h-28 w-full bg-slate-100 dark:bg-[#15202B] overflow-hidden">
                  {!imgErrors[preset.id] ? (
                    <img
                      src={imgPath}
                      alt={preset.scientificName}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setImgErrors((prev) => ({ ...prev, [preset.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                      <Sprout className="w-7 h-7 stroke-[1.5]" />
                    </div>
                  )}
                </div>
                <div className="p-3.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {lang === 'mn' ? preset.defaultNameMn : preset.defaultNameEn}
                  </p>
                  <p className="text-xs italic text-slate-500 dark:text-slate-400 truncate">
                    {preset.scientificName}
                  </p>
                  <p className="mt-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {preset.soilMin}–{preset.soilMax}% · {preset.lightMinLux} lux
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Profile & Rules Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Plant Identity & Watering Rules */}
        <section className="bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'automation.profileTitle')}
            </h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {translate(lang, 'automation.plantName')}
                </span>
                <input
                  type="text"
                  value={draft.plantName}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, plantName: e.target.value }))
                  }
                  maxLength={48}
                  className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {translate(lang, 'automation.deviceId')}
                </span>
                <input
                  type="text"
                  value={draft.deviceId}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, deviceId: e.target.value }))
                  }
                  maxLength={32}
                  className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
                />
              </label>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-[#1B2733]">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'automation.wateringRules')}
            </h2>

            <div className="mt-4 space-y-4">
              <RangeRow
                label={translate(lang, 'automation.soilMin')}
                value={draft.soilMin}
                unit="%"
                min={10}
                max={80}
                onChange={(v) => setDraft((p) => ({ ...p, soilMin: v }))}
              />
              <RangeRow
                label={translate(lang, 'automation.soilMax')}
                value={draft.soilMax}
                unit="%"
                min={20}
                max={95}
                onChange={(v) => setDraft((p) => ({ ...p, soilMax: v }))}
              />
              <RangeRow
                label={translate(lang, 'automation.pumpDuration')}
                value={draft.pumpDurationSec}
                unit="s"
                min={3}
                max={45}
                onChange={(v) => setDraft((p) => ({ ...p, pumpDurationSec: v }))}
              />
            </div>
          </div>
        </section>

        {/* Lighting & Climate Alert Rules */}
        <section className="bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'automation.lightingRules')}
            </h2>
            <div className="mt-4 space-y-4">
              <RangeRow
                label={translate(lang, 'automation.lightMin')}
                value={draft.lightMinLux}
                unit="lux"
                min={200}
                max={3000}
                step={50}
                onChange={(v) => setDraft((p) => ({ ...p, lightMinLux: v }))}
              />
              <RangeRow
                label={translate(lang, 'automation.lightMax')}
                value={draft.lightMaxLux}
                unit="lux"
                min={1000}
                max={4500}
                step={100}
                onChange={(v) => setDraft((p) => ({ ...p, lightMaxLux: v }))}
              />
              <div className="grid grid-cols-2 gap-4 pt-1">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {translate(lang, 'automation.scheduleStart')}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={22}
                    value={draft.lightScheduleStartHour}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        lightScheduleStartHour: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {translate(lang, 'automation.scheduleEnd')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={draft.lightScheduleEndHour}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        lightScheduleEndHour: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-100 dark:border-[#1B2733]">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'automation.climateRules')}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <NumberField
                label={translate(lang, 'automation.tempMin')}
                value={draft.tempMin}
                min={5}
                max={32}
                onChange={(v) => setDraft((p) => ({ ...p, tempMin: v }))}
              />
              <NumberField
                label={translate(lang, 'automation.tempMax')}
                value={draft.tempMax}
                min={15}
                max={42}
                onChange={(v) => setDraft((p) => ({ ...p, tempMax: v }))}
              />
              <NumberField
                label={translate(lang, 'automation.humidityMin')}
                value={draft.humidityMin}
                min={15}
                max={75}
                onChange={(v) => setDraft((p) => ({ ...p, humidityMin: v }))}
              />
              <NumberField
                label={translate(lang, 'automation.humidityMax')}
                value={draft.humidityMax}
                min={30}
                max={95}
                onChange={(v) => setDraft((p) => ({ ...p, humidityMax: v }))}
              />
            </div>
          </div>
        </section>
      </div>
    </form>
  );
}

function RangeRow({
  label,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-400">{label}</span>
        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
          {value} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full precision-slider bg-slate-200 dark:bg-[#223140]"
      />
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
        {label}
      </span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full px-3 py-2 rounded-lg text-sm font-mono tabular-nums bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
      />
    </label>
  );
}
