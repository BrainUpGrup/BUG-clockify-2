'use client';

import { notify } from '@/lib/feedback';
import { safeGetLocalStorage, safeSetLocalStorage } from '@/lib/utils';

export interface ReliableQueueEntry<TPayload> {
  queueId: string;
  coalesceKey?: string;
  payload: TPayload;
  timestamp: number;
  attempts: number;
  lastError?: string;
}

export type SyncStepResult<TPayload> =
  | {
      status: 'ok';
      transformRemaining?: (remaining: Array<ReliableQueueEntry<TPayload>>) => Array<ReliableQueueEntry<TPayload>>;
    }
  | { status: 'retry'; error: string }
  | { status: 'fatal'; error: string };

export interface ReliableSyncQueueOptions<TPayload> {
  storageKey: string;
  statusEventName: string;
  flushedEventName?: string;
  offlineWarningMessage: string;
  syncedRecoveryMessage: string;
  processItem: (entry: ReliableQueueEntry<TPayload>) => Promise<SyncStepResult<TPayload>>;
}

export interface ReliableSyncQueue<TPayload> {
  getQueue: () => Array<ReliableQueueEntry<TPayload>>;
  setQueue: (queue: Array<ReliableQueueEntry<TPayload>>) => void;
  getPendingCount: () => number;
  enqueue: (payload: TPayload, opts?: { coalesceKey?: string; warnUser?: boolean }) => void;
  removeWhere: (predicate: (entry: ReliableQueueEntry<TPayload>) => boolean) => void;
  updateRemaining: (
    mapper: (entry: ReliableQueueEntry<TPayload>) => ReliableQueueEntry<TPayload> | null
  ) => void;
  notifyQueued: (customMessage?: string) => void;
  notifyFatal: (message: string) => void;
  flush: () => Promise<{ synced: number; remaining: number }>;
  initListeners: (onStatusChange?: (count: number) => void) => () => void;
}

/**
 * Factoría reutilizable de colas locales persistentes con reintento automático
 * al recuperar red o foco y aviso explícito al usuario (patrón Offline-First).
 */
export function createReliableSyncQueue<TPayload>(
  options: ReliableSyncQueueOptions<TPayload>
): ReliableSyncQueue<TPayload> {
  let isFlushing = false;
  let lastWarnAt = 0;

  const getQueue = (): Array<ReliableQueueEntry<TPayload>> => {
    if (typeof window === 'undefined') return [];
    return safeGetLocalStorage<Array<ReliableQueueEntry<TPayload>>>(options.storageKey, []);
  };

  const setQueue = (queue: Array<ReliableQueueEntry<TPayload>>): void => {
    if (typeof window === 'undefined') return;
    safeSetLocalStorage(options.storageKey, queue);
    window.dispatchEvent(
      new CustomEvent(options.statusEventName, { detail: { count: queue.length } })
    );
  };

  const getPendingCount = (): number => getQueue().length;

  const notifyQueued = (customMessage?: string) => {
    if (typeof window === 'undefined') return;
    const now = Date.now();
    if (now - lastWarnAt < 10000) return;
    lastWarnAt = now;
    notify(customMessage || options.offlineWarningMessage, {
      type: 'warning',
      duration: 5000,
    });
  };

  const notifyFatal = (message: string) => {
    if (typeof window === 'undefined') return;
    const now = Date.now();
    if (now - lastWarnAt < 6000) return;
    lastWarnAt = now;
    notify(message, { type: 'error', duration: 6000 });
  };

  const enqueue = (
    payload: TPayload,
    opts?: { coalesceKey?: string; warnUser?: boolean }
  ): void => {
    if (typeof window === 'undefined') return;
    const queue = getQueue();
    const newEntry: ReliableQueueEntry<TPayload> = {
      queueId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      coalesceKey: opts?.coalesceKey,
      payload,
      timestamp: Date.now(),
      attempts: 0,
    };

    if (opts?.coalesceKey) {
      const idx = queue.findIndex((item) => item.coalesceKey === opts.coalesceKey);
      if (idx >= 0) {
        queue[idx] = { ...queue[idx], payload, timestamp: Date.now() };
      } else {
        queue.push(newEntry);
      }
    } else {
      queue.push(newEntry);
    }

    setQueue(queue);
    if (opts?.warnUser !== false) {
      notifyQueued();
    }
  };

  const removeWhere = (
    predicate: (entry: ReliableQueueEntry<TPayload>) => boolean
  ): void => {
    if (typeof window === 'undefined') return;
    const queue = getQueue();
    const next = queue.filter((item) => !predicate(item));
    if (next.length !== queue.length) {
      setQueue(next);
    }
  };

  const updateRemaining = (
    mapper: (entry: ReliableQueueEntry<TPayload>) => ReliableQueueEntry<TPayload> | null
  ): void => {
    if (typeof window === 'undefined') return;
    const queue = getQueue();
    const next = queue
      .map(mapper)
      .filter((item): item is ReliableQueueEntry<TPayload> => item !== null);
    setQueue(next);
  };

  const flush = async (): Promise<{ synced: number; remaining: number }> => {
    if (typeof window === 'undefined') return { synced: 0, remaining: 0 };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { synced: 0, remaining: getPendingCount() };
    }
    if (isFlushing) {
      return { synced: 0, remaining: getPendingCount() };
    }

    const queue = getQueue();
    if (queue.length === 0) {
      return { synced: 0, remaining: 0 };
    }

    isFlushing = true;
    let syncedCount = 0;
    let remaining: Array<ReliableQueueEntry<TPayload>> = [];

    try {
      for (let i = 0; i < queue.length; i++) {
        const entry = queue[i];
        try {
          const result = await options.processItem(entry);
          if (result.status === 'ok') {
            syncedCount++;
            if (result.transformRemaining) {
              const tail = result.transformRemaining(queue.slice(i + 1));
              queue.splice(i + 1, queue.length - (i + 1), ...tail);
            }
          } else if (result.status === 'fatal') {
            notifyFatal(result.error);
          } else {
            remaining.push({
              ...entry,
              attempts: entry.attempts + 1,
              lastError: result.error,
            });
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Error de conexión';
          remaining.push({
            ...entry,
            attempts: entry.attempts + 1,
            lastError: msg,
          });
        }
      }
    } finally {
      setQueue(remaining);
      isFlushing = false;
    }

    if (syncedCount > 0 && remaining.length === 0) {
      notify(options.syncedRecoveryMessage, { type: 'success', duration: 3500 });
      if (options.flushedEventName) {
        window.dispatchEvent(new CustomEvent(options.flushedEventName));
      }
    }

    return { synced: syncedCount, remaining: remaining.length };
  };

  const initListeners = (onStatusChange?: (count: number) => void): (() => void) => {
    if (typeof window === 'undefined') return () => {};

    const syncStatus = () => {
      onStatusChange?.(getPendingCount());
    };

    const handleOnlineOrVisible = () => {
      if (
        (typeof navigator === 'undefined' || navigator.onLine) &&
        getPendingCount() > 0 &&
        document.visibilityState !== 'hidden'
      ) {
        flush().catch(() => {});
      }
    };

    window.addEventListener('online', handleOnlineOrVisible);
    window.addEventListener(options.statusEventName, syncStatus);
    document.addEventListener('visibilitychange', handleOnlineOrVisible);

    const intervalId = setInterval(() => {
      if (
        (typeof navigator === 'undefined' || navigator.onLine) &&
        getPendingCount() > 0
      ) {
        flush().catch(() => {});
      }
    }, 20000);

    if ((typeof navigator === 'undefined' || navigator.onLine) && getPendingCount() > 0) {
      setTimeout(() => {
        flush().catch(() => {});
      }, 600);
    }

    return () => {
      window.removeEventListener('online', handleOnlineOrVisible);
      window.removeEventListener(options.statusEventName, syncStatus);
      document.removeEventListener('visibilitychange', handleOnlineOrVisible);
      clearInterval(intervalId);
    };
  };

  return {
    getQueue,
    setQueue,
    getPendingCount,
    enqueue,
    removeWhere,
    updateRemaining,
    notifyQueued,
    notifyFatal,
    flush,
    initListeners,
  };
}

/** Clasifica un Response HTTP fallido en error recuperable (retry) o terminal (401/403/400). */
export async function classifyHttpFailure(
  res: Response,
  fallbackAction: string
): Promise<{ terminal: boolean; errorMessage: string }> {
  const json = await res.json().catch(() => null);
  const rawMsg = typeof json?.error === 'string' && json.error.trim() ? json.error.trim() : null;

  if (res.status === 401) {
    return {
      terminal: true,
      errorMessage: rawMsg || 'Tu sesión ha caducado. Inicia sesión de nuevo para guardar.',
    };
  }
  if (res.status === 403) {
    return {
      terminal: true,
      errorMessage: rawMsg || `Sin permisos en el servidor para ${fallbackAction}.`,
    };
  }
  if (res.status === 400 || res.status === 404 || res.status === 422) {
    return {
      terminal: true,
      errorMessage: rawMsg || `Datos inválidos al ${fallbackAction}.`,
    };
  }

  return {
    terminal: false,
    errorMessage: rawMsg || `Error HTTP ${res.status}`,
  };
}
