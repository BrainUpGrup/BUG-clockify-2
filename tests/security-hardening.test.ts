import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken, verifySessionToken } from '@/lib/auth/session';
import { resolveServerHmacSecret } from '@/lib/auth/session-secret';
import { verifyClientAreaSessionToken } from '@/lib/client-area/auth';
import { verifyClientPortalSession } from '@/lib/files-portal/security';
import { generateHostingAlertsEmailHtml, generateSingleServiceAlertEmailHtml } from '@/lib/email/gmail-service';
import { resetMemoryRateLimitsForTests } from '@/lib/security/rate-limit';
import * as slackFileGetRoute from '@/app/api/slack/files/[id]/route';
import * as slackFileUploadRoute from '@/app/api/slack/files/upload/route';
import * as slackSeenRoute from '@/app/api/slack/channels/[id]/seen/route';
import * as slackSummaryRoute from '@/app/api/slack/summary/route';
import * as slackTasksRoute from '@/app/api/slack/tasks/[id]/route';
import * as subtitulosJobsRoute from '@/app/api/subtitulos/jobs/route';
import * as registerRoute from '@/app/api/auth/register/route';
import * as clientLoginRoute from '@/app/api/client-area/auth/login/route';
import * as portalTokenRoute from '@/app/api/files-hub/portal/[token]/route';

const TEST_ENV_BACKUP = { ...process.env };
const ORIG_FETCH = globalThis.fetch;
const EMP_ID = '11111111-1111-4111-8111-111111111111';

function makeReq(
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

describe('Parche de Seguridad Fase 1 (Slack SSRF, secretos HMAC, permisos Hub, rate-limit y HTML escape)', () => {
  let employeeAllowedApps: string[] = ['clockify'];
  let externalFetchTargets: string[] = [];

  beforeEach(() => {
    employeeAllowedApps = ['clockify'];
    externalFetchTargets = [];
    resetMemoryRateLimitsForTests();

    Object.assign(process.env, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: 'https://test-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret-value',
      SESSION_SECRET: 'test-session-secret-for-unit-tests-2026',
    });

    const rateLimitRows = new Map<string, { rate_key: string; attempts: number; window_started_at: string }>();

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      externalFetchTargets.push(urlStr);

      if (urlStr.includes('/rest/v1/login_rate_limits')) {
        const method = (init?.method || 'GET').toUpperCase();
        if (method === 'POST' && typeof init?.body === 'string') {
          const parsed = JSON.parse(init.body) as { rate_key: string; attempts: number; window_started_at: string };
          rateLimitRows.set(parsed.rate_key, parsed);
          return new Response(JSON.stringify([parsed]), { status: 201, headers: { 'content-type': 'application/json' } });
        }
        const parsedUrl = new URL(urlStr);
        const eqParam = parsedUrl.searchParams.get('rate_key') || '';
        const key = eqParam.startsWith('eq.') ? eqParam.slice(3) : '';
        const found = rateLimitRows.get(key) || null;
        return new Response(JSON.stringify(found), { status: 200, headers: { 'content-type': 'application/json' } });
      }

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
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = ORIG_FETCH;
    process.env = { ...TEST_ENV_BACKUP };
    resetMemoryRateLimitsForTests();
  });

  it('falla cerrado en producción si falta SESSION_SECRET y SUPABASE_SERVICE_ROLE_KEY', async () => {
    delete process.env.SESSION_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    assert.throws(() => resolveServerHmacSecret(), /SESSION_SECRET/);
    assert.equal(await verifySessionToken('abc.def'), null);
    assert.equal(await verifyClientAreaSessionToken('abc.def'), null);
    assert.equal(await verifyClientPortalSession('abc.def'), null);
  });

  it('bloquea rutas Slack (files, seen, summary, tasks) y Subtítulos sin sesión o sin permiso Hub', async () => {
    const anonCalls: Array<() => Promise<Response>> = [
      () => slackFileGetRoute.GET(makeReq('http://localhost/api/slack/files/F123'), { params: Promise.resolve({ id: 'F123' }) }),
      () => slackFileUploadRoute.POST(makeReq('http://localhost/api/slack/files/upload', { method: 'POST' })),
      () => slackSeenRoute.POST(makeReq('http://localhost/api/slack/channels/C1/seen', { method: 'POST' }), { params: Promise.resolve({ id: 'C1' }) }),
      () => slackSummaryRoute.GET(makeReq('http://localhost/api/slack/summary')),
      () => slackTasksRoute.PATCH(makeReq('http://localhost/api/slack/tasks/T1', { method: 'PATCH', body: { is_completed: true } }), { params: Promise.resolve({ id: 'T1' }) }),
      () => subtitulosJobsRoute.GET(makeReq('http://localhost/api/subtitulos/jobs')),
    ];

    for (const run of anonCalls) {
      const res = await run();
      assert.equal(res.status, 401);
    }

    const empToken = await signSessionToken({
      id: EMP_ID,
      email: 'empleado@brainupgrup.com',
      role: 'employee',
      status: 'active',
    });

    const forbiddenCalls: Array<() => Promise<Response>> = [
      () => slackFileGetRoute.GET(makeReq('http://localhost/api/slack/files/F123', { cookie: empToken }), { params: Promise.resolve({ id: 'F123' }) }),
      () => slackFileUploadRoute.POST(makeReq('http://localhost/api/slack/files/upload', { method: 'POST', cookie: empToken })),
      () => slackSeenRoute.POST(makeReq('http://localhost/api/slack/channels/C1/seen', { method: 'POST', cookie: empToken }), { params: Promise.resolve({ id: 'C1' }) }),
      () => slackSummaryRoute.GET(makeReq('http://localhost/api/slack/summary', { cookie: empToken })),
      () => slackTasksRoute.PATCH(makeReq('http://localhost/api/slack/tasks/T1', { method: 'PATCH', cookie: empToken, body: { is_completed: true } }), { params: Promise.resolve({ id: 'T1' }) }),
      () => subtitulosJobsRoute.GET(makeReq('http://localhost/api/subtitulos/jobs', { cookie: empToken })),
    ];

    for (const run of forbiddenCalls) {
      const res = await run();
      assert.equal(res.status, 403);
      const body = await res.json();
      assert.equal(body.code, 'HUB_APP_FORBIDDEN');
    }
  });

  it('rechaza URLs SSRF externas en /api/slack/files/[id] incluso con permiso chat activo', async () => {
    employeeAllowedApps = ['chat'];
    const empToken = await signSessionToken({
      id: EMP_ID,
      email: 'chat@brainupgrup.com',
      role: 'employee',
      status: 'active',
    });

    const ssrfRes = await slackFileGetRoute.GET(
      makeReq('http://localhost/api/slack/files/F1?url=https://attacker.example.com/steal', { cookie: empToken }),
      { params: Promise.resolve({ id: 'F1' }) }
    );
    assert.equal(ssrfRes.status, 400);
    assert.equal(externalFetchTargets.some((u) => u.includes('attacker.example.com')), false);
  });

  it('aplica rate limiting (429) en registro, login de clientes y PIN de portal', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await registerRoute.POST(
        makeReq('http://localhost/api/auth/register', {
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.10' },
          body: { fullName: 'Test', email: 'test@brainupgrup.com', password: 'password123', inviteToken: 'wrong' },
        })
      );
      assert.equal(r.status, 403);
    }
    const regBlocked = await registerRoute.POST(
      makeReq('http://localhost/api/auth/register', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        body: { fullName: 'Test', email: 'test@brainupgrup.com', password: 'password123', inviteToken: 'wrong' },
      })
    );
    assert.equal(regBlocked.status, 429);

    for (let i = 0; i < 5; i++) {
      const l = await clientLoginRoute.POST(
        makeReq('http://localhost/api/client-area/auth/login', {
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.11' },
          body: { email: 'cliente@empresa.com', password: 'bad-password' },
        })
      );
      assert.equal(l.status, 401);
    }
    const loginBlocked = await clientLoginRoute.POST(
      makeReq('http://localhost/api/client-area/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.11' },
        body: { email: 'cliente@empresa.com', password: 'bad-password' },
      })
    );
    assert.equal(loginBlocked.status, 429);

    for (let i = 0; i < 5; i++) {
      const p = await portalTokenRoute.POST(
        makeReq('http://localhost/api/files-hub/portal/tok-demo', {
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.12' },
          body: { pin: '0000' },
        }),
        { params: Promise.resolve({ token: 'tok-demo' }) }
      );
      assert.equal(p.status, 401);
    }
    const pinBlocked = await portalTokenRoute.POST(
      makeReq('http://localhost/api/files-hub/portal/tok-demo', {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.12' },
        body: { pin: '0000' },
      }),
      { params: Promise.resolve({ token: 'tok-demo' }) }
    );
    assert.equal(pinBlocked.status, 429);
  });

  it('escapa cargas XSS HTML en correos de alertas de Hosting', () => {
    const xssService = {
      id: 'h-1',
      name: '<script>alert(1)</script>dominio.com',
      service_type: 'Hosting' as const,
      renewal_cycle: 'Anual' as const,
      expiration_date: '2026-12-20',
      auto_renew: false,
      payment_method: 'Domiciliación' as const,
      provider: '<b>Cdmon</b>',
      client_name: '<img src=x onerror=alert(1)>',
      price_cost: 0,
      price_client: 0,
      status: 'active' as const,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    const bulk = generateHostingAlertsEmailHtml(
      [{ service: xssService, daysRemaining: 5, urgency: 'critical_7', stageKey: '7', isNotified: false }],
      '<script>bad</script>'
    );
    assert.equal(bulk.html.includes('<script>'), false);
    assert.equal(bulk.html.includes('<img src=x'), false);
    assert.ok(bulk.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const single = generateSingleServiceAlertEmailHtml(xssService, 5);
    assert.equal(single.html.includes('<script>'), false);
    assert.ok(single.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  });
});
