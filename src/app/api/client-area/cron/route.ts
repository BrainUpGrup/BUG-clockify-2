import { NextRequest, NextResponse } from 'next/server';
import { authorizeCronOrManager } from '@/lib/cron/cron-auth';
import {
  appendEmailLog,
  appendMovement,
  getActiveClientAccountForCompany,
  listClientAreaCompanies,
  listDownloadReminderCountsByVersion,
  listPublicationVersions,
  syncExpiredPublications,
  updatePublicationVersion,
} from '@/lib/client-area/store';
import {
  buildReminder24hEmail,
  dispatchClientAreaEmail,
  getClientPortalUrl,
} from '@/lib/client-area/email';
import { evaluateDownloadReminderEligibility } from '@/lib/client-area/reminder-policy';
import { ClientPublicationVersion } from '@/types/client-area';

export const dynamic = 'force-dynamic';

async function runHourlyCron(req: NextRequest) {
  const authorized = await authorizeCronOrManager(req);
  if (!authorized) {
    return NextResponse.json({ error: 'No autorizado para ejecutar el cron del Área de Clientes.' }, { status: 401 });
  }

  try {
    // 1. Marcar como caducadas todas las publicaciones vencidas al segundo
    const newlyExpired = await syncExpiredPublications();

    // 2. Agrupar recordatorios por cliente con cadencia progresiva (máx. 5 por archivo)
    const [companies, activeVersions, reminderCounts] = await Promise.all([
      listClientAreaCompanies(),
      listPublicationVersions({ onlyActiveForClient: true }),
      listDownloadReminderCountsByVersion(),
    ]);

    const companyMap = new Map(companies.map((c) => [c.id, c]));
    const nowMs = Date.now();
    const pendingByCompany = new Map<
      string,
      Array<{ version: ClientPublicationVersion; nextReminderAtIso: string | null }>
    >();
    let skippedMaxRemindersCount = 0;

    for (const ver of activeVersions) {
      const sentCount = reminderCounts.get(ver.id) || 0;
      const check = evaluateDownloadReminderEligibility({
        version: ver,
        sentCount,
        nowMs,
      });

      if (!check.eligible) {
        if (check.reason === 'max_reminders_reached') {
          skippedMaxRemindersCount++;
        }
        continue;
      }

      const arr = pendingByCompany.get(ver.company_id) || [];
      arr.push({ version: ver, nextReminderAtIso: check.nextReminderAtIso });
      pendingByCompany.set(ver.company_id, arr);
    }

    const origin = req.headers.get('origin') || req.nextUrl.origin;
    const remindersSent: Array<{ companyId: string; recipient: string; count: number; status: string }> = [];
    let stoppedByQuota = false;

    for (const [companyId, entries] of Array.from(pendingByCompany.entries())) {
      const company = companyMap.get(companyId);
      if (!company) continue;
      const account = await getActiveClientAccountForCompany(companyId);
      const recipient =
        (company.notifications_email || '').trim() ||
        (account?.email || '').trim() ||
        (company.contact_email || '').trim();

      if (!recipient || !recipient.includes('@')) continue;

      const versions = entries.map((e) => e.version);
      const nextReminderAtIso = entries[0]?.nextReminderAtIso ?? null;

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
        next_reminder_at: nextReminderAtIso,
      });

      if (sent.status === 'sent') {
        await Promise.all(
          versions.map((v) => updatePublicationVersion(v.id, { last_reminder_sent_at: reminderIso }))
        );
      }

      await appendMovement({
        companyId,
        eventType: sent.status === 'sent' ? 'email_sent' : 'email_failed',
        actorName: 'Recordatorio automático',
        actorRole: 'system',
        party: 'system',
        details: {
          recipient,
          pending_files: versions.length,
          summary:
            sent.status === 'sent'
              ? `Recordatorio agrupado enviado a ${recipient} (${versions.length} archivos pendientes).`
              : `Error enviando recordatorio a ${recipient}: ${sent.errorMessage || 'error SMTP'}`,
        },
      });

      remindersSent.push({
        companyId,
        recipient,
        count: versions.length,
        status: sent.status,
      });

      if (sent.quotaExceeded) {
        stoppedByQuota = true;
        break;
      }
    }

    return NextResponse.json({
      ok: true,
      executedAt: new Date().toISOString(),
      expiredCount: newlyExpired.length,
      remindersSentCount: remindersSent.length,
      skippedMaxRemindersCount,
      stoppedByQuota,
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
