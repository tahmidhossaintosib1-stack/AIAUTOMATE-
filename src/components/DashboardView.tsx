import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Layers,
  Play,
  Plus,
  PlugZap,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  ExecutionRecord,
  NavSection,
  OAuthProviderInfo,
  SecretStatus,
  WorkflowRecord,
} from '../types/automation.ts';
import { INTEGRATION_MODULES } from '../data/catalog.ts';
import { soundEngine } from '../utils/sound.ts';

interface DashboardViewProps {
  workflows: WorkflowRecord[];
  executions: ExecutionRecord[];
  secrets: SecretStatus[];
  oauthProviders: OAuthProviderInfo[];
  serverGeminiConfigured: boolean;
  isSignedIn: boolean;
  isDemoMode: boolean;
  onNavigate: (section: NavSection) => void;
  onOpenWorkflow: (wf: WorkflowRecord) => void;
  onCreateWorkflow: () => void;
  onRunWorkflow: (wf: WorkflowRecord) => void;
  onSignIn: () => void;
}

export function DashboardView({
  workflows,
  executions,
  secrets,
  oauthProviders,
  serverGeminiConfigured,
  isSignedIn,
  isDemoMode,
  onNavigate,
  onOpenWorkflow,
  onCreateWorkflow,
  onRunWorkflow,
  onSignIn,
}: DashboardViewProps) {
  const totalWorkflows = workflows.length;
  const activeWorkflows = workflows.filter((w) => w.status === 'active').length;
  const successfulRuns = executions.filter((e) => e.status === 'success').length;
  const failedRuns = executions.filter((e) => e.status === 'failed').length;
  const totalTasks = executions.reduce((acc, e) => acc + (e.logs?.length || 0), 0);

  const configuredProviders = new Set<string>(secrets.map((s) => s.provider));
  oauthProviders.forEach((p) => {
    if (p.connected) configuredProviders.add(p.id);
  });
  if (serverGeminiConfigured) configuredProviders.add('ai_gemini');

  const chartBars = executions.slice(0, 12).reverse();
  const maxDuration = Math.max(100, ...chartBars.map((e) => e.durationMs || 0));

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-6">
      {/* Workspace Mode Notice when not signed in */}
      {!isSignedIn && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isDemoMode
                ? 'Demo Mode Active — Exploring Sample Workflows'
                : 'Sign in with Google to Persist Workflows & Credentials'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isDemoMode
                ? 'You are viewing clearly labeled Demo Mode presets. Sign in to save custom workflows, encrypted API keys, schedules, and live execution history.'
                : 'Connect your Google account to sync workflows to Firestore, store encrypted credentials on the server, and run scheduled automations.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.click();
              onSignIn();
            }}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 text-white text-xs font-semibold hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sign In with Google
          </button>
        </div>
      )}

      {/* KPI Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Workflows</div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {totalWorkflows}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {isDemoMode && !isSignedIn ? 'Demo workspace' : 'Persisted pipelines'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Workflows</div>
          <div className="font-display text-2xl font-bold text-cyan-600 dark:text-cyan-400 tabular-nums">
            {activeWorkflows}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Published & automated</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Successful Executions</div>
          <div className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {successfulRuns}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Verified completions</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Failed Executions</div>
          <div className="font-display text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            {failedRuns}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Setup or runtime errors</div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Tasks</div>
          <div className="font-display text-2xl font-bold text-violet-600 dark:text-violet-400 tabular-nums">
            {totalTasks}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Node steps processed</div>
        </div>
      </div>

      {/* Main Content Split: Execution Chart + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Execution Duration & Outcome Chart */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Execution Performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real duration and outcome across recent workflow runs
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.click();
                onNavigate('analytics');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Analytics
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {chartBars.length === 0 ? (
            <div className="h-52 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-center p-6 space-y-3">
              <Activity className="w-6 h-6 text-slate-400" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No execution telemetry recorded yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  Build or import a workflow and click Run Workflow to see real server execution timings and step logs here.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.click();
                  onCreateWorkflow();
                }}
                className="px-3.5 py-2 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 text-xs font-semibold hover:bg-cyan-500/25 transition-colors cursor-pointer"
              >
                Create First Workflow
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-52 flex items-end gap-2.5 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2">
                {chartBars.map((item) => {
                  const pct = Math.max(12, Math.round((item.durationMs / maxDuration) * 100));
                  const ok = item.status === 'success';
                  return (
                    <div
                      key={item.id}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group min-w-0"
                      title={`${item.workflowName} · ${item.status} · ${item.durationMs}ms`}
                    >
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums opacity-0 group-hover:opacity-100 transition-opacity">
                        {item.durationMs}ms
                      </span>
                      <div
                        style={{ height: `${pct}%` }}
                        className={`w-full max-w-[36px] rounded-t-lg transition-all ${
                          ok
                            ? 'bg-gradient-to-t from-cyan-600 to-cyan-400'
                            : 'bg-gradient-to-t from-rose-600 to-rose-400'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Showing {chartBars.length} most recent runs</span>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-cyan-500" />
                    Success
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <XCircle className="w-3.5 h-3.5 text-rose-500" />
                    Failed
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quick Create & Integration Readiness */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Quick Actions
            </h2>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.click();
                  onCreateWorkflow();
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-500/15 via-blue-500/15 to-violet-500/15 border border-cyan-500/30 text-left hover:border-cyan-400/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Plus className="w-4 h-4 text-cyan-500" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Quick Create Workflow
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Open blank visual canvas
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.click();
                  onNavigate('ai');
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Bot className="w-4 h-4 text-violet-500" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      AI Automation Builder
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Generate from plain English
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.click();
                  onNavigate('templates');
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Layers className="w-4 h-4 text-blue-500" />
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Browse Templates
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Import pre-built blueprints
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <PlugZap className="w-4 h-4 text-cyan-500" />
              <span>
                <strong className="tabular-nums">{configuredProviders.size}</strong> of{' '}
                <strong className="tabular-nums">{INTEGRATION_MODULES.length}</strong> integrations ready
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.click();
                onNavigate('integrations');
              }}
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              Configure
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Workflows & Integration Status / Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Workflows */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Workflows
            </h2>
            <button
              type="button"
              onClick={() => {
                soundEngine.click();
                onNavigate('builder');
              }}
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              Open Builder
            </button>
          </div>

          {workflows.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No workflows created yet. Use Quick Create or AI Automation to build your first pipeline.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {workflows.slice(0, 5).map((wf) => (
                <div key={wf.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.click();
                        onOpenWorkflow(wf);
                      }}
                      className="text-sm font-semibold text-slate-900 dark:text-white hover:text-cyan-500 transition-colors truncate block text-left cursor-pointer"
                    >
                      {wf.name}
                    </button>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <span>{wf.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">v{wf.version}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{wf.nodes.length} nodes</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{wf.runCount} runs</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.click();
                        onRunWorkflow(wf);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Run
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.click();
                        onOpenWorkflow(wf);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Integration Status & Recent Activity */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Integration Status & Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => {
                soundEngine.click();
                onNavigate('history');
              }}
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              Execution History
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {['youtube', 'facebook', 'instagram', 'tiktok', 'telegram', 'ai_gemini'].map((id) => {
              const mod = INTEGRATION_MODULES.find((m) => m.id === id);
              const ready = configuredProviders.has(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    soundEngine.click();
                    onNavigate(mod?.category === 'social' ? 'social' : 'integrations');
                  }}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500/40 text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {mod?.name || id}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 flex items-center gap-1 ${
                      ready ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Zap className="w-3 h-3 shrink-0" />
                    <span>{ready ? 'Connected' : 'Setup required'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Recent Activity</div>
            {executions.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                No execution activity recorded yet.
              </div>
            ) : (
              <div className="space-y-2">
                {executions.slice(0, 4).map((ex) => (
                  <div key={ex.id} className="flex items-center justify-between text-xs gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {ex.status === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      )}
                      <span className="text-slate-800 dark:text-slate-200 font-medium truncate">
                        {ex.workflowName}
                      </span>
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {ex.durationMs}ms · {ex.createdAtLabel}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
