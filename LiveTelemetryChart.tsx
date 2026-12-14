import { useMemo, useRef, useState } from 'react';
import { translate, type Language } from './src/i18n/translations';
import type { AutomationConfig, SensorKey, TelemetryReading } from './src/shared/types';

type TimeRange = '15m' | '1h' | '24h';

interface TelemetryChartProps {
  lang: Language;
  history: TelemetryReading[];
  config: AutomationConfig;
  selectedSensor: SensorKey;
  onSelectSensor: (key: SensorKey) => void;
}

const CHANNEL_META: Record<
  SensorKey,
  {
    colorLight: string;
    colorDark: string;
    dotClass: string;
    unit: string;
    scaleMin: number;
    scaleMax: number;
    labelKey: string;
  }
> = {
  soilMoisture: {
    colorLight: '#0284C7',
    colorDark: '#38BDF8',
    dotClass: 'bg-sky-600 dark:bg-sky-400',
    unit: '%',
    scaleMin: 0,
    scaleMax: 100,
    labelKey: 'sensor.soilMoisture',
  },
  temperature: {
    colorLight: '#EA580C',
    colorDark: '#FB923C',
    dotClass: 'bg-orange-600 dark:bg-orange-400',
    unit: '°C',
    scaleMin: 10,
    scaleMax: 40,
    labelKey: 'sensor.temperature',
  },
  humidity: {
    colorLight: '#0D9488',
    colorDark: '#2DD4BF',
    dotClass: 'bg-teal-600 dark:bg-teal-400',
    unit: '%',
    scaleMin: 0,
    scaleMax: 100,
    labelKey: 'sensor.humidity',
  },
  light: {
    colorLight: '#D97706',
    colorDark: '#FBBF24',
    dotClass: 'bg-amber-600 dark:bg-amber-400',
    unit: 'ADC',
    scaleMin: 0,
    scaleMax: 4500,
    labelKey: 'sensor.light',
  },
};

export function TelemetryChart({
  lang,
  history,
  config,
  selectedSensor,
  onSelectSensor,
}: TelemetryChartProps) {
  const [range, setRange] = useState<TimeRange>('1h');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const filteredPoints = useMemo(() => {
    if (history.length === 0) return [];
    const latestTs = history[history.length - 1].timestamp;
    const windowMs =
      range === '15m' ? 15 * 60 * 1000 : range === '1h' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const cutoff = latestTs - windowMs;
    const pts = history.filter((p) => p.timestamp >= cutoff);
    return pts.length >= 2 ? pts : history.slice(-24);
  }, [history, range]);

  const meta = CHANNEL_META[selectedSensor];
  const targetBounds = useMemo(() => {
    switch (selectedSensor) {
      case 'soilMoisture':
        return { min: config.soilMin, max: config.soilMax };
      case 'temperature':
        return { min: config.tempMin, max: config.tempMax };
      case 'humidity':
        return { min: config.humidityMin, max: config.humidityMax };
      case 'light':
        return { min: config.lightMinLux, max: config.lightMaxLux };
    }
  }, [selectedSensor, config]);

  // SVG layout coordinates
  const W = 820;
  const H = 268;
  const padL = 52;
  const padR = 18;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMin = meta.scaleMin;
  const yMax = meta.scaleMax;

  const xFor = (i: number, total: number) =>
    total <= 1 ? padL : padL + (i / (total - 1)) * plotW;

  const yFor = (val: number) => {
    const ratio = (val - yMin) / (yMax - yMin);
    return padT + plotH - Math.min(1, Math.max(0, ratio)) * plotH;
  };

  const { linePath, areaPath } = useMemo(() => {
    if (filteredPoints.length < 2) return { linePath: '', areaPath: '' };
    const coords = filteredPoints.map((pt, i) => ({
      x: xFor(i, filteredPoints.length),
      y: yFor(pt[selectedSensor]),
    }));
    const line = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    return { linePath: line, areaPath: area };
  }, [filteredPoints, selectedSensor]);

  const yTicks = useMemo(() => {
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const val = yMin + ((yMax - yMin) / steps) * i;
      return { val, y: yFor(val) };
    });
  }, [yMin, yMax]);

  const xTicks = useMemo(() => {
    if (filteredPoints.length < 2) return [];
    const count = 5;
    return Array.from({ length: count }, (_, i) => {
      const idx = Math.min(
        filteredPoints.length - 1,
        Math.round((i / (count - 1)) * (filteredPoints.length - 1))
      );
      const ts = filteredPoints[idx].timestamp;
      const label = new Date(ts).toLocaleTimeString(lang === 'mn' ? 'mn-MN' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      return { x: xFor(idx, filteredPoints.length), label };
    });
  }, [filteredPoints, lang]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || filteredPoints.length < 2) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clamped = Math.min(padL + plotW, Math.max(padL, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (filteredPoints.length - 1));
    setHoverIdx(Math.min(filteredPoints.length - 1, Math.max(0, idx)));
  };

  const activePoint =
    hoverIdx !== null && filteredPoints[hoverIdx] ? filteredPoints[hoverIdx] : null;
  const activeX = activePoint && hoverIdx !== null ? xFor(hoverIdx, filteredPoints.length) : 0;
  const activeY = activePoint ? yFor(activePoint[selectedSensor]) : 0;

  const bandTopY = yFor(targetBounds.max);
  const bandBottomY = yFor(targetBounds.min);

  return (
    <section className="bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl p-5 sm:p-6">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-50">
            {translate(lang, 'chart.title')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {translate(lang, 'chart.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Channel Selector Buttons */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1116] border border-slate-200/80 dark:border-[#1F2D3A]">
            {(['soilMoisture', 'temperature', 'humidity', 'light'] as SensorKey[]).map(
              (key) => {
                const isActive = selectedSensor === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onSelectSensor(key)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-white dark:bg-[#1A2530] text-slate-900 dark:text-slate-50 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {translate(lang, CHANNEL_META[key].labelKey)}
                  </button>
                );
              }
            )}
          </div>

          {/* Time Window Segmented Control */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1116] border border-slate-200/80 dark:border-[#1F2D3A]">
            {(['15m', '1h', '24h'] as TimeRange[]).map((win) => (
              <button
                key={win}
                type="button"
                onClick={() => setRange(win)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  range === win
                    ? 'bg-white dark:bg-[#1A2530] text-slate-900 dark:text-slate-50 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {translate(
                  lang,
                  win === '15m'
                    ? 'chart.range15m'
                    : win === '1h'
                      ? 'chart.range1h'
                      : 'chart.range24h'
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Inspection Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#1B2733] pb-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium">
            <span className={`w-2.5 h-0.5 rounded-full ${meta.dotClass}`} />
            {translate(lang, meta.labelKey)} ({meta.unit})
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {translate(lang, 'chart.targetBand')}: {targetBounds.min}–{targetBounds.max}{' '}
            {meta.unit}
          </span>
        </div>

        <div className="font-mono tabular-nums">
          {activePoint ? (
            <span className="text-slate-900 dark:text-slate-100 font-medium">
              {new Date(activePoint.timestamp).toLocaleTimeString(
                lang === 'mn' ? 'mn-MN' : 'en-US',
                { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }
              )}{' '}
              ·{' '}
              {selectedSensor === 'light'
                ? Math.round(activePoint.light)
                : activePoint[selectedSensor].toFixed(1)}{' '}
              {meta.unit}
              {activePoint.pumpActive ? ' · Pump ON' : ''}
              {activePoint.growLightActive ? ' · Light ON' : ''}
            </span>
          ) : (
            <span>{translate(lang, 'chart.hoverHint')}</span>
          )}
        </div>
      </div>

      {/* Responsive SVG Plot */}
      <div className="mt-4 w-full overflow-hidden">
        {filteredPoints.length < 2 ? (
          <div className="h-[240px] flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            {translate(lang, 'chart.noData')}
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[240px] sm:h-[268px] select-none cursor-crosshair"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={translate(lang, meta.labelKey)}
          >
            <defs>
              <linearGradient id={`area-${selectedSensor}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={meta.colorLight} stopOpacity="0.18" />
                <stop offset="100%" stopColor={meta.colorLight} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Target Optimal Band */}
            <rect
              x={padL}
              y={bandTopY}
              width={plotW}
              height={Math.max(2, bandBottomY - bandTopY)}
              className="fill-emerald-500/8 dark:fill-emerald-400/10"
            />
            <line
              x1={padL}
              x2={padL + plotW}
              y1={bandTopY}
              y2={bandTopY}
              strokeDasharray="4 4"
              className="stroke-emerald-600/35 dark:stroke-emerald-400/35"
              strokeWidth="1"
            />
            <line
              x1={padL}
              x2={padL + plotW}
              y1={bandBottomY}
              y2={bandBottomY}
              strokeDasharray="4 4"
              className="stroke-emerald-600/35 dark:stroke-emerald-400/35"
              strokeWidth="1"
            />

            {/* Horizontal Grid Lines & Y Labels */}
            {yTicks.map((t) => (
              <g key={t.val}>
                <line
                  x1={padL}
                  x2={padL + plotW}
                  y1={t.y}
                  y2={t.y}
                  className="stroke-slate-200/80 dark:stroke-slate-800/90"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={t.y + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                >
                  {selectedSensor === 'light' ? Math.round(t.val) : t.val.toFixed(0)}
                </text>
              </g>
            ))}

            {/* X Axis Time Ticks */}
            {xTicks.map((t, i) => (
              <text
                key={`${t.label}-${i}`}
                x={t.x}
                y={H - 8}
                textAnchor={
                  i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle'
                }
                className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
              >
                {t.label}
              </text>
            ))}

            {/* Area & Series Line */}
            <path d={areaPath} fill={`url(#area-${selectedSensor})`} />
            <path
              d={linePath}
              fill="none"
              stroke={meta.colorLight}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="dark:hidden"
            />
            <path
              d={linePath}
              fill="none"
              stroke={meta.colorDark}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              className="hidden dark:block"
            />

            {/* Pump Active Event Markers along bottom axis */}
            {filteredPoints.map((pt, idx) =>
              pt.pumpActive ? (
                <circle
                  key={`pump-${idx}`}
                  cx={xFor(idx, filteredPoints.length)}
                  cy={padT + plotH - 3}
                  r="2.5"
                  className="fill-sky-600 dark:fill-sky-400"
                />
              ) : null
            )}

            {/* Snapping Crosshair */}
            {activePoint && (
              <g>
                <line
                  x1={activeX}
                  x2={activeX}
                  y1={padT}
                  y2={padT + plotH}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={activeX}
                  cy={activeY}
                  r="4.5"
                  strokeWidth="2"
                  className="fill-white dark:fill-[#111921] stroke-emerald-600 dark:stroke-emerald-400"
                />
              </g>
            )}
          </svg>
        )}
      </div>
    </section>
  );
}
