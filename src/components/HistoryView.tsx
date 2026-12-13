import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Search, XCircle } from 'lucide-react';
import type { ExecutionRecord } from '../types/automation.ts';

interface HistoryViewProps {
  executions: ExecutionRecord[];
}

export function HistoryView({ executions }: HistoryViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'failed'>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(executions[0]?.id ?? null);

  const filtered = executions.filter((ex) => {
    if (statusFilter !== 'all' && ex.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        ex.workflowName.toLowerCase().includes(q) ||
        ex.triggerType.toLowerCase().includes(q) ||
        (ex.errorMessage || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 w-fit">
          {(['all', 'success', 'failed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                statusFilter === tab
                  ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by workflow or error..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-200 dark:divide-slate-800">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching workflow execution logs found.
          </div>
        ) : (
          filtered.map((ex) => {
            const expanded = expandedId === ex.id;
            return (
              <div key={ex.id} className="p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : ex.id)}
                  className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {expanded ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    {ex.status === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {ex.workflowName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {ex.triggerType} · {ex.logs.length} steps · {ex.createdAtLabel}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 text-xs">
                    <span
                      className={`font-semibold ${
                        ex.status === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                      }`}
                    >
                      {ex.status === 'success' ? 'Success' : 'Failed'}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {ex.durationMs}ms
                    </span>
                  </div>
                </button>

                {expanded && (
                  <div className="pl-7 space-y-2 pt-2">
                    {ex.errorMessage && (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500">
                        {ex.errorMessage}
                      </div>
                    )}
                    {ex.logs.map((step, idx) => (
                      <div
                        key={`${ex.id}_${step.nodeId}_${idx}`}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D111D] text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {idx + 1}. {step.label}{' '}
                            <span className="font-normal text-slate-500">({step.nodeType})</span>
                          </span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {step.status} · {step.durationMs}ms · {step.attempts} attempt(s)
                          </span>
                        </div>
                        {step.error && <div className="text-rose-500">{step.error}</div>}
                        {step.output !== undefined && (
                          <pre className="font-mono text-[11px] text-slate-600 dark:text-slate-300 overflow-x-auto max-h-36">
                            {typeof step.output === 'string' ? step.output : JSON.stringify(step.output, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
