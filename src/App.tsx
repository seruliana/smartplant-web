import { useState } from 'react';
import {
  Activity,
  ListChecks,
  Moon,
  Radio,
  SlidersHorizontal,
  Sprout,
  Sun,
} from 'lucide-react';
import { ActuatorControlDeck } from './components/ActuatorControlDeck';
import { ActivityLogView } from './components/ActivityLogView';
import { AutomationView } from './components/AutomationView';
import { ConnectionSetupView } from './components/ConnectionSetupView';
import { PlantHeroCard } from './components/PlantHeroCard';
import { SensorCardsGrid } from './components/SensorCardsGrid';
import { TelemetryChart } from './components/TelemetryChart';
import { usePreferences } from './hooks/usePreferences';
import { useSmartPlant } from './hooks/useSmartPlant';
import { translate } from './i18n/translations';
import type { SensorKey } from './shared/types';

type ActiveTab = 'overview' | 'automation' | 'logs' | 'connection';

export default function App() {
  const { lang, setLang, theme, toggleTheme } = usePreferences();
  const {
    state,
    loading,
    wsConnected,
    busyAction,
    toast,
    sendActuatorCommand,
    saveConfig,
    updateConnection,
    triggerScenario,
    clearLogs,
  } = useSmartPlant();

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedSensor, setSelectedSensor] = useState<SensorKey>('soilMoisture');

  const navItems: { id: ActiveTab; labelKey: string; icon: typeof Activity }[] = [
    { id: 'overview', labelKey: 'nav.overview', icon: Activity },
    { id: 'automation', labelKey: 'nav.automation', icon: SlidersHorizontal },
    { id: 'logs', labelKey: 'nav.logs', icon: ListChecks },
    { id: 'connection', labelKey: 'nav.connection', icon: Radio },
  ];

  const connectionSummary = (() => {
    if (!wsConnected) {
      return {
        label: translate(lang, 'topbar.wsReconnecting'),
        tone: 'text-amber-600 dark:text-amber-400',
        glyph: '▲',
      };
    }
    if (!state || state.connection.sourceMode === 'simulator') {
      return {
        label: translate(lang, 'topbar.simulatorLive'),
        tone: 'text-emerald-700 dark:text-emerald-400',
        glyph: '●',
      };
    }
    if (state.connection.mqttStatus === 'connected') {
      return {
        label: translate(lang, 'topbar.mqttConnected'),
        tone: 'text-emerald-700 dark:text-emerald-400',
        glyph: '●',
      };
    }
    if (state.connection.mqttStatus === 'connecting') {
      return {
        label: translate(lang, 'topbar.mqttConnecting'),
        tone: 'text-amber-600 dark:text-amber-400',
        glyph: '▲',
      };
    }
    return {
      label: translate(lang, 'topbar.mqttError'),
      tone: 'text-red-600 dark:text-red-400',
      glyph: '✖',
    };
  })();

  const handleTogglePump = () => {
    if (!state) return;
    sendActuatorCommand(
      {
        pump: !state.actuators.pumpOn,
        pumpDurationSec: state.config.pumpDurationSec,
      },
      translate(lang, 'toast.commandSent')
    );
  };

  const handleToggleLight = () => {
    if (!state) return;
    sendActuatorCommand(
      { growLight: !state.actuators.growLightOn },
      translate(lang, 'toast.commandSent')
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1116] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] shrink-0 bg-white dark:bg-[#111921] border-r border-slate-200 dark:border-[#1F2D3A]">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-[#1F2D3A]">
          <Sprout className="w-5 h-5 text-[#15803D] dark:text-[#22C55E] shrink-0" />
          <span className="font-display font-bold text-base tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap">
            {translate(lang, 'brand')}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-[#17222D] hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{translate(lang, item.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        {/* Quiet Device Connection Footer Summary */}
        <div className="p-4 border-t border-slate-200 dark:border-[#1F2D3A] text-xs space-y-1.5">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>{translate(lang, 'nav.deviceSummary')}</span>
            <span className="font-mono tabular-nums">
              {state?.config.deviceId ?? 'ESP32-PLANT-01'}
            </span>
          </div>
          <div className={`font-medium ${connectionSummary.tone}`}>
            <span aria-hidden="true" className="mr-1.5 text-[10px]">
              {connectionSummary.glyph}
            </span>
            {connectionSummary.label}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {/* Top Bar (Single Row) */}
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 bg-white/95 dark:bg-[#111921]/95 backdrop-blur-xs border-b border-slate-200 dark:border-[#1F2D3A] flex items-center justify-between gap-4">
          {/* Left: Mobile Brand or Desktop Contextual Breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <Sprout className="w-5 h-5 text-[#15803D] dark:text-[#22C55E] lg:hidden shrink-0" />
            <span className="font-display font-bold text-sm lg:hidden whitespace-nowrap text-slate-900 dark:text-slate-50">
              {translate(lang, 'brand')}
            </span>

            <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {state?.config.plantName ?? translate(lang, 'brand')}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                {translate(lang, `nav.${activeTab}`)}
              </span>
            </div>
          </div>

          {/* Right: Live Connection Text + Bilingual Switcher + Theme Toggle */}
          <div className="flex items-center gap-3 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center text-xs font-medium whitespace-nowrap ${connectionSummary.tone}`}
            >
              <span aria-hidden="true" className="mr-1.5 text-[10px]">
                {connectionSummary.glyph}
              </span>
              {connectionSummary.label}
            </span>

            <span
              aria-hidden="true"
              className="hidden sm:inline text-slate-200 dark:text-slate-800"
            >
              |
            </span>

            {/* Language Segmented Control (MN / EN) */}
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B1116] border border-slate-200 dark:border-[#1F2D3A]"
            >
              {(['mn', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1 rounded-md text-xs font-mono font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    lang === code
                      ? 'bg-white dark:bg-[#1A2530] text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark'
                  ? translate(lang, 'topbar.themeLight')
                  : translate(lang, 'topbar.themeDark')
              }
              title={
                theme === 'dark'
                  ? translate(lang, 'topbar.themeLight')
                  : translate(lang, 'topbar.themeDark')
              }
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-[#1F2D3A] bg-white dark:bg-[#0B1116] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#18232E] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {loading || !state ? (
            <DashboardSkeleton />
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <PlantHeroCard
                    lang={lang}
                    telemetry={state.telemetry}
                    actuators={state.actuators}
                    config={state.config}
                    busy={busyAction === 'actuator'}
                    onTogglePump={handleTogglePump}
                  />

                  <SensorCardsGrid
                    lang={lang}
                    telemetry={state.telemetry}
                    history={state.history}
                    config={state.config}
                    selectedSensor={selectedSensor}
                    onSelectSensor={setSelectedSensor}
                  />

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
                    <div className="xl:col-span-8">
                      <TelemetryChart
                        lang={lang}
                        history={state.history}
                        config={state.config}
                        selectedSensor={selectedSensor}
                        onSelectSensor={setSelectedSensor}
                      />
                    </div>
                    <div className="xl:col-span-4 flex">
                      <div className="w-full">
                        <ActuatorControlDeck
                          lang={lang}
                          actuators={state.actuators}
                          config={state.config}
                          sourceMode={state.connection.sourceMode}
                          busy={busyAction !== null}
                          onSetMode={(mode) =>
                            sendActuatorCommand(
                              { mode },
                              translate(lang, 'toast.commandSent')
                            )
                          }
                          onTogglePump={handleTogglePump}
                          onToggleLight={handleToggleLight}
                          onTriggerScenario={(scenario) =>
                            triggerScenario(
                              scenario,
                              translate(lang, 'toast.scenarioTriggered')
                            )
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'automation' && (
                <AutomationView
                  lang={lang}
                  config={state.config}
                  busy={busyAction === 'config'}
                  onSave={(patch) =>
                    saveConfig(patch, translate(lang, 'automation.savedToast'))
                  }
                />
              )}

              {activeTab === 'logs' && (
                <ActivityLogView
                  lang={lang}
                  logs={state.logs}
                  busy={busyAction === 'logs'}
                  onClearLogs={clearLogs}
                />
              )}

              {activeTab === 'connection' && (
                <ConnectionSetupView
                  lang={lang}
                  connection={state.connection}
                  busy={busyAction === 'connection' || busyAction === 'scenario'}
                  onUpdateConnection={(patch) =>
                    updateConnection(patch, translate(lang, 'toast.connectionUpdated'))
                  }
                  onTriggerScenario={(scenario) =>
                    triggerScenario(
                      scenario,
                      translate(lang, 'toast.scenarioTriggered')
                    )
                  }
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Compact 56px, strictly <= 15% mobile sticky cap) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 h-14 bg-white/95 dark:bg-[#111921]/95 backdrop-blur-xs border-t border-slate-200 dark:border-[#1F2D3A] grid grid-cols-4"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'text-[#15803D] dark:text-[#22C55E]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[78px]">
                {translate(lang, item.labelKey)}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Non-Blocking Toast Notice */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-18 lg:bottom-5 right-4 sm:right-6 z-30 px-4 py-2.5 rounded-lg text-xs font-medium border shadow-sm transition-opacity ${
            toast.tone === 'error'
              ? 'bg-red-50 dark:bg-red-950 text-red-800 dark:text-red-200 border-red-200 dark:border-red-800'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 border-slate-800 dark:border-slate-200'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-56 rounded-xl bg-slate-200/70 dark:bg-[#16202A]" />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-36 rounded-xl bg-slate-200/70 dark:bg-[#16202A]" />
        ))}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 h-80 rounded-xl bg-slate-200/70 dark:bg-[#16202A]" />
        <div className="xl:col-span-4 h-80 rounded-xl bg-slate-200/70 dark:bg-[#16202A]" />
      </div>
    </div>
  );
}
