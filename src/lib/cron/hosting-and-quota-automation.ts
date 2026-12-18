import {
  generateHostingAlertsEmailHtml,
  generateWeeklyQuotaSummaryEmailHtml,
  sendCoordinatorEmail,
  type WeeklyQuotaSummaryItem,
} from '@/lib/email/gmail-service';
import { getAlertUrgency } from '@/lib/hosting-helpers';
import { createDataSupabaseClient } from '@/lib/supabase/server';
import {
  calculateMonthWorkdayPace,
  evaluateCompanyQuota,
  isQuotaMonthClosedOrLastDay,
} from '@/lib/quota-math';
import { formatMinutes } from '@/lib/utils';
import type { HostingAlert, HostingService, NotificationStages } from '@/types/hosting';

type StageKey = keyof NotificationStages;

export interface StagedHostingCronResult {
  checkedServices: number;
  pendingAlertsCount: number;
  stagesBreakdown: Record<StageKey, number>;
  updatedServiceIds: string[];
  recipients: string[];
  simulated?: boolean;
  emailSent: boolean;
  error?: string;
}

export interface WeeklyQuotaCronResult {
  executed: boolean;
  skippedReason?: string;
  weekKey: string;
  monthLabel: string;
  expectedPercent: number;
  totalCuotaClients: number;
  criticalCount: number;
  recipients: string[];
  simulated?: boolean;
  emailSent: boolean;
  error?: string;
}

export interface DailyRetentionCleanupResult {
  executed: boolean;
  skippedReason?: string;
  periodKey: string;
  retentionDays: number;
  rateLimitsDeleted: number;
  emailLogsDeleted: number;
  readNotificationsDeleted: number;
  warnings: string[];
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function getMadridClockParts(now = new Date()): {
  ymd: string;
  year: number;
  month: number;
  day: number;
  weekdayShort: string;
} {
  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const ymd = dateFmt.format(now);
  const [y, m, d] = ymd.split('-').map(Number);

  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
  }).format(now);

  return { ymd, year: y, month: m, day: d, weekdayShort };
}

function getIsoWeekKeyFromYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function calculateDaysRemainingMadrid(expirationDateStr: string, madridYmd: string): number {
  if (!expirationDateStr || !expirationDateStr.includes('-')) return 9999;
  const [ey, em, ed] = expirationDateStr.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = madridYmd.split('-').map(Number);
  if (!ey || !em || !ed) return 9999;
  const expUtc = Date.UTC(ey, em - 1, ed);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((expUtc - todayUtc) / 86400000);
}

function normalizeStages(stages: unknown): NotificationStages {
  const obj = (stages && typeof stages === 'object' ? stages : {}) as Record<string, unknown>;
  return {
    '7': Boolean(obj['7']),
    '15': Boolean(obj['15']),
    '30': Boolean(obj['30']),
    '60': Boolean(obj['60']),
    '90': Boolean(obj['90']),
  };
}

function isMissingAutomationTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('automation_job_state');
}

/**
 * Envío escalonado automático diario (90 / 60 / 30 / 15 / 7 días) de Hosting & Dominios.
 * Solo notifica los umbrales aún no marcados en `notification_stages` y persiste su estado.
 */
export async function runStagedHostingCron(options?: {
  markWhenSimulated?: boolean;
}): Promise<StagedHostingCronResult> {
  const emptyBreakdown: Record<StageKey, number> = {
    '7': 0,
    '15': 0,
    '30': 0,
    '60': 0,
    '90': 0,
  };

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return {
      checkedServices: 0,
      pendingAlertsCount: 0,
      stagesBreakdown: emptyBreakdown,
      updatedServiceIds: [],
      recipients: [],
      emailSent: false,
      error: 'Base de datos no configurada en el servidor.',
    };
  }

  const { ymd: madridToday } = getMadridClockParts();
  const horizonYmd = addDaysToYmd(madridToday, 95);

  const { data: rows, error } = await supabase
    .from('hosting_services')
    .select(
      'id, name, service_type, provider, client_name, expiration_date, auto_renew, status, notification_stages, last_notified_at'
    )
    .eq('status', 'active')
    .lte('expiration_date', horizonYmd)
    .order('expiration_date', { ascending: true });

  if (error) {
    return {
      checkedServices: 0,
      pendingAlertsCount: 0,
      stagesBreakdown: emptyBreakdown,
      updatedServiceIds: [],
      recipients: [],
      emailSent: false,
      error: error.message,
    };
  }

  const services = (rows || []) as HostingService[];
  const stagedToNotify: Array<{
    alert: HostingAlert;
    effectiveStage: StageKey;
    currentStages: NotificationStages;
  }> = [];

  for (const service of services) {
    const daysRemaining = calculateDaysRemainingMadrid(service.expiration_date, madridToday);
    if (daysRemaining > 90) continue;

    const { urgency, stageKey } = getAlertUrgency(daysRemaining);
    // Si caducó hace <= 7 días y nunca recibió el aviso crítico de 7 días, incluirlo en la etapa '7'
    const effectiveStage: StageKey | null =
      stageKey || (daysRemaining >= -7 && daysRemaining < 0 ? '7' : null);
    if (!effectiveStage) continue;

    const currentStages = normalizeStages(service.notification_stages);
    if (currentStages[effectiveStage]) continue;

    emptyBreakdown[effectiveStage]++;
    stagedToNotify.push({
      effectiveStage,
      currentStages,
      alert: {
        service,
        daysRemaining,
        urgency,
        stageKey: effectiveStage,
        isNotified: false,
      },
    });
  }

  if (stagedToNotify.length === 0) {
    return {
      checkedServices: services.length,
      pendingAlertsCount: 0,
      stagesBreakdown: emptyBreakdown,
      updatedServiceIds: [],
      recipients: [],
      emailSent: false,
    };
  }

  stagedToNotify.sort((a, b) => a.alert.daysRemaining - b.alert.daysRemaining);
  const activeStageLabels = (['7', '15', '30', '60', '90'] as StageKey[])
    .filter((k) => emptyBreakdown[k] > 0)
    .map((k) => `${k}d (${emptyBreakdown[k]})`)
    .join(' · ');

  const stageLabel = `Aviso Escalonado Automático (${activeStageLabels})`;
  const { html, text } = generateHostingAlertsEmailHtml(
    stagedToNotify.map((item) => item.alert),
    stageLabel
  );
  const subject = `Vencimientos Hosting & Dominios (${stagedToNotify.length} avisos): ${activeStageLabels}`;

  const mailRes = await sendCoordinatorEmail({ subject, html, text });
  const nowIso = new Date().toISOString();
  const shouldPersistStages =
    mailRes.success && (!mailRes.simulated || Boolean(options?.markWhenSimulated));

  const updatedServiceIds: string[] = [];
  if (shouldPersistStages) {
    for (const item of stagedToNotify) {
      const nextStages: NotificationStages = {
        ...item.currentStages,
        [item.effectiveStage]: true,
      };
      const { error: updErr } = await supabase
        .from('hosting_services')
        .update({
          last_notified_at: nowIso,
          notification_stages: nextStages,
          updated_at: nowIso,
        })
        .eq('id', item.alert.service.id);

      if (!updErr) {
        updatedServiceIds.push(item.alert.service.id);
      }
    }

    try {
      await supabase.from('automation_job_state').upsert(
        {
          job_key: 'hosting_staged_daily',
          last_period_key: madridToday,
          last_run_at: nowIso,
          last_summary: {
            notifiedCount: updatedServiceIds.length,
            stagesBreakdown: emptyBreakdown,
          },
          updated_at: nowIso,
        },
        { onConflict: 'job_key' }
      );
    } catch {
      // No fallar si la tabla de auditoría cron aún no existe
    }
  }

  return {
    checkedServices: services.length,
    pendingAlertsCount: stagedToNotify.length,
    stagesBreakdown: emptyBreakdown,
    updatedServiceIds,
    recipients: mailRes.recipients,
    simulated: mailRes.simulated,
    emailSent: mailRes.success,
    error: mailRes.error,
  };
}

/**
 * Aviso resumen semanal (lunes o bajo demanda) de cuotas críticas de clientes (DM-09).
 */
export async function runWeeklyQuotaSummaryCron(options?: {
  force?: boolean;
}): Promise<WeeklyQuotaCronResult> {
  const { ymd: madridToday, year, month, day, weekdayShort } = getMadridClockParts();
  const weekKey = getIsoWeekKeyFromYmd(madridToday);
  const monthLabel = `${MONTH_NAMES_ES[month - 1] || `Mes ${month}`} ${year}`;
  const expectedPercent = calculateMonthWorkdayPace(year, month, day);

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return {
      executed: false,
      skippedReason: 'Base de datos no configurada',
      weekKey,
      monthLabel,
      expectedPercent,
      totalCuotaClients: 0,
      criticalCount: 0,
      recipients: [],
      emailSent: false,
    };
  }

  const force = Boolean(options?.force);
  if (!force) {
    if (weekdayShort !== 'Mon') {
      return {
        executed: false,
        skippedReason: `Solo se ejecuta los lunes (hoy es ${weekdayShort} en Europe/Madrid)`,
        weekKey,
        monthLabel,
        expectedPercent,
        totalCuotaClients: 0,
        criticalCount: 0,
        recipients: [],
        emailSent: false,
      };
    }

    const { data: stateRow, error: stateErr } = await supabase
      .from('automation_job_state')
      .select('last_period_key')
      .eq('job_key', 'weekly_critical_quotas')
      .maybeSingle();

    if (stateErr && !isMissingAutomationTableError(stateErr)) {
      console.warn('[weeklyQuotaCron] Aviso leyendo automation_job_state:', stateErr.message);
    }
    if (stateRow?.last_period_key === weekKey) {
      return {
        executed: false,
        skippedReason: `Resumen semanal ${weekKey} ya enviado esta semana`,
        weekKey,
        monthLabel,
        expectedPercent,
        totalCuotaClients: 0,
        criticalCount: 0,
        recipients: [],
        emailSent: false,
      };
    }
  }

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const monthStart = `${monthPrefix}-01`;
  const monthEndDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${monthPrefix}-${String(monthEndDay).padStart(2, '0')}`;

  const [companiesRes, entriesRes] = await Promise.all([
    supabase
      .from('companies')
      .select('id, name, client_type, monthly_hours_quota, is_active')
      .eq('is_active', true)
      .eq('client_type', 'cuota')
      .order('name', { ascending: true }),
    supabase
      .from('time_entries')
      .select('company_id, duration_minutes, compute_type, work_date')
      .gte('work_date', monthStart)
      .lte('work_date', monthEnd),
  ]);

  if (companiesRes.error) {
    return {
      executed: true,
      weekKey,
      monthLabel,
      expectedPercent,
      totalCuotaClients: 0,
      criticalCount: 0,
      recipients: [],
      emailSent: false,
      error: companiesRes.error.message,
    };
  }
  if (entriesRes.error) {
    return {
      executed: true,
      weekKey,
      monthLabel,
      expectedPercent,
      totalCuotaClients: 0,
      criticalCount: 0,
      recipients: [],
      emailSent: false,
      error: entriesRes.error.message,
    };
  }

  const cuotaCompanies = (companiesRes.data || []) as Array<{
    id: string;
    name: string;
    monthly_hours_quota: number | null;
  }>;
  const entries = (entriesRes.data || []) as Array<{
    company_id: string;
    duration_minutes: number | null;
    compute_type: string | null;
  }>;

  const cuotaMinsByCompany = new Map<string, number>();
  for (const e of entries) {
    if (e.compute_type !== 'cuota') continue;
    cuotaMinsByCompany.set(
      e.company_id,
      (cuotaMinsByCompany.get(e.company_id) || 0) + (Number(e.duration_minutes) || 0)
    );
  }

  const isEndOrClosedMonth = isQuotaMonthClosedOrLastDay(year, month);
  const criticalItems: WeeklyQuotaSummaryItem[] = [];
  for (const c of cuotaCompanies) {
    const quotaHours = Number(c.monthly_hours_quota) || 0;
    if (quotaHours <= 0) continue;

    const cuotaMin = cuotaMinsByCompany.get(c.id) || 0;
    const evalRes = evaluateCompanyQuota({
      monthlyHoursQuota: quotaHours,
      cuotaMinutes: cuotaMin,
      expectedPercent,
      isMonthInProgress: true,
      isEndOrClosedMonth,
    });

    if (
      evalRes.status === 'over' ||
      evalRes.status === 'limit' ||
      evalRes.status === 'alert'
    ) {
      criticalItems.push({
        companyName: c.name,
        quotaHours,
        consumedFormatted: formatMinutes(evalRes.cuotaMin),
        percentDone: Math.round(evalRes.percent),
        deltaFormatted: evalRes.deltaLabel,
        severity: evalRes.status,
        statusLabel: evalRes.statusLabel,
      });
    }
  }

  const severityOrder: Record<WeeklyQuotaSummaryItem['severity'], number> = {
    over: 0,
    limit: 1,
    alert: 2,
  };
  criticalItems.sort((a, b) => {
    const diff = severityOrder[a.severity] - severityOrder[b.severity];
    if (diff !== 0) return diff;
    return a.companyName.localeCompare(b.companyName, 'es');
  });

  if (criticalItems.length === 0 && !force) {
    return {
      executed: true,
      weekKey,
      monthLabel,
      expectedPercent,
      totalCuotaClients: cuotaCompanies.length,
      criticalCount: 0,
      recipients: [],
      emailSent: false,
      skippedReason: 'Sin cuotas críticas esta semana',
    };
  }

  const { html, text } = generateWeeklyQuotaSummaryEmailHtml({
    monthLabel,
    expectedPercent,
    totalCuotaClients: cuotaCompanies.length,
    criticalItems,
  });

  const subject =
    criticalItems.length > 0
      ? `Resumen Semanal de Cuotas en Alerta (${criticalItems.length}) · ${monthLabel}`
      : `Resumen Semanal de Cuotas: Todas en proceso / en ritmo · ${monthLabel}`;

  const mailRes = await sendCoordinatorEmail({ subject, html, text });
  const nowIso = new Date().toISOString();

  if (mailRes.success && (!mailRes.simulated || force)) {
    try {
      await supabase.from('automation_job_state').upsert(
        {
          job_key: 'weekly_critical_quotas',
          last_period_key: weekKey,
          last_run_at: nowIso,
          last_summary: {
            monthLabel,
            criticalCount: criticalItems.length,
            expectedPercent: Math.round(expectedPercent),
          },
          updated_at: nowIso,
        },
        { onConflict: 'job_key' }
      );
    } catch {
      // Ignorar si tabla aún no migrada
    }
  }

  return {
    executed: true,
    weekKey,
    monthLabel,
    expectedPercent,
    totalCuotaClients: cuotaCompanies.length,
    criticalCount: criticalItems.length,
    recipients: mailRes.recipients,
    simulated: mailRes.simulated,
    emailSent: mailRes.success,
    error: mailRes.error,
  };
}

/**
 * Purga ligera diaria ejecutada dentro de `/api/hosting/cron` (sin añadir un cron adicional):
 *  - Elimina ventanas expiradas (>24h) de `login_rate_limits`.
 *  - Elimina registros mutables antiguos (>180 días) en `client_email_logs` y notificaciones leídas en `user_notifications`.
 * Las tablas inmutables WORM (`audit_logs`, `client_file_movements`) no se borran para preservar su integridad forense.
 */
export async function runDailyRetentionCleanup(options?: {
  force?: boolean;
  retentionDays?: number;
  nowMs?: number;
}): Promise<DailyRetentionCleanupResult> {
  const retentionDays = Math.max(30, options?.retentionDays ?? 180);
  const nowMs = options?.nowMs ?? Date.now();
  const { ymd: madridToday } = getMadridClockParts(new Date(nowMs));

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return {
      executed: false,
      skippedReason: 'Base de datos no configurada',
      periodKey: madridToday,
      retentionDays,
      rateLimitsDeleted: 0,
      emailLogsDeleted: 0,
      readNotificationsDeleted: 0,
      warnings: [],
    };
  }

  const force = Boolean(options?.force);
  if (!force) {
    try {
      const { data: stateRow, error: stateErr } = await supabase
        .from('automation_job_state')
        .select('last_period_key')
        .eq('job_key', 'daily_retention_cleanup')
        .maybeSingle();

      if (!stateErr && stateRow?.last_period_key === madridToday) {
        return {
          executed: false,
          skippedReason: `Limpieza de retención ya ejecutada hoy (${madridToday})`,
          periodKey: madridToday,
          retentionDays,
          rateLimitsDeleted: 0,
          emailLogsDeleted: 0,
          readNotificationsDeleted: 0,
          warnings: [],
        };
      }
    } catch {
      // Continuar si automation_job_state aún no existe
    }
  }

  const rateLimitCutoffIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const logCutoffIso = new Date(nowMs - retentionDays * 24 * 60 * 60 * 1000).toISOString();
  const warnings: string[] = [];

  const isTableMissing = (err: { code?: string; message?: string } | null) => {
    const code = String(err?.code || '');
    const msg = String(err?.message || '').toLowerCase();
    return code === 'PGRST205' || code === '42P01' || msg.includes('does not exist');
  };

  const [rateRes, emailLogRes, notifRes] = await Promise.all([
    supabase
      .from('login_rate_limits')
      .delete({ count: 'exact' })
      .lt('window_started_at', rateLimitCutoffIso),
    supabase
      .from('client_email_logs')
      .delete({ count: 'exact' })
      .lt('created_at', logCutoffIso),
    supabase
      .from('user_notifications')
      .delete({ count: 'exact' })
      .eq('read', true)
      .lt('created_at', logCutoffIso),
  ]);

  if (rateRes.error && !isTableMissing(rateRes.error)) {
    warnings.push(`login_rate_limits: ${rateRes.error.message}`);
  }
  if (emailLogRes.error && !isTableMissing(emailLogRes.error)) {
    warnings.push(`client_email_logs: ${emailLogRes.error.message}`);
  }
  if (notifRes.error && !isTableMissing(notifRes.error)) {
    warnings.push(`user_notifications: ${notifRes.error.message}`);
  }

  const rateLimitsDeleted = rateRes.error ? 0 : rateRes.count ?? 0;
  const emailLogsDeleted = emailLogRes.error ? 0 : emailLogRes.count ?? 0;
  const readNotificationsDeleted = notifRes.error ? 0 : notifRes.count ?? 0;
  const nowIso = new Date(nowMs).toISOString();

  try {
    await supabase.from('automation_job_state').upsert(
      {
        job_key: 'daily_retention_cleanup',
        last_period_key: madridToday,
        last_run_at: nowIso,
        last_summary: {
          retentionDays,
          rateLimitsDeleted,
          emailLogsDeleted,
          readNotificationsDeleted,
        },
        updated_at: nowIso,
      },
      { onConflict: 'job_key' }
    );
  } catch {
    // Ignorar si automation_job_state aún no fue migrada
  }

  return {
    executed: true,
    periodKey: madridToday,
    retentionDays,
    rateLimitsDeleted,
    emailLogsDeleted,
    readNotificationsDeleted,
    warnings,
  };
}
