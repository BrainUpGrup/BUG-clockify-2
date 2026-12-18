import { NextRequest, NextResponse } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import { validateV3UploadedFile } from '@/lib/client-area/auth';
import {
  appendEmailLog,
  appendMovement,
  buildFolderPathLabel,
  createPublicationAndVersion,
  createQueueUpload,
  deletePendingLocalUpload,
  ensureDefaultCompanyFolders,
  ensureNestedSubfolders,
  getClientAreaCompany,
  getPendingLocalUpload,
  listCompanyFolders,
} from '@/lib/client-area/store';
import {
  getActiveStorageMode,
  verifyV3DriveFile,
} from '@/lib/storage/drive-adapter';
import {
  buildPmActivityEmail,
  dispatchClientAreaEmail,
} from '@/lib/client-area/email';
import { emitStorageRealtimeSignal } from '@/lib/realtime-broadcast';

export const dynamic = 'force-dynamic';

/**
 * POST /api/client-area/upload/complete
 * Verifica físicamente el fileId en Google Drive (o disco local) y registra el archivo en Supabase.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const targetScope = body.targetScope as 'queue' | 'client_material' | 'pm_direct';
    const uploadId = String(body.uploadId || '');
    const driveFileId = String(body.driveFileId || '');
    const fileName = String(body.fileName || '');
    const relativePath = body.relativePath ? String(body.relativePath) : null;
    const mimeType = String(body.mimeType || 'application/octet-stream');
    const sizeBytes = Number(body.sizeBytes || 0);
    const localRelFolder = body.localRelFolder ? String(body.localRelFolder) : null;
    const requestedFolderId = body.folderId ? String(body.folderId) : null;
    const batchId = body.batchId ? String(body.batchId) : null;
    const internalNote = body.internalNote ? String(body.internalNote).slice(0, 300) : null;

    if (!driveFileId) {
      return NextResponse.json({ error: 'Falta el identificador de archivo en almacenamiento.' }, { status: 400 });
    }

    const storageMode = getActiveStorageMode();
    const validation = validateV3UploadedFile({
      fileName,
      mimeType,
      sizeBytes,
      relativePath,
      isGoogleDriveMode: storageMode === 'google_drive',
    });
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    let companyId = String(body.companyId || '');
    let actorId = '';
    let actorName = '';
    let actorRole: 'employee' | 'coordinator' | 'admin' | 'client' = 'employee';

    if (targetScope === 'client_material') {
      const clientAuth = await requireClientAreaSession(req);
      if (clientAuth.errorResponse || !clientAuth.account || !clientAuth.company) {
        return clientAuth.errorResponse!;
      }
      companyId = clientAuth.company.id;
      actorId = clientAuth.account.id;
      actorName = clientAuth.account.full_name;
      actorRole = 'client';
    } else {
      const internalAuth = await requireActiveUser(req);
      if (internalAuth.errorResponse || !internalAuth.profile) {
        return internalAuth.errorResponse!;
      }
      if (internalAuth.profile.role === 'admin') {
        return NextResponse.json({ error: 'El rol Admin (Amo de llaves) no tiene acceso operativo al Área de Clientes.' }, { status: 403 });
      }
      if (targetScope === 'pm_direct' && !isManagerRole(internalAuth.profile.role)) {
        return NextResponse.json({ error: 'Permisos insuficientes.' }, { status: 403 });
      }
      actorId = internalAuth.profile.id;
      actorName = internalAuth.profile.full_name || internalAuth.user?.email || 'Equipo Brain Up';
      // Compatibilidad con CHECK constraint BD (`employee` | `coordinator` | `admin`)
      actorRole = internalAuth.profile.role === 'superadmin' ? 'admin' : (internalAuth.profile.role as 'employee' | 'coordinator');
    }

    const company = await getClientAreaCompany(companyId);
    if (!company) {
      return NextResponse.json({ error: 'Empresa no encontrada.' }, { status: 404 });
    }

    const pendingLocal = storageMode === 'simulator' && uploadId ? getPendingLocalUpload(uploadId) : null;
    const effectiveLocalRelFolder = pendingLocal?.localRelFolder || localRelFolder;

    // Verificar existencia real del binario antes de registrar metadatos en BD
    const verified = await verifyV3DriveFile({
      provider: storageMode,
      driveFileId,
      localRelFolder: effectiveLocalRelFolder,
    });
    if (!verified.exists) {
      return NextResponse.json(
        { error: 'El archivo no se confirmó en el almacenamiento. Vuelve a intentar la subida.' },
        { status: 422 }
      );
    }

    if (pendingLocal && uploadId) {
      deletePendingLocalUpload(uploadId);
    }

    const finalSize = verified.sizeBytes > 0 ? verified.sizeBytes : sizeBytes;

    // FLUJO A: Cliente sube material -> se guarda directo en su rama Material que has enviado + avisa a PM
    if (targetScope === 'client_material') {
      const folders = await ensureDefaultCompanyFolders(company);
      const clientRoot =
        folders.find((f) => f.folder_kind === 'client_material' && !f.parent_id) || folders[0];
      let baseFolder = clientRoot;
      const folderCandidateId = pendingLocal?.folderId || requestedFolderId;
      if (folderCandidateId) {
        const match = folders.find((f) => f.id === folderCandidateId && f.folder_kind === 'client_material');
        if (match) baseFolder = match;
      }

      const relDir =
        validation.sanitizedRelativePath && validation.sanitizedRelativePath.includes('/')
          ? validation.sanitizedRelativePath.split('/').slice(0, -1).join('/')
          : null;

      const targetFolder = await ensureNestedSubfolders({
        company,
        rootFolderId: baseFolder.id,
        relativeDirPath: relDir,
        folderKind: 'client_material',
        createdByRole: 'client',
        createdById: actorId,
      });

      const refreshedFolders = await listCompanyFolders(company.id);
      const folderPathLabel = buildFolderPathLabel(targetFolder.id, refreshedFolders);

      const { version } = await createPublicationAndVersion({
        companyId: company.id,
        folderId: targetFolder.id,
        sourceOrigin: 'client',
        fileName: validation.sanitizedName,
        relativePath: validation.sanitizedRelativePath,
        mimeType,
        sizeBytes: finalSize,
        storageProvider: storageMode,
        driveFileId,
        driveFolderPath: targetFolder.drive_relative_path || effectiveLocalRelFolder,
        description: `Material enviado por ${actorName}`,
        expiryPreset: 'indefinite',
        publishedBy: null,
        publishedByName: actorName,
        batchId,
      });

      await appendMovement({
        companyId: company.id,
        eventType: 'client_upload',
        actorId,
        actorName,
        actorRole: 'client',
        party: 'client',
        fileName: validation.sanitizedName,
        folderPath: folderPathLabel,
        publicationVersionId: version.id,
        batchId,
        details: { summary: `Material subido por el cliente a ${folderPathLabel}` },
      });

      // Notificar al buzón interno / PM configurada
      const pmInbox = company.internal_inbox_email || process.env.GMAIL_USER || 'coordinacion@brainupgrup.com';
      if (pmInbox && pmInbox.includes('@')) {
        const mail = buildPmActivityEmail({
          companyName: company.name,
          clientCode: company.client_code,
          kind: 'client_upload',
          actorName,
          fileName: validation.sanitizedName,
          folderPath: folderPathLabel,
          whenIso: new Date().toISOString(),
        });
        const sent = await dispatchClientAreaEmail({
          to: pmInbox,
          eventType: 'client_upload_pm',
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });
        await appendEmailLog({
          company_id: company.id,
          recipient_email: pmInbox,
          event_type: 'client_upload_pm',
          subject: mail.subject,
          body_snapshot: mail.text,
          status: sent.status,
          provider_message_id: sent.providerMessageId,
          error_message: sent.errorMessage,
          retry_count: 0,
          related_version_ids: [version.id],
          next_reminder_at: null,
        });
      }

      await emitStorageRealtimeSignal({
        scope: 'client_area',
        recipientRole: 'coordinator',
        companyId: company.id,
      });

      return NextResponse.json({ ok: true, version });
    }

    // FLUJO B: Empleado o PM sube a la Cola Privada (nunca visible al cliente hasta publicación de la PM)
    const queueUpload = await createQueueUpload({
      company_id: company.id,
      uploaded_by: actorId,
      uploaded_by_name: actorName,
      uploaded_by_role: actorRole as 'employee' | 'coordinator' | 'admin',
      file_name: validation.sanitizedName,
      relative_path: validation.sanitizedRelativePath,
      mime_type: mimeType,
      size_bytes: finalSize,
      storage_provider: storageMode,
      drive_file_id: driveFileId,
      drive_folder_path: effectiveLocalRelFolder,
      upload_status: 'received',
      batch_id: batchId,
      internal_note: internalNote,
    });

    await appendMovement({
      companyId: company.id,
      eventType: targetScope === 'pm_direct' ? 'pm_direct_upload' : 'queue_upload',
      actorId,
      actorName,
      actorRole,
      party: 'brainup',
      fileName: validation.sanitizedName,
      folderPath: 'Cola privada Project Manager',
      queueUploadId: queueUpload.id,
      batchId,
      details: {
        summary:
          targetScope === 'pm_direct'
            ? 'Archivo cargado directamente por Project Manager en cola privada'
            : 'Archivo enviado a la cola privada de Project Manager',
        relative_path: validation.sanitizedRelativePath,
      },
    });

    await emitStorageRealtimeSignal({
      scope: 'client_area',
      recipientRole: 'coordinator',
      companyId: company.id,
    });

    return NextResponse.json({
      ok: true,
      queueUpload:
        actorRole === 'employee'
          ? {
              id: queueUpload.id,
              file_name: queueUpload.file_name,
              size_bytes: queueUpload.size_bytes,
              upload_status: queueUpload.upload_status,
            }
          : queueUpload,
    });
  } catch (err: unknown) {
    console.error('[client-area/upload/complete] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error completando la carga del archivo.' },
      { status: 500 }
    );
  }
}
