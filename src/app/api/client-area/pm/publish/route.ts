import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { requireRole } from '@/lib/api-auth';
import {
  appendEmailLog,
  appendMovement,
  buildFolderPathLabel,
  createPublicationAndVersion,
  ensureDefaultCompanyFolders,
  getActiveClientAccountForCompany,
  getClientAreaCompany,
  getQueueUploadById,
  updateQueueUpload,
} from '@/lib/client-area/store';
import { moveV3DriveFile } from '@/lib/storage/drive-adapter';
import {
  buildPublicationEmail,
  dispatchClientAreaEmail,
  getClientPortalUrl,
  PublicationPreviewItem,
} from '@/lib/client-area/email';
import { ExpiryPreset, ClientPublicationVersion } from '@/types/client-area';
import { emitStorageRealtimeSignal } from '@/lib/realtime-broadcast';

export const dynamic = 'force-dynamic';

interface PublishItemPayload {
  queueUploadId: string;
  folderId: string;
  description: string;
  expiryPreset: ExpiryPreset;
  idempotencyKey?: string;
}

const VALID_PRESETS = new Set<ExpiryPreset>(['24h', '7d', '1m', 'indefinite']);

/**
 * POST /api/client-area/pm/publish
 * Publica 1 o varios archivos de la cola privada para el cliente.
 * - Obliga descripción literal de 1..300 caracteres y caducidad explícita por archivo.
 * - Mueve los archivos a la carpeta destino en Google Drive (o disco local).
 * - Envía correo literal al cliente (notifications_email o email de acceso) y registra traza en client_email_logs.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(
    req,
    ['coordinator', 'superadmin'],
    'Solo la Project Manager o Superadmin puede publicar archivos hacia el Área de Clientes.'
  );
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  try {
    const body = await req.json().catch(() => ({}));
    const companyId = String(body.companyId || '');
    const items = Array.isArray(body.items) ? (body.items as PublishItemPayload[]) : [];
    const sendEmail = body.sendEmail !== false;

    if (!companyId || items.length === 0) {
      return NextResponse.json({ error: 'Selecciona al menos un archivo para publicar.' }, { status: 400 });
    }

    const company = await getClientAreaCompany(companyId);
    if (!company) {
      return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });
    }

    const folders = await ensureDefaultCompanyFolders(company);
    const folderMap = new Map(folders.map((f) => [f.id, f]));

    // Validación estricta previa de todo el lote
    for (const item of items) {
      const desc = (item.description || '').trim();
      if (desc.length < 1 || desc.length > 300) {
        return NextResponse.json(
          { error: 'Cada archivo publicado requiere una descripción obligatoria de entre 1 y 300 caracteres.' },
          { status: 400 }
        );
      }
      if (!VALID_PRESETS.has(item.expiryPreset)) {
        return NextResponse.json({ error: 'Caducidad no válida. Usa 24h, 7d, 1m o indefinite.' }, { status: 400 });
      }
      if (!item.folderId || !folderMap.has(item.folderId)) {
        return NextResponse.json({ error: 'Selecciona una carpeta destino válida de esta empresa.' }, { status: 400 });
      }
    }

    const batchId = `pub_${crypto.randomUUID().slice(0, 12)}`;
    const pmName = auth.profile.full_name || auth.user?.email || 'Project Manager';
    const publishedVersions: ClientPublicationVersion[] = [];
    const emailItems: PublicationPreviewItem[] = [];

    for (const item of items) {
      const queueItem = await getQueueUploadById(item.queueUploadId);
      if (!queueItem || queueItem.company_id !== company.id) {
        continue;
      }
      if (queueItem.upload_status !== 'received') {
        continue;
      }

      const targetFolder = folderMap.get(item.folderId)!;
      const folderPathLabel = buildFolderPathLabel(targetFolder.id, folders);
      const targetLocalFolder = targetFolder.drive_relative_path || `${company.client_code}/${targetFolder.name}`;

      // Mover archivo en Google Drive (o disco local) desde la cola privada a su carpeta publicada
      const moveRes = await moveV3DriveFile({
        provider: queueItem.storage_provider,
        driveFileId: queueItem.drive_file_id,
        targetDriveFolderId: targetFolder.drive_folder_id || null,
        currentLocalFolder: queueItem.drive_folder_path,
        targetLocalFolder,
      });

      const { version, deduplicated } = await createPublicationAndVersion({
        companyId: company.id,
        folderId: targetFolder.id,
        sourceOrigin: 'brainup',
        queueUploadId: queueItem.id,
        fileName: queueItem.file_name,
        relativePath: queueItem.relative_path,
        mimeType: queueItem.mime_type,
        sizeBytes: queueItem.size_bytes,
        storageProvider: queueItem.storage_provider,
        driveFileId: queueItem.drive_file_id,
        driveFolderPath: moveRes.driveFolderPath,
        description: item.description.trim(),
        expiryPreset: item.expiryPreset,
        publishedBy: auth.profile.id,
        publishedByName: pmName,
        batchId,
        idempotencyKey: item.idempotencyKey || `${queueItem.id}:${targetFolder.id}`,
      });

      if (!deduplicated) {
        await updateQueueUpload(queueItem.id, { upload_status: 'published' });
        await appendMovement({
          companyId: company.id,
          eventType: 'published',
          actorId: auth.profile.id,
          actorName: pmName,
          actorRole: auth.profile.role,
          party: 'brainup',
          fileName: version.file_name,
          folderPath: folderPathLabel,
          publicationVersionId: version.id,
          queueUploadId: queueItem.id,
          batchId,
          details: {
            description: version.description,
            expiry_preset: version.expiry_preset,
            expires_at: version.expires_at,
            summary: `Publicado en ${folderPathLabel} (${version.expiry_preset})`,
          },
        });
      }

      publishedVersions.push({ ...version, folder_path: folderPathLabel });
      emailItems.push({
        fileName: version.file_name,
        sizeBytes: version.size_bytes,
        description: version.description,
        expiryPreset: version.expiry_preset,
        expiresAt: version.expires_at,
        folderPath: folderPathLabel,
      });
    }

    if (publishedVersions.length === 0) {
      return NextResponse.json(
        { error: 'No había archivos pendientes válidos para publicar (posiblemente ya fueron publicados).' },
        { status: 409 }
      );
    }

    // Enviar aviso por correo al cliente (si existe email de avisos o interlocutor configurado)
    let emailStatus: 'sent' | 'failed' | 'skipped' = 'skipped';
    let recipientEmail: string | null = null;
    const account = await getActiveClientAccountForCompany(company.id);
    recipientEmail =
      (company.notifications_email || '').trim() ||
      (account?.email || '').trim() ||
      (company.contact_email || '').trim() ||
      null;

    if (sendEmail && recipientEmail && recipientEmail.includes('@')) {
      const origin = req.headers.get('origin') || req.nextUrl.origin;
      const mail = buildPublicationEmail({
        companyName: company.name,
        clientCode: company.client_code,
        recipientName: account?.full_name || company.contact_name || company.name,
        pmName,
        items: emailItems,
        portalUrl: getClientPortalUrl('/clientes', origin),
      });

      const dispatch = await dispatchClientAreaEmail({
        to: recipientEmail,
        eventType: 'publication_notice',
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });

      emailStatus = dispatch.status;
      const nextReminder = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await appendEmailLog({
        company_id: company.id,
        recipient_email: recipientEmail,
        event_type: 'publication_notice',
        subject: mail.subject,
        body_snapshot: mail.text,
        status: dispatch.status,
        provider_message_id: dispatch.providerMessageId,
        error_message: dispatch.errorMessage,
        retry_count: 0,
        related_version_ids: publishedVersions.map((v) => v.id),
        next_reminder_at: nextReminder,
      });

      await appendMovement({
        companyId: company.id,
        eventType: dispatch.status === 'sent' ? 'email_sent' : 'email_failed',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        batchId,
        details: {
          recipient: recipientEmail,
          subject: mail.subject,
          error: dispatch.errorMessage,
          summary:
            dispatch.status === 'sent'
              ? `Aviso de publicación enviado a ${recipientEmail}`
              : `Error enviando aviso a ${recipientEmail}: ${dispatch.errorMessage || 'error SMTP'}`,
        },
      });
    }

    await emitStorageRealtimeSignal({
      scope: 'client_area',
      recipientRole: 'all',
      companyId: company.id,
    });

    return NextResponse.json({
      ok: true,
      publishedCount: publishedVersions.length,
      versions: publishedVersions,
      emailStatus,
      recipientEmail,
    });
  } catch (err: unknown) {
    console.error('[client-area/pm/publish] Error:', err);
    return NextResponse.json({ error: 'Error publicando los archivos.' }, { status: 500 });
  }
}
