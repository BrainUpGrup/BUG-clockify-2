import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import {
  appendEmailLog,
  appendMovement,
  buildFolderPathLabel,
  getActiveClientAccountForCompany,
  getClientAreaCompany,
  getPublicationVersionById,
  listCompanyFolders,
  updatePublicationVersion,
} from '@/lib/client-area/store';
import { computeExpiryDate, EXPIRY_PRESET_LABELS } from '@/lib/client-area/time';
import {
  buildPublicationEmail,
  dispatchClientAreaEmail,
  getClientPortalUrl,
} from '@/lib/client-area/email';
import { ExpiryPreset } from '@/types/client-area';

export const dynamic = 'force-dynamic';

const VALID_PRESETS = new Set<ExpiryPreset>(['24h', '7d', '1m', 'indefinite']);

/**
 * PATCH /api/client-area/pm/publications/[id]
 * Acciones de control de la PM sobre archivos publicados:
 *  - action = 'withdraw' (Retirar del portal del cliente)
 *  - action = 'change_expiry' (Cambiar caducidad)
 *  - action = 'republish' (Republicar caducado/retirado con nueva caducidad y descripción)
 *  - action = 'resend_email' (Reenviar aviso por correo al cliente)
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(req, ['coordinator', 'superadmin']);
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  try {
    const { id: versionId } = await context.params;
    const version = await getPublicationVersionById(versionId);
    if (!version) {
      return NextResponse.json({ error: 'Publicación no encontrada.' }, { status: 404 });
    }

    const company = await getClientAreaCompany(version.company_id);
    if (!company) {
      return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const pmName = auth.profile.full_name || auth.user?.email || 'Project Manager';
    const folders = await listCompanyFolders(company.id);
    const folderPath = buildFolderPathLabel(version.folder_id, folders);

    if (action === 'withdraw') {
      const updated = await updatePublicationVersion(version.id, { status: 'withdrawn' });
      await appendMovement({
        companyId: company.id,
        eventType: 'withdrawn',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        fileName: version.file_name,
        folderPath,
        publicationVersionId: version.id,
        details: { summary: 'Archivo retirado manualmente del Área de Clientes.' },
      });
      return NextResponse.json({ ok: true, version: updated });
    }

    if (action === 'change_expiry') {
      const expiryPreset = body.expiryPreset as ExpiryPreset;
      if (!VALID_PRESETS.has(expiryPreset)) {
        return NextResponse.json({ error: 'Caducidad no válida.' }, { status: 400 });
      }
      const nextExpiresAt = computeExpiryDate(expiryPreset);
      const updated = await updatePublicationVersion(version.id, {
        expiry_preset: expiryPreset,
        expires_at: nextExpiresAt,
        status: version.status === 'expired' ? 'published' : version.status,
      });

      await appendMovement({
        companyId: company.id,
        eventType: 'expiry_changed',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        fileName: version.file_name,
        folderPath,
        publicationVersionId: version.id,
        details: {
          expiry_preset: expiryPreset,
          expires_at: nextExpiresAt,
          summary: `Caducidad actualizada a ${EXPIRY_PRESET_LABELS[expiryPreset]}`,
        },
      });
      return NextResponse.json({ ok: true, version: updated });
    }

    if (action === 'republish') {
      const expiryPreset = (body.expiryPreset as ExpiryPreset) || '7d';
      const description = String(body.description || version.description || '').trim();
      if (!VALID_PRESETS.has(expiryPreset)) {
        return NextResponse.json({ error: 'Caducidad no válida.' }, { status: 400 });
      }
      if (description.length < 1 || description.length > 300) {
        return NextResponse.json({ error: 'La descripción debe tener entre 1 y 300 caracteres.' }, { status: 400 });
      }

      const nextExpiresAt = computeExpiryDate(expiryPreset);
      const updated = await updatePublicationVersion(version.id, {
        status: 'published',
        description,
        expiry_preset: expiryPreset,
        expires_at: nextExpiresAt,
        published_at: new Date().toISOString(),
        download_confirmed_at: null,
        download_confirmed_by: null,
      });

      await appendMovement({
        companyId: company.id,
        eventType: 'republished',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        fileName: version.file_name,
        folderPath,
        publicationVersionId: version.id,
        details: {
          description,
          expiry_preset: expiryPreset,
          expires_at: nextExpiresAt,
          summary: `Archivo republicado (${EXPIRY_PRESET_LABELS[expiryPreset]})`,
        },
      });

      // Enviar aviso al cliente si existe destinatario
      const account = await getActiveClientAccountForCompany(company.id);
      const recipient =
        (company.notifications_email || '').trim() || (account?.email || '').trim() || (company.contact_email || '').trim();
      if (recipient && recipient.includes('@') && body.sendEmail !== false) {
        const origin = req.headers.get('origin') || req.nextUrl.origin;
        const mail = buildPublicationEmail({
          companyName: company.name,
          clientCode: company.client_code,
          recipientName: account?.full_name || company.name,
          pmName,
          items: [
            {
              fileName: version.file_name,
              sizeBytes: version.size_bytes,
              description,
              expiryPreset,
              expiresAt: nextExpiresAt,
              folderPath,
            },
          ],
          portalUrl: getClientPortalUrl('/clientes', origin),
        });
        const sent = await dispatchClientAreaEmail({
          to: recipient,
          eventType: 'publication_notice',
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });
        await appendEmailLog({
          company_id: company.id,
          recipient_email: recipient,
          event_type: 'publication_notice',
          subject: mail.subject,
          body_snapshot: mail.text,
          status: sent.status,
          provider_message_id: sent.providerMessageId,
          error_message: sent.errorMessage,
          retry_count: 0,
          related_version_ids: [version.id],
          next_reminder_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        });
      }

      return NextResponse.json({ ok: true, version: updated });
    }

    if (action === 'resend_email') {
      if (version.status !== 'published') {
        return NextResponse.json(
          { error: 'Solo se puede reenviar el aviso de archivos publicados y vigentes.' },
          { status: 400 }
        );
      }
      const account = await getActiveClientAccountForCompany(company.id);
      const recipient =
        (company.notifications_email || '').trim() || (account?.email || '').trim() || (company.contact_email || '').trim();
      if (!recipient || !recipient.includes('@')) {
        return NextResponse.json(
          { error: 'Configura primero un correo de avisos o interlocutor en la pestaña Ficha.' },
          { status: 400 }
        );
      }

      const origin = req.headers.get('origin') || req.nextUrl.origin;
      const mail = buildPublicationEmail({
        companyName: company.name,
        clientCode: company.client_code,
        recipientName: account?.full_name || company.name,
        pmName,
        items: [
          {
            fileName: version.file_name,
            sizeBytes: version.size_bytes,
            description: version.description,
            expiryPreset: version.expiry_preset,
            expiresAt: version.expires_at,
            folderPath,
          },
        ],
        portalUrl: getClientPortalUrl('/clientes', origin),
      });

      const sent = await dispatchClientAreaEmail({
        to: recipient,
        eventType: 'resend_notice',
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });

      await appendEmailLog({
        company_id: company.id,
        recipient_email: recipient,
        event_type: 'resend_notice',
        subject: mail.subject,
        body_snapshot: mail.text,
        status: sent.status,
        provider_message_id: sent.providerMessageId,
        error_message: sent.errorMessage,
        retry_count: 1,
        related_version_ids: [version.id],
        next_reminder_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });

      await appendMovement({
        companyId: company.id,
        eventType: sent.status === 'sent' ? 'email_sent' : 'email_failed',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        fileName: version.file_name,
        folderPath,
        publicationVersionId: version.id,
        details: {
          recipient,
          summary:
            sent.status === 'sent'
              ? `Aviso reenviado manualmente a ${recipient}`
              : `Error reenviando aviso a ${recipient}`,
        },
      });

      return NextResponse.json({ ok: true, emailStatus: sent.status, recipient });
    }

    return NextResponse.json({ error: 'Acción no reconocida.' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[client-area/pm/publications] PATCH error:', err);
    return NextResponse.json({ error: 'Error actualizando la publicación.' }, { status: 500 });
  }
}
