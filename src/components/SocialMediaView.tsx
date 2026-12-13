import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { INTEGRATION_MODULES } from '../data/catalog.ts';
import { authFetch } from '../lib/firebase.ts';
import type { OAuthProviderInfo, SecretStatus } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface SocialMediaViewProps {
  secrets: SecretStatus[];
  oauthProviders: OAuthProviderInfo[];
  isSignedIn: boolean;
  onRefreshSecrets: () => Promise<void>;
  onSaveSecret: (provider: string, payload: Record<string, string>, authMode: 'api_key' | 'oauth2' | 'webhook', accountLabel?: string) => Promise<void>;
  onDeleteSecret: (provider: string) => Promise<void>;
  onSignIn: () => void;
}

export function SocialMediaView({
  secrets,
  oauthProviders,
  isSignedIn,
  onRefreshSecrets,
  onSaveSecret,
  onDeleteSecret,
  onSignIn,
}: SocialMediaViewProps) {
  const socialModules = INTEGRATION_MODULES.filter((m) => m.category === 'social');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('youtube');
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [setupGuide, setSetupGuide] = useState<{
    provider: string;
    callbackUrl: string;
    clientIdEnv: string;
    clientSecretEnv: string;
    docsUrl: string;
  } | null>(null);

  // Per-platform optional OAuth App override inputs
  const [appCreds, setAppCreds] = useState<Record<string, { clientId: string; clientSecret: string }>>({});
  const [postCaption, setPostCaption] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [assetUrl, setAssetUrl] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [publishResult, setPublishResult] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const onMsg = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnectingId(null);
        setErrorBanner(null);
        soundEngine.success();
        void onRefreshSecrets();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingId(null);
        soundEngine.error();
        setErrorBanner(String(event.data.error || 'OAuth authorization failed.'));
      }
    };
    window.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('message', onMsg);
      stopPolling();
    };
  }, [onRefreshSecrets]);

  const startOAuthConnect = async (providerId: string) => {
    if (!isSignedIn) {
      onSignIn();
      return;
    }
    setErrorBanner(null);
    setSetupGuide(null);
    setConnectingId(providerId);
    soundEngine.click();

    try {
      const resp = await authFetch(`/api/oauth/${encodeURIComponent(providerId)}/url`);
      const data = (await resp.json()) as {
        url?: string;
        setupRequired?: boolean;
        error?: string;
        callbackUrl?: string;
        clientIdEnv?: string;
        clientSecretEnv?: string;
        docsUrl?: string;
      };

      if (!resp.ok || !data.url) {
        setConnectingId(null);
        if (data.setupRequired && data.callbackUrl) {
          setSetupGuide({
            provider: providerId,
            callbackUrl: data.callbackUrl,
            clientIdEnv: data.clientIdEnv || '',
            clientSecretEnv: data.clientSecretEnv || '',
            docsUrl: data.docsUrl || '',
          });
        }
        setErrorBanner(data.error || 'OAuth configuration is required before connecting.');
        soundEngine.error();
        return;
      }

      const popup = window.open(data.url, 'flowx_oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnectingId(null);
        setErrorBanner('Popup blocked by browser. Allow popups for this domain to complete OAuth.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingId(null);
        await onRefreshSecrets();
      }, 600);
    } catch (err) {
      setConnectingId(null);
      soundEngine.error();
      setErrorBanner(err instanceof Error ? err.message : 'OAuth connection error.');
    }
  };

  const handleSaveOAuthAppCreds = async (providerId: string) => {
    const creds = appCreds[providerId];
    if (!creds?.clientId?.trim() || !creds?.clientSecret?.trim()) return;
    soundEngine.click();
    try {
      await onSaveSecret(
        `oauth_app_${providerId}`,
        { clientId: creds.clientId.trim(), clientSecret: creds.clientSecret.trim() },
        'oauth2',
        `${providerId.toUpperCase()} OAuth App`
      );
      setSetupGuide(null);
      setErrorBanner(null);
      soundEngine.success();
    } catch (err) {
      soundEngine.error();
      setErrorBanner(err instanceof Error ? err.message : 'Could not store OAuth App credentials.');
    }
  };

  const handlePublishPost = async () => {
    setPublishing(true);
    setPublishResult(null);
    soundEngine.click();
    const nodeTypeMap: Record<string, string> = {
      youtube: 'youtube_publish',
      facebook: 'facebook_post',
      instagram: 'instagram_post',
      tiktok: 'tiktok_publish',
      x: 'x_post',
      linkedin: 'linkedin_post',
    };
    try {
      const resp = await authFetch('/api/workflows/test-node', {
        method: 'POST',
        body: JSON.stringify({
          node: {
            id: 'social_publish',
            nodeType: nodeTypeMap[selectedPlatform] || 'x_post',
            label: `Publish to ${selectedPlatform}`,
            enabled: true,
            config: {
              title: videoTitle,
              caption: postCaption,
              videoUrl: assetUrl,
              mediaUrl: assetUrl,
              pageId: 'me',
            },
          },
        }),
      });
      const data = (await resp.json()) as { status: string; output?: unknown; error?: string };
      if (!resp.ok || data.status === 'failed') {
        soundEngine.error();
        setPublishResult(`Not published: ${data.error || 'Integration setup incomplete.'}`);
      } else {
        soundEngine.success();
        setPublishResult(`Published successfully: ${JSON.stringify(data.output)}`);
      }
    } catch (err) {
      soundEngine.error();
      setPublishResult(err instanceof Error ? err.message : 'Publish failed.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="p-6 max-w-[1400px] mx-auto space-y-6">
      {errorBanner && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">{errorBanner}</p>
            {setupGuide && (
              <div className="space-y-1 text-slate-700 dark:text-slate-300">
                <p>
                  Register this exact Redirect URI in your {setupGuide.provider.toUpperCase()} developer app:
                </p>
                <code className="block px-2.5 py-1.5 rounded bg-slate-900 text-cyan-300 font-mono text-[11px] select-all">
                  {setupGuide.callbackUrl}
                </code>
                <p>
                  Then add <code className="font-mono">{setupGuide.clientIdEnv}</code> &amp;{' '}
                  <code className="font-mono">{setupGuide.clientSecretEnv}</code> in Settings &gt; Secrets, or enter your OAuth App credentials directly on the card below.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Social Media Integration Grid (YouTube, Facebook, Instagram, TikTok, X, LinkedIn) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {socialModules.map((mod) => {
          const oauthInfo = oauthProviders.find((p) => p.id === mod.id);
          const secretMeta = secrets.find((s) => s.provider === mod.id);
          const connected = Boolean(oauthInfo?.connected || secretMeta?.configured);
          const appCred = appCreds[mod.id] || { clientId: '', clientSecret: '' };
          const callbackUrl = oauthInfo?.callbackUrl || `${window.location.origin}/auth/callback/${mod.id}`;

          return (
            <div
              key={mod.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {mod.name}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                      {connected ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Connected {secretMeta?.maskedHint || ''}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Disconnected · OAuth 2.0 Required
                        </span>
                      )}
                    </div>
                  </div>
                  <a
                    href={mod.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-slate-400 hover:text-cyan-500 transition-colors"
                    title="Developer documentation"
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

                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0D111D] border border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-[10px] font-medium text-slate-500">OAuth Callback URI</div>
                  <div className="font-mono text-[11px] text-slate-700 dark:text-cyan-300 truncate select-all">
                    {callbackUrl}
                  </div>
                </div>

                {/* Optional OAuth App Credentials Form */}
                {!connected && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={appCred.clientId}
                      onChange={(e) =>
                        setAppCreds((prev) => ({
                          ...prev,
                          [mod.id]: { ...appCred, clientId: e.target.value },
                        }))
                      }
                      placeholder={mod.fields[0]?.label || 'Client ID'}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                    />
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={appCred.clientSecret}
                        onChange={(e) =>
                          setAppCreds((prev) => ({
                            ...prev,
                            [mod.id]: { ...appCred, clientSecret: e.target.value },
                          }))
                        }
                        placeholder={mod.fields[1]?.label || 'Client Secret'}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={!isSignedIn || !appCred.clientId || !appCred.clientSecret}
                        onClick={() => void handleSaveOAuthAppCreds(mod.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                      >
                        Save App
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                {connected ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedPlatform(mod.id)}
                      className="flex-1 py-2 px-3 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 text-xs font-semibold hover:bg-cyan-500/25 cursor-pointer"
                    >
                      Compose Post
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSecret(mod.id)}
                      title="Disconnect account"
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={connectingId === mod.id}
                    onClick={() => void startOAuthConnect(mod.id)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {connectingId === mod.id ? 'Authorizing...' : `Connect ${mod.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Social Content Publisher */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Direct Social Publisher
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Publishes strictly through authenticated OAuth tokens stored in your server vault. Unconnected accounts report setup status accurately.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-cyan-500" />
            <span>Zero simulated posts</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Platform</label>
            <select
              value={selectedPlatform}
              onChange={(e) => setSelectedPlatform(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs font-semibold text-slate-900 dark:text-white"
            >
              {socialModules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Title (YouTube / LinkedIn)
            </label>
            <input
              type="text"
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder="Release announcement title"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Media / Video URL (YouTube / TikTok / Instagram)
            </label>
            <input
              type="url"
              value={assetUrl}
              onChange={(e) => setAssetUrl(e.target.value)}
              placeholder="https://cdn.example.com/clip.mp4"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Post Caption / Body</label>
          <textarea
            rows={3}
            value={postCaption}
            onChange={(e) => setPostCaption(e.target.value)}
            placeholder="Write your social post copy..."
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="text-xs font-mono text-slate-600 dark:text-slate-300 truncate">
            {publishResult || ''}
          </div>
          <button
            type="button"
            disabled={publishing}
            onClick={() => void handlePublishPost()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            {publishing ? 'Publishing...' : 'Publish Now'}
          </button>
        </div>
      </div>
    </div>
  );
}
