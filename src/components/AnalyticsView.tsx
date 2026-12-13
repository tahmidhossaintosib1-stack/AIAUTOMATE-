import { BarChart3 } from 'lucide-react';
import type { ExecutionRecord, WorkflowRecord } from '../types/automation.ts';

interface AnalyticsViewProps {
  workflows: WorkflowRecord[];
  executions: ExecutionRecord[];
}

export function AnalyticsView({ workflows, executions }: AnalyticsViewProps) {
  const totalRuns = executions.length;
  const successRuns = executions.filter((e) => e.status === 'success').length;
  const successRate = totalRuns > 0 ? Math.round((successRuns / totalRuns) * 100) : 0;
  const avgDuration =
    totalRuns > 0 ? Math.round(executions.reduce((sum, e) => sum + e.durationMs, 0) / totalRuns) : 0;
  const totalSteps = executions.reduce((sum, e) => sum + e.logs.length, 0);

  // Node category usage across workflows
  const categoryCounts = new Map<string, number>();
  workflows.forEach((wf) => {
    wf.nodes.forEach((n) => {
      const cat = n.data.category || 'Action';
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
    });
  });
  const sortedCategories = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1]);
  const maxCatCount = Math.max(1, ...sortedCategories.map(([, c]) => c));

  // Runs per workflow
  const wfStats = workflows
    .map((wf) => {
      const wfRuns = executions.filter((e) => e.workflowId === wf.id);
      const ok = wfRuns.filter((e) => e.status === 'success').length;
      return {
        id: wf.id,
        name: wf.name,
        runs: wfRuns.length || wf.runCount,
        success: ok,
        avgMs:
          wfRuns.length > 0
            ? Math.round(wfRuns.reduce((s, r) => s + r.durationMs, 0) / wfRuns.length)
            : 0,
      };
    })
    .sort((a, b) => b.runs - a.runs);

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-6">
      {/* Real Computed KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Success Rate</div>
          <div className="font-display text-2xl font-bold text-emerald-500 tabular-nums">
            {totalRuns > 0 ? `${successRate}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {successRuns} of {totalRuns} runs
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Average Latency</div>
          <div className="font-display text-2xl font-bold text-cyan-500 tabular-nums">
            {totalRuns > 0 ? `${avgDuration}ms` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">End-to-end execution</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Steps Processed</div>
          <div className="font-display text-2xl font-bold text-violet-500 tabular-nums">
            {totalSteps}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Across recorded executions</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Blueprints</div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {workflows.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Saved workflows</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Node Category Distribution */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-500" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Node Architecture Breakdown
            </h3>
          </div>

          {sortedCategories.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No workflow nodes exist yet to analyze.
            </div>
          ) : (
            <div className="space-y-3">
              {sortedCategories.map(([cat, count]) => (
                <div key={cat} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">{cat}</span>
                    <span className="font-mono text-slate-500 tabular-nums">{count} nodes</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.round((count / maxCatCount) * 100)}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-violet-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Workflow Leaderboard Table */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Workflow Execution Summary
          </h3>
          {wfStats.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Create and run workflows to populate performance analytics.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2 font-medium">Workflow</th>
                    <th className="py-2 font-medium text-right">Runs</th>
                    <th className="py-2 font-medium text-right">Succeeded</th>
                    <th className="py-2 font-medium text-right">Avg Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {wfStats.map((w) => (
                    <tr key={w.id}>
                      <td className="py-2.5 font-medium text-slate-900 dark:text-white">{w.name}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {w.runs}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-emerald-500">
                        {w.success}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-slate-500">
                        {w.avgMs > 0 ? `${w.avgMs}ms` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
