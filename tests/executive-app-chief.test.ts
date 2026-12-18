import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { SESSION_COOKIE_NAME, signSessionToken } from '@/lib/auth/session';
import { normalizeUserRole, resolveProfileDisplayName } from '@/lib/admin-identity';
import {
  computeEcosystemAlerts,
  computeExecutiveTrends,
  computeInactiveCompanies,
  computeQuotaTrafficLight,
} from '@/lib/executive-metrics';
import * as executiveOverviewRoute from '@/app/api/executive/overview/route';
import * as executiveWatchlistRoute from '@/app/api/executive/watchlist/route';
import * as executiveAlertsRoute from '@/app/api/executive/alerts/route';
import * as companiesRoute from '@/app/api/data/companies/route';
import * as profilesRoute from '@/app/api/data/profiles/route';
import type { Company } from '@/types/database';

const TEST_ENV_BACKUP = { ...process.env };
const ORIG_FETCH = globalThis.fetch;

const EMP_ID = '11111111-1111-4111-8111-111111111111';
const COORD_ID = '22222222-2222-4222-8222-222222222222';
const KEYMASTER_ID = '66666666-6666-4666-8666-666666666666';
const SUPERADMIN_ID = '33333333-3333-4333-8333-333333333333';

function makeReq(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown } = {}
): NextRequest {
  const headers = new Headers();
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

describe('Torre de Control (superadmin) y pirámide RBAC de 4 niveles (employee, coordinator, admin, superadmin)', () => {
  beforeEach(() => {
    Object.assign(process.env, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: 'https://test-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret-value',
      SESSION_SECRET: 'test-session-secret-for-unit-tests-2026',
    });

    globalThis.fetch = (async () => {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = ORIG_FETCH;
    for (const key of Object.keys(process.env)) {
      if (!(key in TEST_ENV_BACKUP)) delete process.env[key];
    }
    Object.assign(process.env, TEST_ENV_BACKUP);
  });

  it('prioriza empresas en seguimiento y de cuota en computeInactiveCompanies según umbral 7/15/30d', () => {
    const now = new Date('2026-12-17T10:00:00Z');
    const companies: Company[] = [
      { id: 'c1', name: 'Puntual Antigua', client_type: 'puntual', monthly_hours_quota: null, is_active: true, created_at: '2026-01-01' },
      { id: 'c2', name: 'Cuota Olvidada', client_type: 'cuota', monthly_hours_quota: 15, is_active: true, created_at: '2026-01-01' },
      { id: 'c3', name: 'Cuota Activa Ayer', client_type: 'cuota', monthly_hours_quota: 10, is_active: true, created_at: '2026-01-01' },
      { id: 'c4', name: 'Puntual En Seguimiento', client_type: 'puntual', monthly_hours_quota: null, is_active: true, created_at: '2026-01-01' },
    ];

    const entries = [
      { user_id: EMP_ID, company_id: 'c1', work_date: '2026-11-01', duration_minutes: 60 },
      { user_id: EMP_ID, company_id: 'c2', work_date: '2026-11-28', duration_minutes: 90 },
      { user_id: EMP_ID, company_id: 'c3', work_date: '2026-12-16', duration_minutes: 120 },
      { user_id: EMP_ID, company_id: 'c4', work_date: '2026-12-01', duration_minutes: 30 },
    ];

    const watchlist = new Map([
      [
        'c4',
        {
          companyId: 'c4',
          flaggedBy: SUPERADMIN_ID,
          flaggedByName: 'Dirección',
          priority: 'alta' as const,
          note: 'Revisar propuesta',
          createdAt: '2026-12-10T10:00:00Z',
          updatedAt: '2026-12-10T10:00:00Z',
        },
      ],
    ]);

    const res15 = computeInactiveCompanies({
      companies,
      entries,
      profilesById: new Map([[EMP_ID, { id: EMP_ID, full_name: 'Ana', role: 'employee' }]]),
      watchlistByCompanyId: watchlist,
      currentMonthKey: '2026-12',
      thresholdDays: 15,
      now,
    });

    assert.equal(res15.length, 3, 'Debe excluir c3 (trabajada ayer)');
    assert.equal(res15[0].companyId, 'c4', 'En seguimiento va primero');
    assert.equal(res15[1].companyId, 'c2', 'Cuota tiene prioridad sobre puntual');
    assert.equal(res15[2].companyId, 'c1');
    assert.equal(res15[1].daysSinceLastActivity, 19);

    const res30 = computeInactiveCompanies({
      companies,
      entries,
      profilesById: new Map(),
      watchlistByCompanyId: new Map(),
      currentMonthKey: '2026-12',
      thresholdDays: 30,
      now,
    });
    assert.equal(res30.length, 1);
    assert.equal(res30[0].companyId, 'c1');
  });

  it('calcula semáforo de cuotas, tendencias mes vs anterior y alertas del ecosistema', () => {
    const now = new Date('2026-12-17T10:00:00Z');
    const companies: Company[] = [
      { id: 'c-over', name: 'Cliente Sobrecoste', client_type: 'cuota', monthly_hours_quota: 10, is_active: true, created_at: '2026-01-01' },
      { id: 'c-behind', name: 'Cliente Retrasado', client_type: 'cuota', monthly_hours_quota: 20, is_active: true, created_at: '2026-01-01' },
      { id: 'c-extra', name: 'Cliente Puntual', client_type: 'puntual', monthly_hours_quota: null, is_active: true, created_at: '2026-01-01' },
    ];

    const currentMonthEntries = [
      { user_id: EMP_ID, company_id: 'c-over', work_date: '2026-12-10', duration_minutes: 720, compute_type: 'cuota' },
      { user_id: EMP_ID, company_id: 'c-over', work_date: '2026-12-11', duration_minutes: 90, compute_type: 'puntual' },
      { user_id: EMP_ID, company_id: 'c-behind', work_date: '2026-12-03', duration_minutes: 60, compute_type: 'cuota' },
      { user_id: EMP_ID, company_id: 'c-extra', work_date: '2026-12-15', duration_minutes: 240, compute_type: 'puntual' },
    ];
    const prevMonthEntries = [
      { user_id: EMP_ID, company_id: 'c-over', work_date: '2026-11-10', duration_minutes: 555, compute_type: 'cuota' },
    ];

    const traffic = computeQuotaTrafficLight({
      companies,
      monthEntries: currentMonthEntries,
      watchlistByCompanyId: new Map(),
      year: 2026,
      month: 12,
      now,
    });
    assert.equal(traffic.overCount, 1);
    assert.equal(traffic.inProgressCount, 1);
    assert.equal(traffic.items[0].companyId, 'c-over');
    assert.equal(traffic.items[0].statusLabel, 'PASADOS');
    assert.equal(traffic.items[1].statusLabel, 'En proceso');

    const trends = computeExecutiveTrends({
      companies,
      currentMonthEntries,
      prevMonthEntries,
      monthKey: '2026-12',
      prevMonthKey: '2026-11',
      expectedPacePercent: traffic.expectedPacePercent,
      now,
    });
    assert.equal(trends.currentTotalMinutes, 1110);
    assert.equal(trends.prevTotalMinutes, 555);
    assert.equal(trends.deltaPercent, 100);
    assert.equal(trends.dailySeries.length, 31, 'Diciembre tiene 31 días');
    assert.equal(trends.dailySeries[9].day, 10);
    assert.equal(trends.dailySeries[9].cuotaMinutes, 720);
    assert.equal(trends.dailySeries[9].previousMinutes, 555);
    assert.equal(trends.dailySeries[10].puntualMinutes, 90);
    assert.equal(trends.dailySeries[16].isToday, true);
    assert.equal(trends.dailySeries[17].isFuture, true);
    assert.equal(trends.weeklySeries.length, 5, 'Diciembre 2026 tiene 5 semanas naturales Lun-Dom');
    assert.equal(trends.weeklySeries[0].rangeLabel, '1-6 dic');
    assert.equal(trends.weeklySeries[1].cuotaMinutes, 720);
    assert.equal(trends.weeklySeries[1].puntualMinutes, 90);
    assert.equal(trends.monthlySeries.length, 12, 'Serie mensual anual de 12 meses');
    assert.equal(trends.monthlySeries[10].totalMinutes, 555);
    assert.equal(trends.monthlySeries[11].totalMinutes, 1110);
    assert.equal(trends.monthlySeries[11].isSelected, true);
    assert.equal(trends.topClients.length, 3);
    assert.equal(trends.topClients[0].companyId, 'c-over');
    assert.equal(trends.topClients[0].totalMinutes, 810);
    assert.equal(trends.topClients[1].companyId, 'c-extra');
    assert.equal(trends.topClients[1].clientType, 'puntual');
    assert.equal(trends.topExtraClients[0].companyId, 'c-extra');
    assert.equal(trends.topExtraClients[0].extraMinutes, 240);

    const companiesById = new Map(companies.map((c) => [c.id, c]));
    const eco = computeEcosystemAlerts({
      hostingServices: [
        { id: 'h1', name: 'cliente.com', service_type: 'Dominio', expiration_date: '2026-12-20', status: 'active', provider: 'Cdmon' },
      ],
      taskflowItems: [
        { id: 't1', title: 'Entregar web', company_id: 'c-over', company_name: 'Cliente Sobrecoste', date: '2026-12-10', status: 'todo', priority: 'alta' },
      ],
      queueUploads: [
        { id: 'q1', company_id: 'c-over', file_name: 'banner.png', uploaded_by_name: 'Ana', created_at: '2026-12-16T08:00:00Z' },
      ],
      publishedVersions: [
        { id: 'v1', company_id: 'c-behind', file_name: 'video.mp4', published_by_name: 'Montse', published_at: '2026-12-14T08:00:00Z', download_confirmed_at: null },
      ],
      companiesById,
      now,
    });
    assert.equal(eco.totalAlerts, 4);
    assert.equal(eco.hostingExpiring.length, 1);
    assert.equal(eco.storageQueuePending.length, 1);
    assert.equal(eco.storageUndownloaded.length, 1);
    assert.equal(eco.overdueTasks.length, 1);
  });

  it('aplica la pirámide RBAC de 4 niveles: bloquea anónimos (401), employee/coordinator/admin (403) en Torre de Control y da control total solo a superadmin', async () => {
    const empCookie = await signSessionToken({ id: EMP_ID, email: 'emp@brainupgrup.com', role: 'employee', status: 'active' });
    const coordCookie = await signSessionToken({ id: COORD_ID, email: 'coord@brainupgrup.com', role: 'coordinator', status: 'active' });
    const adminCookie = await signSessionToken({ id: KEYMASTER_ID, email: 'llaves@brainupgrup.com', role: 'admin', status: 'active' });
    const superAdminCookie = await signSessionToken({ id: SUPERADMIN_ID, email: 'desarrollo@brainupgrup.com', role: 'superadmin', status: 'active' });

    const anonRes = await executiveOverviewRoute.GET(makeReq('https://app.test/api/executive/overview'));
    assert.equal(anonRes.status, 401);

    const empRes = await executiveOverviewRoute.GET(makeReq('https://app.test/api/executive/overview', { cookie: empCookie }));
    assert.equal(empRes.status, 403);

    const coordRes = await executiveOverviewRoute.GET(makeReq('https://app.test/api/executive/overview', { cookie: coordCookie }));
    assert.equal(coordRes.status, 403);

    // Admin (Amo de llaves) NO puede acceder a Torre de Control / Radar ni alertas ni watchlist
    const adminExecRes = await executiveOverviewRoute.GET(makeReq('https://app.test/api/executive/overview', { cookie: adminCookie }));
    assert.equal(adminExecRes.status, 403);

    const adminWatchRes = await executiveWatchlistRoute.POST(
      makeReq('https://app.test/api/executive/watchlist', {
        method: 'POST',
        cookie: adminCookie,
        body: { companyId: '44444444-4444-4444-8444-444444444444' },
      })
    );
    assert.equal(adminWatchRes.status, 403);

    const coordWatchRes = await executiveWatchlistRoute.POST(
      makeReq('https://app.test/api/executive/watchlist', {
        method: 'POST',
        cookie: coordCookie,
        body: { companyId: '44444444-4444-4444-8444-444444444444' },
      })
    );
    assert.equal(coordWatchRes.status, 403);

    const coordAlertRes = await executiveAlertsRoute.POST(
      makeReq('https://app.test/api/executive/alerts', {
        method: 'POST',
        cookie: coordCookie,
        body: { title: 'Test', message: 'Mensaje de prueba' },
      })
    );
    assert.equal(coordAlertRes.status, 403);

    // Superadmin (Admin Supremo) accede a Torre de Control (200)
    const superRes = await executiveOverviewRoute.GET(
      makeReq('https://app.test/api/executive/overview?inactiveDays=15', { cookie: superAdminCookie })
    );
    assert.equal(superRes.status, 200);
    const superBody = await superRes.json();
    assert.equal(superBody.ok, true);
    assert.equal(superBody.inactiveThresholdDays, 15);

    // Principio de mínimo privilegio para Admin (Amo de llaves):
    // NO puede mutar empresas operativas ni crear cuentas admin/superadmin
    const adminCreateCompRes = await companiesRoute.POST(
      makeReq('https://app.test/api/data/companies', {
        method: 'POST',
        cookie: adminCookie,
        body: { name: 'Empresa No Permitida' },
      })
    );
    assert.equal(adminCreateCompRes.status, 403);

    const adminCreateSuperRes = await profilesRoute.POST(
      makeReq('https://app.test/api/data/profiles', {
        method: 'POST',
        cookie: adminCookie,
        body: { full_name: 'Intruso', email: 'intruso@brainupgrup.com', password: 'Password123!', role: 'superadmin' },
      })
    );
    assert.equal(adminCreateSuperRes.status, 403);

    const adminCreateOtherAdminRes = await profilesRoute.POST(
      makeReq('https://app.test/api/data/profiles', {
        method: 'POST',
        cookie: adminCookie,
        body: { full_name: 'Otro Admin', email: 'otroadmin@brainupgrup.com', password: 'Password123!', role: 'admin' },
      })
    );
    assert.equal(adminCreateOtherAdminRes.status, 403);

    // Admin (Amo de llaves) SÍ supera autorización para crear empleados/coordinadores (400 por datos vacíos)
    const adminCreateEmpValidation = await profilesRoute.POST(
      makeReq('https://app.test/api/data/profiles', {
        method: 'POST',
        cookie: adminCookie,
        body: { full_name: '', email: '', password: '', role: 'employee' },
      })
    );
    assert.equal(adminCreateEmpValidation.status, 400);

    // Superadmin SÍ supera autorización tanto en empresas como en perfiles
    const superCreateCompValidation = await companiesRoute.POST(
      makeReq('https://app.test/api/data/companies', {
        method: 'POST',
        cookie: superAdminCookie,
        body: { name: '' },
      })
    );
    assert.equal(superCreateCompValidation.status, 400);

    const superCreateAdminValidation = await profilesRoute.POST(
      makeReq('https://app.test/api/data/profiles', {
        method: 'POST',
        cookie: superAdminCookie,
        body: { full_name: '', email: '', password: '', role: 'admin' },
      })
    );
    assert.equal(superCreateAdminValidation.status, 400);

    // Regla de Superadmin único: ni siquiera Manu puede crear un segundo Superadmin (403)
    const superCreateSecondSuperRes = await profilesRoute.POST(
      makeReq('https://app.test/api/data/profiles', {
        method: 'POST',
        cookie: superAdminCookie,
        body: {
          full_name: 'Segundo Superadmin',
          email: 'segundo@brainupgrup.com',
          password: 'Password123!',
          role: 'superadmin',
        },
      })
    );
    assert.equal(superCreateSecondSuperRes.status, 403);
  });

  it('impone Superadmin único (Manu), permite a Superadmin eliminar cualquier cuenta ajena y normaliza nombres del equipo', async () => {
    // 1. Nombres canónicos oficiales del equipo
    assert.equal(resolveProfileDisplayName('desarrollo@brainupgrup.com', 'desarrollo@brainupgrup.com'), 'Manu');
    assert.equal(resolveProfileDisplayName('cristina@brainupgrup.com', 'cristina@brainupgrup.com'), 'Cristina');
    assert.equal(resolveProfileDisplayName('albert@brainupgrup.com', 'albert@brainupgrup.com'), 'Albert');
    assert.equal(resolveProfileDisplayName('valeria@brainupgrup.com', 'valeria@brainupgrup.com'), 'Valeria');
    assert.equal(resolveProfileDisplayName('Cristina García', 'cristina@brainupgrup.com'), 'Cristina García');

    // 2. Regla de Superadmin único en normalización de roles
    assert.equal(normalizeUserRole('superadmin', 'desarrollo@brainupgrup.com'), 'superadmin');
    assert.equal(normalizeUserRole('superadmin', 'otro@brainupgrup.com'), 'admin');
    assert.equal(normalizeUserRole('app_chief', 'otro@brainupgrup.com'), 'admin');

    const superAdminCookie = await signSessionToken({
      id: SUPERADMIN_ID,
      email: 'desarrollo@brainupgrup.com',
      role: 'superadmin',
      status: 'active',
    });

    // Mock Supabase con perfil objetivo `admin` (Amo de llaves) y soporte para PATCH / DELETE
    let simulateWormFkError = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method || 'GET').toUpperCase();

      if (url.includes('/rest/v1/profiles') && method === 'GET' && url.includes(`id=eq.${KEYMASTER_ID}`)) {
        return new Response(
          JSON.stringify({ id: KEYMASTER_ID, email: 'llaves@brainupgrup.com', role: 'admin', status: 'active' }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.includes('/rest/v1/profiles') && method === 'DELETE') {
        if (simulateWormFkError) {
          return new Response(
            JSON.stringify({
              message:
                'VIOLACIÓN DE SEGURIDAD (WORM): La tabla audit_logs es inmutable y no permite modificaciones ni borrado de registros históricos.',
            }),
            { status: 400, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    // 3. PATCH no permite ascender a ningún otro usuario a superadmin (403)
    const promoteToSuperRes = await profilesRoute.PATCH(
      makeReq('https://app.test/api/data/profiles', {
        method: 'PATCH',
        cookie: superAdminCookie,
        body: { id: KEYMASTER_ID, updates: { role: 'superadmin' } },
      })
    );
    assert.equal(promoteToSuperRes.status, 403);

    // 4. Superadmin NO puede borrarse a sí mismo (403)
    const selfDeleteRes = await profilesRoute.DELETE(
      makeReq(`https://app.test/api/data/profiles?id=${SUPERADMIN_ID}`, {
        method: 'DELETE',
        cookie: superAdminCookie,
      })
    );
    assert.equal(selfDeleteRes.status, 403);

    // 5. Superadmin SÍ puede eliminar una cuenta Admin (Amo de llaves) y cualquier cuenta ajena (200)
    const deleteAdminRes = await profilesRoute.DELETE(
      makeReq(`https://app.test/api/data/profiles?id=${KEYMASTER_ID}`, {
        method: 'DELETE',
        cookie: superAdminCookie,
      })
    );
    assert.equal(deleteAdminRes.status, 200);

    // 6. Si la BD todavía no ha aplicado la migración 0022 (error WORM), devuelve 409 accionable
    simulateWormFkError = true;
    const wormBlockedRes = await profilesRoute.DELETE(
      makeReq(`https://app.test/api/data/profiles?id=${KEYMASTER_ID}`, {
        method: 'DELETE',
        cookie: superAdminCookie,
      })
    );
    assert.equal(wormBlockedRes.status, 409);
    const wormBody = await wormBlockedRes.json();
    assert.ok(String(wormBody.error).includes('0022_migration_worm_delete_single_superadmin.sql'));
  });
});
