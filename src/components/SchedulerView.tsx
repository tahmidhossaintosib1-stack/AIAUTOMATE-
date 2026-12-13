import { useState } from 'react';
import { CalendarClock, Pause, Play, Plus, Trash2 } from 'lucide-react';
import type { ScheduleRecordItem, WorkflowRecord } from '../types/automation.ts';
import { soundEngine } from '../utils/sound.ts';

interface SchedulerViewProps {
  schedules: ScheduleRecordItem[];
  workflows: WorkflowRecord[];
  defaultTimezone: string;
  onCreateSchedule: (item: ScheduleRecordItem) => Promise<void>;
  onToggleSchedule: (item: ScheduleRecordItem) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
}

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dhaka',
  'Asia/Tokyo',
  'Asia/Singapore',
];

export function SchedulerView({
  schedules,
  workflows,
  defaultTimezone,
  onCreateSchedule,
  onToggleSchedule,
  onDeleteSchedule,
}: SchedulerViewProps) {
  const [workflowId, setWorkflowId] = useState(workflows[0]?.id || '');
  const [cadence, setCadence] = useState<ScheduleRecordItem['cadence']>('daily');
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [timeOfDay, setTimeOfDay] = useState('08:00');
  const [timezone, setTimezone] = useState(defaultTimezone || 'UTC');
  const [saving, setSaving] = useState(false);

  const computePreviewNext = (): string => {
    const now = new Date();
    if (cadence === 'interval') {
      return new Date(now.getTime() + Math.max(1, intervalMinutes) * 60_000).toISOString();
    }
    const [hh, mm] = timeOfDay.split(':').map((v) => Number(v) || 0);
    const next = new Date(now);
    next.setHours(hh, mm, 0, 0);
    if (next.getTime() <= now.getTime()) {
      if (cadence === 'weekly') next.setDate(next.getDate() + 7);
      else if (cadence === 'monthly') next.setMonth(next.getMonth() + 1);
      else next.setDate(next.getDate() + 1);
    }
    return next.toISOString();
  };

  const handleAdd = async () => {
    const wf = workflows.find((w) => w.id === (workflowId || workflows[0]?.id));
    if (!wf) return;
    setSaving(true);
    soundEngine.click();
    try {
      await onCreateSchedule({
        id: `sch_${Date.now().toString(36)}`,
        ownerId: '',
        workflowId: wf.id,
        workflowName: wf.name,
        cadence,
        intervalMinutes,
        timeOfDay,
        timezone,
        active: true,
        nextRunAt: computePreviewNext(),
      });
      soundEngine.success();
    } catch {
      soundEngine.error();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-[1280px] mx-auto space-y-6">
      {/* Create Schedule Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <CalendarClock className="w-5 h-5 text-cyan-500" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Create Scheduled Automation
          </h2>
        </div>

        {workflows.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Save a workflow in the Workflow Builder first, then attach a recurring or one-time schedule here.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Workflow</label>
              <select
                value={workflowId || workflows[0]?.id || ''}
                onChange={(e) => setWorkflowId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs font-medium text-slate-900 dark:text-white"
              >
                {workflows.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Cadence</label>
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as ScheduleRecordItem['cadence'])}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs font-medium text-slate-900 dark:text-white"
              >
                <option value="once">One-Time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="interval">Custom Interval</option>
              </select>
            </div>

            {cadence === 'interval' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Every (Minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={43200}
                  value={intervalMinutes}
                  onChange={(e) => setIntervalMinutes(Number(e.target.value) || 15)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white tabular-nums"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Run Time</label>
                <input
                  type="time"
                  value={timeOfDay}
                  onChange={(e) => setTimeOfDay(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141B2D] text-xs text-slate-900 dark:text-white"
              >
                {TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleAdd()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {saving ? 'Scheduling...' : 'Add Schedule'}
            </button>
          </div>
        )}
      </div>

      {/* Active Schedules Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Scheduled Jobs ({schedules.length})
          </h3>
        </div>

        {schedules.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No scheduled jobs active yet. Create a schedule above to trigger background executions.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3 font-medium">Workflow</th>
                  <th className="px-6 py-3 font-medium">Cadence</th>
                  <th className="px-6 py-3 font-medium">Timezone</th>
                  <th className="px-6 py-3 font-medium">Next Execution</th>
                  <th className="px-6 py-3 font-medium">State</th>
                  <th className="px-6 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {schedules.map((sch) => (
                  <tr key={sch.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-white">
                      {sch.workflowName}
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 dark:text-slate-300 capitalize">
                      {sch.cadence === 'interval' ? `Every ${sch.intervalMinutes}m` : `${sch.cadence} · ${sch.timeOfDay}`}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-slate-500 dark:text-slate-400">
                      {sch.timezone}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {sch.nextRunAt ? new Date(sch.nextRunAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-6 py-3.5">
                      <span
                        className={`font-medium ${
                          sch.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'
                        }`}
                      >
                        {sch.active ? 'Active' : 'Paused'}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.click();
                          void onToggleSchedule(sch);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {sch.active ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        {sch.active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.click();
                          void onDeleteSchedule(sch.id);
                        }}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer align-middle"
                        title="Delete schedule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
