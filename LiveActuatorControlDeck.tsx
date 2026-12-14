import { Droplets, FlaskConical, Square, Sun } from 'lucide-react';
import { translate, type Language } from './src/i18n/translations';
import type {
  ActuatorState,
  AutomationConfig,
  ControlMode,
  SimScenario,
  SourceMode,
} from './src/shared/types';

interface ActuatorControlDeckProps {
  lang: Language;
  actuators: ActuatorState & {live:boolean;pumpBlocked:boolean;ready:boolean;canAuto:boolean;ledReady:boolean;cool:boolean;locked:boolean};
  config: AutomationConfig;
  sourceMode: SourceMode;
  busy: boolean;
  onSetMode: (mode: ControlMode) => void;
  onTogglePump: () => void;
  onToggleLight: () => void;
  onTriggerScenario: (scenario: SimScenario) => void;
}

export function ActuatorControlDeck({
  lang,
  actuators,
  config,
  sourceMode,
  busy,
  onSetMode,
  onTogglePump,
  onToggleLight,
  onTriggerScenario,
}: ActuatorControlDeckProps) {
  return (
    <section className="bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-6">
      <div>
        {/* Header & Auto/Manual Mode Switch */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
            {translate(lang, 'actuators.title')}
          </h2>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0B1116] border border-slate-200/80 dark:border-[#1F2D3A] self-start sm:self-auto">
            {(['auto', 'manual'] as ControlMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={!actuators.live||(mode==='auto'?(busy||!actuators.canAuto):!actuators.ready)}
                onClick={() => onSetMode(mode)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  actuators.live && actuators.mode === mode
                    ? 'bg-white dark:bg-[#1A2530] text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {translate(
                  lang,
                  mode === 'auto' ? 'actuators.modeAuto' : 'actuators.modeManual'
                )}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {!actuators.live?(lang==='mn'?'Удирдахын тулд ESP32-оо холбоно уу.':'Pair ESP32 to control it.'):actuators.mode === 'auto'
            ? translate(lang, 'actuators.autoHint')
            : translate(lang, 'actuators.manualHint')}
        </p>

        {/* Actuator Rows separated cleanly by hairline dividers (no nested boxes) */}
        <div className="mt-5 divide-y divide-slate-100 dark:divide-[#1B2733] border-t border-b border-slate-100 dark:border-[#1B2733]">
          {/* Water Pump Row */}
          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Droplets
                  className={`w-4 h-4 shrink-0 ${
                    actuators.pumpOn
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {translate(lang, 'actuators.pumpTitle')}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span
                  className={`text-xs font-medium tabular-nums ${
                    actuators.pumpOn
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {!actuators.live?'—':actuators.pumpOn
                    ? translate(lang, 'actuators.pumpRunning', {
                        sec: actuators.pumpRemainingSec,
                      })
                    : translate(lang, 'actuators.pumpIdle')}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {actuators.live&&!actuators.ready?(lang==='mn'?'Насосны гаралт идэвхгүй':'Pump disabled'):actuators.locked?(lang==='mn'?'Усалгааны хязгаарт хүрсэн':'Dose limit'):actuators.cool?(lang==='mn'?'Усалгаа хооронд 5 минут хүлээнэ':'5 min cooldown'):translate(lang, 'actuators.pumpThreshold', {
                  min: config.soilMin,
                  max: config.soilMax,
                })}
              </p>
            </div>

            <button
              type="button"
              disabled={!actuators.pumpOn&&(busy||actuators.pumpBlocked)}
              onClick={onTogglePump}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                actuators.pumpOn
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-950'
              }`}
            >
              {actuators.pumpOn ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{translate(lang, 'actuators.pumpStop')}</span>
                </>
              ) : (
                <>
                  <Droplets className="w-3.5 h-3.5" />
                  <span>
                    {translate(lang, 'actuators.pumpTrigger', {
                      sec: config.pumpDurationSec,
                    })}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Grow Light Row */}
          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sun
                  className={`w-4 h-4 shrink-0 ${
                    actuators.growLightOn
                      ? 'text-amber-500 dark:text-amber-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {translate(lang, 'actuators.lightTitle')}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span
                  className={`text-xs font-medium ${
                    actuators.growLightOn
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {!actuators.live?'—':actuators.growLightOn
                    ? translate(lang, 'actuators.lightOn')
                    : translate(lang, 'actuators.lightOff')}
                </span>
              </div>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {translate(lang, 'actuators.lightThreshold', {
                  min: config.lightMinLux,
                  start: String(config.lightScheduleStartHour).padStart(2, '0'),
                  end: String(config.lightScheduleEndHour).padStart(2, '0'),
                })}
              </p>
            </div>

            <button
              type="button"
              disabled={busy||!actuators.ledReady}
              onClick={onToggleLight}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                actuators.growLightOn
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#192430] dark:hover:bg-[#223140] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-[#293949]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>
                {actuators.growLightOn
                  ? translate(lang, 'actuators.lightTurnOff')
                  : translate(lang, 'actuators.lightTurnOn')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {actuators.mode==='auto'&&!actuators.pumpOn&&<button type="button" onClick={()=>onSetMode('manual')} className="text-red-600 text-sm">{lang==='mn'?'Автомат усалгааг зогсоох':'Stop automatic watering'}</button>}
      {/* Simulator Interactive Stress Tests (only shown when Simulator is active) */}
      {sourceMode === 'simulator' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <FlaskConical className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>{translate(lang, 'sim.quickTitle')}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {translate(lang, 'sim.quickDesc')}
          </p>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {(
              [
                ['dry_soil', 'sim.drySoil'],
                ['dark_room', 'sim.darkRoom'],
                ['heat_wave', 'sim.heatWave'],
                ['optimal', 'sim.resetOptimal'],
              ] as [SimScenario, string][]
            ).map(([scenario, labelKey]) => (
              <button
                key={scenario}
                type="button"
                disabled={busy}
                onClick={() => onTriggerScenario(scenario)}
                className="px-3 py-2 min-h-[38px] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-[#16202A] dark:hover:bg-[#1E2B38] border border-slate-200 dark:border-[#243444] transition-colors text-center truncate cursor-pointer disabled:opacity-50"
              >
                {translate(lang, labelKey)}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
