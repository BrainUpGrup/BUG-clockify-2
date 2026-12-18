import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import * as profilesRoute from '@/app/api/data/profiles/route';
import * as companiesRoute from '@/app/api/data/companies/route';
import * as timeEntriesRoute from '@/app/api/data/time-entries/route';
import * as taskflowRoute from '@/app/api/data/taskflow/route';
import * as chatRoute from '@/app/api/data/chat/route';
import * as hostingRoute from '@/app/api/data/hosting/route';
import * as activeTimerRoute from '@/app/api/data/active-timer/route';
import * as hostingCronRoute from '@/app/api/hosting/cron/route';
import * as clientAreaCronRoute from '@/app/api/client-area/cron/route';
import * as subtitulosHealthRoute from '@/app/api/subtitulos/health/route';
import * as notificationsEmailRoute from '@/app/api/notifications/email/route';

const TEST_ENV_BACKUP = { ...process.env };
const ORIG_FETCH = globalThis.fetch;

const EMP_ID = '11111111-1111-4111-8111-111111111111';
const COORD_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';

function makeAuthedRequest(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown; headers?: Record<string, string> } = {}
): NextRequest {
  const headers = new Headers(options.headers || {});
  if (options.cookie) {
    headers.set('cookie', `${SESSION_COOKIE_NAME}=${options.cookie}`);
  }
  if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  return new NextRequest(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

describe('Permisos de APIs (/api/data/* y rutas protegidas)', () => {
  let capturedSupabaseUrls: string[] = [];
  let employeeAllowedApps: string[] = ['clockify', 'taskflow'];

  beforeEach(() => {
    capturedSupabaseUrls = [];
    employeeAllowedApps = ['clockify', 'taskflow'];

    Object.assign(process.env, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: 'https://test-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret-value',
      SESSION_SECRET: 'test-session-secret-for-unit-tests-2026',
      CRON_SECRET: 'super-secret-cron-token-2026',
    });

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      capturedSupabaseUrls.push(urlStr);

      if (urlStr.includes('/rest/v1/user_hub_preferences')) {
        return new Response(JSON.stringify({ allowed_apps: employeeAllowedApps }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (urlStr.includes('/rest/v1/')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = ORIG_FETCH;
    process.env = { ...TEST_ENV_BACKUP };
  });

  it('bloquea con 401 toda petición anónima sin cookie ni token cron', async () => {
    const endpoints: Array<() => Promise<Response>> = [
      () => profilesRoute.GET(makeAuthedRequest('http://localhost/api/data/profiles')),
      () => companiesRoute.GET(makeAuthedRequest('http://localhost/api/data/companies')),
      () => timeEntriesRoute.GET(makeAuthedRequest('http://localhost/api/data/time-entries')),
      () => taskflowRoute.GET(makeAuthedRequest('http://localhost/api/data/taskflow?resource=items')),
      () => chatRoute.GET(makeAuthedRequest('http://localhost/api/data/chat?resource=channels')),
      () => hostingRoute.GET(makeAuthedRequest('http://localhost/api/data/hosting')),
      () => activeTimerRoute.GET(makeAuthedRequest('http://localhost/api/data/active-timer')),
      () => hostingCronRoute.GET(makeAuthedRequest('http://localhost/api/hosting/cron')),
      () => clientAreaCronRoute.GET(makeAuthedRequest('http://localhost/api/client-area/cron')),
      () => subtitulosHealthRoute.GET(makeAuthedRequest('http://localhost/api/subtitulos/health')),
      () => notificationsEmailRoute.GET(makeAuthedRequest('http://localhost/api/notifications/email')),
    ];

    for (const run of endpoints) {
      const res = await run();
      assert.equal(res.status, 401);
    }
  });

  it('rechaza con 401 cookies HMAC manipuladas o sesiones con estado pending', async () => {
    const pendingToken = await signSessionToken({
      id: EMP_ID,
      email: 'nuevo@brainupgrup.com',
      role: 'employee',
      status: 'pending',
    });

    const resPending = await companiesRoute.GET(
      makeAuthedRequest('http://localhost/api/data/companies', { cookie: pendingToken })
    );
    assert.equal(resPending.status, 401);

    const resTampered = await companiesRoute.GET(
      makeAuthedRequest('http://localhost/api/data/companies', { cookie: `${pendingToken}tamper` })
    );
    assert.equal(resTampered.status, 401);
  });

  it('impide a empleados crear empresas, crear usuarios o disparar emails/cron (403)', async () => {
    const empToken = await signSessionToken({
      id: EMP_ID,
      email: 'empleado@brainupgrup.com',
      role: 'employee',
      status: 'active',
    });

    const resCreateComp = await companiesRoute.POST(
      makeAuthedRequest('http://localhost/api/data/companies', {
        method: 'POST',
        cookie: empToken,
        body: { name: 'Empresa Falsa' },
      })
    );
    assert.equal(resCreateComp.status, 403);

    const resCreateUser = await profilesRoute.POST(
      makeAuthedRequest('http://localhost/api/data/profiles', {
        method: 'POST',
        cookie: empToken,
        body: { full_name: 'Hacker', email: 'h@brainupgrup.com', password: 'password123' },
      })
    );
    assert.equal(resCreateUser.status, 403);

    const resEmail = await notificationsEmailRoute.POST(
      makeAuthedRequest('http://localhost/api/notifications/email', {
        method: 'POST',
        cookie: empToken,
        body: { action: 'test' },
      })
    );
    assert.equal(resEmail.status, 403);

    const resCron = await hostingCronRoute.POST(
      makeAuthedRequest('http://localhost/api/hosting/cron', {
        method: 'POST',
        cookie: empToken,
      })
    );
    assert.equal(resCron.status, 401);
  });

  it('aplica permisos por aplicación del Hub (403 HUB_APP_FORBIDDEN si el empleado no tiene chat o hosting)', async () => {
    employeeAllowedApps = ['clockify'];
    const empToken = await signSessionToken({
      id: EMP_ID,
      email: 'empleado@brainupgrup.com',
      role: 'employee',
      status: 'active',
    });

    const resHosting = await hostingRoute.GET(
      makeAuthedRequest('http://localhost/api/data/hosting', { cookie: empToken })
    );
    assert.equal(resHosting.status, 403);
    const jsonHosting = await resHosting.json();
    assert.equal(jsonHosting.code, 'HUB_APP_FORBIDDEN');

    const resChat = await chatRoute.GET(
      makeAuthedRequest('http://localhost/api/data/chat?resource=channels', { cookie: empToken })
    );
    assert.equal(resChat.status, 403);

    const resSubtitulos = await subtitulosHealthRoute.GET(
      makeAuthedRequest('http://localhost/api/subtitulos/health', { cookie: empToken })
    );
    assert.equal(resSubtitulos.status, 403);
    const jsonSub = await resSubtitulos.json();
    assert.equal(jsonSub.code, 'HUB_APP_FORBIDDEN');

    const resClockify = await timeEntriesRoute.GET(
      makeAuthedRequest('http://localhost/api/data/time-entries', { cookie: empToken })
    );
    assert.equal(resClockify.status, 200);
  });

  it('aísla las consultas de time-entries de empleados a su propio user_id incluso con ?scope=all', async () => {
    const empToken = await signSessionToken({
      id: EMP_ID,
      email: 'empleado@brainupgrup.com',
      role: 'employee',
      status: 'active',
    });

    const empRes = await timeEntriesRoute.GET(
      makeAuthedRequest('http://localhost/api/data/time-entries?scope=all', { cookie: empToken })
    );
    assert.equal(empRes.status, 200);
    const empEntriesUrl = capturedSupabaseUrls.find((u) => u.includes('/rest/v1/time_entries')) || '';
    assert.ok(empEntriesUrl.includes(`user_id=eq.${EMP_ID}`));

    capturedSupabaseUrls = [];
    const coordToken = await signSessionToken({
      id: COORD_ID,
      email: 'coord@brainupgrup.com',
      role: 'coordinator',
      status: 'active',
    });
    const coordRes = await timeEntriesRoute.GET(
      makeAuthedRequest('http://localhost/api/data/time-entries?scope=all', { cookie: coordToken })
    );
    assert.equal(coordRes.status, 200);
    const coordEntriesUrl = capturedSupabaseUrls.find((u) => u.includes('/rest/v1/time_entries')) || '';
    assert.equal(coordEntriesUrl.includes('user_id=eq.'), false);
  });

  it('reserva POST /api/data/profiles para admin/superadmin, bloquea admin en apps operativas y valida CRON_SECRET con Bearer en /api/hosting/cron', async () => {
    const coordToken = await signSessionToken({
      id: COORD_ID,
      email: 'coord@brainupgrup.com',
      role: 'coordinator',
      status: 'active',
    });
    const adminToken = await signSessionToken({
      id: ADMIN_ID,
      email: 'llaves@brainupgrup.com',
      role: 'admin',
      status: 'active',
    });

    const resCoordProfile = await profilesRoute.POST(
      makeAuthedRequest('http://localhost/api/data/profiles', {
        method: 'POST',
        cookie: coordToken,
        body: { full_name: 'X', email: 'x@brainupgrup.com', password: 'password123' },
      })
    );
    assert.equal(resCoordProfile.status, 403);

    // Admin (Amo de llaves) supera autorización para empleados (llega a validación de campos 400 cuando faltan datos)
    const resAdminProfile = await profilesRoute.POST(
      makeAuthedRequest('http://localhost/api/data/profiles', {
        method: 'POST',
        cookie: adminToken,
        body: { full_name: '', email: '', password: '', role: 'employee' },
      })
    );
    assert.equal(resAdminProfile.status, 400);

    // Admin (Amo de llaves) queda bloqueado en endpoints operativos del HUB (time-entries -> 403)
    const resAdminEntries = await timeEntriesRoute.GET(
      makeAuthedRequest('http://localhost/api/data/time-entries?scope=all', { cookie: adminToken })
    );
    assert.equal(resAdminEntries.status, 403);

    // Cron con Bearer inválido -> 401; con CRON_SECRET válido -> 200
    const badCron = await hostingCronRoute.GET(
      makeAuthedRequest('http://localhost/api/hosting/cron', {
        headers: { authorization: 'Bearer wrong-token' },
      })
    );
    assert.equal(badCron.status, 401);

    const goodCron = await hostingCronRoute.GET(
      makeAuthedRequest('http://localhost/api/hosting/cron', {
        headers: { authorization: 'Bearer super-secret-cron-token-2026' },
      })
    );
    assert.equal(goodCron.status, 200);
  });
});
