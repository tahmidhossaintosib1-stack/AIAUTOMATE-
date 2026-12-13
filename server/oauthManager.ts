import crypto from 'node:crypto';
import { getUserSecret, saveUserSecret } from './cryptoVault.ts';

export interface OAuthProviderSpec {
  id: string;
  label: string;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  usePkce?: boolean;
  basicAuthToken?: boolean;
  extraAuthParams?: Record<string, string>;
  clientIdParamName?: string;
  docsUrl: string;
}

export const OAUTH_PROVIDERS: Record<string, OAuthProviderSpec> = {
  youtube: {
    id: 'youtube',
    label: 'YouTube',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
    clientIdEnv: 'YOUTUBE_CLIENT_ID',
    clientSecretEnv: 'YOUTUBE_CLIENT_SECRET',
    extraAuthParams: { access_type: 'offline', prompt: 'consent' },
    docsUrl: 'https://console.cloud.google.com/apis/credentials',
  },
  facebook: {
    id: 'facebook',
    label: 'Facebook',
    authorizeUrl: 'https://www.facebook.com/v20.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v20.0/oauth/access_token',
    scope: 'pages_manage_posts,pages_read_engagement',
    clientIdEnv: 'FACEBOOK_CLIENT_ID',
    clientSecretEnv: 'FACEBOOK_CLIENT_SECRET',
    docsUrl: 'https://developers.facebook.com/apps/',
  },
  instagram: {
    id: 'instagram',
    label: 'Instagram',
    authorizeUrl: 'https://api.instagram.com/oauth/authorize',
    tokenUrl: 'https://api.instagram.com/oauth/access_token',
    scope: 'instagram_basic,instagram_content_publish',
    clientIdEnv: 'INSTAGRAM_CLIENT_ID',
    clientSecretEnv: 'INSTAGRAM_CLIENT_SECRET',
    docsUrl: 'https://developers.facebook.com/docs/instagram-api/',
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok',
    authorizeUrl: 'https://www.tiktok.com/v2/auth/authorize/',
    tokenUrl: 'https://open.tiktokapis.com/v2/oauth/token/',
    scope: 'user.info.basic,video.publish',
    clientIdEnv: 'TIKTOK_CLIENT_KEY',
    clientSecretEnv: 'TIKTOK_CLIENT_SECRET',
    clientIdParamName: 'client_key',
    usePkce: true,
    docsUrl: 'https://developers.tiktok.com/',
  },
  x: {
    id: 'x',
    label: 'X (Twitter)',
    authorizeUrl: 'https://twitter.com/i/oauth2/authorize',
    tokenUrl: 'https://api.twitter.com/2/oauth2/token',
    scope: 'tweet.read tweet.write users.read offline.access',
    clientIdEnv: 'X_CLIENT_ID',
    clientSecretEnv: 'X_CLIENT_SECRET',
    usePkce: true,
    basicAuthToken: true,
    docsUrl: 'https://developer.x.com/en/portal/dashboard',
  },
  linkedin: {
    id: 'linkedin',
    label: 'LinkedIn',
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    scope: 'openid profile w_member_social',
    clientIdEnv: 'LINKEDIN_CLIENT_ID',
    clientSecretEnv: 'LINKEDIN_CLIENT_SECRET',
    docsUrl: 'https://www.linkedin.com/developers/apps',
  },
  slack: {
    id: 'slack',
    label: 'Slack',
    authorizeUrl: 'https://slack.com/oauth/v2/authorize',
    tokenUrl: 'https://slack.com/api/oauth.v2.access',
    scope: 'chat:write,channels:read',
    clientIdEnv: 'SLACK_CLIENT_ID',
    clientSecretEnv: 'SLACK_CLIENT_SECRET',
    docsUrl: 'https://api.slack.com/apps',
  },
  discord: {
    id: 'discord',
    label: 'Discord',
    authorizeUrl: 'https://discord.com/api/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    scope: 'identify guilds webhook.incoming',
    clientIdEnv: 'DISCORD_CLIENT_ID',
    clientSecretEnv: 'DISCORD_CLIENT_SECRET',
    docsUrl: 'https://discord.com/developers/applications',
  },
  notion: {
    id: 'notion',
    label: 'Notion',
    authorizeUrl: 'https://api.notion.com/v1/oauth/authorize',
    tokenUrl: 'https://api.notion.com/v1/oauth/token',
    scope: '',
    clientIdEnv: 'NOTION_CLIENT_ID',
    clientSecretEnv: 'NOTION_CLIENT_SECRET',
    basicAuthToken: true,
    extraAuthParams: { owner: 'user' },
    docsUrl: 'https://www.notion.so/my-integrations',
  },
  google_workspace: {
    id: 'google_workspace',
    label: 'Google Workspace',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/calendar.events',
    clientIdEnv: 'GOOGLE_WORKSPACE_CLIENT_ID',
    clientSecretEnv: 'GOOGLE_WORKSPACE_CLIENT_SECRET',
    extraAuthParams: { access_type: 'offline', prompt: 'consent' },
    docsUrl: 'https://console.cloud.google.com/apis/credentials',
  },
};

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

interface PendingOAuthState {
  uid: string;
  provider: string;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

const globalOAuth = globalThis as typeof globalThis & {
  __flowxOAuthStates?: Map<string, PendingOAuthState>;
};

const pendingStates = (globalOAuth.__flowxOAuthStates ??= new Map());

export const OAUTH_STATE_COOKIE = 'oauth_state_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getProviderCallbackUrl(provider: string): string {
  return `${getAppUrl()}/auth/callback/${encodeURIComponent(provider)}`;
}

export function getProviderClientCredentials(
  uid: string,
  spec: OAuthProviderSpec
): { clientId: string; clientSecret: string } | null {
  const envId = process.env[spec.clientIdEnv]?.trim();
  const envSecret = process.env[spec.clientSecretEnv]?.trim();
  if (envId && envSecret) {
    return { clientId: envId, clientSecret: envSecret };
  }
  const vaultApp = getUserSecret(uid, `oauth_app_${spec.id}`);
  if (vaultApp?.['clientId'] && vaultApp?.['clientSecret']) {
    return {
      clientId: vaultApp['clientId'].trim(),
      clientSecret: vaultApp['clientSecret'].trim(),
    };
  }
  return null;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function createOAuthStateEntry(
  uid: string,
  provider: string,
  usePkce?: boolean
): { state: string; nonce: string; codeChallenge?: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(24).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');
  let codeVerifier: string | undefined;
  let codeChallenge: string | undefined;

  if (usePkce) {
    codeVerifier = base64Url(crypto.randomBytes(32));
    codeChallenge = base64Url(crypto.createHash('sha256').update(codeVerifier).digest());
  }

  pendingStates.set(state, {
    uid,
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce, codeChallenge };
}

export function consumeOAuthStateEntry(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  provider: string
): PendingOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;
  if (entry.provider !== provider) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }
  return entry;
}

export async function exchangeOAuthCode(params: {
  spec: OAuthProviderSpec;
  uid: string;
  code: string;
  codeVerifier?: string;
}): Promise<void> {
  const creds = getProviderClientCredentials(params.uid, params.spec);
  if (!creds) {
    throw new Error(`Missing OAuth client credentials for ${params.spec.label}.`);
  }

  const redirectUri = getProviderCallbackUrl(params.spec.id);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };

  const bodyParams = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: redirectUri,
  });

  if (params.spec.basicAuthToken) {
    const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
    headers['Authorization'] = `Basic ${basic}`;
  } else {
    bodyParams.set(params.spec.clientIdParamName || 'client_id', creds.clientId);
    bodyParams.set('client_secret', creds.clientSecret);
  }

  if (params.codeVerifier) {
    bodyParams.set('code_verifier', params.codeVerifier);
  }

  let resp: Response;
  if (params.spec.id === 'notion') {
    const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
    resp = await fetch(params.spec.tokenUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${basic}`,
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        code: params.code,
        redirect_uri: redirectUri,
      }),
    });
  } else {
    resp = await fetch(params.spec.tokenUrl, {
      method: 'POST',
      headers,
      body: bodyParams,
    });
  }

  const data = (await resp.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
    workspace_name?: string;
  };

  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `OAuth token exchange failed (${resp.status}).`);
  }

  saveUserSecret(
    params.uid,
    params.spec.id,
    {
      accessToken: data.access_token,
      ...(data.refresh_token ? { refreshToken: data.refresh_token } : {}),
    },
    {
      authMode: 'oauth2',
      accountLabel: data.workspace_name || `${params.spec.label} Connected Account`,
      primarySecretField: 'accessToken',
    }
  );
}

export function renderOAuthCallbackHtml(success: boolean, provider: string, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? `Connected ${provider} successfully. Closing window...`
    : `Could not connect ${provider}: ${errorMessage || 'Authentication failed'}.`;

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>FLOWX OAuth Callback</title></head>
  <body style="font-family:system-ui,sans-serif;background:#090c15;color:#e2e8f0;padding:24px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText.replace(/</g, '&lt;')}</p>
  </body>
</html>`;
}
