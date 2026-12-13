import { LogIn, LogOut, Moon, Plus, Sun, Volume2, VolumeX } from 'lucide-react';
import type { NavSection } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface TopBarProps {
  activeSection: NavSection;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isSignedIn: boolean;
  isDemoMode: boolean;
  onToggleDemoMode: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onCreateWorkflow: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  builder: 'Workflow Builder',
  ai: 'AI Automation',
  integrations: 'Integrations',
  social: 'Social Media',
  templates: 'Templates',
  scheduler: 'Scheduler',
  api: 'API Manager',
  webhooks: 'Webhooks',
  history: 'Execution History',
  analytics: 'Analytics',
  settings: 'Settings',
};

export function TopBar({
  activeSection,
  theme,
  onToggleTheme,
  soundEnabled,
  onToggleSound,
  isSignedIn,
  isDemoMode,
  onToggleDemoMode,
  onSignIn,
  onSignOut,
  onCreateWorkflow,
}: TopBarProps) {
  return (
    <header className="h-16 px-6 flex items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-[#0D111D]/85 backdrop-blur-md sticky top-0 z-20">
      {/* Zone 1: Current Section Title */}
      <div className="flex items-center gap-3 min-w-0">
        <h1 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
          {SECTION_TITLES[activeSection]}
        </h1>
        {!isSignedIn && (
          <button
            type="button"
            onClick={() => {
              soundEngine.click();
              onToggleDemoMode();
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isDemoMode
                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
            }`}
          >
            {isDemoMode ? 'Demo Mode: On' : 'Enable Demo Mode'}
          </button>
        )}
      </div>

      {/* Zone 2 & 3: Workspace Controls & Primary CTA */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onToggleSound();
          }}
          title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.click();
            onToggleTheme();
          }}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {isSignedIn ? (
          <button
            type="button"
            onClick={() => {
              soundEngine.click();
              onSignOut();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              soundEngine.click();
              onSignIn();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.click();
            onCreateWorkflow();
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 text-white text-xs font-semibold hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          New Workflow
        </button>
      </div>
    </header>
  );
}
