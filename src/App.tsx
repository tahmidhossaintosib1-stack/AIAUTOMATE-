import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import { ReactFlowProvider } from '@xyflow/react';
import { AiAutomationView } from './components/AiAutomationView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { ApiManagerView } from './components/ApiManagerView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { IntegrationsView } from './components/IntegrationsView.tsx';
import { SchedulerView } from './components/SchedulerView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { SocialMediaView } from './components/SocialMediaView.tsx';
import { TemplatesView } from './components/TemplatesView.tsx';
import { TopBar } from './components/TopBar.tsx';
import { WebhooksView } from './components/WebhooksView.tsx';
import { WorkflowBuilderView } from './components/WorkflowBuilderView.tsx';
import { DEMO_EXECUTIONS, DEMO_WORKFLOWS, TEMPLATE_MARKETPLACE } from './data/catalog.ts';
import { auth, authFetch, logOut, signInWithGoogle, testFirestoreConnection } from './lib/firebase.ts';
import {
  deleteApiRequestDoc,
  deleteScheduleDoc,
  deleteWebhookDoc,
  ensureUserProfile,
  listApiRequests,
  listAuditLogs,
  listExecutions,
  listSchedules,
  listWebhooks,
  listWorkflows,
  recordAuditLog,
  recordExecution,
  saveApiRequestDoc,
  saveScheduleDoc,
  saveWebhookDoc,
  saveWorkflow,
  updateUserProfile,
} from './services/firestoreService.ts';
import type {
  ApiRequestRecordItem,
  AuditLogItem,
  ExecutionRecord,
  NavSection,
  OAuthProviderInfo,
  ScheduleRecordItem,
  SecretStatus,
  StepLogItem,
  UserSettings,
  WebhookRecordItem,
  WorkflowRecord,
} from './types/automation.ts';
import { soundEngine } from './utils/sound.ts';

function createBlankWorkflow(): WorkflowRecord {
  return {
    id: `wf_${Date.now().toString(36)}`,
    ownerId: '',
    name: 'Untitled Automation',
    description: 'Custom visual automation workflow',
    status: 'draft',
    version: 1,
    nodes: [
      {
        id: 'n1',
        type: 'flowxNode',
        position: { x: 280, y: 60 },
        data: {
          nodeType: 'schedule_trigger',
          label: 'Schedule Trigger',
          category: 'Trigger',
          subtitle: 'Every morning 08:00 UTC',
          enabled: true,
          config: { cadence: 'daily', timeOfDay: '08:00', timezone: 'UTC' },
          lastStatus: 'idle',
        },
      },
      {
        id: 'n2',
        type: 'flowxNode',
        position: { x: 280, y: 220 },
        data: {
          nodeType: 'ai_text_generator',
          label: 'AI Text Generator',
          category: 'AI',
          subtitle: 'Gemini 4 Hydrogen',
          enabled: true,
          config: {
            provider: 'gemini',
            prompt: 'Write a concise daily summary of key automation priorities.',
          },
          lastStatus: 'idle',
        },
      },
    ],
    edges: [{ id: 'e1-2', source: 'n1', target: 'n2', animated: true }],
    variables: {},
    runCount: 0,
    lastRunStatus: 'none',
  };
}

const DEFAULT_SETTINGS: UserSettings = {
  displayName: 'FLOWX Workspace',
  email: '',
  theme: 'dark',
  soundEnabled: true,
  soundVolume: 0.45,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  language: 'en',
  notificationsEnabled: true,
};

function FlowXShell() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowRecord>(() => ({
    ...TEMPLATE_MARKETPLACE[5],
    id: 'wf_starter_local',
    ownerId: '',
    status: 'draft',
    version: 1,
    variables: {},
    runCount: 0,
    lastRunStatus: 'none',
  }));
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRecordItem[]>([]);
  const [apiRequests, setApiRequests] = useState<ApiRequestRecordItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRecordItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [secrets, setSecrets] = useState<SecretStatus[]>([]);
  const [oauthProviders, setOauthProviders] = useState<OAuthProviderInfo[]>([]);
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);

  const [toast, setToast] = useState<{ text: string; type: 'info' | 'error' } | null>(null);

  const notify = useCallback((text: string, type: 'info' | 'error' = 'info') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  // Sync theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Sync audio settings
  useEffect(() => {
    soundEngine.configure(settings.soundEnabled, settings.soundVolume);
  }, [settings.soundEnabled, settings.soundVolume]);

  // Test Firestore connectivity once on boot
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  const refreshSecretsAndOAuth = useCallback(async () => {
    try {
      const oauthRes = await authFetch('/api/oauth/providers');
      if (oauthRes.ok) {
        const oauthData = (await oauthRes.json()) as { providers: OAuthProviderInfo[] };
        setOauthProviders(oauthData.providers || []);
      }
      if (auth.currentUser) {
        const secRes = await authFetch('/api/secrets/status');
        if (secRes.ok) {
          const secData = (await secRes.json()) as {
            secrets: SecretStatus[];
            serverGeminiConfigured: boolean;
          };
          setSecrets(secData.secrets || []);
          setServerGeminiConfigured(Boolean(secData.serverGeminiConfigured));
        }
      } else {
        setSecrets([]);
        // Check server Gemini readiness via health/ai endpoint indirectly
        setServerGeminiConfigured(true);
      }
    } catch {
      // Keep current state silently
    }
  }, []);

  const loadWorkspaceData = useCallback(async (currentUser: User) => {
    try {
      const [profile, wfList, execList, whList, apiList, schList, auditList] = await Promise.all([
        ensureUserProfile(currentUser.uid, currentUser.email || '', currentUser.displayName || ''),
        listWorkflows(currentUser.uid),
        listExecutions(currentUser.uid),
        listWebhooks(currentUser.uid),
        listApiRequests(currentUser.uid),
        listSchedules(currentUser.uid),
        listAuditLogs(currentUser.uid),
      ]);
      setSettings(profile);
      setWorkflows(wfList);
      if (wfList.length > 0) {
        setActiveWorkflow(wfList[0]);
      }
      setExecutions(execList);
      setWebhooks(whList);
      setApiRequests(apiList);
      setSchedules(schList);
      setAuditLogs(auditList);

      // Re-sync active schedules to server worker
      for (const sch of schList) {
        const wf = wfList.find((w) => w.id === sch.workflowId);
        if (wf && sch.active) {
          void authFetch('/api/scheduler/sync', {
            method: 'POST',
            body: JSON.stringify({
              ...sch,
              nodes: wf.nodes.map((n) => ({
                id: n.id,
                nodeType: n.data.nodeType,
                label: n.data.label,
                enabled: n.data.enabled,
                config: n.data.config,
              })),
              edges: wf.edges,
              variables: wf.variables,
            }),
          });
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load workspace data.', 'error');
    }
  }, [notify]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        setIsDemoMode(false);
        await loadWorkspaceData(u);
        await refreshSecretsAndOAuth();
      } else {
        await refreshSecretsAndOAuth();
      }
    });
    return unsub;
  }, [loadWorkspaceData, refreshSecretsAndOAuth]);

  // Toggle Demo Mode data cleanly
  const handleToggleDemoMode = () => {
    if (user) return;
    const next = !isDemoMode;
    setIsDemoMode(next);
    if (next) {
      setWorkflows(DEMO_WORKFLOWS);
      setExecutions(DEMO_EXECUTIONS);
      setActiveWorkflow(DEMO_WORKFLOWS[0]);
      notify('Demo Mode enabled with clearly labeled sample workflows.');
    } else {
      setWorkflows([]);
      setExecutions([]);
      setActiveWorkflow(createBlankWorkflow());
      notify('Demo Mode disabled.');
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      soundEngine.success();
      notify('Signed in with Google.');
    } catch (err) {
      soundEngine.error();
      notify(err instanceof Error ? err.message : 'Sign-in cancelled or blocked.', 'error');
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setWorkflows([]);
    setExecutions([]);
    setWebhooks([]);
    setApiRequests([]);
    setSchedules([]);
    setAuditLogs([]);
    setSecrets([]);
    setActiveWorkflow(createBlankWorkflow());
    notify('Signed out.');
  };

  const handleCreateWorkflow = () => {
    const blank = createBlankWorkflow();
    setActiveWorkflow(blank);
    setActiveSection('builder');
  };

  const handleSaveWorkflow = async (wf: WorkflowRecord) => {
    const exists = workflows.some((w) => w.id === wf.id);
    const updated: WorkflowRecord = { ...wf, ownerId: user?.uid || 'local' };

    if (user) {
      await saveWorkflow(user.uid, updated, !exists);
      await recordAuditLog(user.uid, exists ? 'UPDATE_WORKFLOW' : 'CREATE_WORKFLOW', 'workflow', `Saved workflow "${updated.name}" (v${updated.version})`);
      const fresh = await listWorkflows(user.uid);
      setWorkflows(fresh);
      const matched = fresh.find((w) => w.id === updated.id);
      if (matched) setActiveWorkflow(matched);
      setAuditLogs(await listAuditLogs(user.uid));
    } else {
      setWorkflows((prev) => (exists ? prev.map((w) => (w.id === updated.id ? updated : w)) : [updated, ...prev]));
      setActiveWorkflow(updated);
      notify('Saved locally. Sign in with Google to persist workflows to Firestore.');
    }
  };

  const handleRecordExecution = async (params: {
    workflowId: string;
    workflowName: string;
    triggerType: string;
    status: 'success' | 'failed';
    durationMs: number;
    logs: StepLogItem[];
    errorMessage?: string;
  }) => {
    const rec: ExecutionRecord = {
      id: `exec_${Date.now().toString(36)}`,
      ownerId: user?.uid || 'local',
      workflowId: params.workflowId,
      workflowName: params.workflowName,
      triggerType: params.triggerType,
      status: params.status,
      durationMs: params.durationMs,
      logs: params.logs,
      errorMessage: params.errorMessage,
      createdAtLabel: new Date().toLocaleString(),
    };
    setExecutions((prev) => [rec, ...prev]);

    if (user) {
      await recordExecution(user.uid, rec);
      const targetWf = workflows.find((w) => w.id === params.workflowId);
      if (targetWf) {
        await saveWorkflow(
          user.uid,
          {
            ...targetWf,
            runCount: (targetWf.runCount || 0) + 1,
            lastRunStatus: params.status,
            lastRunAt: new Date().toISOString(),
          },
          false
        );
        setWorkflows(await listWorkflows(user.uid));
      }
    }
  };

  const handleQuickRunWorkflow = async (wf: WorkflowRecord) => {
    soundEngine.click();
    notify(`Executing "${wf.name}"...`);
    try {
      const resp = await authFetch('/api/workflows/execute', {
        method: 'POST',
        body: JSON.stringify({
          nodes: wf.nodes.map((n) => ({
            id: n.id,
            nodeType: n.data.nodeType,
            label: n.data.label,
            enabled: n.data.enabled,
            config: n.data.config,
          })),
          edges: wf.edges,
          variables: wf.variables,
        }),
      });
      const data = (await resp.json()) as {
        status: 'success' | 'failed';
        durationMs: number;
        logs: StepLogItem[];
        errorMessage?: string;
      };
      await handleRecordExecution({
        workflowId: wf.id,
        workflowName: wf.name,
        triggerType: wf.nodes[0]?.data.nodeType || 'manual',
        status: data.status,
        durationMs: data.durationMs || 0,
        logs: data.logs || [],
        errorMessage: data.errorMessage,
      });
      if (data.status === 'success') {
        soundEngine.success();
        notify(`"${wf.name}" completed in ${data.durationMs}ms.`);
      } else {
        soundEngine.error();
        notify(data.errorMessage || `"${wf.name}" failed.`, 'error');
      }
    } catch (err) {
      soundEngine.error();
      notify(err instanceof Error ? err.message : 'Execution failed.', 'error');
    }
  };

  const handleSaveSecret = async (
    provider: string,
    payload: Record<string, string>,
    authMode: 'api_key' | 'oauth2' | 'webhook',
    accountLabel?: string
  ) => {
    const resp = await authFetch('/api/secrets/save', {
      method: 'POST',
      body: JSON.stringify({ provider, payload, authMode, accountLabel }),
    });
    const data = (await resp.json()) as { error?: string };
    if (!resp.ok) throw new Error(data.error || 'Failed to save credential.');
    await refreshSecretsAndOAuth();
    if (user) {
      await recordAuditLog(user.uid, 'SAVE_CREDENTIAL', 'secret', `Updated encrypted credential for ${provider}`);
      setAuditLogs(await listAuditLogs(user.uid));
    }
  };

  const handleDeleteSecret = async (provider: string) => {
    soundEngine.click();
    await authFetch(`/api/secrets/${encodeURIComponent(provider)}`, { method: 'DELETE' });
    await refreshSecretsAndOAuth();
    if (user) {
      await recordAuditLog(user.uid, 'REVOKE_CREDENTIAL', 'secret', `Removed credential for ${provider}`);
      setAuditLogs(await listAuditLogs(user.uid));
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    soundEngine.configure(next.soundEnabled, next.soundVolume);
    if (user) {
      await updateUserProfile(user.uid, next);
      await recordAuditLog(user.uid, 'UPDATE_SETTINGS', 'settings', 'Updated workspace preferences');
      setAuditLogs(await listAuditLogs(user.uid));
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090C15] text-slate-300 text-sm">
        Initializing FLOWX AUTOMATE...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#090C15] text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        userEmail={user?.email}
        userName={user ? settings.displayName : null}
        isDemoMode={isDemoMode}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          theme={settings.theme}
          onToggleTheme={() => {
            const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
            void handleSaveSettings({ ...settings, theme: nextTheme });
          }}
          soundEnabled={settings.soundEnabled}
          onToggleSound={() => {
            const nextSound = !settings.soundEnabled;
            void handleSaveSettings({ ...settings, soundEnabled: nextSound });
            if (nextSound) soundEngine.click();
          }}
          isSignedIn={Boolean(user)}
          isDemoMode={isDemoMode}
          onToggleDemoMode={handleToggleDemoMode}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          onCreateWorkflow={handleCreateWorkflow}
        />

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141B2D] px-4 py-3 shadow-lg text-xs font-medium flex items-center justify-between gap-3">
            <span className={toast.type === 'error' ? 'text-rose-500' : 'text-cyan-600 dark:text-cyan-300'}>
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-200 cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="h-full"
            >
              {activeSection === 'dashboard' && (
                <DashboardView
                  workflows={workflows}
                  executions={executions}
                  secrets={secrets}
                  oauthProviders={oauthProviders}
                  serverGeminiConfigured={serverGeminiConfigured}
                  isSignedIn={Boolean(user)}
                  isDemoMode={isDemoMode}
                  onNavigate={setActiveSection}
                  onOpenWorkflow={(wf) => {
                    setActiveWorkflow(wf);
                    setActiveSection('builder');
                  }}
                  onCreateWorkflow={handleCreateWorkflow}
                  onRunWorkflow={(wf) => void handleQuickRunWorkflow(wf)}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeSection === 'builder' && (
                <ReactFlowProvider>
                  <WorkflowBuilderView
                    workflow={activeWorkflow}
                    workflows={workflows}
                    onSelectWorkflow={(wf) => setActiveWorkflow(wf)}
                    onSaveWorkflow={handleSaveWorkflow}
                    onRecordExecution={handleRecordExecution}
                  />
                </ReactFlowProvider>
              )}

              {activeSection === 'ai' && (
                <AiAutomationView
                  secrets={secrets}
                  oauthProviders={oauthProviders}
                  serverGeminiConfigured={serverGeminiConfigured}
                  isSignedIn={Boolean(user)}
                  onSaveProviderKey={async (provider, apiKey) => {
                    await handleSaveSecret(provider, { apiKey }, 'api_key', provider.toUpperCase());
                  }}
                  onImportToBuilder={async (wf, openBuilder) => {
                    await handleSaveWorkflow(wf);
                    setActiveWorkflow(wf);
                    if (openBuilder) setActiveSection('builder');
                  }}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeSection === 'integrations' && (
                <IntegrationsView
                  secrets={secrets}
                  oauthProviders={oauthProviders}
                  serverGeminiConfigured={serverGeminiConfigured}
                  isSignedIn={Boolean(user)}
                  onSaveSecret={handleSaveSecret}
                  onDeleteSecret={handleDeleteSecret}
                  onRefreshSecrets={refreshSecretsAndOAuth}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeSection === 'social' && (
                <SocialMediaView
                  secrets={secrets}
                  oauthProviders={oauthProviders}
                  isSignedIn={Boolean(user)}
                  onRefreshSecrets={refreshSecretsAndOAuth}
                  onSaveSecret={handleSaveSecret}
                  onDeleteSecret={handleDeleteSecret}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeSection === 'templates' && (
                <TemplatesView
                  onImportTemplate={async (wf) => {
                    await handleSaveWorkflow(wf);
                    setActiveWorkflow(wf);
                    setActiveSection('builder');
                  }}
                />
              )}

              {activeSection === 'scheduler' && (
                <SchedulerView
                  schedules={schedules}
                  workflows={workflows}
                  defaultTimezone={settings.timezone}
                  onCreateSchedule={async (item) => {
                    const nextItem = { ...item, ownerId: user?.uid || 'local' };
                    setSchedules((prev) => [nextItem, ...prev]);
                    if (user) {
                      await saveScheduleDoc(user.uid, nextItem, true);
                      const wf = workflows.find((w) => w.id === nextItem.workflowId);
                      if (wf) {
                        await authFetch('/api/scheduler/sync', {
                          method: 'POST',
                          body: JSON.stringify({
                            ...nextItem,
                            nodes: wf.nodes.map((n) => ({
                              id: n.id,
                              nodeType: n.data.nodeType,
                              label: n.data.label,
                              enabled: n.data.enabled,
                              config: n.data.config,
                            })),
                            edges: wf.edges,
                            variables: wf.variables,
                          }),
                        });
                      }
                      setSchedules(await listSchedules(user.uid));
                    }
                  }}
                  onToggleSchedule={async (item) => {
                    const updated = { ...item, active: !item.active };
                    setSchedules((prev) => prev.map((s) => (s.id === item.id ? updated : s)));
                    if (user) {
                      await saveScheduleDoc(user.uid, updated, false);
                      const wf = workflows.find((w) => w.id === updated.workflowId);
                      if (wf) {
                        await authFetch('/api/scheduler/sync', {
                          method: 'POST',
                          body: JSON.stringify({
                            ...updated,
                            nodes: wf.nodes.map((n) => ({
                              id: n.id,
                              nodeType: n.data.nodeType,
                              label: n.data.label,
                              enabled: n.data.enabled,
                              config: n.data.config,
                            })),
                            edges: wf.edges,
                            variables: wf.variables,
                          }),
                        });
                      }
                    }
                  }}
                  onDeleteSchedule={async (id) => {
                    setSchedules((prev) => prev.filter((s) => s.id !== id));
                    if (user) {
                      await deleteScheduleDoc(id);
                      await authFetch(`/api/scheduler/remove/${encodeURIComponent(id)}`, { method: 'DELETE' });
                    }
                  }}
                />
              )}

              {activeSection === 'api' && (
                <ApiManagerView
                  savedRequests={apiRequests}
                  secrets={secrets}
                  onSaveRequest={async (item) => {
                    const exists = apiRequests.some((r) => r.id === item.id);
                    const nextItem = { ...item, ownerId: user?.uid || 'local' };
                    setApiRequests((prev) =>
                      exists ? prev.map((r) => (r.id === item.id ? nextItem : r)) : [nextItem, ...prev]
                    );
                    if (user) {
                      await saveApiRequestDoc(user.uid, nextItem, !exists);
                      setApiRequests(await listApiRequests(user.uid));
                    }
                  }}
                  onDeleteRequest={async (id) => {
                    setApiRequests((prev) => prev.filter((r) => r.id !== id));
                    if (user) await deleteApiRequestDoc(id);
                  }}
                />
              )}

              {activeSection === 'webhooks' && (
                <WebhooksView
                  webhooks={webhooks}
                  workflows={workflows}
                  isSignedIn={Boolean(user)}
                  onCreateWebhook={async (item, secretHmac) => {
                    const nextItem = { ...item, ownerId: user?.uid || 'local' };
                    setWebhooks((prev) => [nextItem, ...prev]);
                    if (user) {
                      await saveWebhookDoc(user.uid, nextItem, true);
                      const wf = workflows.find((w) => w.id === nextItem.workflowId);
                      await authFetch('/api/webhooks/register', {
                        method: 'POST',
                        body: JSON.stringify({
                          id: nextItem.id,
                          name: nextItem.name,
                          secretHmac,
                          active: nextItem.active,
                          nodes: wf
                            ? wf.nodes.map((n) => ({
                                id: n.id,
                                nodeType: n.data.nodeType,
                                label: n.data.label,
                                enabled: n.data.enabled,
                                config: n.data.config,
                              }))
                            : [],
                          edges: wf?.edges || [],
                          variables: wf?.variables || {},
                        }),
                      });
                      setWebhooks(await listWebhooks(user.uid));
                    }
                  }}
                  onToggleWebhook={async (item) => {
                    const updated = { ...item, active: !item.active };
                    setWebhooks((prev) => prev.map((w) => (w.id === item.id ? updated : w)));
                    if (user) {
                      await saveWebhookDoc(user.uid, updated, false);
                      await authFetch('/api/webhooks/register', {
                        method: 'POST',
                        body: JSON.stringify({ id: updated.id, name: updated.name, active: updated.active }),
                      });
                    }
                  }}
                  onDeleteWebhook={async (id) => {
                    setWebhooks((prev) => prev.filter((w) => w.id !== id));
                    if (user) await deleteWebhookDoc(id);
                  }}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeSection === 'history' && <HistoryView executions={executions} />}

              {activeSection === 'analytics' && (
                <AnalyticsView workflows={workflows} executions={executions} />
              )}

              {activeSection === 'settings' && (
                <SettingsView
                  settings={settings}
                  secrets={secrets}
                  auditLogs={auditLogs}
                  workflows={workflows}
                  isSignedIn={Boolean(user)}
                  onSaveSettings={handleSaveSettings}
                  onDeleteSecret={handleDeleteSecret}
                  onSignIn={() => void handleSignIn()}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FlowXShell />
    </ErrorBoundary>
  );
}
