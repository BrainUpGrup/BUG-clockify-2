import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import {
  DAILY_REMINDER_COOLDOWN_MS,
  MAX_DOWNLOAD_REMINDERS_PER_VERSION,
  WEEKLY_REMINDER_COOLDOWN_MS,
  evaluateDownloadReminderEligibility,
} from '@/lib/client-area/reminder-policy';
import {
  runDailyRetentionCleanup,
  runStagedHostingCron,
} from '@/lib/cron/hosting-and-quota-automation';
import { isGmailQuotaError } from '@/lib/email/gmail-service';
import * as clientAreaCronRoute from '@/app/api/client-area/cron/route';

const TEST_ENV_BACKUP = { ...process.env };
const ORIG_FETCH = globalThis.fetch;

describe('Protección de crons y cuotas gratuitas (Área Clientes, Hosting, Retención y Gmail)', () => {
  beforeEach(() => {
    Object.assign(process.env, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: 'https://test-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret-value',
      SESSION_SECRET: 'test-session-secret-for-unit-tests-2026',
      CRON_SECRET: 'super-secret-cron-token-2026',
    });
  });

  afterEach(() => {
    globalThis.fetch = ORIG_FETCH;
    process.env = { ...TEST_ENV_BACKUP };
  });

  it('espera 24h tras publicación, envía máx. 3 diarios, pasa a semanal y corta en 5 avisos', () => {
    const now = Date.UTC(2026, 11, 10, 9, 0, 0);
    const oldPublished = new Date(now - 36 * 60 * 60 * 1000).toISOString();
    const recentPublished = new Date(now - 5 * 60 * 60 * 1000).toISOString();

    // Antes de 24h desde publicación -> bloqueado
    const tooSoon = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: null,
        published_at: recentPublished,
        last_reminder_sent_at: null,
      },
      sentCount: 0,
      nowMs: now,
    });
    assert.equal(tooSoon.eligible, false);
    assert.equal(tooSoon.reason, 'too_soon_after_publish');

    // Aviso #1 elegible (cooldown siguiente = 24h)
    const first = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: null,
        published_at: oldPublished,
        last_reminder_sent_at: null,
      },
      sentCount: 0,
      nowMs: now,
    });
    assert.equal(first.eligible, true);
    assert.ok(first.nextReminderAtIso);

    // Tras 3 avisos (sentCount === 3), si solo han pasado 48h NO toca aún (pasa a semanal ~7 días)
    const twoDaysAgo = new Date(now - 48 * 60 * 60 * 1000).toISOString();
    const waitWeekly = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: null,
        published_at: oldPublished,
        last_reminder_sent_at: twoDaysAgo,
      },
      sentCount: 3,
      nowMs: now,
    });
    assert.equal(waitWeekly.eligible, false);
    assert.equal(waitWeekly.reason, 'cooldown_active');

    // Pasados >= 167h sí dispara el aviso #4
    const weekAgo = new Date(now - (WEEKLY_REMINDER_COOLDOWN_MS + 60_000)).toISOString();
    const fourth = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: null,
        published_at: oldPublished,
        last_reminder_sent_at: weekAgo,
      },
      sentCount: 3,
      nowMs: now,
    });
    assert.equal(fourth.eligible, true);

    // Primeros 3 avisos usan cooldown diario 23h
    const yesterday = new Date(now - (DAILY_REMINDER_COOLDOWN_MS + 60_000)).toISOString();
    const second = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: null,
        published_at: oldPublished,
        last_reminder_sent_at: yesterday,
      },
      sentCount: 1,
      nowMs: now,
    });
    assert.equal(second.eligible, true);

    // Tope máximo estricto en 5 avisos
    const capped = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: null,
        published_at: oldPublished,
        last_reminder_sent_at: weekAgo,
      },
      sentCount: MAX_DOWNLOAD_REMINDERS_PER_VERSION,
      nowMs: now,
    });
    assert.equal(capped.eligible, false);
    assert.equal(capped.reason, 'max_reminders_reached');

    // Archivo ya descargado o subido por cliente -> nunca envía
    const downloaded = evaluateDownloadReminderEligibility({
      version: {
        source_origin: 'brainup',
        download_confirmed_at: yesterday,
        published_at: oldPublished,
        last_reminder_sent_at: null,
      },
      sentCount: 0,
      nowMs: now,
    });
    assert.equal(downloaded.eligible, false);
    assert.equal(downloaded.reason, 'already_downloaded');
  });

  it('rechaza ?secret= en query string en /api/client-area/cron y acepta Bearer', async () => {
    const queryAttempt = await clientAreaCronRoute.GET(
      new NextRequest('http://localhost/api/client-area/cron?secret=super-secret-cron-token-2026')
    );
    assert.equal(queryAttempt.status, 401);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    const bearerAttempt = await clientAreaCronRoute.GET(
      new NextRequest('http://localhost/api/client-area/cron', {
        headers: { authorization: 'Bearer super-secret-cron-token-2026' },
      })
    );
    assert.equal(bearerAttempt.status, 200);
  });

  it('usa select con columnas concretas y filtro de horizonte en runStagedHostingCron', async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push(urlStr);
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const res = await runStagedHostingCron();
    assert.equal(res.checkedServices, 0);

    const hostingCall = calls.find((u) => u.includes('/rest/v1/hosting_services')) || '';
    assert.ok(hostingCall.includes('select=id%2Cname') || hostingCall.includes('select=id,name'));
    assert.equal(hostingCall.includes('select=*'), false);
    assert.equal(hostingCall.includes('notes'), false);
    assert.ok(hostingCall.includes('expiration_date=lte.'));
  });

  it('ejecuta purga ligera en tablas mutables y respeta tablas inmutables WORM en runDailyRetentionCleanup', async () => {
    const requests: Array<{ url: string; method: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || 'GET').toUpperCase();
      requests.push({ url: urlStr, method });

      if (urlStr.includes('/rest/v1/automation_job_state') && method === 'GET') {
        return new Response(JSON.stringify(null), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(JSON.stringify([]), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'content-range': '0-0/3',
        },
      });
    }) as typeof fetch;

    const res = await runDailyRetentionCleanup({ retentionDays: 180 });
    assert.equal(res.executed, true);
    assert.equal(res.warnings.length, 0);

    const deletes = requests.filter((r) => r.method === 'DELETE');
    assert.ok(deletes.some((d) => d.url.includes('/rest/v1/login_rate_limits') && d.url.includes('window_started_at=lt.')));
    assert.ok(deletes.some((d) => d.url.includes('/rest/v1/client_email_logs') && d.url.includes('created_at=lt.')));
    assert.ok(
      deletes.some(
        (d) =>
          d.url.includes('/rest/v1/user_notifications') &&
          d.url.includes('read=eq.true') &&
          d.url.includes('created_at=lt.')
      )
    );
    // Nunca intenta borrar sobre tablas append-only con trigger WORM
    assert.equal(
      deletes.some((d) => d.url.includes('audit_logs') || d.url.includes('client_file_movements')),
      false
    );
  });

  it('detecta errores de cuota SMTP de Gmail en isGmailQuotaError', () => {
    assert.equal(isGmailQuotaError({ responseCode: 550, response: '550 5.4.5 Daily user sending quota exceeded.' }), true);
    assert.equal(isGmailQuotaError({ responseCode: 421, message: '421-4.7.0 Try again later, limit reached' }), true);
    assert.equal(isGmailQuotaError({ responseCode: 535, message: 'Invalid login' }), false);
    assert.equal(isGmailQuotaError(null), false);
  });
});
