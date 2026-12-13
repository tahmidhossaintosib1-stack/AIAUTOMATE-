import { motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bot,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Globe2,
  History,
  LayoutDashboard,
  Layers,
  PlugZap,
  Settings,
  Share2,
  Webhook,
  Workflow,
} from 'lucide-react';
import type { NavSection } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  userEmail?: string | null;
  userName?: string | null;
  isDemoMode: boolean;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'builder', label: 'Workflow Builder', icon: Workflow },
  { id: 'ai', label: 'AI Automation', icon: Bot },
  { id: 'integrations', label: 'Integrations', icon: PlugZap },
  { id: 'social', label: 'Social Media', icon: Share2 },
  { id: 'templates', label: 'Templates', icon: Layers },
  { id: 'scheduler', label: 'Scheduler', icon: CalendarClock },
  { id: 'api', label: 'API Manager', icon: Globe2 },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
  { id: 'history', label: 'Execution History', icon: History },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelect,
  collapsed,
  onToggleCollapse,
  userEmail,
  userName,
  isDemoMode,
}: SidebarProps) {
  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 76 : 256 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="h-screen sticky top-0 shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0D111D] select-none z-30"
    >
      {/* Brand Lockup */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 via-blue-600 to-violet-600 flex items-center justify-center text-white shrink-0 shadow-sm">
            <Cpu className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                FLOWX AUTOMATE
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
                Automate Everything
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            soundEngine.click();
            onToggleCollapse();
          }}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                soundEngine.click();
                onSelect(item.id);
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors relative cursor-pointer ${
                active
                  ? 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/10'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/50'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="sidebarActiveIndicator"
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-500/10 via-blue-500/10 to-violet-500/10 pointer-events-none"
                />
              )}
              <Icon className="w-4 h-4 shrink-0 relative z-10" />
              {!collapsed && (
                <span className="whitespace-nowrap truncate relative z-10">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-900/80">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-white text-xs font-semibold shrink-0">
            {userName ? userName.slice(0, 2).toUpperCase() : isDemoMode ? 'DM' : 'FX'}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {userName || (isDemoMode ? 'Demo Workspace' : 'Guest Session')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {userEmail || (isDemoMode ? 'Demo Mode Active' : 'Sign in to sync')}
              </div>
            </div>
          )}
          {!collapsed && !userEmail && (
            <Activity className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          )}
        </div>
      </div>
    </motion.aside>
  );
}
