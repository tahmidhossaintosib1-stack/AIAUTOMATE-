import { useState } from 'react';
import { Download, Save, Shield, Trash2, Volume2 } from 'lucide-react';
import type { AuditLogItem, SecretStatus, UserSettings, WorkflowRecord } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface SettingsViewProps {
  settings: UserSettings;
  secrets: SecretStatus[];
  auditLogs: AuditLogItem[];
  workflows: WorkflowRecord[];
  isSignedIn: boolean;
  onSaveSettings: (next: UserSettings) => Promise<void>;
  onDeleteSecret: (provider: string) => Promise<void>;
  onSignIn: () => void;
}

export function SettingsView({
  settings,
  secrets,
  auditLogs,
  workflows,
  isSignedIn,
  onSaveSettings,
  onDeleteSecret,
  onSignIn,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(null);
    soundEngine.click();
    try {
      await onSaveSettings(draft);
      setSavedMsg('Settings saved successfully.');
      soundEngine.success();
    } catch {
      soundEngine.error();
      setSavedMsg('Could not persist settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = () => {
    soundEngine.click();
    const backup = {
      exportedAt: new Date().toISOString(),
      platform: 'FLOWX AUTOMATE',
      settings: draft,
      workflows,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flowx_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 max-w-[1160px] mx-auto space-y-6">
      {/* User Profile & Appearance */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Profile, Appearance & Localization
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage workspace identity, dark/light theme, timezone, and notification preferences.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>

        {savedMsg && <div className="text-xs font-medium text-cyan-500">{savedMsg}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Display Name</label>
            <input
              type="text"
              value={draft.displayName}
              onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Account Email</label>
            <input
              type="email"
              value={draft.email || (isSignedIn ? '' : 'Not signed in')}
              disabled
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0D111D] text-xs text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Theme</label>
            <select
              value={draft.theme}
              onChange={(e) => setDraft({ ...draft, theme: e.target.value as 'dark' | 'light' })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
            >
              <option value="dark">Dark Mode (Default)</option>
              <option value="light">Light Mode</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Timezone</label>
            <select
              value={draft.timezone}
              onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
            >
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="America/Los_Angeles">America/Los_Angeles</option>
              <option value="Europe/London">Europe/London</option>
              <option value="Asia/Dhaka">Asia/Dhaka</option>
              <option value="Asia/Tokyo">Asia/Tokyo</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Language</label>
            <select
              value={draft.language}
              onChange={(e) => setDraft({ ...draft, language: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
            >
              <option value="en">English (US)</option>
              <option value="bn">Bangla</option>
              <option value="es">Spanish</option>
              <option value="de">German</option>
            </select>
          </div>

          <div className="flex items-center justify-between pt-5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Execution Notifications
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.notificationsEnabled}
              onClick={() => setDraft({ ...draft, notificationsEnabled: !draft.notificationsEnabled })}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
                draft.notificationsEnabled ? 'bg-cyan-500' : 'bg-slate-600'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  draft.notificationsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Sound Settings */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-cyan-500" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Sound Feedback & Volume
            </h3>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={draft.soundEnabled}
            onClick={() => {
              const nextEnabled = !draft.soundEnabled;
              setDraft({ ...draft, soundEnabled: nextEnabled });
              soundEngine.configure(nextEnabled, draft.soundVolume);
              if (nextEnabled) soundEngine.click();
            }}
            className={`w-10 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
              draft.soundEnabled ? 'bg-cyan-500' : 'bg-slate-600'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                draft.soundEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Master Volume</span>
              <span className="font-mono tabular-nums">{Math.round(draft.soundVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={draft.soundVolume}
              onChange={(e) => {
                const vol = Number(e.target.value);
                setDraft({ ...draft, soundVolume: vol });
                soundEngine.configure(draft.soundEnabled, vol);
              }}
              className="w-full accent-cyan-500"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => soundEngine.click()}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Test Click
            </button>
            <button
              type="button"
              onClick={() => soundEngine.success()}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Test Success
            </button>
            <button
              type="button"
              onClick={() => soundEngine.error()}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Test Error
            </button>
            <button
              type="button"
              onClick={() => soundEngine.notification()}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Test Alert
            </button>
          </div>
        </div>
      </div>

      {/* Encrypted Vault Credentials & Data Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-500" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Encrypted Server Credentials
            </h3>
          </div>

          {!isSignedIn ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sign in with Google to view and manage your AES-256 encrypted API keys and OAuth tokens.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Sign In with Google
              </button>
            </div>
          ) : secrets.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No personal API keys or OAuth connections stored yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {secrets.map((s) => (
                <div key={s.provider} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{s.provider}</div>
                    <div className="font-mono text-slate-500">
                      {s.authMode} · {s.maskedHint}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteSecret(s.provider)}
                    className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    title="Revoke credential"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Security Audit & Data Backup
            </h3>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Audit trail events appear here when you create workflows, rotate credentials, or update schedules.
              </p>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {auditLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="text-xs flex items-center justify-between gap-2">
                    <span className="text-slate-700 dark:text-slate-300 truncate">{log.summary}</span>
                    <span className="text-[11px] text-slate-400 shrink-0">{log.createdAtLabel}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Export workflows & preferences (secrets excluded)
            </span>
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Backup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
