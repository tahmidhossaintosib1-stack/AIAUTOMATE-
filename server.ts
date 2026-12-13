import crypto from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { generateWorkflowWithAI, type AiProviderId } from './server/aiEngine.ts';
import { optionalFirebaseAuth, requireFirebaseAuth, type AuthenticatedRequest } from './server/authMiddleware.ts';
import { deleteUserSecret, getUserSecret, listUserSecrets, saveUserSecret } from './server/cryptoVault.ts';
import {
  OAUTH_PROVIDERS,
  OAUTH_STATE_COOKIE,
  consumeOAuthStateEntry,
  createOAuthStateEntry,
  exchangeOAuthCode,
  getProviderCallbackUrl,
  getProviderClientCredentials,
  renderOAuthCallbackHtml,
} from './server/oauthManager.ts';
import {
  computeNextRunIso,
  getRecentBackgroundRuns,
  getUserScheduleJobs,
  removeScheduleJob,
  startSchedulerWorker,
  upsertScheduleJob,
  type ScheduleCadence,
} from './server/schedulerWorker.ts';
import { validateOutboundUrl } from './server/ssrfGuard.ts';
import {
  executeSingleNode,
  runWorkflowGraph,
  type WorkflowEdgeInput,
  type WorkflowNodeInput,
} from './server/workflowEngine.ts';

dotenv.config();

interface RegisteredWebhook {
  id: string;
  uid: string;
  name: string;
  secretHmac?: string;
  active: boolean;
  nodes: WorkflowNodeInput[];
  edges: WorkflowEdgeInput[];
  variables?: Record<string, unknown>;
  hits: Array<{ timestamp: string; verified: boolean; status: string; payloadPreview: string }>;
}

const globalWebhooks = globalThis as typeof globalThis & {
  __flowxWebhooks?: Map<string, RegisteredWebhook>;
};
const webhookRegistry = (globalWebhooks.__flowxWebhooks ??= new Map());

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'FLOWX AUTOMATE' });
});

// Encrypted server-side secret vault endpoints
app.get('/api/secrets/status', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  res.json({
    secrets: listUserSecrets(uid),
    serverGeminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
  });
});

app.post('/api/secrets/save', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const body = req.body as {
    provider?: string;
    payload?: Record<string, string>;
    authMode?: 'api_key' | 'oauth2' | 'webhook';
    accountLabel?: string;
    primarySecretField?: string;
  };
  if (!body.provider || !body.payload || typeof body.payload !== 'object') {
    res.status(400).json({ error: 'Provider and credential payload are required.' });
    return;
  }
  const cleanProvider = body.provider.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
  if (!cleanProvider) {
    res.status(400).json({ error: 'Invalid provider identifier.' });
    return;
  }
  const cleanPayload: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.payload)) {
    if (typeof v === 'string' && v.trim().length > 0) {
      cleanPayload[k.slice(0, 64)] = v.trim();
    }
  }
  if (!Object.keys(cleanPayload).length) {
    res.status(400).json({ error: 'Credential value cannot be empty.' });
    return;
  }
  const meta = saveUserSecret(uid, cleanProvider, cleanPayload, {
    authMode: body.authMode || 'api_key',
    accountLabel: body.accountLabel?.slice(0, 120),
    primarySecretField: body.primarySecretField,
  });
  res.json({ secret: meta });
});

app.delete('/api/secrets/:provider', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const provider = String(req.params['provider'] || '');
  const removed = deleteUserSecret(uid, provider);
  res.json({ ok: true, removed });
});

// OAuth Provider Registry & Popup Auth Flow
app.get('/api/oauth/providers', optionalFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user?.uid;
  const providers = Object.values(OAUTH_PROVIDERS).map((spec) => {
    const creds = uid ? getProviderClientCredentials(uid, spec) : null;
    const connectedSecret = uid ? getUserSecret(uid, spec.id) : null;
    return {
      id: spec.id,
      label: spec.label,
      callbackUrl: getProviderCallbackUrl(spec.id),
      docsUrl: spec.docsUrl,
      clientIdEnv: spec.clientIdEnv,
      clientSecretEnv: spec.clientSecretEnv,
      appConfigured: Boolean(
        (process.env[spec.clientIdEnv] && process.env[spec.clientSecretEnv]) || creds
      ),
      connected: Boolean(connectedSecret?.['accessToken']),
    };
  });
  res.json({ providers });
});

app.get('/api/oauth/:provider/url', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const provider = String(req.params['provider'] || '');
  const spec = OAUTH_PROVIDERS[provider];
  if (!spec) {
    res.status(404).json({ error: `Unsupported OAuth provider "${provider}".` });
    return;
  }
  const uid = req.user!.uid;
  const creds = getProviderClientCredentials(uid, spec);
  const callbackUrl = getProviderCallbackUrl(spec.id);

  if (!creds) {
    res.status(400).json({
      setupRequired: true,
      error: `${spec.label} OAuth App credentials (${spec.clientIdEnv} & ${spec.clientSecretEnv}) are not configured yet.`,
      callbackUrl,
      clientIdEnv: spec.clientIdEnv,
      clientSecretEnv: spec.clientSecretEnv,
      docsUrl: spec.docsUrl,
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthStateEntry(uid, spec.id, spec.usePkce);
  res.cookie(OAUTH_STATE_COOKIE, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    [spec.clientIdParamName || 'client_id']: creds.clientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    state,
  });
  if (spec.scope) params.set('scope', spec.scope);
  if (codeChallenge) {
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  }
  if (spec.extraAuthParams) {
    for (const [k, v] of Object.entries(spec.extraAuthParams)) {
      params.set(k, v);
    }
  }

  res.json({ url: `${spec.authorizeUrl}?${params.toString()}`, callbackUrl });
});

app.get(['/auth/callback/:provider', '/auth/callback/:provider/'], async (req, res) => {
  const provider = String(req.params['provider'] || '');
  const spec = OAUTH_PROVIDERS[provider];
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;

  res.clearCookie(OAUTH_STATE_COOKIE, STATE_COOKIE_OPTIONS);

  if (!spec || error || !code) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, provider, error || 'Missing authorization code'));
    return;
  }

  const verifiedState = consumeOAuthStateEntry(state, stateNonce, provider);
  if (!verifiedState) {
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, provider, 'Invalid or expired OAuth state'));
    return;
  }

  try {
    await exchangeOAuthCode({
      spec,
      uid: verifiedState.uid,
      code,
      codeVerifier: verifiedState.codeVerifier,
    });
    res.type('html').send(renderOAuthCallbackHtml(true, spec.label));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Token exchange failed';
    console.error(`OAuth callback error (${provider}):`, err);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, spec.label, msg));
  }
});

// AI Workflow Generator
app.post('/api/ai/generate-workflow', optionalFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as { prompt?: string; provider?: AiProviderId };
    const prompt = String(body.prompt || '');
    const provider: AiProviderId = body.provider || 'gemini';
    const result = await generateWorkflowWithAI({
      prompt,
      provider,
      uid: req.user?.uid,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate workflow';
    res.status(400).json({ error: message });
  }
});

// Workflow Execution Engine
app.post('/api/workflows/execute', optionalFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      nodes?: WorkflowNodeInput[];
      edges?: WorkflowEdgeInput[];
      initialInput?: Record<string, unknown>;
      variables?: Record<string, unknown>;
      maxRetries?: number;
    };
    const result = await runWorkflowGraph({
      nodes: Array.isArray(body.nodes) ? body.nodes : [],
      edges: Array.isArray(body.edges) ? body.edges : [],
      uid: req.user?.uid,
      initialInput: body.initialInput,
      variables: body.variables,
      maxRetries: body.maxRetries,
    });
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Workflow execution failed';
    res.status(400).json({ error: message });
  }
});

app.post('/api/workflows/test-node', optionalFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = req.body as {
      node?: WorkflowNodeInput;
      inputContext?: Record<string, unknown>;
    };
    if (!body.node) {
      res.status(400).json({ error: 'Node payload is required.' });
      return;
    }
    const start = Date.now();
    const out = await executeSingleNode({
      node: body.node,
      uid: req.user?.uid,
      context: {
        input: body.inputContext ?? {},
        vars: {},
        steps: {},
        prev: { output: body.inputContext ?? {} },
      },
    });
    res.json({
      status: 'success',
      durationMs: Date.now() - start,
      output: out.output,
      branch: out.branch,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Node test failed';
    res.status(400).json({ status: 'failed', error: message });
  }
});

// API Manager Backend Proxy (SSRF-guarded)
app.post('/api/proxy/request', optionalFirebaseAuth, async (req: AuthenticatedRequest, res) => {
  const start = Date.now();
  try {
    const body = req.body as {
      method?: string;
      url?: string;
      headers?: Record<string, string>;
      queryParams?: Record<string, string>;
      requestBody?: string;
      authType?: 'none' | 'bearer' | 'api_key' | 'basic';
      authValue?: string;
      apiKeyHeader?: string;
      vaultProvider?: string;
    };

    if (!body.url) {
      res.status(400).json({ error: 'Target URL is required.' });
      return;
    }

    const parsedUrl = await validateOutboundUrl(body.url);
    if (body.queryParams && typeof body.queryParams === 'object') {
      for (const [k, v] of Object.entries(body.queryParams)) {
        if (k.trim()) parsedUrl.searchParams.set(k.trim(), String(v ?? ''));
      }
    }

    const method = String(body.method || 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
      res.status(400).json({ error: 'Unsupported HTTP method.' });
      return;
    }

    const outHeaders: Record<string, string> = {};
    if (body.headers && typeof body.headers === 'object') {
      for (const [k, v] of Object.entries(body.headers)) {
        if (k.trim()) outHeaders[k.trim()] = String(v ?? '');
      }
    }

    // Inject credentials from encrypted vault if requested
    if (body.vaultProvider && req.user?.uid) {
      const secret = getUserSecret(req.user.uid, body.vaultProvider);
      const token = secret?.['apiKey'] || secret?.['accessToken'];
      if (token) outHeaders['Authorization'] = `Bearer ${token}`;
    } else if (body.authType === 'bearer' && body.authValue) {
      outHeaders['Authorization'] = `Bearer ${body.authValue}`;
    } else if (body.authType === 'api_key' && body.authValue) {
      outHeaders[body.apiKeyHeader?.trim() || 'X-API-Key'] = body.authValue;
    } else if (body.authType === 'basic' && body.authValue) {
      outHeaders['Authorization'] = `Basic ${Buffer.from(body.authValue).toString('base64')}`;
    }

    const hasBody = !['GET', 'HEAD'].includes(method) && typeof body.requestBody === 'string' && body.requestBody.trim().length > 0;
    if (hasBody && !Object.keys(outHeaders).some((k) => k.toLowerCase() === 'content-type')) {
      outHeaders['Content-Type'] = 'application/json';
    }

    const upstream = await fetch(parsedUrl.toString(), {
      method,
      headers: outHeaders,
      body: hasBody ? body.requestBody : undefined,
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await upstream.text();
    let parsedJson: unknown = null;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = null;
    }

    const respHeaders: Record<string, string> = {};
    upstream.headers.forEach((value, key) => {
      respHeaders[key] = value;
    });

    res.json({
      ok: upstream.ok,
      status: upstream.status,
      statusText: upstream.statusText,
      durationMs: Date.now() - start,
      headers: respHeaders,
      body: parsedJson ?? rawText,
      isJson: parsedJson !== null,
      sizeBytes: Buffer.byteLength(rawText, 'utf8'),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Outbound API request failed';
    res.status(400).json({ error: message, durationMs: Date.now() - start });
  }
});

// Webhooks Registration & Live Receiver
app.post('/api/webhooks/register', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const body = req.body as {
    id?: string;
    name?: string;
    secretHmac?: string;
    active?: boolean;
    nodes?: WorkflowNodeInput[];
    edges?: WorkflowEdgeInput[];
    variables?: Record<string, unknown>;
  };
  if (!body.id) {
    res.status(400).json({ error: 'Webhook ID is required.' });
    return;
  }
  const existing = webhookRegistry.get(body.id);
  const record: RegisteredWebhook = {
    id: body.id,
    uid,
    name: body.name || 'Webhook Trigger',
    secretHmac: body.secretHmac?.trim() || existing?.secretHmac,
    active: body.active !== false,
    nodes: body.nodes ?? existing?.nodes ?? [],
    edges: body.edges ?? existing?.edges ?? [],
    variables: body.variables ?? existing?.variables,
    hits: existing?.hits ?? [],
  };
  webhookRegistry.set(body.id, record);
  const appUrl = (process.env['APP_URL'] || 'http://localhost:3000').replace(/\/+$/, '');
  res.json({
    ok: true,
    endpointUrl: `${appUrl}/api/webhooks/trigger/${encodeURIComponent(body.id)}`,
  });
});

app.get('/api/webhooks/hits/:hookId', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const hook = webhookRegistry.get(String(req.params['hookId'] || ''));
  if (!hook || hook.uid !== req.user!.uid) {
    res.json({ hits: [] });
    return;
  }
  res.json({ hits: hook.hits });
});

app.post('/api/webhooks/trigger/:hookId', async (req, res) => {
  const hookId = String(req.params['hookId'] || '');
  const hook = webhookRegistry.get(hookId);
  if (!hook) {
    res.status(404).json({ error: 'Webhook endpoint not registered on server.' });
    return;
  }
  if (!hook.active) {
    res.status(409).json({ error: 'Webhook endpoint is paused.' });
    return;
  }

  let verified = true;
  if (hook.secretHmac) {
    const sigHeader = String(req.headers['x-flowx-signature'] || '');
    const expected = crypto
      .createHmac('sha256', hook.secretHmac)
      .update(JSON.stringify(req.body ?? {}))
      .digest('hex');
    const expectedBuf = Buffer.from(expected, 'utf8');
    const actualBuf = Buffer.from(sigHeader.replace(/^sha256=/, ''), 'utf8');
    verified = expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
    if (!verified) {
      hook.hits.unshift({
        timestamp: new Date().toISOString(),
        verified: false,
        status: 'rejected_signature',
        payloadPreview: JSON.stringify(req.body ?? {}).slice(0, 160),
      });
      res.status(401).json({ error: 'Invalid X-FlowX-Signature HMAC.' });
      return;
    }
  }

  const execResult = hook.nodes.length
    ? await runWorkflowGraph({
        nodes: hook.nodes,
        edges: hook.edges,
        uid: hook.uid,
        variables: hook.variables,
        initialInput: (req.body && typeof req.body === 'object' ? req.body : { raw: req.body }) as Record<string, unknown>,
      })
    : null;

  hook.hits.unshift({
    timestamp: new Date().toISOString(),
    verified,
    status: execResult ? execResult.status : 'received',
    payloadPreview: JSON.stringify(req.body ?? {}).slice(0, 180),
  });
  if (hook.hits.length > 30) hook.hits.length = 30;

  res.json({
    ok: true,
    verified,
    hookId,
    execution: execResult,
  });
});

// Background Scheduler Endpoints
app.post('/api/scheduler/sync', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  const body = req.body as {
    id: string;
    workflowId: string;
    workflowName: string;
    cadence: ScheduleCadence;
    intervalMinutes: number;
    timeOfDay: string;
    timezone: string;
    active: boolean;
    nodes: WorkflowNodeInput[];
    edges: WorkflowEdgeInput[];
    variables?: Record<string, unknown>;
  };
  if (!body.id || !body.workflowId) {
    res.status(400).json({ error: 'Schedule id and workflowId are required.' });
    return;
  }
  const job = upsertScheduleJob({
    id: body.id,
    uid,
    workflowId: body.workflowId,
    workflowName: body.workflowName || 'Scheduled Workflow',
    cadence: body.cadence || 'daily',
    intervalMinutes: body.intervalMinutes || 60,
    timeOfDay: body.timeOfDay || '08:00',
    timezone: body.timezone || 'UTC',
    active: Boolean(body.active),
    nextRunAt: computeNextRunIso(body.cadence || 'daily', body.intervalMinutes || 60, body.timeOfDay || '08:00'),
    nodes: body.nodes || [],
    edges: body.edges || [],
    variables: body.variables,
  });
  res.json({ job });
});

app.get('/api/scheduler/jobs', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const uid = req.user!.uid;
  res.json({
    jobs: getUserScheduleJobs(uid),
    recentRuns: getRecentBackgroundRuns(uid),
  });
});

app.delete('/api/scheduler/remove/:id', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
  const removed = removeScheduleJob(String(req.params['id'] || ''), req.user!.uid);
  res.json({ ok: true, removed });
});

async function startServer() {
  startSchedulerWorker();
  const port = Number(process.env['PORT'] || 3000);

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`FLOWX AUTOMATE listening on http://0.0.0.0:${port}`);
  });
}

startServer();
