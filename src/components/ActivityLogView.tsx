import { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { translate, type Language } from '../i18n/translations';
import type { ActivityLogEntry, LogCategory } from '../shared/types';

interface ActivityLogViewProps {
  lang: Language;
  logs: ActivityLogEntry[];
  busy: boolean;
  onClearLogs: () => void;
}

type FilterOption = 'all' | LogCategory;

const CATEGORY_TEXT_CLASS: Record<LogCategory, string> = {
  watering: 'text-sky-700 dark:text-sky-400',
  lighting: 'text-amber-700 dark:text-amber-400',
  alert: 'text-red-700 dark:text-red-400',
  system: 'text-slate-600 dark:text-slate-400',
};

export function ActivityLogView({
  lang,
  logs,
  busy,
  onClearLogs,
}: ActivityLogViewProps) {
  const [filter, setFilter] = useState<FilterOption>('all');
  const [query, setQuery] = useState('');

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((entry) => {
      if (filter !== 'all' && entry.category !== filter) return false;
      if (!q) return true;
      const msg = translate(lang, entry.messageKey, entry.params).toLowerCase();
      const cat = translate(lang, `logs.filter.${entry.category}`).toLowerCase();
      return msg.includes(q) || cat.includes(q);
    });
  }, [logs, filter, query, lang]);

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Category', 'Source', 'Message'];
    const rows = filteredLogs.map((entry) => {
      const iso = new Date(entry.timestamp).toISOString();
      const cat = translate(lang, `logs.filter.${entry.category}`);
      const trig = translate(lang, `logs.trigger.${entry.trigger}`);
      const msg = translate(lang, entry.messageKey, entry.params).replace(/"/g, '""');
      return `"${iso}","${cat}","${trig}","${msg}"`;
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smart-plant-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {translate(lang, 'logs.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {translate(lang, 'logs.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] hover:bg-slate-50 dark:hover:bg-[#18232E] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{translate(lang, 'logs.exportCsv')}</span>
          </button>

          <button
            type="button"
            disabled={busy || logs.length <= 1}
            onClick={onClearLogs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{translate(lang, 'logs.clear')}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <section className="bg-white dark:bg-[#111921] border border-slate-200 dark:border-[#1F2D3A] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-[#1B2733] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1116] border border-slate-200/80 dark:border-[#1F2D3A]">
            {(['all', 'watering', 'lighting', 'alert', 'system'] as FilterOption[]).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilter(cat)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === cat
                      ? 'bg-white dark:bg-[#1A2530] text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {translate(lang, `logs.filter.${cat}`)}
                </button>
              )
            )}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={translate(lang, 'logs.searchPlaceholder')}
              className="w-full pl-9 pr-3 py-2 rounded-lg text-xs bg-slate-50 dark:bg-[#0B1116] border border-slate-200 dark:border-[#243444] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-500"
            />
          </div>
        </div>

        {/* High-Density Data Table */}
        {filteredLogs.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {translate(lang, 'logs.emptyTitle')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {translate(lang, 'logs.emptyDesc')}
            </p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setQuery('');
              }}
              className="inline-flex items-center px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:opacity-90 transition-opacity cursor-pointer"
            >
              {translate(lang, 'logs.resetFilters')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-[#1B2733] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 w-40 whitespace-nowrap">
                    {translate(lang, 'logs.colTime')}
                  </th>
                  <th className="py-3 px-4 w-28 whitespace-nowrap">
                    {translate(lang, 'logs.colCategory')}
                  </th>
                  <th className="py-3 px-4 w-28 whitespace-nowrap">
                    {translate(lang, 'logs.colTrigger')}
                  </th>
                  <th className="py-3 px-4">{translate(lang, 'logs.colMessage')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1B2733] text-xs">
                {filteredLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-[#16202A]/60 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString(
                        lang === 'mn' ? 'mn-MN' : 'en-US',
                        {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: false,
                        }
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 font-medium whitespace-nowrap ${CATEGORY_TEXT_CLASS[entry.category]}`}
                    >
                      {translate(lang, `logs.filter.${entry.category}`)}
                    </td>
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {translate(lang, `logs.trigger.${entry.trigger}`)}
                    </td>
                    <td className="py-3 px-4 text-slate-800 dark:text-slate-200 leading-relaxed">
                      {translate(lang, entry.messageKey, entry.params)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
