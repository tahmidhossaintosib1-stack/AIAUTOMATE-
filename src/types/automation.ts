export type NavSection =
  | 'dashboard'
  | 'builder'
  | 'ai'
  | 'integrations'
  | 'social'
  | 'templates'
  | 'scheduler'
  | 'api'
  | 'webhooks'
  | 'history'
  | 'analytics'
  | 'settings';

export type NodeCategory =
  | 'Trigger'
  | 'Action'
  | 'AI'
  | 'Social Media'
  | 'Communication'
  | 'Data'
  | 'Logic'
  | 'Scheduling'
  | 'API';

export interface NodeCatalogItem {
  nodeType: string;
  label: string;
  category: NodeCategory;
  description: string;
  accent: string;
  requiredIntegration?: string;
  defaultConfig: Record<string, unknown>;
}

export interface CanvasNodeData extends Record<string, unknown> {
  nodeType: string;
  label: string;
  category: NodeCategory;
  subtitle: string;
  enabled: boolean;
  config: Record<string, unknown>;
  lastStatus?: 'idle' | 'running' | 'success' | 'failed' | 'skipped';
  lastDurationMs?: number;
  lastError?: string;
}

export interface SerializedNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: CanvasNodeData;
}

export interface SerializedEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  animated?: boolean;
}

export interface WorkflowRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  status: 'draft' | 'active' | 'paused';
  version: number;
  nodes: SerializedNode[];
  edges: SerializedEdge[];
  variables: Record<string, string>;
  runCount: number;
  lastRunStatus: 'none' | 'success' | 'failed';
  lastRunAt?: string;
  updatedAtLabel?: string;
}

export interface StepLogItem {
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

export interface ExecutionRecord {
  id: string;
  ownerId: string;
  workflowId: string;
  workflowName: string;
  triggerType: string;
  status: 'success' | 'failed';
  durationMs: number;
  logs: StepLogItem[];
  errorMessage?: string;
  createdAtLabel: string;
}

export interface SecretStatus {
  provider: string;
  configured: boolean;
  maskedHint: string;
  accountLabel?: string;
  authMode: 'api_key' | 'oauth2' | 'webhook';
  updatedAt: string;
}

export interface OAuthProviderInfo {
  id: string;
  label: string;
  callbackUrl: string;
  docsUrl: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  appConfigured: boolean;
  connected: boolean;
}

export interface IntegrationModuleDef {
  id: string;
  name: string;
  category: 'social' | 'workspace' | 'messaging' | 'ai' | 'developer';
  description: string;
  authType: 'oauth2' | 'api_key' | 'webhook' | 'server_managed';
  oauthProviderId?: string;
  fields: Array<{
    key: string;
    label: string;
    placeholder: string;
    secret?: boolean;
  }>;
  capabilities: string[];
  docsUrl: string;
}

export interface TemplateItem {
  id: string;
  name: string;
  category:
    | 'Social Media Automation'
    | 'AI Automation'
    | 'Email Automation'
    | 'Business Automation'
    | 'Productivity'
    | 'Data Management'
    | 'Developer Tools';
  description: string;
  requiredIntegrations: string[];
  setupInstructions: string[];
  nodes: SerializedNode[];
  edges: SerializedEdge[];
  variables?: Record<string, string>;
}

export interface ScheduleRecordItem {
  id: string;
  ownerId: string;
  workflowId: string;
  workflowName: string;
  cadence: 'once' | 'daily' | 'weekly' | 'monthly' | 'interval';
  intervalMinutes: number;
  timeOfDay: string;
  timezone: string;
  active: boolean;
  nextRunAt: string;
}

export interface WebhookRecordItem {
  id: string;
  ownerId: string;
  name: string;
  workflowId: string;
  workflowName: string;
  active: boolean;
  hitCount: number;
  hasSecret: boolean;
}

export interface ApiKeyValuePair {
  key: string;
  value: string;
  enabled: boolean;
}

export interface ApiRequestRecordItem {
  id: string;
  ownerId: string;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers: ApiKeyValuePair[];
  params: ApiKeyValuePair[];
  body: string;
  authType: 'none' | 'bearer' | 'api_key' | 'basic';
  lastStatus?: number;
  lastDurationMs?: number;
}

export interface UserSettings {
  displayName: string;
  email: string;
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  soundVolume: number;
  timezone: string;
  language: string;
  notificationsEnabled: boolean;
}

export interface AuditLogItem {
  id: string;
  action: string;
  resourceType: string;
  summary: string;
  createdAtLabel: string;
}
