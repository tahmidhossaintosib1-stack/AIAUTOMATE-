import { GoogleGenAI, Type } from '@google/genai';
import { getUserSecret } from './cryptoVault.ts';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'openrouter';

export interface GeneratedWorkflowDraft {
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

const geminiClient = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const WORKFLOW_SYSTEM_PROMPT = `You are the FLOWX AUTOMATE workflow architect.
Given a user's plain-English automation request, design a complete, realistic multi-step automation workflow.

Available nodeType values:
Triggers: schedule_trigger, webhook_trigger, email_trigger
Logic: if_else, delay, loop
AI: ai_text_generator
Communication: telegram_send, discord_send, slack_send, whatsapp_send
Workspace & Data: gmail_send, google_sheet_row, google_drive_upload, google_calendar_event, notion_create, data_formatter
Social Media: youtube_publish, facebook_post, instagram_post, tiktok_publish, x_post, linkedin_post
API: http_request

Position nodes cleanly top-to-bottom starting at x=300, y=60, spacing y by 150px (and branch x=140 vs x=480 for if_else true/false branches).
Return clean JSON matching the requested schema. Identify exact required integrations and any missing credentials or permissions the user needs to configure.`;

export async function generateWorkflowWithAI(params: {
  prompt: string;
  provider: AiProviderId;
  uid?: string;
}): Promise<{ draft: GeneratedWorkflowDraft; providerUsed: string }> {
  const cleanPrompt = params.prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Please describe the automation workflow you want to build.');
  }

  if (params.provider === 'gemini') {
    if (!process.env['GEMINI_API_KEY']) {
      throw new Error('Gemini API key is not configured on the server. Please check Settings > Secrets.');
    }

    const response = await geminiClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: cleanPrompt,
      config: {
        systemInstruction: WORKFLOW_SYSTEM_PROMPT,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            description: { type: Type.STRING },
            understoodIntent: { type: Type.STRING },
            triggerSummary: { type: Type.STRING },
            actionsSummary: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiredIntegrations: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingSetupNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            nodes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  nodeType: { type: Type.STRING },
                  label: { type: Type.STRING },
                  category: { type: Type.STRING },
                  subtitle: { type: Type.STRING },
                  position: {
                    type: Type.OBJECT,
                    properties: {
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                    },
                  },
                  configJson: {
                    type: Type.STRING,
                    description: 'JSON string of node configuration fields such as cron, prompt, chatId, url, method, platform, caption.',
                  },
                },
              },
            },
            edges: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  source: { type: Type.STRING },
                  target: { type: Type.STRING },
                  sourceHandle: { type: Type.STRING },
                  label: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw) as {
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
        configJson?: string;
      }>;
      edges: Array<{ id: string; source: string; target: string; sourceHandle?: string; label?: string }>;
    };

    const normalizedNodes = (parsed.nodes || []).map((n, idx) => {
      let configObj: Record<string, unknown> = {};
      if (n.configJson) {
        try {
          configObj = JSON.parse(n.configJson) as Record<string, unknown>;
        } catch {
          configObj = {};
        }
      }
      return {
        id: n.id || `node_${idx + 1}`,
        nodeType: n.nodeType || 'ai_text_generator',
        label: n.label || `Step ${idx + 1}`,
        category: n.category || 'Action',
        subtitle: n.subtitle || '',
        position: n.position || { x: 300, y: 60 + idx * 150 },
        config: configObj,
      };
    });

    return {
      providerUsed: 'Google Gemini (gemini-4-hydrogen)',
      draft: {
        name: parsed.name || 'Generated Workflow',
        description: parsed.description || cleanPrompt,
        understoodIntent: parsed.understoodIntent || cleanPrompt,
        triggerSummary: parsed.triggerSummary || 'Configured trigger',
        actionsSummary: parsed.actionsSummary || [],
        requiredIntegrations: parsed.requiredIntegrations || [],
        missingSetupNotes: parsed.missingSetupNotes || [],
        nodes: normalizedNodes,
        edges: parsed.edges || [],
      },
    };
  }

  // External configurable providers (OpenAI, Anthropic, Groq, OpenRouter) using user's encrypted vault key
  if (!params.uid) {
    throw new Error(`Sign in and configure your ${params.provider.toUpperCase()} API key in Settings or AI Automation to use this provider.`);
  }
  const secret = getUserSecret(params.uid, `ai_${params.provider}`);
  const apiKey = secret?.['apiKey']?.trim();
  if (!apiKey) {
    throw new Error(`No API key stored for ${params.provider.toUpperCase()}. Add your key in the Provider Key Drawer or select Google Gemini.`);
  }

  const jsonPrompt = `${WORKFLOW_SYSTEM_PROMPT}\n\nReturn ONLY valid JSON with keys: name, description, understoodIntent, triggerSummary, actionsSummary (string[]), requiredIntegrations (string[]), missingSetupNotes (string[]), nodes ([{id, nodeType, label, category, subtitle, position:{x,y}, config:{}}]), edges ([{id, source, target, sourceHandle?, label?}]).\n\nUser Request: ${cleanPrompt}`;

  let textOutput = '';

  if (params.provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-latest',
        max_tokens: 2048,
        messages: [{ role: 'user', content: jsonPrompt }],
      }),
    });
    const data = (await resp.json()) as { content?: Array<{ text?: string }>; error?: { message?: string } };
    if (!resp.ok) throw new Error(data.error?.message || `Anthropic API error (${resp.status})`);
    textOutput = data.content?.[0]?.text || '{}';
  } else {
    const endpointMap: Record<'openai' | 'groq' | 'openrouter', { url: string; model: string }> = {
      openai: { url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
      groq: { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile' },
      openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' },
    };
    const target = endpointMap[params.provider];
    const resp = await fetch(target.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: target.model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Output strictly valid JSON matching the requested workflow structure.' },
          { role: 'user', content: jsonPrompt },
        ],
      }),
    });
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!resp.ok) throw new Error(data.error?.message || `${params.provider} API error (${resp.status})`);
    textOutput = data.choices?.[0]?.message?.content || '{}';
  }

  const cleaned = textOutput.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as GeneratedWorkflowDraft;
  return {
    providerUsed: params.provider.toUpperCase(),
    draft: parsed,
  };
}

export async function runAiTextNode(params: {
  prompt: string;
  provider?: AiProviderId;
  uid?: string;
}): Promise<string> {
  const provider = params.provider || 'gemini';
  if (provider === 'gemini') {
    if (!process.env['GEMINI_API_KEY']) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    const response = await geminiClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: params.prompt,
    });
    return response.text ?? '';
  }

  if (!params.uid) {
    throw new Error(`Sign in to use ${provider} credentials.`);
  }
  const secret = getUserSecret(params.uid, `ai_${provider}`);
  const apiKey = secret?.['apiKey']?.trim();
  if (!apiKey) {
    throw new Error(`Missing API key for ${provider}.`);
  }

  if (provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-latest',
        max_tokens: 1024,
        messages: [{ role: 'user', content: params.prompt }],
      }),
    });
    const data = (await resp.json()) as { content?: Array<{ text?: string }>; error?: { message?: string } };
    if (!resp.ok) throw new Error(data.error?.message || `Anthropic error (${resp.status})`);
    return data.content?.[0]?.text || '';
  }

  const endpointMap: Record<'openai' | 'groq' | 'openrouter', { url: string; model: string }> = {
    openai: { url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' },
    groq: { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile' },
    openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' },
  };
  const target = endpointMap[provider];
  const resp = await fetch(target.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: target.model,
      messages: [{ role: 'user', content: params.prompt }],
    }),
  });
  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  };
  if (!resp.ok) throw new Error(data.error?.message || `${provider} error (${resp.status})`);
  return data.choices?.[0]?.message?.content || '';
}
