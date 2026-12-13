import { useState } from 'react';
import { Globe2, Play, Plus, Save, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ApiKeyValuePair, ApiRequestRecordItem, SecretStatus } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface ApiManagerViewProps {
  savedRequests: ApiRequestRecordItem[];
  secrets: SecretStatus[];
  onSaveRequest: (item: ApiRequestRecordItem) => Promise<void>;
  onDeleteRequest: (id: string) => Promise<void>;
}

interface ProxyResponse {
  ok?: boolean;
  status?: number;
  statusText?: string;
  durationMs?: number;
  sizeBytes?: number;
  headers?: Record<string, string>;
  body?: unknown;
  error?: string;
}

export function ApiManagerView({
  savedRequests,
  secrets,
  onSaveRequest,
  onDeleteRequest,
}: ApiManagerViewProps) {
  const [activeId, setActiveId] = useState<string>(`api_${Date.now().toString(36)}`);
  const [name, setName] = useState('Public Zen Endpoint');
  const [method, setMethod] = useState<ApiRequestRecordItem['method']>('GET');
  const [url, setUrl] = useState('https://api.github.com/zen');
  const [headers, setHeaders] = useState<ApiKeyValuePair[]>([{ key: 'Accept', value: 'application/json', enabled: true }]);
  const [params, setParams] = useState<ApiKeyValuePair[]>([]);
  const [body, setBody] = useState('{\n  "example": true\n}');
  const [authType, setAuthType] = useState<ApiRequestRecordItem['authType']>('none');
  const [authValue, setAuthValue] = useState('');
  const [apiKeyHeader, setApiKeyHeader] = useState('X-API-Key');
  const [vaultProvider, setVaultProvider] = useState('');
  const [tab, setTab] = useState<'params' | 'headers' | 'body' | 'auth'>('params');

  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [response, setResponse] = useState<ProxyResponse | null>(null);
  const [history, setHistory] = useState<Array<{ method: string; url: string; status: number; ms: number; at: string }>>([]);

  const loadPreset = (item: ApiRequestRecordItem) => {
    soundEngine.click();
    setActiveId(item.id);
    setName(item.name);
    setMethod(item.method);
    setUrl(item.url);
    setHeaders(item.headers.length ? item.headers : [{ key: 'Accept', value: 'application/json', enabled: true }]);
    setParams(item.params || []);
    setBody(item.body || '');
    setAuthType(item.authType || 'none');
    setAuthValue('');
    setResponse(null);
  };

  const handleSend = async () => {
    if (!url.trim()) return;
    setSending(true);
    setResponse(null);
    soundEngine.click();

    const headerMap: Record<string, string> = {};
    headers.filter((h) => h.enabled && h.key.trim()).forEach((h) => {
      headerMap[h.key.trim()] = h.value;
    });
    const paramMap: Record<string, string> = {};
    params.filter((p) => p.enabled && p.key.trim()).forEach((p) => {
      paramMap[p.key.trim()] = p.value;
    });

    try {
      const resp = await authFetch('/api/proxy/request', {
        method: 'POST',
        body: JSON.stringify({
          method,
          url: url.trim(),
          headers: headerMap,
          queryParams: paramMap,
          requestBody: body,
          authType,
          authValue: authValue || undefined,
          apiKeyHeader,
          vaultProvider: vaultProvider || undefined,
        }),
      });
      const data = (await resp.json()) as ProxyResponse;
      setResponse(data);
      if (resp.ok && data.ok) {
        soundEngine.success();
      } else {
        soundEngine.error();
      }
      setHistory((prev) => [
        {
          method,
          url: url.trim(),
          status: data.status ?? resp.status,
          ms: data.durationMs ?? 0,
          at: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 14),
      ]);
    } catch (err) {
      soundEngine.error();
      setResponse({ error: err instanceof Error ? err.message : 'Request failed' });
    } finally {
      setSending(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    soundEngine.click();
    try {
      await onSaveRequest({
        id: activeId,
        ownerId: '',
        name: name.trim() || 'Untitled Endpoint',
        method,
        url: url.trim(),
        headers,
        params,
        body,
        authType,
        lastStatus: response?.status,
        lastDurationMs: response?.durationMs,
      });
      soundEngine.success();
    } catch {
      soundEngine.error();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Left Sidebar: Saved Endpoints & Request History */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4 h-fit">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Saved Endpoints
          </h3>
          <button
            type="button"
            onClick={() => {
              soundEngine.click();
              setActiveId(`api_${Date.now().toString(36)}`);
              setName('New API Request');
              setMethod('GET');
              setUrl('https://');
              setResponse(null);
            }}
            className="p-1.5 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/25 cursor-pointer"
            title="New endpoint"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1.5">
          {savedRequests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
              No saved endpoints yet.
            </p>
          ) : (
            savedRequests.map((item) => (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                  activeId === item.id
                    ? 'border-cyan-500/50 bg-cyan-500/10'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => loadPreset(item)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="font-semibold text-slate-900 dark:text-white truncate">{item.name}</div>
                  <div className="font-mono text-[11px] text-slate-500 truncate">
                    {item.method} · {item.url}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteRequest(item.id)}
                  className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {history.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Session History</div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {history.map((h, i) => (
                <div key={i} className="text-[11px] flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                  <span className="font-mono truncate">
                    {h.method} {h.status}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums shrink-0">{h.ms}ms</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Request & Response Builder */}
      <div className="lg:col-span-3 space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <Globe2 className="w-4 h-4 text-cyan-500 shrink-0" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Endpoint name"
                className="font-display text-base font-semibold bg-transparent text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-cyan-500 flex-1"
              />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Endpoint'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as ApiRequestRecordItem['method'])}
              className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] font-mono text-xs font-bold text-cyan-600 dark:text-cyan-400"
            >
              {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.example.com/v1/resource"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090C15] font-mono text-xs text-slate-900 dark:text-white"
            />
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSend()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {sending ? 'Sending...' : 'Send Request'}
            </button>
          </div>

          {/* Request Sub-tabs */}
          <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
            {(['params', 'headers', 'body', 'auth'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  tab === t
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {(tab === 'params' || tab === 'headers') && (
            <div className="space-y-2">
              {(tab === 'params' ? params : headers).map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => {
                      const setter = tab === 'params' ? setParams : setHeaders;
                      setter((prev) => prev.map((r, i) => (i === idx ? { ...r, enabled: e.target.checked } : r)));
                    }}
                  />
                  <input
                    type="text"
                    value={row.key}
                    onChange={(e) => {
                      const setter = tab === 'params' ? setParams : setHeaders;
                      setter((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)));
                    }}
                    placeholder="Key"
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] font-mono text-xs text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={row.value}
                    onChange={(e) => {
                      const setter = tab === 'params' ? setParams : setHeaders;
                      setter((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)));
                    }}
                    placeholder="Value"
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] font-mono text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const setter = tab === 'params' ? setParams : setHeaders;
                      setter((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    className="p-1.5 text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  const setter = tab === 'params' ? setParams : setHeaders;
                  setter((prev) => [...prev, { key: '', value: '', enabled: true }]);
                }}
                className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                + Add {tab === 'params' ? 'Query Parameter' : 'Header'}
              </button>
            </div>
          )}

          {tab === 'body' && (
            <textarea
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 font-mono text-xs"
            />
          )}

          {tab === 'auth' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Authentication Mode
                </label>
                <select
                  value={authType}
                  onChange={(e) => setAuthType(e.target.value as ApiRequestRecordItem['authType'])}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                >
                  <option value="none">No Auth</option>
                  <option value="bearer">Bearer Token (sent server-side only)</option>
                  <option value="api_key">Custom API Key Header</option>
                  <option value="basic">Basic Auth (user:pass)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Or Inject Stored Vault Integration
                </label>
                <select
                  value={vaultProvider}
                  onChange={(e) => setVaultProvider(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                >
                  <option value="">None (use field below)</option>
                  {secrets.map((s) => (
                    <option key={s.provider} value={s.provider}>
                      {s.provider} ({s.maskedHint})
                    </option>
                  ))}
                </select>
              </div>

              {authType === 'api_key' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Header Name</label>
                  <input
                    type="text"
                    value={apiKeyHeader}
                    onChange={(e) => setApiKeyHeader(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}

              {authType !== 'none' && !vaultProvider && (
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Token / Credential Value (never stored in browser bundle)
                  </label>
                  <input
                    type="password"
                    value={authValue}
                    onChange={(e) => setAuthValue(e.target.value)}
                    placeholder="Enter token for this test request"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Response Viewer */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Response Viewer
            </h3>
            {response && !response.error && (
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span className={response.ok ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold'}>
                  HTTP {response.status} {response.statusText}
                </span>
                <span className="text-slate-500">{response.durationMs}ms</span>
                <span className="text-slate-500">{response.sizeBytes} B</span>
              </div>
            )}
          </div>

          {!response ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Send a request above to inspect live HTTP status, latency, and response body.
            </div>
          ) : response.error ? (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 font-mono">
              {response.error}
            </div>
          ) : (
            <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto max-h-96">
              {typeof response.body === 'string'
                ? response.body
                : JSON.stringify(response.body, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
