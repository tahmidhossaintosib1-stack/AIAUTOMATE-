import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  ApiRequestRecordItem,
  AuditLogItem,
  ExecutionRecord,
  ScheduleRecordItem,
  UserSettings,
  WebhookRecordItem,
  WorkflowRecord,
} from '../types/automation.ts';

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return clean || `id_${Date.now()}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    // Preserve Firestore FieldValue sentinels (e.g., serverTimestamp()), Date, Timestamp, etc.
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val !== undefined) {
      result[key] = stripUndefinedDeep(val);
    }
  }
  return result as T;
}

function sanitizeNodesForFirestore(nodes: WorkflowRecord['nodes']): WorkflowRecord['nodes'] {
  return (Array.isArray(nodes) ? nodes : []).slice(0, 60).map((n) =>
    stripUndefinedDeep({
      id: String(n.id),
      type: String(n.type || 'flowxNode'),
      position: {
        x: Number.isFinite(n.position?.x) ? Number(n.position.x) : 0,
        y: Number.isFinite(n.position?.y) ? Number(n.position.y) : 0,
      },
      data: n.data,
    })
  );
}

function sanitizeEdgesForFirestore(edges: WorkflowRecord['edges']): WorkflowRecord['edges'] {
  return (Array.isArray(edges) ? edges : []).slice(0, 120).map((e) =>
    stripUndefinedDeep({
      id: String(e.id),
      source: String(e.source),
      target: String(e.target),
      ...(e.sourceHandle !== undefined ? { sourceHandle: e.sourceHandle } : {}),
      ...(e.targetHandle !== undefined ? { targetHandle: e.targetHandle } : {}),
      ...(e.label !== undefined ? { label: e.label } : {}),
      ...(e.animated !== undefined ? { animated: Boolean(e.animated) } : {}),
    })
  );
}

function formatTs(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') return new Date(ts).toLocaleString();
  if (typeof (ts as Timestamp)?.toDate === 'function') {
    return (ts as Timestamp).toDate().toLocaleString();
  }
  return 'Just now';
}

export async function ensureUserProfile(uid: string, email: string, displayName: string): Promise<UserSettings> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    const ref = doc(db, 'users', safeUid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        displayName: String(data['displayName'] || displayName || 'Workspace Owner'),
        email: String(data['email'] || email),
        theme: data['theme'] === 'light' ? 'light' : 'dark',
        soundEnabled: data['soundEnabled'] !== false,
        soundVolume: typeof data['soundVolume'] === 'number' ? data['soundVolume'] : 0.45,
        timezone: String(data['timezone'] || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
        language: String(data['language'] || 'en'),
        notificationsEnabled: data['notificationsEnabled'] !== false,
      };
    }

    const defaults: UserSettings = {
      displayName: displayName || email.split('@')[0] || 'Workspace Owner',
      email,
      theme: 'dark',
      soundEnabled: true,
      soundVolume: 0.45,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      language: 'en',
      notificationsEnabled: true,
    };

    await setDoc(
      ref,
      stripUndefinedDeep({
        uid: safeUid,
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return defaults;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(uid: string, settings: UserSettings): Promise<void> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  try {
    await updateDoc(
      doc(db, 'users', safeUid),
      stripUndefinedDeep({
        displayName: settings.displayName.slice(0, 120),
        theme: settings.theme,
        soundEnabled: settings.soundEnabled,
        soundVolume: Math.min(1, Math.max(0, settings.soundVolume)),
        timezone: settings.timezone.slice(0, 64),
        language: settings.language.slice(0, 16),
        notificationsEnabled: settings.notificationsEnabled,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function listWorkflows(uid: string): Promise<WorkflowRecord[]> {
  try {
    const q = query(collection(db, 'workflows'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data['ownerId']),
        name: String(data['name'] || 'Untitled Workflow'),
        description: String(data['description'] || ''),
        status: (data['status'] as WorkflowRecord['status']) || 'draft',
        version: Number(data['version'] || 1),
        nodes: Array.isArray(data['nodes']) ? data['nodes'] : [],
        edges: Array.isArray(data['edges']) ? data['edges'] : [],
        variables: (data['variables'] as Record<string, string>) || {},
        runCount: Number(data['runCount'] || 0),
        lastRunStatus: (data['lastRunStatus'] as WorkflowRecord['lastRunStatus']) || 'none',
        lastRunAt: data['lastRunAt'] ? String(data['lastRunAt']) : undefined,
        updatedAtLabel: formatTs(data['updatedAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'workflows');
  }
}

export async function saveWorkflow(uid: string, wf: WorkflowRecord, isNew: boolean): Promise<void> {
  const id = sanitizeId(wf.id);
  const path = `workflows/${id}`;
  try {
    const ref = doc(db, 'workflows', id);
    const common = stripUndefinedDeep({
      name: (wf.name || '').slice(0, 120) || 'Untitled Workflow',
      description: (wf.description || '').slice(0, 500),
      status: wf.status || 'draft',
      version: Math.max(1, Number(wf.version || 1)),
      nodes: sanitizeNodesForFirestore(wf.nodes),
      edges: sanitizeEdgesForFirestore(wf.edges),
      variables: wf.variables || {},
      runCount: Math.max(0, Number(wf.runCount || 0)),
      lastRunStatus: wf.lastRunStatus || 'none',
      ...(wf.lastRunAt ? { lastRunAt: String(wf.lastRunAt).slice(0, 64) } : {}),
      updatedAt: serverTimestamp(),
    });
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        ...common,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, common);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteWorkflowDoc(id: string): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'workflows', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `workflows/${safeId}`);
  }
}

export async function listExecutions(uid: string): Promise<ExecutionRecord[]> {
  try {
    const q = query(
      collection(db, 'executions'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data['ownerId']),
        workflowId: String(data['workflowId']),
        workflowName: String(data['workflowName']),
        triggerType: String(data['triggerType'] || 'manual'),
        status: data['status'] === 'failed' ? 'failed' : 'success',
        durationMs: Number(data['durationMs'] || 0),
        logs: Array.isArray(data['logs']) ? data['logs'] : [],
        errorMessage: data['errorMessage'] ? String(data['errorMessage']) : undefined,
        createdAtLabel: formatTs(data['createdAt']),
      };
    });
  } catch {
    // Fallback without orderBy index if composite index isn't built yet
    try {
      const qFallback = query(collection(db, 'executions'), where('ownerId', '==', uid), limit(50));
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data['ownerId']),
          workflowId: String(data['workflowId']),
          workflowName: String(data['workflowName']),
          triggerType: String(data['triggerType'] || 'manual'),
          status: data['status'] === 'failed' ? 'failed' : 'success',
          durationMs: Number(data['durationMs'] || 0),
          logs: Array.isArray(data['logs']) ? data['logs'] : [],
          errorMessage: data['errorMessage'] ? String(data['errorMessage']) : undefined,
          createdAtLabel: formatTs(data['createdAt']),
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'executions');
    }
  }
}

export async function recordExecution(uid: string, exec: ExecutionRecord): Promise<void> {
  const id = sanitizeId(exec.id);
  try {
    await setDoc(
      doc(db, 'executions', id),
      stripUndefinedDeep({
        ownerId: uid,
        workflowId: sanitizeId(exec.workflowId),
        workflowName: (exec.workflowName || 'Workflow').slice(0, 120),
        triggerType: (exec.triggerType || 'manual').slice(0, 64),
        status: exec.status,
        durationMs: Math.max(0, Number(exec.durationMs || 0)),
        logs: (Array.isArray(exec.logs) ? exec.logs : []).slice(0, 60),
        ...(exec.errorMessage ? { errorMessage: exec.errorMessage.slice(0, 1000) } : {}),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `executions/${id}`);
  }
}

export async function listWebhooks(uid: string): Promise<WebhookRecordItem[]> {
  try {
    const q = query(collection(db, 'webhooks'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data['ownerId']),
        name: String(data['name']),
        workflowId: String(data['workflowId']),
        workflowName: String(data['workflowName'] || ''),
        active: Boolean(data['active']),
        hitCount: Number(data['hitCount'] || 0),
        hasSecret: Boolean(data['hasSecret']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'webhooks');
  }
}

export async function saveWebhookDoc(uid: string, item: WebhookRecordItem, isNew: boolean): Promise<void> {
  const id = sanitizeId(item.id);
  try {
    const ref = doc(db, 'webhooks', id);
    const common = stripUndefinedDeep({
      name: (item.name || 'Webhook').slice(0, 120),
      workflowId: sanitizeId(item.workflowId),
      workflowName: (item.workflowName || '').slice(0, 120),
      active: Boolean(item.active),
      hitCount: Math.max(0, Number(item.hitCount || 0)),
      hasSecret: Boolean(item.hasSecret),
      updatedAt: serverTimestamp(),
    });
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        ...common,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, common);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `webhooks/${id}`);
  }
}

export async function deleteWebhookDoc(id: string): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'webhooks', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `webhooks/${safeId}`);
  }
}

export async function listApiRequests(uid: string): Promise<ApiRequestRecordItem[]> {
  try {
    const q = query(collection(db, 'apiRequests'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data['ownerId']),
        name: String(data['name']),
        method: (data['method'] as ApiRequestRecordItem['method']) || 'GET',
        url: String(data['url'] || ''),
        headers: Array.isArray(data['headers']) ? data['headers'] : [],
        params: Array.isArray(data['params']) ? data['params'] : [],
        body: String(data['body'] || ''),
        authType: (data['authType'] as ApiRequestRecordItem['authType']) || 'none',
        lastStatus: typeof data['lastStatus'] === 'number' ? data['lastStatus'] : undefined,
        lastDurationMs: typeof data['lastDurationMs'] === 'number' ? data['lastDurationMs'] : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'apiRequests');
  }
}

export async function saveApiRequestDoc(uid: string, item: ApiRequestRecordItem, isNew: boolean): Promise<void> {
  const id = sanitizeId(item.id);
  try {
    const ref = doc(db, 'apiRequests', id);
    const common = stripUndefinedDeep({
      name: (item.name || 'API Request').slice(0, 120),
      method: item.method,
      url: (item.url || '').slice(0, 1000),
      headers: (Array.isArray(item.headers) ? item.headers : []).slice(0, 30),
      params: (Array.isArray(item.params) ? item.params : []).slice(0, 30),
      body: (item.body || '').slice(0, 20000),
      authType: item.authType || 'none',
      ...(typeof item.lastStatus === 'number' ? { lastStatus: item.lastStatus } : {}),
      ...(typeof item.lastDurationMs === 'number' ? { lastDurationMs: item.lastDurationMs } : {}),
      updatedAt: serverTimestamp(),
    });
    if (isNew) {
      await setDoc(ref, { ownerId: uid, ...common, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, common);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `apiRequests/${id}`);
  }
}

export async function deleteApiRequestDoc(id: string): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'apiRequests', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `apiRequests/${safeId}`);
  }
}

export async function listSchedules(uid: string): Promise<ScheduleRecordItem[]> {
  try {
    const q = query(collection(db, 'schedules'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data['ownerId']),
        workflowId: String(data['workflowId']),
        workflowName: String(data['workflowName']),
        cadence: (data['cadence'] as ScheduleRecordItem['cadence']) || 'daily',
        intervalMinutes: Number(data['intervalMinutes'] || 60),
        timeOfDay: String(data['timeOfDay'] || '08:00'),
        timezone: String(data['timezone'] || 'UTC'),
        active: Boolean(data['active']),
        nextRunAt: String(data['nextRunAt'] || ''),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'schedules');
  }
}

export async function saveScheduleDoc(uid: string, item: ScheduleRecordItem, isNew: boolean): Promise<void> {
  const id = sanitizeId(item.id);
  try {
    const ref = doc(db, 'schedules', id);
    const common = stripUndefinedDeep({
      workflowId: sanitizeId(item.workflowId),
      workflowName: (item.workflowName || 'Workflow').slice(0, 120),
      cadence: item.cadence,
      intervalMinutes: Math.max(1, Math.min(43200, item.intervalMinutes || 60)),
      timeOfDay: (item.timeOfDay || '08:00').slice(0, 16),
      timezone: (item.timezone || 'UTC').slice(0, 64),
      active: Boolean(item.active),
      nextRunAt: (item.nextRunAt || '').slice(0, 64),
      updatedAt: serverTimestamp(),
    });
    if (isNew) {
      await setDoc(ref, { ownerId: uid, ...common, createdAt: serverTimestamp() });
    } else {
      await updateDoc(ref, common);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `schedules/${id}`);
  }
}

export async function deleteScheduleDoc(id: string): Promise<void> {
  const safeId = sanitizeId(id);
  try {
    await deleteDoc(doc(db, 'schedules', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `schedules/${safeId}`);
  }
}

export async function recordAuditLog(uid: string, action: string, resourceType: string, summary: string): Promise<void> {
  const id = `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(
      doc(db, 'auditLogs', id),
      stripUndefinedDeep({
        ownerId: uid,
        action: action.slice(0, 80),
        resourceType: resourceType.slice(0, 64),
        summary: summary.slice(0, 300),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function listAuditLogs(uid: string): Promise<AuditLogItem[]> {
  try {
    const q = query(collection(db, 'auditLogs'), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        action: String(data['action']),
        resourceType: String(data['resourceType']),
        summary: String(data['summary']),
        createdAtLabel: formatTs(data['createdAt']),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}
