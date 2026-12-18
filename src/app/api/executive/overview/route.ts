import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { normalizeUserRole, resolveProfileDisplayName } from '@/lib/admin-identity';
import { createDataSupabaseClient } from '@/lib/supabase/server';
import {
  computeEcosystemAlerts,
  computeExecutiveTrends,
  computeInactiveCompanies,
  computeQuotaTrafficLight,
  getPreviousMonthKey,
  type SimpleEntryRow,
  type SimpleProfileRow,
} from '@/lib/executive-metrics';
import type { Company, UserRole } from '@/types/database';
import type {
  ExecutiveAlertRecord,
  ExecutiveIdleWorker,
  ExecutiveLiveWorker,
  ExecutiveOverviewResponse,
  ExecutiveWatchlistEntry,
} from '@/types/executive';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isMissingTable(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('does not exist') || msg.includes('could not find the table');
}

function resolveMonthKey(raw: string | null, now: Date): { monthKey: string; year: number; month: number } {
  if (raw && /^\d{4}-\d{2}$/.test(raw)) {
    const [y, m] = raw.split('-').map(Number);
    if (y >= 2020 && y <= 2100 && m >= 1 && m <= 12) {
      return { monthKey: raw, year: y, month: m };
    }
  }
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  return { monthKey: `${y}-${String(m).padStart(2, '0')}`, year: y, month: m };
}

function resolveInactiveDays(raw: string | null): number {
  const n = Number(raw);
  if (n === 7 || n === 15 || n === 30) return n;
  if (Number.isFinite(n) && n >= 1 && n <= 180) return Math.round(n);
  return 15;
}

/**
 * GET /api/executive/overview
 * Endpoint único de solo lectura para la Torre de Control / Radar exclusivo de Superadmin.
 * Agrega en paralelo: Radar en Vivo (`active_timers`), Empresas Desatendidas, Semáforo de Cuotas,
 * Tendencias Mensuales, Alertas Transversales del Ecosistema, Watchlist y Avisos a Coordinación.
 */
export async function GET(req: NextRequest) {
  const { errorResponse } = await requireRole(
    req,
    ['superadmin'],
    'Acceso exclusivo para Superadmin (Torre de Control).'
  );
  if (errorResponse) return errorResponse;

  const now = new Date();
  const { monthKey, year, month } = resolveMonthKey(req.nextUrl.searchParams.get('month'), now);
  const prevMonthKey = getPreviousMonthKey(monthKey);
  const inactiveThresholdDays = resolveInactiveDays(req.nextUrl.searchParams.get('inactiveDays'));

  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const lookbackDate = new Date(now);
  lookbackDate.setDate(lookbackDate.getDate() - 180);
  const lookbackIso = `${lookbackDate.getFullYear()}-${String(lookbackDate.getMonth() + 1).padStart(2, '0')}-${String(lookbackDate.getDate()).padStart(2, '0')}`;

  // Asegurar que la consulta cubre el año seleccionado completo (para gráfica Mensual Ene..Dic)
  // y el mes anterior completo (incluso en enero)
  const prevMonthStart = `${prevMonthKey}-01`;
  const selectedYearStart = `${year}-01-01`;
  const effectiveSince = [lookbackIso, prevMonthStart, selectedYearStart].sort()[0];

  const horizonDate = new Date(now);
  horizonDate.setDate(horizonDate.getDate() + 35);
  const hostingHorizonIso = `${horizonDate.getFullYear()}-${String(horizonDate.getMonth() + 1).padStart(2, '0')}-${String(horizonDate.getDate()).padStart(2, '0')}`;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    const empty: ExecutiveOverviewResponse = {
      ok: true,
      generatedAt: now.toISOString(),
      monthKey,
      inactiveThresholdDays,
      tablesStatus: { activeTimers: false, watchlist: false, alerts: false },
      kpis: {
        liveWorkersCount: 0,
        totalTeamCount: 0,
        inactiveCompaniesCount: 0,
        inactiveCuotaCount: 0,
        quotaOverCount: 0,
        quotaLimitCount: 0,
        quotaAlertCount: 0,
        quotaExactCount: 0,
        quotaHealthyCount: 0,
        ecosystemAlertsCount: 0,
        watchlistCount: 0,
      },
      liveRadar: [],
      idleTeam: [],
      inactiveCompanies: [],
      allActiveCompanies: [],
      quotaTrafficLight: {
        isEndOrClosedMonth: false,
        expectedPacePercent: 0,
        overCount: 0,
        limitCount: 0,
        alertCount: 0,
        exactCount: 0,
        onPaceCount: 0,
        inProgressCount: 0,
        perfectCount: 0,
        items: [],
      },
      trends: {
        monthKey,
        prevMonthKey,
        expectedPacePercent: 0,
        currentTotalMinutes: 0,
        prevTotalMinutes: 0,
        deltaPercent: null,
        currentCuotaMinutes: 0,
        prevCuotaMinutes: 0,
        currentPuntualMinutes: 0,
        prevPuntualMinutes: 0,
        activeCompaniesInMonth: 0,
        activeWorkersInMonth: 0,
        dailySeries: [],
        weeklySeries: [],
        monthlySeries: [],
        topClients: [],
        topExtraClients: [],
      },
      ecosystem: {
        totalAlerts: 0,
        hostingExpiring: [],
        storageQueuePending: [],
        storageUndownloaded: [],
        overdueTasks: [],
      },
      watchlist: [],
      recentAlerts: [],
    };
    return NextResponse.json(empty, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const [
      companiesRes,
      profilesRes,
      entriesRes,
      timersRes,
      hostingRes,
      taskflowRes,
      queueRes,
      versionsRes,
      watchlistRes,
      alertsRes,
    ] = await Promise.all([
      supabase
        .from('companies')
        .select('id, name, client_type, monthly_hours_quota, account_manager, logo_url, is_active, created_at')
        .eq('is_active', true)
        .order('name', { ascending: true }),
      supabase
        .from('profiles')
        .select('id, full_name, email, role, status, department, avatar_url')
        .eq('status', 'active')
        .order('full_name', { ascending: true }),
      supabase
        .from('time_entries')
        .select('user_id, company_id, work_date, duration_minutes, description, compute_type')
        .gte('work_date', effectiveSince)
        .order('work_date', { ascending: false })
        .limit(12000),
      supabase
        .from('active_timers')
        .select('user_id, company_id, company_name, company_logo_url, company_client_type, description, started_at, compute_type, updated_at')
        .order('started_at', { ascending: true }),
      supabase
        .from('hosting_services')
        .select('id, name, service_type, client_name, company_id, provider, expiration_date, auto_renew, status')
        .in('status', ['active', 'expired'])
        .lte('expiration_date', hostingHorizonIso)
        .order('expiration_date', { ascending: true })
        .limit(80),
      supabase
        .from('taskflow_items')
        .select('id, title, company_id, company_name, date, priority, status, assignees')
        .neq('status', 'done')
        .lt('date', todayIso)
        .order('date', { ascending: true })
        .limit(60),
      supabase
        .from('client_queue_uploads')
        .select('id, company_id, file_name, uploaded_by_name, created_at')
        .eq('upload_status', 'received')
        .order('created_at', { ascending: true })
        .limit(40),
      supabase
        .from('client_publication_versions')
        .select('id, company_id, file_name, published_by_name, published_at, download_confirmed_at')
        .eq('status', 'published')
        .is('download_confirmed_at', null)
        .order('published_at', { ascending: true })
        .limit(40),
      supabase
        .from('executive_company_watchlist')
        .select('company_id, flagged_by, flagged_by_name, priority, note, created_at, updated_at')
        .order('updated_at', { ascending: false }),
      supabase
        .from('executive_alerts')
        .select('id, sender_name, sender_role, company_id, company_name, title, message, urgency, recipients_count, created_at')
        .order('created_at', { ascending: false })
        .limit(25),
    ]);

    const companies = (companiesRes.data || []) as Company[];
    const companiesById = new Map<string, Company>(companies.map((c) => [c.id, c]));

    const profiles = ((profilesRes.data || []) as Array<SimpleProfileRow & { email?: string }>).map((p) => ({
      ...p,
      full_name: resolveProfileDisplayName(p.full_name, p.email),
      role: normalizeUserRole(p.role, p.email),
    }));
    const profilesById = new Map(profiles.map((p) => [p.id, p]));

    const entries = (entriesRes.data || []) as SimpleEntryRow[];

    const activeTimersTableReady = !timersRes.error || !isMissingTable(timersRes.error);
    const watchlistTableReady = !watchlistRes.error || !isMissingTable(watchlistRes.error);
    const alertsTableReady = !alertsRes.error || !isMissingTable(alertsRes.error);

    // Watchlist map
    const watchlist: ExecutiveWatchlistEntry[] = (!watchlistRes.error && Array.isArray(watchlistRes.data)
      ? watchlistRes.data
      : []
    ).map((w: any) => ({
      companyId: String(w.company_id),
      companyName: companiesById.get(String(w.company_id))?.name,
      flaggedBy: w.flagged_by || null,
      flaggedByName: String(w.flagged_by_name || 'Dirección'),
      priority: w.priority === 'normal' ? 'normal' : 'alta',
      note: w.note || null,
      createdAt: w.created_at || now.toISOString(),
      updatedAt: w.updated_at || now.toISOString(),
    }));
    const watchlistByCompanyId = new Map(watchlist.map((w) => [w.companyId, w]));

    // Radar en vivo (solo cronómetros activos con inicio en las últimas 24h o activos reales)
    const liveWorkerIds = new Set<string>();
    const liveRadar: ExecutiveLiveWorker[] = (!timersRes.error && Array.isArray(timersRes.data)
      ? timersRes.data
      : []
    ).map((t: any) => {
      const uid = String(t.user_id);
      liveWorkerIds.add(uid);
      const prof = profilesById.get(uid);
      const comp = t.company_id ? companiesById.get(String(t.company_id)) : undefined;
      return {
        userId: uid,
        fullName: resolveProfileDisplayName(prof?.full_name, prof?.email) || 'Miembro del equipo',
        email: prof?.email || '',
        role: (prof?.role as UserRole) || 'employee',
        department: prof?.department || null,
        avatarUrl: prof?.avatar_url || null,
        companyId: t.company_id || null,
        companyName: comp?.name || t.company_name || 'Cliente en curso',
        companyLogoUrl: comp?.logo_url || t.company_logo_url || null,
        companyClientType:
          comp?.client_type ||
          (t.company_client_type === 'puntual'
            ? 'puntual'
            : t.company_client_type === 'cuota'
            ? 'cuota'
            : null),
        description: String(t.description || ''),
        computeType: t.compute_type === 'puntual' ? 'puntual' : 'cuota',
        startedAt: t.started_at || now.toISOString(),
        updatedAt: t.updated_at || now.toISOString(),
      };
    });

    // Equipo operativo (employee + coordinator) sin cronómetro en marcha ahora mismo
    const todayMinutesByUser = new Map<string, number>();
    const lastCompanyByUser = new Map<string, string>();
    for (const e of entries) {
      if (e.work_date.slice(0, 10) === todayIso) {
        todayMinutesByUser.set(
          e.user_id,
          (todayMinutesByUser.get(e.user_id) || 0) + (Number(e.duration_minutes) || 0)
        );
      }
      if (!lastCompanyByUser.has(e.user_id) && e.company_id) {
        const cName = companiesById.get(e.company_id)?.name;
        if (cName) lastCompanyByUser.set(e.user_id, cName);
      }
    }

    const operationalProfiles = profiles.filter(
      (p) => p.role === 'employee' || p.role === 'coordinator'
    );
    const idleTeam: ExecutiveIdleWorker[] = operationalProfiles
      .filter((p) => !liveWorkerIds.has(p.id))
      .map((p) => ({
        userId: p.id,
        fullName: p.full_name,
        department: p.department || null,
        avatarUrl: p.avatar_url || null,
        todayMinutes: todayMinutesByUser.get(p.id) || 0,
        lastCompanyName: lastCompanyByUser.get(p.id) || null,
      }))
      .sort((a, b) => b.todayMinutes - a.todayMinutes);

    // Empresas desatendidas
    const inactiveCompanies = computeInactiveCompanies({
      companies,
      entries,
      profilesById,
      watchlistByCompanyId,
      currentMonthKey: monthKey,
      thresholdDays: inactiveThresholdDays,
      now,
    });

    // Semáforo de cuotas
    const currentMonthEntries = entries.filter((e) => e.work_date.startsWith(monthKey));
    const prevMonthEntries = entries.filter((e) => e.work_date.startsWith(prevMonthKey));
    const yearEntries = entries.filter((e) => e.work_date.startsWith(`${year}-`));

    const quotaTrafficLight = computeQuotaTrafficLight({
      companies,
      monthEntries: currentMonthEntries,
      watchlistByCompanyId,
      year,
      month,
      now,
    });

    // Tendencias mensuales y evolución diaria / semanal / mensual
    const trends = computeExecutiveTrends({
      companies,
      currentMonthEntries,
      prevMonthEntries,
      yearEntries,
      monthKey,
      prevMonthKey,
      expectedPacePercent: quotaTrafficLight.expectedPacePercent,
      now,
    });

    // Alertas transversales del ecosistema
    const ecosystem = computeEcosystemAlerts({
      hostingServices: (!hostingRes.error && Array.isArray(hostingRes.data) ? hostingRes.data : []) as any[],
      taskflowItems: (!taskflowRes.error && Array.isArray(taskflowRes.data) ? taskflowRes.data : []) as any[],
      queueUploads: (!queueRes.error && Array.isArray(queueRes.data) ? queueRes.data : []) as any[],
      publishedVersions: (!versionsRes.error && Array.isArray(versionsRes.data) ? versionsRes.data : []) as any[],
      companiesById,
      now,
    });

    // Avisos enviados a Coordinación
    const recentAlerts: ExecutiveAlertRecord[] = (!alertsRes.error && Array.isArray(alertsRes.data)
      ? alertsRes.data
      : []
    ).map((a: any) => ({
      id: String(a.id),
      senderName: String(a.sender_name || 'Dirección'),
      senderRole: String(a.sender_role || 'superadmin'),
      companyId: a.company_id || null,
      companyName: a.company_name || (a.company_id ? companiesById.get(String(a.company_id))?.name || null : null),
      title: String(a.title || ''),
      message: String(a.message || ''),
      urgency: a.urgency === 'normal' ? 'normal' : 'alta',
      recipientsCount: Number(a.recipients_count) || 0,
      createdAt: a.created_at || now.toISOString(),
    }));

    const payload: ExecutiveOverviewResponse = {
      ok: true,
      generatedAt: now.toISOString(),
      monthKey,
      inactiveThresholdDays,
      tablesStatus: {
        activeTimers: activeTimersTableReady,
        watchlist: watchlistTableReady,
        alerts: alertsTableReady,
      },
      kpis: {
        liveWorkersCount: liveRadar.length,
        totalTeamCount: operationalProfiles.length,
        inactiveCompaniesCount: inactiveCompanies.length,
        inactiveCuotaCount: inactiveCompanies.filter((c) => c.clientType === 'cuota').length,
        quotaOverCount: quotaTrafficLight.overCount,
        quotaLimitCount: quotaTrafficLight.limitCount,
        quotaAlertCount: quotaTrafficLight.alertCount,
        quotaExactCount: quotaTrafficLight.exactCount,
        quotaHealthyCount:
          quotaTrafficLight.perfectCount +
          quotaTrafficLight.inProgressCount +
          quotaTrafficLight.onPaceCount,
        ecosystemAlertsCount: ecosystem.totalAlerts,
        watchlistCount: watchlist.length,
      },
      liveRadar,
      idleTeam,
      inactiveCompanies,
      allActiveCompanies: companies.map((c) => ({
        id: c.id,
        name: c.name,
        clientType: c.client_type === 'cuota' ? 'cuota' : 'puntual',
        logoUrl: c.logo_url || null,
      })),
      quotaTrafficLight,
      trends,
      ecosystem,
      watchlist,
      recentAlerts,
    };

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Error calculando métricas ejecutivas.' },
      { status: 500 }
    );
  }
}
