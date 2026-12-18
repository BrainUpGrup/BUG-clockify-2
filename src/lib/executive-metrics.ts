import type { Company, TimeEntry } from '@/types/database';
import type { HostingService } from '@/types/hosting';
import {
  calculateMonthWorkdayPace,
  evaluateCompanyQuota,
  isQuotaMonthClosedOrLastDay,
} from '@/lib/quota-math';
import { calculateDaysRemaining, getAlertUrgency } from '@/lib/hosting-helpers';
import type {
  ExecutiveDailyPoint,
  ExecutiveEcosystemAlerts,
  ExecutiveExtraClient,
  ExecutiveHostingAlertItem,
  ExecutiveInactiveCompany,
  ExecutiveMonthlyPoint,
  ExecutiveOverdueTaskItem,
  ExecutiveQuotaItem,
  ExecutiveStorageQueueItem,
  ExecutiveStorageUnseenItem,
  ExecutiveTopClient,
  ExecutiveTrendSummary,
  ExecutiveWatchlistEntry,
  ExecutiveWeeklyPoint,
} from '@/types/executive';

export interface SimpleEntryRow {
  user_id: string;
  company_id: string;
  work_date: string;
  duration_minutes: number;
  description?: string | null;
  compute_type?: 'cuota' | 'puntual' | string | null;
}

export interface SimpleProfileRow {
  id: string;
  full_name: string;
  role: string;
  department?: string | null;
  avatar_url?: string | null;
}

function diffDaysFromDateStr(dateStr: string, now: Date): number {
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const parts = dateStr.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const targetUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.max(0, Math.floor((todayUtc - targetUtc) / (1000 * 60 * 60 * 24)));
}

export function getPreviousMonthKey(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return monthKey;
  const prev = new Date(Date.UTC(y, m - 2, 1));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Calcula las empresas activas que superan el umbral de inactividad (`thresholdDays`),
 * priorizando siempre clientes con cuota mensual activa y clientes marcados en seguimiento.
 */
export function computeInactiveCompanies(params: {
  companies: Company[];
  entries: SimpleEntryRow[];
  profilesById: Map<string, SimpleProfileRow>;
  watchlistByCompanyId: Map<string, ExecutiveWatchlistEntry>;
  currentMonthKey: string;
  thresholdDays: number;
  now?: Date;
}): ExecutiveInactiveCompany[] {
  const now = params.now || new Date();
  const threshold = Math.max(1, params.thresholdDays);

  const lastEntryByCompany = new Map<string, SimpleEntryRow>();
  const currentMonthMinByCompany = new Map<string, number>();

  for (const e of params.entries) {
    if (!e.company_id || !e.work_date) continue;
    const prev = lastEntryByCompany.get(e.company_id);
    if (!prev || e.work_date > prev.work_date) {
      lastEntryByCompany.set(e.company_id, e);
    }
    if (e.work_date.startsWith(params.currentMonthKey)) {
      currentMonthMinByCompany.set(
        e.company_id,
        (currentMonthMinByCompany.get(e.company_id) || 0) + (Number(e.duration_minutes) || 0)
      );
    }
  }

  const inactive: ExecutiveInactiveCompany[] = [];

  for (const company of params.companies) {
    if (company.is_active === false) continue;

    const last = lastEntryByCompany.get(company.id) || null;
    const daysSince = last ? diffDaysFromDateStr(last.work_date, now) : null;
    const isInactive = daysSince === null || daysSince >= threshold;

    if (!isInactive) continue;

    const watch = params.watchlistByCompanyId.get(company.id);
    const worker = last ? params.profilesById.get(last.user_id) : undefined;

    inactive.push({
      companyId: company.id,
      name: company.name,
      logoUrl: company.logo_url || null,
      clientType: company.client_type === 'cuota' ? 'cuota' : 'puntual',
      monthlyHoursQuota: company.client_type === 'cuota' ? (Number(company.monthly_hours_quota) || 0) : null,
      accountManager: company.account_manager || null,
      lastActivityDate: last ? last.work_date.slice(0, 10) : null,
      daysSinceLastActivity: daysSince,
      lastDescription: last?.description || null,
      lastWorkerName: worker?.full_name || null,
      currentMonthMinutes: currentMonthMinByCompany.get(company.id) || 0,
      isWatchlisted: Boolean(watch),
      watchlistNote: watch?.note || null,
      watchlistPriority: watch?.priority || null,
    });
  }

  // Orden estratégico: 1) En seguimiento, 2) Clientes con cuota activa, 3) Más días sin actividad (nunca primero)
  inactive.sort((a, b) => {
    if (a.isWatchlisted !== b.isWatchlisted) return a.isWatchlisted ? -1 : 1;
    if (a.clientType !== b.clientType) return a.clientType === 'cuota' ? -1 : 1;
    const daysA = a.daysSinceLastActivity === null ? 99999 : a.daysSinceLastActivity;
    const daysB = b.daysSinceLastActivity === null ? 99999 : b.daysSinceLastActivity;
    if (daysB !== daysA) return daysB - daysA;
    return a.name.localeCompare(b.name, 'es');
  });

  return inactive;
}

/**
 * Construye el Semáforo de Cuotas del mes usando el motor oficial DM-09 (`quota-math.ts`).
 */
export function computeQuotaTrafficLight(params: {
  companies: Company[];
  monthEntries: SimpleEntryRow[];
  watchlistByCompanyId: Map<string, ExecutiveWatchlistEntry>;
  year: number;
  month: number;
  now?: Date;
}) {
  const now = params.now || new Date();
  const isCurrentMonth = now.getFullYear() === params.year && now.getMonth() + 1 === params.month;
  const isEndOrClosedMonth = isQuotaMonthClosedOrLastDay(params.year, params.month, now);
  const daysInMonth = new Date(Date.UTC(params.year, params.month, 0)).getUTCDate();
  const upToDay = isCurrentMonth ? now.getDate() : daysInMonth;
  const expectedPacePercent = Math.round(calculateMonthWorkdayPace(params.year, params.month, upToDay));

  const cuotaCompanies = params.companies.filter(
    (c) => c.is_active !== false && c.client_type === 'cuota' && (Number(c.monthly_hours_quota) || 0) > 0
  );

  const cuotaMap = new Map<string, number>();
  const puntualMap = new Map<string, number>();

  for (const e of params.monthEntries) {
    const mins = Number(e.duration_minutes) || 0;
    if (e.compute_type === 'puntual') {
      puntualMap.set(e.company_id, (puntualMap.get(e.company_id) || 0) + mins);
    } else {
      cuotaMap.set(e.company_id, (cuotaMap.get(e.company_id) || 0) + mins);
    }
  }

  const items: ExecutiveQuotaItem[] = cuotaCompanies.map((c) => {
    const evalRes = evaluateCompanyQuota({
      monthlyHoursQuota: c.monthly_hours_quota,
      cuotaMinutes: cuotaMap.get(c.id) || 0,
      puntualMinutes: puntualMap.get(c.id) || 0,
      expectedPercent: expectedPacePercent,
      isMonthInProgress: isCurrentMonth,
      isEndOrClosedMonth,
    });
    const watch = params.watchlistByCompanyId.get(c.id);

    return {
      companyId: c.id,
      name: c.name,
      logoUrl: c.logo_url || null,
      accountManager: c.account_manager || null,
      targetMin: evalRes.targetMin,
      cuotaMin: evalRes.cuotaMin,
      puntualMin: evalRes.puntualMin,
      totalMin: evalRes.totalMin,
      deltaMin: evalRes.deltaMin,
      percent: evalRes.percent,
      onPace: evalRes.onPace,
      status: evalRes.status,
      statusLabel: evalRes.statusLabel,
      deltaLabel: evalRes.deltaLabel,
      isWatchlisted: Boolean(watch),
      watchlistNote: watch?.note || null,
    };
  });

  const severityRank: Record<ExecutiveQuotaItem['status'], number> = {
    over: 0,
    limit: 1,
    alert: 2,
    exact: 3,
    on_pace: 4,
    in_progress: 5,
    perfect: 6,
  };

  items.sort((a, b) => {
    const rankDiff = severityRank[a.status] - severityRank[b.status];
    if (rankDiff !== 0) return rankDiff;
    if (a.status === 'over') return b.deltaMin - a.deltaMin;
    return b.percent - a.percent;
  });

  return {
    isEndOrClosedMonth,
    expectedPacePercent,
    overCount: items.filter((i) => i.status === 'over').length,
    limitCount: items.filter((i) => i.status === 'limit').length,
    alertCount: items.filter((i) => i.status === 'alert').length,
    exactCount: items.filter((i) => i.status === 'exact').length,
    onPaceCount: items.filter((i) => i.status === 'on_pace').length,
    inProgressCount: items.filter((i) => i.status === 'in_progress').length,
    perfectCount: items.filter((i) => i.status === 'perfect').length,
    items,
  };
}

const SHORT_MONTH_LABELS_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

/**
 * Devuelve el índice de semana natural (lunes a domingo) dentro de un mes (0..5).
 */
function getCalendarWeekIndexInMonth(year: number, month: number, day: number): number {
  const firstDow = new Date(year, month - 1, 1).getDay(); // 0=Dom..6=Sáb
  const mondayBasedOffset = (firstDow + 6) % 7; // 0=Lun..6=Dom
  return Math.floor((day - 1 + mondayBasedOffset) / 7);
}

/**
 * Calcula comparativa mensual (mes actual vs anterior), serie diaria (días 1..28/30/31),
 * serie por semanas naturales (Lun-Dom) del mes, serie mensual del año (Ene..Dic)
 * y ranking real de clientes con más horas.
 */
export function computeExecutiveTrends(params: {
  companies: Company[];
  currentMonthEntries: SimpleEntryRow[];
  prevMonthEntries: SimpleEntryRow[];
  yearEntries?: SimpleEntryRow[];
  monthKey: string;
  prevMonthKey: string;
  expectedPacePercent: number;
  now?: Date;
}): ExecutiveTrendSummary {
  const companiesById = new Map(params.companies.map((c) => [c.id, c]));
  const now = params.now || new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const currentCalendarMonthKey = todayIso.slice(0, 7);

  const [parsedYear, parsedMonth] = params.monthKey.split('-').map(Number);
  const year = Number.isFinite(parsedYear) ? parsedYear : now.getFullYear();
  const month = Number.isFinite(parsedMonth) ? parsedMonth : now.getMonth() + 1;
  const daysInMonth = new Date(year, month, 0).getDate();

  const [prevYear, prevMonth] = params.prevMonthKey.split('-').map(Number);
  const safePrevYear = Number.isFinite(prevYear) ? prevYear : year;
  const safePrevMonth = Number.isFinite(prevMonth) ? prevMonth : Math.max(1, month - 1);

  const totalCalendarWeeks = getCalendarWeekIndexInMonth(year, month, daysInMonth) + 1;

  let currentTotalMinutes = 0;
  let currentCuotaMinutes = 0;
  let currentPuntualMinutes = 0;
  const activeCompaniesSet = new Set<string>();
  const activeWorkersSet = new Set<string>();
  const currentWeekCuota = new Array<number>(totalCalendarWeeks).fill(0);
  const currentWeekPuntual = new Array<number>(totalCalendarWeeks).fill(0);
  const dayCuotaBuckets = new Array<number>(daysInMonth).fill(0);
  const dayPuntualBuckets = new Array<number>(daysInMonth).fill(0);
  const prevDayBuckets = new Array<number>(daysInMonth).fill(0);
  const extraByCompany = new Map<string, { extra: number; cuota: number }>();

  for (const e of params.currentMonthEntries) {
    const mins = Number(e.duration_minutes) || 0;
    currentTotalMinutes += mins;
    if (e.company_id) activeCompaniesSet.add(e.company_id);
    if (e.user_id) activeWorkersSet.add(e.user_id);

    const day = Number(e.work_date.slice(8, 10)) || 1;
    const clampedDay = Math.min(daysInMonth, Math.max(1, day));
    const clampedDayIdx = clampedDay - 1;
    const weekIdx = Math.min(
      totalCalendarWeeks - 1,
      getCalendarWeekIndexInMonth(year, month, clampedDay)
    );

    const comp = companiesById.get(e.company_id);
    const isExtra = e.compute_type === 'puntual' || comp?.client_type === 'puntual';
    if (isExtra) {
      currentPuntualMinutes += mins;
      dayPuntualBuckets[clampedDayIdx] += mins;
      currentWeekPuntual[weekIdx] += mins;
    } else {
      currentCuotaMinutes += mins;
      dayCuotaBuckets[clampedDayIdx] += mins;
      currentWeekCuota[weekIdx] += mins;
    }

    if (e.company_id && comp && mins > 0) {
      const acc = extraByCompany.get(e.company_id) || { extra: 0, cuota: 0 };
      if (isExtra) acc.extra += mins;
      else acc.cuota += mins;
      extraByCompany.set(e.company_id, acc);
    }
  }

  let prevTotalMinutes = 0;
  let prevCuotaMinutes = 0;
  let prevPuntualMinutes = 0;
  const prevWeekBuckets = new Array<number>(Math.max(totalCalendarWeeks, 6)).fill(0);

  for (const e of params.prevMonthEntries) {
    const mins = Number(e.duration_minutes) || 0;
    prevTotalMinutes += mins;
    const day = Number(e.work_date.slice(8, 10)) || 1;
    if (day >= 1 && day <= daysInMonth) {
      prevDayBuckets[day - 1] += mins;
    }
    const prevWeekIdx = Math.min(
      prevWeekBuckets.length - 1,
      getCalendarWeekIndexInMonth(safePrevYear, safePrevMonth, Math.max(1, day))
    );
    prevWeekBuckets[prevWeekIdx] += mins;

    const comp = companiesById.get(e.company_id);
    const isExtra = e.compute_type === 'puntual' || comp?.client_type === 'puntual';
    if (isExtra) prevPuntualMinutes += mins;
    else prevCuotaMinutes += mins;
  }

  const deltaPercent =
    prevTotalMinutes > 0
      ? Math.round(((currentTotalMinutes - prevTotalMinutes) / prevTotalMinutes) * 100)
      : null;

  const weekdayLetters = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
  const dailySeries: ExecutiveDailyPoint[] = Array.from({ length: daysInMonth }, (_, idx) => {
    const day = idx + 1;
    const dateIso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dow = new Date(year, month - 1, day).getDay();
    const cuotaMinutes = dayCuotaBuckets[idx];
    const puntualMinutes = dayPuntualBuckets[idx];
    return {
      day,
      dateIso,
      weekdayLabel: weekdayLetters[dow] || 'L',
      isWeekend: dow === 0 || dow === 6,
      isToday: dateIso === todayIso,
      isFuture: dateIso > todayIso,
      cuotaMinutes,
      puntualMinutes,
      totalMinutes: cuotaMinutes + puntualMinutes,
      previousMinutes: prevDayBuckets[idx],
    };
  });

  // Semanas naturales (Lunes-Domingo) del mes seleccionado
  const shortMonthLower = (SHORT_MONTH_LABELS_ES[month - 1] || '').toLowerCase();
  const weekDayRanges = Array.from({ length: totalCalendarWeeks }, () => ({
    startDay: 99,
    endDay: 0,
    hasToday: false,
    allFuture: true,
  }));

  for (const d of dailySeries) {
    const wIdx = getCalendarWeekIndexInMonth(year, month, d.day);
    const r = weekDayRanges[wIdx];
    if (!r) continue;
    if (d.day < r.startDay) r.startDay = d.day;
    if (d.day > r.endDay) r.endDay = d.day;
    if (d.isToday) r.hasToday = true;
    if (!d.isFuture) r.allFuture = false;
  }

  const weeklySeries: ExecutiveWeeklyPoint[] = Array.from({ length: totalCalendarWeeks }, (_, idx) => {
    const r = weekDayRanges[idx];
    const rangeLabel =
      r.startDay === r.endDay
        ? `${r.startDay} ${shortMonthLower}`
        : `${r.startDay}-${r.endDay} ${shortMonthLower}`;
    const cuotaMinutes = currentWeekCuota[idx];
    const puntualMinutes = currentWeekPuntual[idx];
    return {
      weekNumber: idx + 1,
      weekLabel: `Sem ${idx + 1}`,
      rangeLabel,
      isCurrentWeek: r.hasToday,
      isFuture: r.allFuture,
      cuotaMinutes,
      puntualMinutes,
      currentMinutes: cuotaMinutes + puntualMinutes,
      previousMinutes: prevWeekBuckets[idx] || 0,
    };
  });

  // Serie mensual del año seleccionado (Ene..Dic)
  const yearPrefix = `${year}-`;
  const sourceYearEntries = params.yearEntries
    ? params.yearEntries
    : [...params.currentMonthEntries, ...params.prevMonthEntries].filter((e) =>
        e.work_date.startsWith(yearPrefix)
      );

  const monthCuotaBuckets = new Array<number>(12).fill(0);
  const monthPuntualBuckets = new Array<number>(12).fill(0);

  for (const e of sourceYearEntries) {
    if (!e.work_date.startsWith(yearPrefix)) continue;
    const mNum = Number(e.work_date.slice(5, 7));
    if (!Number.isFinite(mNum) || mNum < 1 || mNum > 12) continue;
    const mins = Number(e.duration_minutes) || 0;
    const comp = companiesById.get(e.company_id);
    const isExtra = e.compute_type === 'puntual' || comp?.client_type === 'puntual';
    if (isExtra) monthPuntualBuckets[mNum - 1] += mins;
    else monthCuotaBuckets[mNum - 1] += mins;
  }

  const monthlySeries: ExecutiveMonthlyPoint[] = SHORT_MONTH_LABELS_ES.map((shortLabel, idx) => {
    const mNumber = idx + 1;
    const mKey = `${year}-${String(mNumber).padStart(2, '0')}`;
    const cuotaMinutes = monthCuotaBuckets[idx];
    const puntualMinutes = monthPuntualBuckets[idx];
    return {
      monthKey: mKey,
      monthNumber: mNumber,
      shortLabel,
      isSelected: mKey === params.monthKey,
      isCurrentMonth: mKey === currentCalendarMonthKey,
      isFuture: mKey > currentCalendarMonthKey,
      cuotaMinutes,
      puntualMinutes,
      totalMinutes: cuotaMinutes + puntualMinutes,
    };
  });

  // Ranking real de clientes con horas registradas en el mes (solo empresas reales en cartera, sin rellenos)
  const topClients: ExecutiveTopClient[] = Array.from(extraByCompany.entries())
    .map(([companyId, vals]) => {
      const comp = companiesById.get(companyId);
      if (!comp) return null;
      const totalMinutes = vals.extra + vals.cuota;
      if (totalMinutes <= 0) return null;
      return {
        companyId,
        name: comp.name,
        logoUrl: comp.logo_url || null,
        clientType: (comp.client_type === 'cuota' ? 'cuota' : 'puntual') as ExecutiveTopClient['clientType'],
        extraMinutes: vals.extra,
        cuotaMinutes: vals.cuota,
        totalMinutes,
      };
    })
    .filter((item): item is ExecutiveTopClient => item !== null)
    .sort((a, b) => b.totalMinutes - a.totalMinutes || a.name.localeCompare(b.name, 'es'));

  const topExtraClients: ExecutiveExtraClient[] = topClients
    .filter((c) => c.extraMinutes > 0)
    .sort((a, b) => b.extraMinutes - a.extraMinutes || a.name.localeCompare(b.name, 'es'))
    .slice(0, 10);

  return {
    monthKey: params.monthKey,
    prevMonthKey: params.prevMonthKey,
    expectedPacePercent: params.expectedPacePercent,
    currentTotalMinutes,
    prevTotalMinutes,
    deltaPercent,
    currentCuotaMinutes,
    prevCuotaMinutes,
    currentPuntualMinutes,
    prevPuntualMinutes,
    activeCompaniesInMonth: activeCompaniesSet.size,
    activeWorkersInMonth: activeWorkersSet.size,
    dailySeries,
    weeklySeries,
    monthlySeries,
    topClients,
    topExtraClients,
  };
}

/**
 * Agrupa alertas transversales del ecosistema: Hosting (<= 30 días / vencidos),
 * Brain Storage (cola sin publicar + publicados sin descargar >24h) y TaskFlow (vencidas).
 */
export function computeEcosystemAlerts(params: {
  hostingServices: Array<Partial<HostingService>>;
  taskflowItems: Array<{
    id: string;
    title: string;
    company_id?: string | null;
    company_name?: string | null;
    date: string;
    priority?: string | null;
    status: string;
    assignees?: unknown;
  }>;
  queueUploads: Array<{
    id: string;
    company_id: string;
    file_name: string;
    uploaded_by_name: string;
    created_at: string;
  }>;
  publishedVersions: Array<{
    id: string;
    company_id: string;
    file_name: string;
    published_by_name: string;
    published_at: string;
    download_confirmed_at?: string | null;
  }>;
  companiesById: Map<string, Company>;
  now?: Date;
}): ExecutiveEcosystemAlerts {
  const now = params.now || new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // 1. Hosting Control (vencidos o vencen en <= 30 días)
  const hostingExpiring: ExecutiveHostingAlertItem[] = [];
  for (const s of params.hostingServices) {
    if (s.status && s.status !== 'active' && s.status !== 'expired') continue;
    if (!s.expiration_date) continue;
    const daysRemaining = calculateDaysRemaining(s.expiration_date);
    if (daysRemaining > 30) continue;
    const { urgency } = getAlertUrgency(daysRemaining);
    hostingExpiring.push({
      id: String(s.id || ''),
      name: String(s.name || 'Servicio'),
      serviceType: String(s.service_type || 'Hosting'),
      clientName: s.client_name || (s.company_id ? params.companiesById.get(s.company_id)?.name || null : null),
      companyId: s.company_id || null,
      provider: String(s.provider || 'Sin proveedor'),
      expirationDate: s.expiration_date,
      daysRemaining,
      urgency,
      autoRenew: Boolean(s.auto_renew),
    });
  }
  hostingExpiring.sort((a, b) => a.daysRemaining - b.daysRemaining);

  // 2. Brain Storage — cola privada pendiente de publicación por PM
  const storageQueuePending: ExecutiveStorageQueueItem[] = params.queueUploads
    .map((q) => {
      const createdMs = Date.parse(q.created_at);
      const hoursWaiting = Number.isFinite(createdMs)
        ? Math.max(0, Math.floor((now.getTime() - createdMs) / (1000 * 60 * 60)))
        : 0;
      return {
        id: q.id,
        companyId: q.company_id,
        companyName: params.companiesById.get(q.company_id)?.name || 'Cliente',
        fileName: q.file_name,
        uploadedByName: q.uploaded_by_name,
        createdAt: q.created_at,
        hoursWaiting,
      };
    })
    .sort((a, b) => b.hoursWaiting - a.hoursWaiting)
    .slice(0, 20);

  // 3. Brain Storage — publicados hace >24h sin descarga confirmada por el cliente
  const storageUndownloaded: ExecutiveStorageUnseenItem[] = params.publishedVersions
    .filter((v) => !v.download_confirmed_at)
    .map((v) => {
      const pubMs = Date.parse(v.published_at);
      const hoursElapsed = Number.isFinite(pubMs)
        ? Math.max(0, (now.getTime() - pubMs) / (1000 * 60 * 60))
        : 0;
      return {
        id: v.id,
        companyId: v.company_id,
        companyName: params.companiesById.get(v.company_id)?.name || 'Cliente',
        fileName: v.file_name,
        publishedByName: v.published_by_name,
        publishedAt: v.published_at,
        daysPendingDownload: Math.floor(hoursElapsed / 24),
        _hoursElapsed: hoursElapsed,
      };
    })
    .filter((item) => item._hoursElapsed >= 24)
    .sort((a, b) => b.daysPendingDownload - a.daysPendingDownload)
    .slice(0, 20)
    .map(({ _hoursElapsed: _unused, ...rest }) => rest);

  // 4. TaskFlow — tareas vencidas (date < today y status !== 'done')
  const overdueTasks: ExecutiveOverdueTaskItem[] = params.taskflowItems
    .filter((t) => t.status !== 'done' && t.date && t.date.slice(0, 10) < todayIso)
    .map((t) => ({
      id: t.id,
      title: t.title,
      companyId: t.company_id || null,
      companyName:
        t.company_name ||
        (t.company_id ? params.companiesById.get(t.company_id)?.name || 'Sin cliente' : 'Sin cliente'),
      date: t.date.slice(0, 10),
      daysOverdue: diffDaysFromDateStr(t.date, now),
      priority: String(t.priority || 'media'),
      status: t.status,
      assignees: Array.isArray(t.assignees) ? t.assignees.map(String) : [],
    }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue)
    .slice(0, 20);

  return {
    totalAlerts:
      hostingExpiring.length +
      storageQueuePending.length +
      storageUndownloaded.length +
      overdueTasks.length,
    hostingExpiring,
    storageQueuePending,
    storageUndownloaded,
    overdueTasks,
  };
}
