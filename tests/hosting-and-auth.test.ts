import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import {
  calculateDaysRemaining,
  getAlertUrgency,
  toSupabaseHostingPayload,
} from '@/lib/hosting-helpers';
import {
  deleteHostingService,
  getPendingHostingSyncCount,
  hostingSyncQueue,
  saveHostingService,
  syncPendingHostingOperations,
} from '@/lib/hosting-service';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import * as hostingRoute from '@/app/api/data/hosting/route';
import * as authSessionRoute from '@/app/api/auth/session/route';
import type { HostingService } from '@/types/hosting';

const TEST_ENV_BACKUP = { ...process.env };
const ORIG_FETCH = globalThis.fetch;
const ORIG_WINDOW = (globalThis as unknown as { window?: unknown }).window;
const ORIG_LOCAL_STORAGE = (globalThis as unknown as { localStorage?: unknown }).localStorage;

function installMockBrowserStorage() {
  const store = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    },
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
    CustomEvent: class CustomEventPolyfill {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
  };
  (globalThis as unknown as { window: unknown; localStorage: unknown; CustomEvent: unknown }).window = mockWindow;
  (globalThis as unknown as { localStorage: unknown }).localStorage = mockWindow.localStorage;
  (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = mockWindow.CustomEvent;
}

describe('Hosting Control (alertas, semilla servidor, cola offline) y Auth Session', () => {
  beforeEach(() => {
    installMockBrowserStorage();
    Object.assign(process.env, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: 'https://test-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret-value',
      SESSION_SECRET: 'test-session-secret-for-unit-tests-2026',
    });
  });

  afterEach(() => {
    globalThis.fetch = ORIG_FETCH;
    process.env = { ...TEST_ENV_BACKUP };
    (globalThis as unknown as { window?: unknown }).window = ORIG_WINDOW;
    (globalThis as unknown as { localStorage?: unknown }).localStorage = ORIG_LOCAL_STORAGE;
  });

  it('clasifica tramos de urgencia de vencimientos (expired, 7, 15, 30, 60, 90, future)', () => {
    assert.deepEqual(getAlertUrgency(-1), { urgency: 'expired', stageKey: null });
    assert.deepEqual(getAlertUrgency(0), { urgency: 'critical_7', stageKey: '7' });
    assert.deepEqual(getAlertUrgency(7), { urgency: 'critical_7', stageKey: '7' });
    assert.deepEqual(getAlertUrgency(15), { urgency: 'warning_15', stageKey: '15' });
    assert.deepEqual(getAlertUrgency(30), { urgency: 'notice_30', stageKey: '30' });
    assert.deepEqual(getAlertUrgency(60), { urgency: 'pre_60', stageKey: '60' });
    assert.deepEqual(getAlertUrgency(90), { urgency: 'pre_90', stageKey: '90' });
    assert.deepEqual(getAlertUrgency(91), { urgency: 'future', stageKey: null });

    const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const days = calculateDaysRemaining(futureDate);
    assert.ok(days >= 9 && days <= 11);
  });

  it('sanitiza parent_id y company_id vacíos en toSupabaseHostingPayload', () => {
    const sample: HostingService = {
      id: 'h-1',
      name: 'brainupgrup.com',
      service_type: 'Dominio',
      renewal_cycle: 'Anual',
      expiration_date: '2027-01-15',
      auto_renew: true,
      payment_method: 'Domiciliación',
      provider: 'Cdmon',
      parent_id: '  ',
      company_id: '',
      price_cost: 12,
      price_client: 30,
      status: 'active',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const payload = toSupabaseHostingPayload(sample);
    assert.equal(payload.parent_id, null);
    assert.equal(payload.company_id, null);
    assert.equal(payload.notification_stages['90'], false);
  });

  it('siembra los 153 servicios iniciales desde el servidor en GET /api/data/hosting si la tabla está vacía', async () => {
    const superAdminToken = await signSessionToken({
      id: '33333333-3333-4333-8333-333333333333',
      email: 'desarrollo@brainupgrup.com',
      role: 'superadmin',
      status: 'active',
    });

    let seedPostBatches = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || 'GET').toUpperCase();
      if (urlStr.includes('/rest/v1/hosting_services') && method === 'POST') {
        seedPostBatches++;
        return new Response(JSON.stringify([]), { status: 201, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const req = new NextRequest('http://localhost/api/data/hosting', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${superAdminToken}` },
    });
    const res = await hostingRoute.GET(req);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.seeded, true);
    assert.ok(Array.isArray(json.services) && json.services.length > 100);
    assert.ok(seedPostBatches >= 3);
  });

  it('encola fallos 503 en Hosting, cancela save al borrar y sincroniza al volver la red', async () => {
    hostingSyncQueue.setQueue([]);
    let serverOnline = false;

    globalThis.fetch = (async () => {
      if (!serverOnline) {
        return new Response(JSON.stringify({ error: 'Upstream unavailable' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const svc: HostingService = {
      id: 'h-offline-1',
      name: 'cliente-offline.es',
      service_type: 'Hosting',
      renewal_cycle: 'Anual',
      expiration_date: '2027-06-01',
      auto_renew: false,
      payment_method: 'Manual',
      provider: 'Cdmon',
      price_cost: 0,
      price_client: 0,
      status: 'active',
      created_at: '2026-12-14T00:00:00Z',
      updated_at: '2026-12-14T00:00:00Z',
    };

    await saveHostingService(svc);
    assert.equal(getPendingHostingSyncCount(), 1);

    // Si el usuario elimina el registro estando offline, reemplaza la operación pendiente por delete
    await deleteHostingService('h-offline-1');
    assert.equal(getPendingHostingSyncCount(), 1);
    assert.equal(hostingSyncQueue.getQueue()[0].payload.type, 'delete');

    serverOnline = true;
    const flushed = await syncPendingHostingOperations();
    assert.equal(flushed.synced, 1);
    assert.equal(flushed.remaining, 0);
    assert.equal(getPendingHostingSyncCount(), 0);
  });

  it('valida GET/POST de /api/auth/session y bloquea re-firma de sesión ajena (403)', async () => {
    const anonGet = await authSessionRoute.GET(new NextRequest('http://localhost/api/auth/session'));
    assert.equal(anonGet.status, 200);
    assert.equal((await anonGet.json()).authenticated, false);

    const token = await signSessionToken({
      id: '11111111-1111-4111-8111-111111111111',
      email: 'uno@brainupgrup.com',
      role: 'employee',
      status: 'active',
    });

    const authedGet = await authSessionRoute.GET(
      new NextRequest('http://localhost/api/auth/session', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      })
    );
    const authedJson = await authedGet.json();
    assert.equal(authedJson.authenticated, true);
    assert.equal(authedJson.user.email, 'uno@brainupgrup.com');

    // Intentar re-firmar sesión de otro correo -> 403
    const hijackRes = await authSessionRoute.POST(
      new NextRequest('http://localhost/api/auth/session', {
        method: 'POST',
        headers: {
          cookie: `${SESSION_COOKIE_NAME}=${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ user: { email: 'admin@brainupgrup.com' } }),
      })
    );
    assert.equal(hijackRes.status, 403);
  });
});
