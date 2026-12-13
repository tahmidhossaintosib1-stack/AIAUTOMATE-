import { useState } from 'react';
import { Copy, Play, Plus, ShieldCheck, Trash2, Webhook } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { WebhookRecordItem, WorkflowRecord } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface WebhooksViewProps {
  webhooks: WebhookRecordItem[];
  workflows: WorkflowRecord[];
  isSignedIn: boolean;
  onCreateWebhook: (item: WebhookRecordItem, secretHmac: string) => Promise<void>;
  onToggleWebhook: (item: WebhookRecordItem) => Promise<void>;
  onDeleteWebhook: (id: string) => Promise<void>;
  onSignIn: () => void;
}

export function WebhooksView({
  webhooks,
  workflows,
  isSignedIn,
  onCreateWebhook,
  onToggleWebhook,
  onDeleteWebhook,
  onSignIn,
}: WebhooksViewProps) {
  const [name, setName] = useState('Incoming Order Event');
  const [workflowId, setWorkflowId] = useState(workflows[0]?.id || '');
  const [secretHmac, setSecretHmac] = useState('');
  const [creating, setCreating] = useState(false);
  const [testOutput, setTestOutput] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    const wf = workflows.find((w) => w.id === (workflowId || workflows[0]?.id));
    if (!wf) return;
    setCreating(true);
    soundEngine.click();
    try {
      await onCreateWebhook(
        {
          id: `wh_${Date.now().toString(36)}`,
          ownerId: '',
          name: name.trim() || 'Webhook Endpoint',
          workflowId: wf.id,
          workflowName: wf.name,
          active: true,
          hitCount: 0,
          hasSecret: Boolean(secretHmac.trim()),
        },
        secretHmac.trim()
      );
      setSecretHmac('');
      soundEngine.success();
    } catch {
      soundEngine.error();
    } finally {
      setCreating(false);
    }
  };

  const handleTestTrigger = async (wh: WebhookRecordItem) => {
    soundEngine.click();
    setTestOutput(null);
    try {
      const resp = await authFetch(`/api/webhooks/trigger/${encodeURIComponent(wh.id)}`, {
        method: 'POST',
        body: JSON.stringify({ event: 'manual_test', source: 'flowx_console', timestamp: new Date().toISOString() }),
      });
      const data = await resp.json();
      setTestOutput(JSON.stringify(data, null, 2));
      if (resp.ok) soundEngine.success();
      else soundEngine.error();
    } catch (err) {
      soundEngine.error();
      setTestOutput(err instanceof Error ? err.message : 'Test trigger failed');
    }
  };

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Webhook className="w-5 h-5 text-cyan-500" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Register Webhook Endpoint
            </h2>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-cyan-500" />
            <span>HMAC-SHA256 signature verification supported</span>
          </div>
        </div>

        {workflows.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Save a workflow first to bind an incoming webhook trigger to it.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Webhook Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Target Workflow</label>
              <select
                value={workflowId || workflows[0]?.id || ''}
                onChange={(e) => setWorkflowId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
              >
                {workflows.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                HMAC Secret (optional)
              </label>
              <input
                type="password"
                value={secretHmac}
                onChange={(e) => setSecretHmac(e.target.value)}
                placeholder="Verify X-FlowX-Signature"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreate()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {creating ? 'Creating...' : 'Create Endpoint'}
            </button>
          </div>
        )}
      </div>

      {testOutput && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span className="font-semibold">Webhook Trigger Response</span>
            <button type="button" onClick={() => setTestOutput(null)} className="text-cyan-400 cursor-pointer">
              Close
            </button>
          </div>
          <pre className="font-mono text-[11px] text-slate-100 overflow-x-auto max-h-56">{testOutput}</pre>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] divide-y divide-slate-200 dark:divide-slate-800">
        {webhooks.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No webhook endpoints registered yet.
          </div>
        ) : (
          webhooks.map((wh) => {
            const endpointUrl = `${window.location.origin}/api/webhooks/trigger/${wh.id}`;
            return (
              <div key={wh.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{wh.name}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      · {wh.workflowName} · {wh.hasSecret ? 'HMAC Signed' : 'Unsigned'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-xs text-cyan-600 dark:text-cyan-300 truncate">
                      POST {endpointUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.click();
                        void navigator.clipboard.writeText(endpointUrl);
                      }}
                      className="p-1 text-slate-400 hover:text-cyan-500 cursor-pointer"
                      title="Copy URL"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!wh.hasSecret && (
                    <button
                      type="button"
                      onClick={() => void handleTestTrigger(wh)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      Test POST
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.click();
                      void onToggleWebhook(wh);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      wh.active
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {wh.active ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.click();
                      void onDeleteWebhook(wh.id);
                    }}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
