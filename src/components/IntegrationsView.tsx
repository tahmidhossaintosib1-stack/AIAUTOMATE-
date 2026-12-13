import { useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Lock, ShieldCheck, Trash2 } from 'lucide-react';
import { INTEGRATION_MODULES } from '../data/catalog.ts';
import { authFetch } from '../lib/firebase.ts';
import type { OAuthProviderInfo, SecretStatus } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface IntegrationsViewProps {
  secrets: SecretStatus[];
  oauthProviders: OAuthProviderInfo[];
  serverGeminiConfigured: boolean;
  isSignedIn: boolean;
  onSaveSecret: (
    provider: string,
    payload: Record<string, string>,
    authMode: 'api_key' | 'oauth2' | 'webhook',
    accountLabel?: string
  ) => Promise<void>;
  onDeleteSecret: (provider: string) => Promise<void>;
  onRefreshSecrets: () => Promise<void>;
  onSignIn: () => void;
}

export function IntegrationsView({
  secrets,
  oauthProviders,
  serverGeminiConfigured,
  isSignedIn,
  onSaveSecret,
  onDeleteSecret,
  onRefreshSecrets,
  onSignIn,
}: IntegrationsViewProps) {
  const [filter, setFilter] = useState<'all' | 'workspace' | 'messaging' | 'ai'>('all');
  const [formValues, setFormValues] = useState<Record<string, Record<string, string>>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const nonSocial = INTEGRATION_MODULES.filter((m) => m.category !== 'social');
  const visible = filter === 'all' ? nonSocial : nonSocial.filter((m) => m.category === filter);

  const handleFieldChange = (moduleId: string, key: string, value: string) => {
    setFormValues((prev) => ({
      ...prev,
      [moduleId]: { ...(prev[moduleId] || {}), [key]: value },
    }));
  };

  const handleSave = async (moduleId: string, authMode: 'api_key' | 'oauth2' | 'webhook', label: string) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    const payload = formValues[moduleId];
    if (!payload || !Object.values(payload).some((v) => v.trim())) {
      setMessage(`Enter credentials for ${label} before saving.`);
      return;
    }
    setSavingId(moduleId);
    setMessage(null);
    soundEngine.click();
    try {
      const targetId = authMode === 'oauth2' ? `oauth_app_${moduleId}` : moduleId;
      await onSaveSecret(targetId, payload, authMode, label);
      setFormValues((prev) => ({ ...prev, [moduleId]: {} }));
      setMessage(`Encrypted credentials saved for ${label}.`);
      soundEngine.success();
    } catch (err) {
      soundEngine.error();
      setMessage(err instanceof Error ? err.message : 'Failed to save credentials.');
    } finally {
      setSavingId(null);
    }
  };

  const handleOAuthPopup = async (providerId: string) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    soundEngine.click();
    setMessage(null);
    try {
      const resp = await authFetch(`/api/oauth/${encodeURIComponent(providerId)}/url`);
      const data = (await resp.json()) as { url?: string; error?: string; callbackUrl?: string };
      if (!resp.ok || !data.url) {
        soundEngine.error();
        setMessage(
          `${data.error || 'OAuth setup required.'} Callback URL: ${
            data.callbackUrl || `${window.location.origin}/auth/callback/${providerId}`
          }`
        );
        return;
      }
      const popup = window.open(data.url, 'flowx_oauth', 'width=620,height=720');
      if (!popup) {
        setMessage('Please allow popups to connect your account.');
        return;
      }
      const timer = window.setInterval(async () => {
        if (!popup.closed) return;
        window.clearInterval(timer);
        await onRefreshSecrets();
      }, 600);
    } catch (err) {
      soundEngine.error();
      setMessage(err instanceof Error ? err.message : 'OAuth launch failed.');
    }
  };

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 w-fit">
          {(['all', 'workspace', 'messaging', 'ai'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                soundEngine.click();
                setFilter(tab);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-white dark:bg-[#1E293B] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab === 'ai' ? 'AI Providers' : tab}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Lock className="w-3.5 h-3.5 text-cyan-500" />
          <span>Credentials are encrypted with AES-256-GCM on the server</span>
        </div>
      </div>

      {message && (
        <div className="p-3.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-xs text-slate-800 dark:text-cyan-200">
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {visible.map((mod) => {
          const secretMeta = secrets.find((s) => s.provider === mod.id);
          const oauthInfo = oauthProviders.find((p) => p.id === mod.oauthProviderId);
          const isServerGemini = mod.id === 'ai_gemini';
          const configured = isServerGemini
            ? serverGeminiConfigured
            : Boolean(secretMeta?.configured || oauthInfo?.connected);

          const vals = formValues[mod.id] || {};

          return (
            <div
              key={mod.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {mod.name}
                    </h3>
                    <div className="text-xs mt-0.5">
                      {configured ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isServerGemini ? 'Server Key Active' : `Connected ${secretMeta?.maskedHint || ''}`}
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">Not configured</span>
                      )}
                    </div>
                  </div>
                  <a
                    href={mod.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-400 hover:text-cyan-500"
                    title="Provider documentation"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {mod.description}
                </p>

                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {mod.capabilities.join(' · ')}
                </div>

                {isServerGemini ? (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D111D] border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-cyan-500 shrink-0" />
                    <span>Managed automatically via server runtime secrets.</span>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    {mod.fields.map((field) => (
                      <div key={field.key} className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {field.label}
                        </label>
                        <input
                          type={field.secret ? 'password' : 'text'}
                          value={vals[field.key] || ''}
                          onChange={(e) => handleFieldChange(mod.id, field.key, e.target.value)}
                          placeholder={field.placeholder}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {!isServerGemini && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingId === mod.id}
                    onClick={() => void handleSave(mod.id, mod.authType === 'oauth2' ? 'oauth2' : mod.authType === 'webhook' ? 'webhook' : 'api_key', mod.name)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {savingId === mod.id ? 'Saving...' : 'Save Credentials'}
                  </button>

                  {mod.oauthProviderId && (
                    <button
                      type="button"
                      onClick={() => void handleOAuthPopup(mod.oauthProviderId!)}
                      className="py-2 px-3 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer whitespace-nowrap"
                    >
                      OAuth
                    </button>
                  )}

                  {configured && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSecret(mod.id)}
                      title="Remove credentials"
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
