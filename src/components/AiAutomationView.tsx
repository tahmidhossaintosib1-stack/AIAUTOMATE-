import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  KeyRound,
  Play,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { NODE_CATALOG } from '../data/catalog.ts';
import { authFetch } from '../lib/firebase.ts';
import type {
  NodeCategory,
  OAuthProviderInfo,
  SecretStatus,
  SerializedEdge,
  SerializedNode,
  WorkflowRecord,
} from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'openrouter';

interface GeneratedDraft {
  name: string;
  description: string;
  understoodIntent: string;
  triggerSummary: string;
  actionsSummary: string[];
  requiredIntegrations: string[];
  missingSetupNotes: string[];
  nodes: Array<{
    id: string;
    nodeType: string;
    label: string;
    category: string;
    subtitle: string;
    position: { x: number; y: number };
    config: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string;
    label?: string;
  }>;
}

interface AiAutomationViewProps {
  secrets: SecretStatus[];
  oauthProviders: OAuthProviderInfo[];
  serverGeminiConfigured: boolean;
  isSignedIn: boolean;
  onSaveProviderKey: (provider: string, apiKey: string) => Promise<void>;
  onImportToBuilder: (wf: WorkflowRecord, openBuilder: boolean) => Promise<void>;
  onSignIn: () => void;
}

const EXAMPLE_PROMPTS = [
  'Every morning generate an AI news summary and send it to my Telegram.',
  'When a new webhook lead arrives, format the payload and notify my Discord channel.',
  'Generate a daily product launch post with AI and publish to Facebook and X.',
  'Fetch public GitHub status via HTTP request, check if healthy, and log to Notion.',
];

export function AiAutomationView({
  secrets,
  oauthProviders,
  serverGeminiConfigured,
  isSignedIn,
  onSaveProviderKey,
  onImportToBuilder,
  onSignIn,
}: AiAutomationViewProps) {
  const [prompt, setPrompt] = useState(EXAMPLE_PROMPTS[0]);
  const [provider, setProvider] = useState<AiProvider>('gemini');
  const [generating, setGenerating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<GeneratedDraft | null>(null);
  const [providerUsed, setProviderUsed] = useState<string>('');
  const [testOutput, setTestOutput] = useState<string | null>(null);
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [externalKey, setExternalKey] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const configuredIds = new Set(secrets.map((s) => s.provider));
  oauthProviders.forEach((p) => {
    if (p.connected) configuredIds.add(p.id);
  });
  if (serverGeminiConfigured) configuredIds.add('ai_gemini');

  const externalConfigured = provider !== 'gemini' && configuredIds.has(`ai_${provider}`);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;
    setGenerating(true);
    setError(null);
    setTestOutput(null);
    soundEngine.click();
    try {
      const resp = await authFetch('/api/ai/generate-workflow', {
        method: 'POST',
        body: JSON.stringify({ prompt, provider }),
      });
      const data = (await resp.json()) as { draft?: GeneratedDraft; providerUsed?: string; error?: string };
      if (!resp.ok || !data.draft) {
        throw new Error(data.error || 'Failed to generate workflow.');
      }
      setDraft(data.draft);
      setProviderUsed(data.providerUsed || provider);
      soundEngine.success();
    } catch (err) {
      soundEngine.error();
      setError(err instanceof Error ? err.message : 'AI generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const buildWorkflowRecord = (d: GeneratedDraft): WorkflowRecord => {
    const serializedNodes: SerializedNode[] = d.nodes.map((n, idx) => {
      const catalogMatch = NODE_CATALOG.find((c) => c.nodeType === n.nodeType);
      return {
        id: n.id || `node_${idx + 1}`,
        type: 'flowxNode',
        position: n.position || { x: 280, y: 50 + idx * 150 },
        data: {
          nodeType: n.nodeType,
          label: n.label,
          category: (catalogMatch?.category || (n.category as NodeCategory) || 'Action'),
          subtitle: n.subtitle || '',
          enabled: true,
          config: n.config || catalogMatch?.defaultConfig || {},
          lastStatus: 'idle',
        },
      };
    });

    const serializedEdges: SerializedEdge[] = d.edges.map((e, idx) => ({
      id: e.id || `edge_${idx + 1}`,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      ...(e.label ? { label: e.label } : {}),
      animated: true,
    }));

    return {
      id: `wf_${Date.now().toString(36)}`,
      ownerId: '',
      name: d.name,
      description: d.description,
      status: 'draft',
      version: 1,
      nodes: serializedNodes,
      edges: serializedEdges,
      variables: {},
      runCount: 0,
      lastRunStatus: 'none',
    };
  };

  const handleTestGenerated = async () => {
    if (!draft) return;
    setTesting(true);
    setTestOutput(null);
    soundEngine.click();
    try {
      const resp = await authFetch('/api/workflows/execute', {
        method: 'POST',
        body: JSON.stringify({
          nodes: draft.nodes.map((n) => ({
            id: n.id,
            nodeType: n.nodeType,
            label: n.label,
            enabled: true,
            config: n.config,
          })),
          edges: draft.edges,
        }),
      });
      const data = (await resp.json()) as {
        status: string;
        durationMs?: number;
        errorMessage?: string;
        logs?: Array<{ label: string; status: string; durationMs: number; error?: string }>;
      };
      if (data.status === 'success') {
        soundEngine.success();
        setTestOutput(`Passed all ${data.logs?.length ?? 0} nodes in ${data.durationMs ?? 0}ms.`);
      } else {
        soundEngine.error();
        setTestOutput(data.errorMessage || 'Workflow test halted due to missing credentials or step error.');
      }
    } catch (err) {
      soundEngine.error();
      setTestOutput(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTesting(false);
    }
  };

  const handleSaveExternalKey = async () => {
    if (!externalKey.trim() || provider === 'gemini') return;
    setSavingKey(true);
    soundEngine.click();
    try {
      await onSaveProviderKey(`ai_${provider}`, externalKey.trim());
      setExternalKey('');
      setShowKeyForm(false);
      soundEngine.success();
    } catch (err) {
      soundEngine.error();
      setError(err instanceof Error ? err.message : 'Could not save API key.');
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-6">
      {/* Prompt & Provider Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-violet-500" />
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                AI Workflow Architect
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Describe what you want to automate in plain English. FLOWX identifies the trigger, selects compatible integrations, and builds a ready-to-run workflow.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              aria-label="Select AI Provider"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value as AiProvider);
                setShowKeyForm(false);
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs font-semibold text-slate-800 dark:text-slate-100"
            >
              <option value="gemini">Google Gemini (Server Managed)</option>
              <option value="openai">OpenAI (GPT-4o mini)</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="groq">Groq (Llama 3.3 70B)</option>
              <option value="openrouter">OpenRouter</option>
            </select>

            {provider !== 'gemini' && (
              <button
                type="button"
                onClick={() => setShowKeyForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {externalConfigured ? 'Key Stored' : 'Add Key'}
              </button>
            )}
          </div>
        </div>

        {/* External LLM Key Drawer (never shown for Gemini) */}
        {showKeyForm && provider !== 'gemini' && (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D111D] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Store {provider.toUpperCase()} API Key (AES-256 Encrypted Server Vault)
              </span>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="text-xs font-semibold text-cyan-500 hover:underline cursor-pointer"
                >
                  Sign in required to save keys
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={externalKey}
                onChange={(e) => setExternalKey(e.target.value)}
                placeholder={`Paste your ${provider.toUpperCase()} API key`}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={!isSignedIn || savingKey || !externalKey.trim()}
                onClick={() => void handleSaveExternalKey()}
                className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {savingKey ? 'Encrypting...' : 'Save Securely'}
              </button>
            </div>
          </div>
        )}

        <textarea
          rows={3}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Example: Every morning generate an AI news summary and send it to my Telegram."
          className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090C15] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {EXAMPLE_PROMPTS.map((ex, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  soundEngine.click();
                  setPrompt(ex);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:border-cyan-500/40 transition-colors cursor-pointer text-left"
              >
                {ex.slice(0, 48)}...
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={generating || !prompt.trim()}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Designing Workflow...' : 'Generate Workflow'}
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Generated Blueprint Preview */}
      {draft && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-cyan-600 dark:text-cyan-400 font-medium">
                  Generated via {providerUsed}
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {draft.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {draft.understoodIntent}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTestGenerated()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  {testing ? 'Testing...' : 'Test Run'}
                </button>
                <button
                  type="button"
                  onClick={() => void onImportToBuilder(buildWorkflowRecord(draft), true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
                >
                  <Workflow className="w-3.5 h-3.5" />
                  Save & Open in Builder
                </button>
              </div>
            </div>

            {testOutput && (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D111D] text-xs font-mono text-slate-700 dark:text-slate-200">
                {testOutput}
              </div>
            )}

            {/* Node Sequence Preview */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Workflow Structure Preview ({draft.nodes.length} nodes)
              </div>
              <div className="space-y-2.5">
                {draft.nodes.map((node, index) => (
                  <div
                    key={node.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141B2D]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-mono text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {node.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {node.category} · {node.nodeType}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Requirements & Missing Permissions Column */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Trigger Identified</div>
              <p className="text-sm font-medium text-slate-900 dark:text-white">{draft.triggerSummary}</p>
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Required Integrations
              </div>
              <div className="space-y-2">
                {draft.requiredIntegrations.map((reqName) => {
                  const lower = reqName.toLowerCase();
                  const ready =
                    (lower.includes('gemini') && serverGeminiConfigured) ||
                    lower.includes('http') ||
                    lower.includes('schedule') ||
                    Array.from(configuredIds).some((id) => lower.includes(id.replace('_', ' ')));

                  return (
                    <div
                      key={reqName}
                      className="flex items-center justify-between text-xs p-2.5 rounded-lg border border-slate-200 dark:border-slate-800"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">{reqName}</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          ready ? 'text-emerald-500' : 'text-amber-500'
                        }`}
                      >
                        {ready ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                        {ready ? 'Ready' : 'Setup Needed'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {draft.missingSetupNotes?.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Permissions & Credentials Checklist
                </div>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                  {draft.missingSetupNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
