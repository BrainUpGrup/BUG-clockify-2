import type { ClientPublicationVersion } from '@/types/client-area';

export const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
/** Margen de 23h entre recordatorios diarios para absorber el jitter del cron de Vercel Hobby. */
export const DAILY_REMINDER_COOLDOWN_MS = 23 * 60 * 60 * 1000;
/** Tras los primeros 3 avisos diarios, pasa a cadencia semanal (7 días - 1h de margen). */
export const WEEKLY_REMINDER_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000;
export const DAILY_REMINDER_THRESHOLD = 3;
export const MAX_DOWNLOAD_REMINDERS_PER_VERSION = 5;

export interface ReminderEligibilityResult {
  eligible: boolean;
  reason:
    | 'client_origin'
    | 'already_downloaded'
    | 'max_reminders_reached'
    | 'too_soon_after_publish'
    | 'cooldown_active'
    | 'eligible';
  sentCount: number;
  nextReminderAtIso: string | null;
}

/**
 * Evalúa si corresponde enviar un recordatorio automático de descarga para una versión publicada:
 * - Primeros 3 avisos: cada ~24 h (esperando al menos 24 h desde la publicación).
 * - Avisos 4 y 5: cadencia semanal (~7 días) para evitar saturar destinatarios y cuota SMTP.
 * - Tope máximo estricto: 5 recordatorios en total por versión publicada.
 */
export function evaluateDownloadReminderEligibility(params: {
  version: Pick<
    ClientPublicationVersion,
    'source_origin' | 'download_confirmed_at' | 'published_at' | 'last_reminder_sent_at'
  >;
  sentCount: number;
  nowMs?: number;
}): ReminderEligibilityResult {
  const { version, sentCount, nowMs = Date.now() } = params;

  if (version.source_origin === 'client') {
    return { eligible: false, reason: 'client_origin', sentCount, nextReminderAtIso: null };
  }

  if (version.download_confirmed_at) {
    return { eligible: false, reason: 'already_downloaded', sentCount, nextReminderAtIso: null };
  }

  if (sentCount >= MAX_DOWNLOAD_REMINDERS_PER_VERSION) {
    return { eligible: false, reason: 'max_reminders_reached', sentCount, nextReminderAtIso: null };
  }

  const publishedAtMs = Date.parse(version.published_at);
  if (Number.isFinite(publishedAtMs) && nowMs - publishedAtMs < TWENTY_FOUR_HOURS_MS) {
    return {
      eligible: false,
      reason: 'too_soon_after_publish',
      sentCount,
      nextReminderAtIso: new Date(publishedAtMs + TWENTY_FOUR_HOURS_MS).toISOString(),
    };
  }

  if (version.last_reminder_sent_at) {
    const lastMs = Date.parse(version.last_reminder_sent_at);
    const requiredCooldownMs =
      sentCount >= DAILY_REMINDER_THRESHOLD ? WEEKLY_REMINDER_COOLDOWN_MS : DAILY_REMINDER_COOLDOWN_MS;
    if (Number.isFinite(lastMs) && nowMs - lastMs < requiredCooldownMs) {
      return {
        eligible: false,
        reason: 'cooldown_active',
        sentCount,
        nextReminderAtIso: new Date(lastMs + requiredCooldownMs + 60 * 60 * 1000).toISOString(),
      };
    }
  }

  const upcomingCount = sentCount + 1;
  const nextReminderAtIso =
    upcomingCount >= MAX_DOWNLOAD_REMINDERS_PER_VERSION
      ? null
      : upcomingCount >= DAILY_REMINDER_THRESHOLD
      ? new Date(nowMs + 7 * TWENTY_FOUR_HOURS_MS).toISOString()
      : new Date(nowMs + TWENTY_FOUR_HOURS_MS).toISOString();

  return {
    eligible: true,
    reason: 'eligible',
    sentCount,
    nextReminderAtIso,
  };
}
