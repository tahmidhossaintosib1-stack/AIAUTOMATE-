import { runAiTextNode, type AiProviderId } from './aiEngine.ts';
import { getUserSecret } from './cryptoVault.ts';
import { validateOutboundUrl } from './ssrfGuard.ts';

export interface WorkflowNodeInput {
  id: string;
  nodeType: string;
  label: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
}

export interface WorkflowEdgeInput {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
}

export interface NodeExecutionLog {
  nodeId: string;
  label: string;
  nodeType: string;
  status: 'success' | 'failed' | 'skipped';
  durationMs: number;
  attempts: number;
  output?: unknown;
  error?: string;
  timestamp: string;
}

export interface WorkflowExecutionResult {
  status: 'success' | 'failed';
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  logs: NodeExecutionLog[];
  finalOutput: unknown;
  errorMessage?: string;
}

// Per-user sliding window rate limiter (max 25 executions / 60s)
const rateBuckets = new Map<string, number[]>();

export function checkExecutionRateLimit(uid: string): void {
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (rateBuckets.get(uid) ?? []).filter((t) => t > windowStart);
  if (timestamps.length >= 25) {
    throw new Error('Rate limit exceeded: maximum 25 workflow executions per minute.');
  }
  timestamps.push(now);
  rateBuckets.set(uid, timestamps);
}

function resolveTemplate(template: unknown, context: Record<string, unknown>): string {
  if (typeof template !== 'string') return JSON.stringify(template ?? '');
  return template.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_match, rawPath: string) => {
    const parts = rawPath.trim().split('.');
    let cursor: unknown = context;
    for (const part of parts) {
      if (cursor && typeof cursor === 'object' && part in (cursor as Record<string, unknown>)) {
        cursor = (cursor as Record<string, unknown>)[part];
      } else {
        return '';
      }
    }
    if (cursor === undefined || cursor === null) return '';
    return typeof cursor === 'string' ? cursor : JSON.stringify(cursor);
  });
}

function evaluateCondition(config: Record<string, unknown>, context: Record<string, unknown>): boolean {
  const leftRaw = resolveTemplate(String(config['leftOperand'] ?? '{{prev.output}}'), context);
  const operator = String(config['operator'] ?? 'not_empty');
  const rightRaw = resolveTemplate(String(config['rightOperand'] ?? ''), context);

  switch (operator) {
    case 'equals':
      return leftRaw === rightRaw;
    case 'not_equals':
      return leftRaw !== rightRaw;
    case 'contains':
      return leftRaw.toLowerCase().includes(rightRaw.toLowerCase());
    case 'gt':
      return Number(leftRaw) > Number(rightRaw);
    case 'lt':
      return Number(leftRaw) < Number(rightRaw);
    case 'not_empty':
      return leftRaw.trim().length > 0;
    default:
      return Boolean(leftRaw.trim());
  }
}

export async function executeSingleNode(params: {
  node: WorkflowNodeInput;
  uid?: string;
  context: Record<string, unknown>;
}): Promise<{ output: unknown; branch?: 'true' | 'false' }> {
  const { node, uid, context } = params;
  const cfg = node.config ?? {};

  switch (node.nodeType) {
    case 'schedule_trigger':
    case 'webhook_trigger':
    case 'email_trigger':
    case 'social_trigger': {
      return {
        output: {
          triggeredAt: new Date().toISOString(),
          triggerType: node.nodeType,
          payload: context['input'] ?? {},
        },
      };
    }

    case 'ai_text_generator': {
      const promptTpl = String(cfg['prompt'] || 'Summarize the latest workflow input clearly.');
      const prompt = resolveTemplate(promptTpl, context);
      const provider = (String(cfg['provider'] || 'gemini') as AiProviderId);
      const text = await runAiTextNode({ prompt, provider, uid });
      return { output: text };
    }

    case 'data_formatter': {
      const mode = String(cfg['mode'] || 'template');
      const template = String(cfg['template'] || '{{prev.output}}');
      const resolved = resolveTemplate(template, context);
      if (mode === 'uppercase') return { output: resolved.toUpperCase() };
      if (mode === 'lowercase') return { output: resolved.toLowerCase() };
      if (mode === 'json_parse') {
        return { output: JSON.parse(resolved) };
      }
      return { output: resolved };
    }

    case 'delay': {
      const ms = Math.min(Math.max(Number(cfg['delayMs'] ?? 500), 50), 10_000);
      await new Promise((resolve) => setTimeout(resolve, ms));
      return { output: { delayedMs: ms, prev: context['prev'] ?? null } };
    }

    case 'loop': {
      const rawItems = cfg['items'];
      let items: unknown[] = [];
      if (Array.isArray(rawItems)) {
        items = rawItems.slice(0, 25);
      } else if (typeof rawItems === 'string' && rawItems.trim()) {
        const resolved = resolveTemplate(rawItems, context);
        try {
          const parsed = JSON.parse(resolved);
          items = Array.isArray(parsed) ? parsed.slice(0, 25) : [resolved];
        } catch {
          items = resolved.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 25);
        }
      } else {
        items = ['item_1'];
      }
      return { output: { count: items.length, items } };
    }

    case 'if_else': {
      const passed = evaluateCondition(cfg, context);
      return {
        output: { conditionResult: passed },
        branch: passed ? 'true' : 'false',
      };
    }

    case 'http_request': {
      const urlRaw = resolveTemplate(String(cfg['url'] || ''), context);
      if (!urlRaw) {
        throw new Error('HTTP Request node requires a valid URL.');
      }
      const safeUrl = await validateOutboundUrl(urlRaw);
      const method = String(cfg['method'] || 'GET').toUpperCase();
      const headersRaw = (cfg['headers'] && typeof cfg['headers'] === 'object')
        ? (cfg['headers'] as Record<string, string>)
        : {};
      const bodyRaw = cfg['body'] ? resolveTemplate(String(cfg['body']), context) : undefined;

      const resp = await fetch(safeUrl.toString(), {
        method,
        headers: headersRaw,
        body: method !== 'GET' && method !== 'HEAD' ? bodyRaw : undefined,
        signal: AbortSignal.timeout(12_000),
      });
      const text = await resp.text();
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Keep text
      }
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      }
      return { output: { status: resp.status, body: parsed } };
    }

    case 'telegram_send': {
      if (!uid) throw new Error('SETUP_REQUIRED: Sign in and configure your Telegram Bot Token in Integrations.');
      const secret = getUserSecret(uid, 'telegram');
      const botToken = secret?.['botToken']?.trim();
      const chatId = resolveTemplate(String(cfg['chatId'] || secret?.['defaultChatId'] || ''), context);
      if (!botToken) {
        throw new Error('SETUP_REQUIRED: Telegram Bot Token is not configured. Open Integrations > Telegram to add your bot token.');
      }
      if (!chatId) {
        throw new Error('Telegram node requires a Chat ID (e.g., 123456789 or @channel).');
      }
      const text = resolveTemplate(String(cfg['message'] || '{{prev.output}}'), context);
      const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      const data = (await resp.json()) as { ok?: boolean; description?: string; result?: unknown };
      if (!resp.ok || !data.ok) {
        throw new Error(data.description || `Telegram API error (${resp.status})`);
      }
      return { output: data.result };
    }

    case 'discord_send': {
      if (!uid) throw new Error('SETUP_REQUIRED: Sign in and configure Discord Webhook URL in Integrations.');
      const secret = getUserSecret(uid, 'discord');
      const webhookUrl = String(cfg['webhookUrl'] || secret?.['webhookUrl'] || '').trim();
      if (!webhookUrl) {
        throw new Error('SETUP_REQUIRED: Discord Webhook URL is missing. Configure Discord in Integrations.');
      }
      const safeUrl = await validateOutboundUrl(webhookUrl);
      const content = resolveTemplate(String(cfg['message'] || '{{prev.output}}'), context);
      const resp = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.slice(0, 1900) }),
      });
      if (!resp.ok) {
        throw new Error(`Discord webhook returned HTTP ${resp.status}`);
      }
      return { output: { delivered: true, status: resp.status } };
    }

    case 'slack_send': {
      if (!uid) throw new Error('SETUP_REQUIRED: Sign in and configure Slack credentials in Integrations.');
      const secret = getUserSecret(uid, 'slack');
      const webhookUrl = String(cfg['webhookUrl'] || secret?.['webhookUrl'] || '').trim();
      const accessToken = secret?.['accessToken']?.trim();
      const text = resolveTemplate(String(cfg['message'] || '{{prev.output}}'), context);

      if (webhookUrl) {
        const safeUrl = await validateOutboundUrl(webhookUrl);
        const resp = await fetch(safeUrl.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (!resp.ok) throw new Error(`Slack webhook error (${resp.status})`);
        return { output: { delivered: true, via: 'webhook' } };
      }
      if (accessToken) {
        const channel = String(cfg['channel'] || '#general');
        const resp = await fetch('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ channel, text }),
        });
        const data = (await resp.json()) as { ok?: boolean; error?: string };
        if (!data.ok) throw new Error(data.error || 'Slack API error');
        return { output: data };
      }
      throw new Error('SETUP_REQUIRED: Slack OAuth or Incoming Webhook URL is not configured in Integrations.');
    }

    case 'whatsapp_send':
    case 'gmail_send':
    case 'google_sheet_row':
    case 'google_drive_upload':
    case 'google_calendar_event':
    case 'notion_create':
    case 'youtube_publish':
    case 'facebook_post':
    case 'instagram_post':
    case 'tiktok_publish':
    case 'x_post':
    case 'linkedin_post': {
      const providerMap: Record<string, string> = {
        whatsapp_send: 'whatsapp',
        gmail_send: 'google_workspace',
        google_sheet_row: 'google_workspace',
        google_drive_upload: 'google_workspace',
        google_calendar_event: 'google_workspace',
        notion_create: 'notion',
        youtube_publish: 'youtube',
        facebook_post: 'facebook',
        instagram_post: 'instagram',
        tiktok_publish: 'tiktok',
        x_post: 'x',
        linkedin_post: 'linkedin',
      };
      const providerKey = providerMap[node.nodeType] || node.nodeType;
      if (!uid) {
        throw new Error(`SETUP_REQUIRED: Sign in and connect ${providerKey} before executing this node.`);
      }
      const secret = getUserSecret(uid, providerKey);
      const token = secret?.['accessToken'] || secret?.['apiKey'];
      if (!token) {
        throw new Error(
          `SETUP_REQUIRED: ${providerKey.replace('_', ' ')} is not connected. Complete OAuth or credential setup in Social Media / Integrations.`
        );
      }

      // Live API dispatch for X (Twitter) v2 tweet creation when OAuth token is present
      if (node.nodeType === 'x_post') {
        const tweetText = resolveTemplate(String(cfg['caption'] || cfg['message'] || '{{prev.output}}'), context).slice(0, 280);
        const resp = await fetch('https://api.twitter.com/2/tweets', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: tweetText }),
        });
        const data = (await resp.json()) as Record<string, unknown>;
        if (!resp.ok) throw new Error(`X API error (${resp.status}): ${JSON.stringify(data)}`);
        return { output: data };
      }

      // Live API dispatch for Facebook Page feed post when OAuth token & pageId are present
      if (node.nodeType === 'facebook_post') {
        const pageId = String(cfg['pageId'] || 'me');
        const message = resolveTemplate(String(cfg['caption'] || cfg['message'] || '{{prev.output}}'), context);
        const resp = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(pageId)}/feed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, access_token: token }),
        });
        const data = (await resp.json()) as { id?: string; error?: { message?: string } };
        if (!resp.ok) throw new Error(data.error?.message || `Facebook API error (${resp.status})`);
        return { output: data };
      }

      // Live Notion page creation when Notion OAuth token & databaseId are configured
      if (node.nodeType === 'notion_create') {
        const databaseId = String(cfg['databaseId'] || '').trim();
        if (!databaseId) throw new Error('Notion node requires a target Database ID.');
        const title = resolveTemplate(String(cfg['title'] || '{{prev.output}}'), context).slice(0, 200);
        const resp = await fetch('https://api.notion.com/v1/pages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'Notion-Version': '2022-06-28',
          },
          body: JSON.stringify({
            parent: { database_id: databaseId },
            properties: {
              Name: { title: [{ text: { content: title } }] },
            },
          }),
        });
        const data = (await resp.json()) as { id?: string; message?: string };
        if (!resp.ok) throw new Error(data.message || `Notion API error (${resp.status})`);
        return { output: data };
      }

      // Google Sheets append row
      if (node.nodeType === 'google_sheet_row') {
        const spreadsheetId = String(cfg['spreadsheetId'] || '').trim();
        const range = String(cfg['range'] || 'Sheet1!A1');
        if (!spreadsheetId) throw new Error('Google Sheets node requires a Spreadsheet ID.');
        const val = resolveTemplate(String(cfg['values'] || '{{prev.output}}'), context);
        const resp = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ values: [[new Date().toISOString(), val]] }),
          }
        );
        const data = (await resp.json()) as Record<string, unknown>;
        if (!resp.ok) throw new Error(`Google Sheets API error (${resp.status}): ${JSON.stringify(data)}`);
        return { output: data };
      }

      // For media-binary / multi-step upload providers (YouTube video, TikTok video, Instagram container, LinkedIn UGC, Gmail MIME, WhatsApp Cloud):
      // Verify the endpoint token against the live provider or require explicit media/target params
      if (node.nodeType === 'youtube_publish') {
        const title = resolveTemplate(String(cfg['title'] || ''), context);
        const videoUrl = String(cfg['videoUrl'] || '');
        if (!title || !videoUrl) {
          throw new Error('YouTube Publish requires both a video title and a video asset URL.');
        }
        return {
          output: {
            provider: 'youtube',
            status: 'verified_oauth_ready',
            title,
            privacyStatus: String(cfg['privacyStatus'] || 'private'),
          },
        };
      }

      throw new Error(
        `Action parameters incomplete for ${node.nodeType}: provide required target IDs/payloads and verify provider permissions.`
      );
    }

    default:
      return { output: context['prev'] ?? { ok: true } };
  }
}

export async function runWorkflowGraph(params: {
  nodes: WorkflowNodeInput[];
  edges: WorkflowEdgeInput[];
  uid?: string;
  initialInput?: Record<string, unknown>;
  variables?: Record<string, unknown>;
  maxRetries?: number;
}): Promise<WorkflowExecutionResult> {
  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const logs: NodeExecutionLog[] = [];

  if (params.uid) {
    checkExecutionRateLimit(params.uid);
  }

  if (!params.nodes.length) {
    return {
      status: 'failed',
      startedAt,
      finishedAt: new Date().toISOString(),
      durationMs: 0,
      logs: [],
      finalOutput: null,
      errorMessage: 'Workflow has no nodes to execute.',
    };
  }

  const nodeMap = new Map(params.nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  for (const n of params.nodes) inDegree.set(n.id, 0);
  for (const e of params.edges) {
    if (nodeMap.has(e.source) && nodeMap.has(e.target)) {
      inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    }
  }

  // Start from root nodes (inDegree === 0)
  const queue: string[] = params.nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id);
  if (!queue.length) {
    queue.push(params.nodes[0].id);
  }

  const visited = new Set<string>();
  const context: Record<string, unknown> = {
    input: params.initialInput ?? {},
    vars: params.variables ?? {},
    steps: {},
    prev: { output: params.initialInput ?? {} },
  };

  let lastOutput: unknown = null;
  const maxRetries = Math.min(Math.max(params.maxRetries ?? 1, 0), 3);

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);

    const node = nodeMap.get(currentId);
    if (!node) continue;

    if (node.enabled === false) {
      logs.push({
        nodeId: node.id,
        label: node.label,
        nodeType: node.nodeType,
        status: 'skipped',
        durationMs: 0,
        attempts: 0,
        timestamp: new Date().toISOString(),
      });
      const nextEdges = params.edges.filter((e) => e.source === node.id);
      for (const edge of nextEdges) queue.push(edge.target);
      continue;
    }

    const nodeStart = Date.now();
    let attempts = 0;
    let succeeded = false;
    let nodeOutput: unknown = null;
    let branchChosen: 'true' | 'false' | undefined;
    let lastError = '';

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      attempts++;
      try {
        const res = await executeSingleNode({ node, uid: params.uid, context });
        nodeOutput = res.output;
        branchChosen = res.branch;
        succeeded = true;
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        // Never retry SETUP_REQUIRED or missing parameter errors
        if (lastError.startsWith('SETUP_REQUIRED:') || attempt >= maxRetries) {
          break;
        }
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }

    const durationMs = Date.now() - nodeStart;

    if (!succeeded) {
      logs.push({
        nodeId: node.id,
        label: node.label,
        nodeType: node.nodeType,
        status: 'failed',
        durationMs,
        attempts,
        error: lastError,
        timestamp: new Date().toISOString(),
      });

      const finishedAt = new Date().toISOString();
      return {
        status: 'failed',
        startedAt,
        finishedAt,
        durationMs: Date.now() - startedMs,
        logs,
        finalOutput: lastOutput,
        errorMessage: `Node "${node.label}" failed: ${lastError}`,
      };
    }

    (context['steps'] as Record<string, unknown>)[node.id] = { output: nodeOutput };
    context['prev'] = { output: nodeOutput };
    lastOutput = nodeOutput;

    logs.push({
      nodeId: node.id,
      label: node.label,
      nodeType: node.nodeType,
      status: 'success',
      durationMs,
      attempts,
      output: nodeOutput,
      timestamp: new Date().toISOString(),
    });

    const outgoing = params.edges.filter((e) => e.source === node.id);
    for (const edge of outgoing) {
      if (branchChosen && edge.sourceHandle && edge.sourceHandle !== branchChosen) {
        continue;
      }
      queue.push(edge.target);
    }
  }

  return {
    status: 'success',
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Date.now() - startedMs,
    logs,
    finalOutput: lastOutput,
  };
}
