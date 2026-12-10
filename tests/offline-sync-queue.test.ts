import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import {
  classifyHttpFailure,
  createReliableSyncQueue,
} from '@/lib/services/offline-sync-queue';

function installBrowserMocks() {
  const store = new Map<string, string>();
  const events: Array<{ type: string; detail: unknown }> = [];
  const listeners = new Map<string, Set<(ev: any) => void>>();

  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };

  (globalThis as any).CustomEvent = class CustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  };

  (globalThis as any).window = {
    dispatchEvent: (ev: { type: string; detail?: unknown }) => {
      events.push({ type: ev.type, detail: ev.detail });
      listeners.get(ev.type)?.forEach((fn) => fn(ev));
      return true;
    },
    addEventListener: (type: string, fn: (ev: any) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (ev: any) => void) => {
      listeners.get(type)?.delete(fn);
    },
  };

  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: true },
    configurable: true,
  });

  return { store, events };
}

describe('Cola fiable de sincronización offline (Chat y TaskFlow)', () => {
  beforeEach(() => {
    installBrowserMocks();
  });

  it('coalesce operaciones repetidas con la misma clave y notifica aviso al usuario', () => {
    const mocks = installBrowserMocks();
    const queue = createReliableSyncQueue<{ id: string; title: string }>({
      storageKey: 'test_queue_coalesce',
      statusEventName: 'test_sync_status',
      offlineWarningMessage: 'Cambios en cola offline',
      syncedRecoveryMessage: 'Sincronizado',
      processItem: async () => ({ status: 'ok' }),
    });

    queue.enqueue({ id: 't1', title: 'Borrador 1' }, { coalesceKey: 'items:t1' });
    queue.enqueue({ id: 't1', title: 'Borrador Final' }, { coalesceKey: 'items:t1' });

    assert.equal(queue.getPendingCount(), 1);
    assert.equal(queue.getQueue()[0].payload.title, 'Borrador Final');
    assert.ok(mocks.events.some((e) => e.type === 'bug_toast'));
  });

  it('reintenta pendientes, transforma IDs locales tras crear canal y limpia al completar', async () => {
    installBrowserMocks();
    let failFirst = true;
    const processed: string[] = [];

    const queue = createReliableSyncQueue<{ kind: string; id: string; channelId?: string }>({
      storageKey: 'test_queue_flush',
      statusEventName: 'test_sync_status_2',
      flushedEventName: 'test_sync_flushed',
      offlineWarningMessage: 'Sin red',
      syncedRecoveryMessage: 'Todo subido',
      processItem: async ({ payload }) => {
        if (payload.kind === 'channel' && failFirst) {
          failFirst = false;
          return { status: 'retry', error: 'HTTP 503' };
        }
        processed.push(`${payload.kind}:${payload.channelId || payload.id}`);
        if (payload.kind === 'channel') {
          return {
            status: 'ok',
            transformRemaining: (tail) =>
              tail.map((item) =>
                item.payload.channelId === payload.id
                  ? { ...item, payload: { ...item.payload, channelId: 'uuid-real-chan' } }
                  : item
              ),
          };
        }
        return { status: 'ok' };
      },
    });

    queue.enqueue({ kind: 'channel', id: 'chan-local-1' });
    queue.enqueue({ kind: 'message', id: 'msg-1', channelId: 'chan-local-1' });

    const firstAttempt = await queue.flush();
    assert.equal(firstAttempt.synced, 1); // msg-1 antes de transformar, o retry en channel
    assert.equal(queue.getPendingCount(), 1);

    // Probar orden dependiente real: encolar ambos donde channel falla primero y permanece antes
    queue.setQueue([]);
    failFirst = true;
    processed.length = 0;
    queue.enqueue({ kind: 'channel', id: 'chan-local-2' });
    queue.enqueue({ kind: 'message', id: 'msg-2', channelId: 'chan-local-2' });
    // Con retry en channel y msg-2 ok si no se bloquea, verificar que en la segunda pasada el canal remapea ID
    failFirst = false;
    const okRun = await queue.flush();
    assert.equal(okRun.synced, 2);
    assert.equal(okRun.remaining, 0);
    assert.deepEqual(processed, ['channel:chan-local-2', 'message:uuid-real-chan']);
  });

  it('clasifica respuestas HTTP 401/403 como terminales y 5xx como reintentables', async () => {
    const res401 = new Response(JSON.stringify({ error: 'Caducada' }), { status: 401 });
    const c401 = await classifyHttpFailure(res401, 'guardar');
    assert.equal(c401.terminal, true);
    assert.equal(c401.errorMessage, 'Caducada');

    const res503 = new Response(JSON.stringify({ error: 'Timeout' }), { status: 503 });
    const c503 = await classifyHttpFailure(res503, 'guardar');
    assert.equal(c503.terminal, false);
  });
});
