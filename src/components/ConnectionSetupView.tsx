import { useEffect, useState } from 'react';
import { Check, Copy, Cpu, Radio } from 'lucide-react';
import { translate, type Language } from '../i18n/translations';
import type { ConnectionConfig, SimScenario, SourceMode } from '../shared/types';

interface ConnectionSetupViewProps {
  lang: Language;
  connection: ConnectionConfig;
  busy: boolean;
  onUpdateConnection: (patch: {
    sourceMode?: SourceMode;
    brokerUrl?: string;
    telemetryTopic?: string;
    commandTopic?: string;
    statusTopic?: string;
    clientId?: string;
    username?: string;
    password?: string;
  }) => Promise<boolean>;
  onTriggerScenario: (scenario: SimScenario) => void;
}

export function ConnectionSetupView({
  lang,
  connection,
  busy,
  onUpdateConnection,
  onTriggerScenario,
}: ConnectionSetupViewProps) {
  const [brokerUrl, setBrokerUrl] = useState(connection.brokerUrl);
  const [clientId, setClientId] = useState(connection.clientId);
  const [telemetryTopic, setTelemetryTopic] = useState(connection.telemetryTopic);
  const [commandTopic, setCommandTopic] = useState(connection.commandTopic);
  const [statusTopic, setStatusTopic] = useState(connection.statusTopic);
  const [username, setUsername] = useState(connection.username);
  const [password, setPassword] = useState('');
  const [copiedBlock, setCopiedBlock] = useState<string | null>(null);

  useEffect(() => {
    setBrokerUrl(connection.brokerUrl);
    setClientId(connection.clientId);
    setTelemetryTopic(connection.telemetryTopic);
    setCommandTopic(connection.commandTopic);
    setStatusTopic(connection.statusTopic);
    setUsername(connection.username);
  }, [
    connection.brokerUrl,
    connection.clientId,
    connection.telemetryTopic,
    connection.commandTopic,
    connection.statusTopic,
    connection.username,
  ]);

  const telemetryExample = JSON.stringify(
    {
      soilMoisture: 52.4,
      temperature: 23.6,
      humidity: 58.0,
      light: 1420,
      pump: false,
      growLight: false,
    },
    null,
    2
  );

  const commandExample = JSON.stringify(
    {
      mode: 'auto',
      pump: true,
      pumpDurationSec: 10,
      growLight: false,
    },
    null,
    2
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBlock(id);
      setTimeout(() => setCopiedBlock(null), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleConnectMqtt = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateConnection({
      sourceMode: 'mqtt',
      brokerUrl,
      clientId,
      telemetryTopic,
      commandTopic,
      statusTopic,
      username,
      password: password || undefined,
    });
    setPassword('');
  };

  const statusText =
    connection.sourceMode === 'simulator'
      ? translate(lang, 'topbar.simulatorLive')
      : connection.mqttStatus === 'connected'
        ? translate(lang, 'topbar.mqttConnected')
        : connection.mqttStatus === 'connecting'
          ? translate(lang, 'topbar.mqttConnecting')
          : connection.mqttStatus === 'error'
            ? translate(lang, 'topbar.mqttError')
            : translate(lang, 'topbar.mqttDisconnected');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-50">
          {translate(lang, 'conn.title')}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {translate(lang, 'conn.subtitle')}
        </p>
      </div>

      {/* Mode Selection Strip */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => onUpdateConnection({ sourceMode: 'simulator' })}
          className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
            connection.sourceMode === 'simulator'
              ? 'bg-white dark:bg-[#111921] border-emerald-600 dark:border-emerald-500 ring-1 ring-emerald-600/20 dark:ring-emerald-500/25'
              : 'bg-white dark:bg-[#111921] border-slate-200 dark:border-[#1F2D3A] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'conn.modeSimulator')}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {translate(lang, 'conn.modeSimulatorDesc')}
          </p>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onUpdateConnection({
              sourceMode: 'mqtt',
              brokerUrl,
              clientId,
              telemetryTopic,
              commandTopic,
              statusTopic,
              username,
            })
          }
          className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
            connection.sourceMode === 'mqtt'
              ? 'bg-white dark:bg-[#111921] border-emerald-600 dark:border-emerald-500 ring-1 ring-emerald-600/20 dark:ring-emerald-500/25'
              : 'bg-white dark:bg-[#111921] border-slate-200 dark:border-[#1F2D3A] hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Radio className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'conn.modeMqtt')}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {translate(lang, 'conn.modeMqttDesc')}
          </p>
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Broker Config & Diagnostics */}
        <form
          onSubmit={handleConnectMqtt}
          className="lg:col-span-7 bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-[#1B2733]">
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'conn.brokerConfig')}
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {statusText} · {connection.packetsReceived} pkts
            </span>
          </div>

          {connection.lastError && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 font-mono">
              {connection.lastError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="sm:col-span-2 block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.brokerUrl')}
              </span>
              <input
                type="text"
                value={brokerUrl}
                onChange={(e) => setBrokerUrl(e.target.value)}
                placeholder="wss://broker.emqx.io:8084/mqtt"
                className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.telemetryTopic')}
              </span>
              <input
                type="text"
                value={telemetryTopic}
                onChange={(e) => setTelemetryTopic(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.commandTopic')}
              </span>
              <input
                type="text"
                value={commandTopic}
                onChange={(e) => setCommandTopic(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.statusTopic')}
              </span>
              <input
                type="text"
                value={statusTopic}
                onChange={(e) => setStatusTopic(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.clientId')}
              </span>
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.username')}
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {translate(lang, 'conn.password')}
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={connection.hasPassword ? '••••••••' : ''}
                className="w-full px-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
              />
            </label>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2.5 min-h-[40px] rounded-lg text-xs font-medium text-white dark:text-[#052E16] bg-[#15803D] hover:bg-[#166534] dark:bg-[#22C55E] dark:hover:bg-[#16A34A] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {translate(lang, 'conn.connectBtn')}
            </button>
            {connection.sourceMode === 'mqtt' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onUpdateConnection({ sourceMode: 'simulator' })}
                className="px-4 py-2.5 min-h-[40px] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200 dark:bg-[#192430] dark:hover:bg-[#223140] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {translate(lang, 'conn.switchSimBtn')}
              </button>
            )}
          </div>
        </form>

        {/* ESP32 Payload Contract Reference */}
        <section className="lg:col-span-5 bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {translate(lang, 'conn.contractTitle')}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {translate(lang, 'conn.contractDesc')}
            </p>
          </div>

          <CodeBlock
            title={translate(lang, 'conn.publishExample')}
            topic={telemetryTopic}
            code={telemetryExample}
            copied={copiedBlock === 'pub'}
            copyLabel={translate(lang, copiedBlock === 'pub' ? 'conn.copied' : 'conn.copy')}
            onCopy={() => handleCopy('pub', telemetryExample)}
          />

          <CodeBlock
            title={translate(lang, 'conn.commandExample')}
            topic={commandTopic}
            code={commandExample}
            copied={copiedBlock === 'cmd'}
            copyLabel={translate(lang, copiedBlock === 'cmd' ? 'conn.copied' : 'conn.copy')}
            onCopy={() => handleCopy('cmd', commandExample)}
          />

          {/* Quick Simulator Trigger Row */}
          <div className="pt-4 border-t border-slate-100 dark:border-[#1B2733] space-y-2.5">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {translate(lang, 'sim.quickTitle')}
            </p>
            <div className="grid grid-cols-2 gap-2">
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
                  className="px-3 py-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-[#16202A] dark:hover:bg-[#1E2B38] border border-slate-200 dark:border-[#243444] transition-colors truncate cursor-pointer"
                >
                  {translate(lang, labelKey)}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function CodeBlock({
  title,
  topic,
  code,
  copied,
  copyLabel,
  onCopy,
}: {
  title: string;
  topic: string;
  code: string;
  copied: boolean;
  copyLabel: string;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
            {title}
          </p>
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            {topic}
          </p>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2733] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          <span>{copyLabel}</span>
        </button>
      </div>
      <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#1F2D3A] text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-relaxed">
        {code}
      </pre>
    </div>
  );
}
