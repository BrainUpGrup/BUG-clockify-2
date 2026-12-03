import { NextRequest, NextResponse } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';
import {
  appendEmailLog,
  appendMovement,
  getActiveClientAccountForCompany,
  listClientAreaCompanies,
  listPublicationVersions,
  syncExpiredPublications,
  updatePublicationVersion,
} from '@/lib/client-area/store';
import {
  buildReminder24hEmail,
  dispatchClientAreaEmail,
  getClientPortalUrl,
} from '@/lib/client-area/email';
import { ClientPublicationVersion } from '@/types/client-area';

export const dynamic = 'force-dynamic';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
// Margen de 23h entre recordatorios diarios para absorber el jitter normal del cron diario de Vercel Hobby
const REMINDER_COOLDOWN_MS = 23 * 60 * 60 * 1000;

async function authorizeCronOrManager(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization') || '';
  const querySecret = req.nextUrl.searchParams.get('secret') || '';

  if (secret && (authHeader === `Bearer ${secret}` || querySecret === secret)) {
    return true;
  }

  // Permitir también invocación manual desde Coordinación/Admin autenticados en IAIAHUB
  const internal = await requireActiveUser(req);
  if (!internal.errorResponse && internal.profile && isManagerRole(internal.profile.role)) {
    return true;
  }

  return false;
}

async function runHourlyCron(req: NextRequest) {
  const authorized = await authorizeCronOrManager(req);
  if (!authorized) {
    return NextResponse.json({ error: 'No autorizado para ejecutar el cron del Área de Clientes.' }, { status: 401 });
  }

  try {
    // 1. Marcar como caducadas todas las publicaciones vencidas al segundo
    const newlyExpired = await syncExpiredPublications();

    // 2. Agrupar recordatorios cada 24h por cliente (solo archivos Brain Up vigentes sin descarga confirmada)
    const [companies, activeVersions] = await Promise.all([
      listClientAreaCompanies(),
      listPublicationVersions({ onlyActiveForClient: true }),
    ]);

    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const nowMs = Date.now();
    const pendingByCompany = new Map<string, ClientPublicationVersion[]>();

    for (const ver of activeVersions) {
      if (ver.source_origin === 'client') continue;
      if (ver.download_confirmed_at) continue;

      const publishedAgeMs = nowMs - Date.parse(ver.published_at);
      if (publishedAgeMs < TWENTY_FOUR_HOURS_MS) continue;

      if (ver.last_reminder_sent_at) {
        const sinceLastReminderMs = nowMs - Date.parse(ver.last_reminder_sent_at);
        if (sinceLastReminderMs < REMINDER_COOLDOWN_MS) continue;
      }

      const arr = pendingByCompany.get(ver.company_id) || [];
      arr.push(ver);
      pendingByCompany.set(ver.company_id, arr);
    }

    const origin = req.headers.get('origin') || req.nextUrl.origin;
    const remindersSent: Array<{ companyId: string; recipient: string; count: number; status: string }> = [];

    for (const [companyId, versions] of Array.from(pendingByCompany.entries())) {
      const company = companyMap.get(companyId);
      if (!company) continue;
      const account = await getActiveClientAccountForCompany(companyId);
      const recipient =
        (company.notifications_email || '').trim() ||
        (account?.email || '').trim() ||
        (company.contact_email || '').trim();

      if (!recipient || !recipient.includes('@')) continue;

      const mail = buildReminder24hEmail({
        company,
        recipientName: account?.full_name || company.name,
        versions,
        portalUrl: getClientPortalUrl('/clientes', origin),
      });

      const sent = await dispatchClientAreaEmail({
        to: recipient,
        eventType: 'download_reminder_24h',
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });

      const reminderIso = new Date().toISOString();
      const nextReminderIso = new Date(nowMs + TWENTY_FOUR_HOURS_MS).toISOString();

      await appendEmailLog({
        company_id: companyId,
        recipient_email: recipient,
        event_type: 'download_reminder_24h',
        subject: mail.subject,
        body_snapshot: mail.text,
        status: sent.status,
        provider_message_id: sent.providerMessageId,
        error_message: sent.errorMessage,
        retry_count: 0,
        related_version_ids: versions.map((v) => v.id),
        next_reminder_at: nextReminderIso,
      });

      if (sent.status === 'sent') {
        for (const v of versions) {
          await updatePublicationVersion(v.id, { last_reminder_sent_at: reminderIso });
        }
      }

      await appendMovement({
        companyId,
        eventType: sent.status === 'sent' ? 'email_sent' : 'email_failed',
        actorName: 'Recordatorio automático 24 h',
        actorRole: 'system',
        party: 'system',
        details: {
          recipient,
          pending_files: versions.length,
          summary:
            sent.status === 'sent'
              ? `Recordatorio agrupado 24 h enviado a ${recipient} (${versions.length} archivos pendientes).`
              : `Error enviando recordatorio 24 h a ${recipient}: ${sent.errorMessage || 'error SMTP'}`,
        },
      });

      remindersSent.push({
        companyId,
        recipient,
        count: versions.length,
        status: sent.status,
      });
    }

    return NextResponse.json({
      ok: true,
      executedAt: new Date().toISOString(),
      expiredCount: newlyExpired.length,
      remindersSentCount: remindersSent.length,
      reminders: remindersSent,
    });
  } catch (err: unknown) {
    console.error('[client-area/cron] Error:', err);
    return NextResponse.json({ error: 'Error ejecutando el cron horario.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return runHourlyCron(req);
}

export async function POST(req: NextRequest) {
  return runHourlyCron(req);
}
