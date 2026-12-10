import { TaskFlowItem, TaskList, DEFAULT_TASK_LISTS } from '@/lib/calendar-export';
import { SEED_TASKFLOW_ITEMS, STORAGE_KEY_ITEMS_V2 } from '@/lib/taskflow-data';
import { PostItItem } from '@/types/postit';
import {
  classifyHttpFailure,
  createReliableSyncQueue,
} from '@/lib/services/offline-sync-queue';

export const STORAGE_KEY_LISTS_V1 = 'bug_taskflow_lists_v1';
export const STORAGE_KEY_POSTITS_V1 = 'bug_taskflow_postits_v1';
const TASKFLOW_SYNC_QUEUE_KEY = 'bug_taskflow_sync_queue_v1';
export const TASKFLOW_SYNC_STATUS_EVENT = 'bug_taskflow_sync_status_changed';
export const TASKFLOW_QUEUE_FLUSHED_EVENT = 'bug_taskflow_queue_flushed';

type TaskflowResource = 'items' | 'lists' | 'postits';

type TaskflowQueuedOp =
  | {
      kind: 'upsert';
      resource: TaskflowResource;
      records: Array<Record<string, unknown>>;
    }
  | {
      kind: 'delete';
      resource: TaskflowResource;
      id: string;
    };

const taskflowSyncQueue = createReliableSyncQueue<TaskflowQueuedOp>({
  storageKey: TASKFLOW_SYNC_QUEUE_KEY,
  statusEventName: TASKFLOW_SYNC_STATUS_EVENT,
  flushedEventName: TASKFLOW_QUEUE_FLUSHED_EVENT,
  offlineWarningMessage:
    'Sin conexión estable en TaskFlow: cambios guardados localmente y pendientes de reintento automático.',
  syncedRecoveryMessage: 'Cambios pendientes de TaskFlow sincronizados con la nube.',
  processItem: async ({ payload }) => {
    if (payload.kind === 'upsert') {
      const res = await fetch('/api/data/taskflow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: payload.resource,
          records: payload.records,
        }),
      });
      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'guardar datos en TaskFlow');
        return fail.terminal
          ? { status: 'fatal', error: fail.errorMessage }
          : { status: 'retry', error: fail.errorMessage };
      }
      return { status: 'ok' };
    }

    const res = await fetch(
      `/api/data/taskflow?resource=${payload.resource}&id=${encodeURIComponent(payload.id)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      const fail = await classifyHttpFailure(res, 'eliminar elemento en TaskFlow');
      return fail.terminal
        ? { status: 'fatal', error: fail.errorMessage }
        : { status: 'retry', error: fail.errorMessage };
    }
    return { status: 'ok' };
  },
});

export function getPendingTaskflowSyncCount(): number {
  return taskflowSyncQueue.getPendingCount();
}

export async function syncPendingTaskflowOperations(): Promise<{
  synced: number;
  remaining: number;
}> {
  return taskflowSyncQueue.flush();
}

export function initTaskflowSyncListeners(onStatusChange?: (count: number) => void): () => void {
  return taskflowSyncQueue.initListeners(onStatusChange);
}

async function fetchTaskflowResource(resource: TaskflowResource): Promise<any[] | null> {
  const res = await fetch(`/api/data/taskflow?resource=${resource}`, { cache: 'no-store' });
  const json = await res.json();
  if (res.ok && json?.success && Array.isArray(json.rows)) {
    return json.rows;
  }
  return null;
}

async function upsertTaskflowResource(
  resource: TaskflowResource,
  records: Array<Record<string, unknown>>,
  coalesceKey?: string
): Promise<void> {
  if (records.length === 0) return;

  const op: TaskflowQueuedOp = { kind: 'upsert', resource, records };
  try {
    const res = await fetch('/api/data/taskflow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resource, records }),
    });
    if (!res.ok) {
      const fail = await classifyHttpFailure(res, `guardar ${resource} en TaskFlow`);
      if (fail.terminal) {
        taskflowSyncQueue.notifyFatal(fail.errorMessage);
      } else {
        taskflowSyncQueue.enqueue(op, {
          coalesceKey: coalesceKey || `batch:${resource}`,
        });
      }
    }
  } catch {
    taskflowSyncQueue.enqueue(op, {
      coalesceKey: coalesceKey || `batch:${resource}`,
    });
  }
}

async function deleteTaskflowResource(resource: TaskflowResource, id: string): Promise<void> {
  // Si existía una subida pendiente del mismo registro, cancelarla y ajustar lotes en cola
  taskflowSyncQueue.updateRemaining((entry) => {
    if (entry.payload.kind !== 'upsert' || entry.payload.resource !== resource) return entry;
    if (entry.coalesceKey === `${resource}:${id}`) return null;
    const filtered = entry.payload.records.filter((r) => String(r.id || '') !== id);
    if (filtered.length === 0) return null;
    return { ...entry, payload: { ...entry.payload, records: filtered } };
  });

  const op: TaskflowQueuedOp = { kind: 'delete', resource, id };
  try {
    const res = await fetch(
      `/api/data/taskflow?resource=${resource}&id=${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      const fail = await classifyHttpFailure(res, `eliminar ${resource} en TaskFlow`);
      if (fail.terminal) {
        taskflowSyncQueue.notifyFatal(fail.errorMessage);
      } else {
        taskflowSyncQueue.enqueue(op, { coalesceKey: `del:${resource}:${id}` });
      }
    }
  } catch {
    taskflowSyncQueue.enqueue(op, { coalesceKey: `del:${resource}:${id}` });
  }
}

// ==============================================================================
// 1. TRANSFORMADORES: TAREAS (TaskFlowItem <-> Supabase taskflow_items)
// ==============================================================================

function toSupabaseItemPayload(item: TaskFlowItem): Record<string, unknown> {
  return {
    id: item.id,
    type: item.type || 'task',
    title: item.title,
    description: item.description || null,
    company_id: item.companyId && item.companyId.trim() !== '' ? item.companyId.trim() : null,
    company_name: item.companyName || 'Brain Up Interno',
    status: item.status || 'todo',
    priority: item.priority || 'media',
    color_strip: item.colorStrip || 'purple',
    custom_color: item.customColor || null,
    list_id: item.listId || null,
    reschedule_mode: item.rescheduleMode || 'manual',
    auto_reschedule: Boolean(item.autoReschedule),
    reschedule_days: item.rescheduleDays ?? 1,
    date: item.date,
    start_time: item.startTime || null,
    end_time: item.endTime || null,
    location: item.location || null,
    meeting_url: item.meetingUrl || null,
    estimated_hours: item.estimatedHours ? Number(item.estimatedHours) : 0,
    created_by: item.createdBy || 'Equipo Brain Up',
    created_by_name: item.createdByName || null,
    is_shared: item.isShared !== undefined ? Boolean(item.isShared) : true,
    assignees: Array.isArray(item.assignees) ? item.assignees : ['Todos'],
    created_at: item.createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function fromSupabaseItem(row: any): TaskFlowItem {
  return {
    id: row.id,
    type: row.type || 'task',
    title: row.title,
    description: row.description || undefined,
    companyId: row.company_id || undefined,
    companyName: row.company_name || 'Brain Up Interno',
    status: row.status || 'todo',
    priority: row.priority || undefined,
    colorStrip: row.color_strip || undefined,
    customColor: row.custom_color || undefined,
    listId: row.list_id || undefined,
    rescheduleMode: row.reschedule_mode || 'manual',
    autoReschedule: Boolean(row.auto_reschedule),
    rescheduleDays: row.reschedule_days ?? 1,
    date: typeof row.date === 'string' ? row.date.split('T')[0] : row.date,
    startTime: row.start_time || undefined,
    endTime: row.end_time || undefined,
    location: row.location || undefined,
    meetingUrl: row.meeting_url || undefined,
    estimatedHours: row.estimated_hours ? Number(row.estimated_hours) : undefined,
    createdBy: row.created_by || 'Equipo Brain Up',
    createdByName: row.created_by_name || undefined,
    isShared: row.is_shared !== undefined ? Boolean(row.is_shared) : true,
    assignees: Array.isArray(row.assignees) ? row.assignees : ['Todos'],
    createdAt: row.created_at || new Date().toISOString(),
  };
}

function hasPendingResourceInQueue(resource: TaskflowResource): boolean {
  return taskflowSyncQueue.getQueue().some((q) => q.payload.resource === resource);
}

/**
 * Carga tareas y reuniones desde Supabase (priorizando cambios locales pendientes si la cola aún está activa).
 */
export async function getTaskFlowItemsFromDb(): Promise<TaskFlowItem[]> {
  if (hasPendingResourceInQueue('items')) {
    await syncPendingTaskflowOperations();
  }

  if (!hasPendingResourceInQueue('items')) {
    try {
      const data = await fetchTaskflowResource('items');
      if (data) {
        if (data.length > 0) {
          const parsed = data.map(fromSupabaseItem);
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY_ITEMS_V2, JSON.stringify(parsed));
          }
          return parsed;
        } else {
          await upsertTaskflowResource('items', SEED_TASKFLOW_ITEMS.map(toSupabaseItemPayload));
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY_ITEMS_V2, JSON.stringify(SEED_TASKFLOW_ITEMS));
          }
          return SEED_TASKFLOW_ITEMS;
        }
      }
    } catch (err) {
      console.warn('Aviso al cargar tareas de servidor, usando local:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_ITEMS_V2);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
  }

  return SEED_TASKFLOW_ITEMS;
}

/**
 * Guarda o actualiza una tarea en Supabase (o en cola local fiable) y en localStorage.
 */
export async function saveTaskFlowItemToDb(
  item: TaskFlowItem,
  allItems?: TaskFlowItem[]
): Promise<TaskFlowItem> {
  if (typeof window !== 'undefined' && allItems) {
    try {
      localStorage.setItem(STORAGE_KEY_ITEMS_V2, JSON.stringify(allItems));
      window.dispatchEvent(new CustomEvent('bug_taskflow_updated'));
    } catch (e) {
      console.error(e);
    }
  }

  const payload = toSupabaseItemPayload(item);
  await upsertTaskflowResource('items', [payload], `items:${item.id}`);
  return item;
}

/**
 * Guarda una lista completa de tareas en Supabase (o cola local fiable) y en localStorage.
 */
export async function batchSaveTaskFlowItemsToDb(items: TaskFlowItem[]): Promise<void> {
  if (!items || items.length === 0) return;

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_ITEMS_V2, JSON.stringify(items));
      window.dispatchEvent(new CustomEvent('bug_taskflow_updated'));
    } catch (e) {
      console.error(e);
    }
  }

  await upsertTaskflowResource('items', items.map(toSupabaseItemPayload), 'batch:items');
}

/**
 * Elimina una tarea por ID en Supabase (con cola fiable ante desconexión) y localmente.
 */
export async function deleteTaskFlowItemFromDb(
  id: string,
  remainingItems?: TaskFlowItem[]
): Promise<void> {
  if (typeof window !== 'undefined' && remainingItems) {
    try {
      localStorage.setItem(STORAGE_KEY_ITEMS_V2, JSON.stringify(remainingItems));
      window.dispatchEvent(new CustomEvent('bug_taskflow_updated'));
    } catch (e) {
      console.error(e);
    }
  }

  await deleteTaskflowResource('items', id);
}

// ==============================================================================
// 2. TRANSFORMADORES: LISTAS (TaskList <-> Supabase taskflow_lists)
// ==============================================================================

export async function getTaskListsFromDb(): Promise<TaskList[]> {
  if (hasPendingResourceInQueue('lists')) {
    await syncPendingTaskflowOperations();
  }

  if (!hasPendingResourceInQueue('lists')) {
    try {
      const data = await fetchTaskflowResource('lists');
      if (data) {
        if (data.length > 0) {
          const parsed: TaskList[] = data.map((d) => ({
            id: d.id,
            name: d.name,
            color: d.color,
            createdAt: d.created_at,
          }));
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY_LISTS_V1, JSON.stringify(parsed));
          }
          return parsed;
        } else {
          const payloads = DEFAULT_TASK_LISTS.map((l) => ({
            id: l.id,
            name: l.name,
            color: l.color,
          }));
          await upsertTaskflowResource('lists', payloads, 'batch:lists');
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY_LISTS_V1, JSON.stringify(DEFAULT_TASK_LISTS));
          }
          return DEFAULT_TASK_LISTS;
        }
      }
    } catch (err) {
      console.warn('Aviso al cargar listas de servidor:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_LISTS_V1);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {}
  }

  return DEFAULT_TASK_LISTS;
}

export async function saveTaskListToDb(list: TaskList, allLists?: TaskList[]): Promise<void> {
  if (typeof window !== 'undefined' && allLists) {
    try {
      localStorage.setItem(STORAGE_KEY_LISTS_V1, JSON.stringify(allLists));
    } catch {}
  }

  await upsertTaskflowResource(
    'lists',
    [{ id: list.id, name: list.name, color: list.color }],
    `lists:${list.id}`
  );
}

// ==============================================================================
// 3. TRANSFORMADORES: POST-ITS (PostItItem <-> Supabase taskflow_postits)
// ==============================================================================

function toSupabasePostItPayload(p: PostItItem): Record<string, unknown> {
  return {
    id: p.id,
    title: p.title,
    content: p.content || '',
    color: p.color || 'yellow',
    target_date: p.targetDate,
    target_time: p.targetTime || '09:00',
    reminders: Array.isArray(p.reminders) ? p.reminders : [],
    is_pinned: Boolean(p.isPinned),
    is_completed: Boolean(p.isCompleted),
    pos_x: p.posX ?? 0,
    pos_y: p.posY ?? 0,
    width: p.width ?? 260,
    height: p.height ?? 220,
    z_index: p.zIndex ?? 1,
    size_preset: p.sizePreset || 'medium',
    created_at: p.createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function fromSupabasePostIt(row: any): PostItItem {
  return {
    id: row.id,
    title: row.title,
    content: row.content || '',
    color: row.color || 'yellow',
    targetDate: typeof row.target_date === 'string' ? row.target_date.split('T')[0] : row.target_date,
    targetTime: row.target_time || '09:00',
    reminders: Array.isArray(row.reminders) ? row.reminders : [],
    createdAt: row.created_at || new Date().toISOString(),
    isPinned: Boolean(row.is_pinned),
    isCompleted: Boolean(row.is_completed),
    posX: row.pos_x !== null ? Number(row.pos_x) : undefined,
    posY: row.pos_y !== null ? Number(row.pos_y) : undefined,
    width: row.width !== null ? Number(row.width) : undefined,
    height: row.height !== null ? Number(row.height) : undefined,
    zIndex: row.z_index !== null ? Number(row.z_index) : undefined,
    sizePreset: row.size_preset || 'medium',
  };
}

/**
 * Carga post-its desde Supabase preservando pendientes en cola local.
 */
export async function getPostItsFromDb(seedFallback: PostItItem[]): Promise<PostItItem[]> {
  if (hasPendingResourceInQueue('postits')) {
    await syncPendingTaskflowOperations();
  }

  if (!hasPendingResourceInQueue('postits')) {
    try {
      const data = await fetchTaskflowResource('postits');
      if (data) {
        if (data.length > 0) {
          const parsed = data.map(fromSupabasePostIt);
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY_POSTITS_V1, JSON.stringify(parsed));
          }
          return parsed;
        } else if (seedFallback.length > 0) {
          await upsertTaskflowResource(
            'postits',
            seedFallback.map(toSupabasePostItPayload),
            'batch:postits'
          );
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_KEY_POSTITS_V1, JSON.stringify(seedFallback));
          }
          return seedFallback;
        }
      }
    } catch (err) {
      console.warn('Aviso cargando post-its de servidor:', err);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_POSTITS_V1);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
  }

  return seedFallback;
}

/**
 * Guarda o actualiza un post-it en Supabase (o cola fiable) y localmente.
 */
export async function savePostItToDb(postIt: PostItItem, allPostIts?: PostItItem[]): Promise<void> {
  if (typeof window !== 'undefined' && allPostIts) {
    try {
      localStorage.setItem(STORAGE_KEY_POSTITS_V1, JSON.stringify(allPostIts));
      window.dispatchEvent(new CustomEvent('bug_postits_updated'));
    } catch (e) {
      console.error(e);
    }
  }

  await upsertTaskflowResource('postits', [toSupabasePostItPayload(postIt)], `postits:${postIt.id}`);
}

/**
 * Guarda un lote de post-its en Supabase (o cola fiable).
 */
export async function batchSavePostItsToDb(postIts: PostItItem[]): Promise<void> {
  if (!postIts || postIts.length === 0) return;

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_POSTITS_V1, JSON.stringify(postIts));
      window.dispatchEvent(new CustomEvent('bug_postits_updated'));
    } catch (e) {
      console.error(e);
    }
  }

  await upsertTaskflowResource('postits', postIts.map(toSupabasePostItPayload), 'batch:postits');
}

/**
 * Elimina un post-it por ID en Supabase (o cola fiable) y localmente.
 */
export async function deletePostItFromDb(
  id: string,
  remainingPostIts?: PostItItem[]
): Promise<void> {
  if (typeof window !== 'undefined' && remainingPostIts) {
    try {
      localStorage.setItem(STORAGE_KEY_POSTITS_V1, JSON.stringify(remainingPostIts));
      window.dispatchEvent(new CustomEvent('bug_postits_updated'));
    } catch (e) {
      console.error(e);
    }
  }

  await deleteTaskflowResource('postits', id);
}
