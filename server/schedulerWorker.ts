import { runWorkflowGraph, type WorkflowEdgeInput, type WorkflowNodeInput, type WorkflowExecutionResult } from './workflowEngine.ts';

export type ScheduleCadence = 'once' | 'daily' | 'weekly' | 'monthly' | 'interval';

export interface ServerScheduleJob {
  id: string;
  uid: string;
  workflowId: string;
  workflowName: string;
  cadence: ScheduleCadence;
  intervalMinutes: number;
  timeOfDay: string; // HH:mm
  timezone: string;
  active: boolean;
  nextRunAt: string;
  lastRunAt?: string;
  lastStatus?: 'success' | 'failed';
  lastError?: string;
  nodes: WorkflowNodeInput[];
  edges: WorkflowEdgeInput[];
  variables?: Record<string, unknown>;
}

export interface QueuedRunRecord {
  id: string;
  uid: string;
  scheduleId: string;
  workflowId: string;
  workflowName: string;
  result: WorkflowExecutionResult;
  completedAt: string;
}

const globalWorker = globalThis as typeof globalThis & {
  __flowxSchedules?: Map<string, ServerScheduleJob>;
  __flowxRecentRuns?: QueuedRunRecord[];
  __flowxWorkerInterval?: ReturnType<typeof setInterval>;
};

const schedules = (globalWorker.__flowxSchedules ??= new Map());
const recentBackgroundRuns = (globalWorker.__flowxRecentRuns ??= []);

export function computeNextRunIso(cadence: ScheduleCadence, intervalMinutes: number, timeOfDay = '08:00'): string {
  const now = new Date();
  if (cadence === 'interval') {
    const mins = Math.max(1, intervalMinutes || 15);
    return new Date(now.getTime() + mins * 60_000).toISOString();
  }
  const [hh, mm] = timeOfDay.split(':').map((v) => Number(v) || 0);
  const candidate = new Date(now);
  candidate.setHours(hh, mm, 0, 0);

  if (cadence === 'once') {
    if (candidate.getTime() <= now.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate.toISOString();
  }
  if (cadence === 'daily') {
    if (candidate.getTime() <= now.getTime()) candidate.setDate(candidate.getDate() + 1);
    return candidate.toISOString();
  }
  if (cadence === 'weekly') {
    if (candidate.getTime() <= now.getTime()) candidate.setDate(candidate.getDate() + 7);
    return candidate.toISOString();
  }
  // monthly
  if (candidate.getTime() <= now.getTime()) candidate.setMonth(candidate.getMonth() + 1);
  return candidate.toISOString();
}

export function upsertScheduleJob(job: Omit<ServerScheduleJob, 'nextRunAt'> & { nextRunAt?: string }): ServerScheduleJob {
  const nextRunAt = job.nextRunAt || computeNextRunIso(job.cadence, job.intervalMinutes, job.timeOfDay);
  const fullJob: ServerScheduleJob = { ...job, nextRunAt };
  schedules.set(job.id, fullJob);
  return fullJob;
}

export function removeScheduleJob(id: string, uid: string): boolean {
  const existing = schedules.get(id);
  if (!existing || existing.uid !== uid) return false;
  schedules.delete(id);
  return true;
}

export function getUserScheduleJobs(uid: string): ServerScheduleJob[] {
  return Array.from(schedules.values()).filter((j) => j.uid === uid);
}

export function getRecentBackgroundRuns(uid: string): QueuedRunRecord[] {
  return recentBackgroundRuns.filter((r) => r.uid === uid).slice(0, 25);
}

async function processDueSchedules(): Promise<void> {
  const nowMs = Date.now();
  for (const job of schedules.values()) {
    if (!job.active) continue;
    const dueMs = new Date(job.nextRunAt).getTime();
    if (Number.isNaN(dueMs) || dueMs > nowMs) continue;

    // Advance nextRunAt immediately to prevent overlapping triggers
    if (job.cadence === 'once') {
      job.active = false;
    } else {
      job.nextRunAt = computeNextRunIso(job.cadence, job.intervalMinutes, job.timeOfDay);
    }

    try {
      const result = await runWorkflowGraph({
        nodes: job.nodes,
        edges: job.edges,
        uid: job.uid,
        variables: job.variables,
        initialInput: { scheduled: true, scheduleId: job.id },
      });
      job.lastRunAt = result.finishedAt;
      job.lastStatus = result.status;
      job.lastError = result.errorMessage;
      recentBackgroundRuns.unshift({
        id: `bg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        uid: job.uid,
        scheduleId: job.id,
        workflowId: job.workflowId,
        workflowName: job.workflowName,
        result,
        completedAt: result.finishedAt,
      });
      if (recentBackgroundRuns.length > 200) recentBackgroundRuns.length = 200;
    } catch (err) {
      job.lastRunAt = new Date().toISOString();
      job.lastStatus = 'failed';
      job.lastError = err instanceof Error ? err.message : String(err);
    }
  }
}

export function startSchedulerWorker(): void {
  if (globalWorker.__flowxWorkerInterval) return;
  globalWorker.__flowxWorkerInterval = setInterval(() => {
    void processDueSchedules();
  }, 15_000);
}
