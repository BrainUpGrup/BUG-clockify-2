import { NextRequest, NextResponse } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import {
  appendEmailLog,
  appendMovement,
  buildFolderPathLabel,
  getClientAreaCompany,
  getPublicationVersionById,
  getQueueUploadById,
  listCompanyFolders,
  markVersionSeen,
  updatePublicationVersion,
} from '@/lib/client-area/store';
import { streamV3DriveFile } from '@/lib/storage/drive-adapter';
import { isVersionExpired } from '@/lib/client-area/time';
import { buildPmActivityEmail, dispatchClientAreaEmail } from '@/lib/client-area/email';

export const dynamic = 'force-dynamic';

/**
 * GET /api/client-area/download/[versionId]
 * Stream privado autenticado desde Google Drive 5 TB (o disco local) sin enlaces públicos.
 * - Comprueba expiración al segundo para clientes.
 * - `disposition=inline`: vista previa (retira "Nuevo", NO retira "Pendiente de descarga").
 * - `disposition=attachment` (por defecto): registra `download_started` al empezar y confirma
 *   `download_completed` al entregar el 100% de los bytes (retirando "Pendiente de descarga" y deteniendo recordatorios).
 * - `source=queue`: exclusivo PM/Admin para previsualizar archivos en la cola privada.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ versionId: string }> }
) {
  const { versionId } = await context.params;
  const disposition = req.nextUrl.searchParams.get('disposition') === 'inline' ? 'inline' : 'attachment';
  const source = req.nextUrl.searchParams.get('source') === 'queue' ? 'queue' : 'publication';

  // MODO COLA PRIVADA: SOLO PM / ADMIN
  if (source === 'queue') {
    const internal = await requireActiveUser(req);
    if (internal.errorResponse || !internal.profile || !isManagerRole(internal.profile.role)) {
      return NextResponse.json({ error: 'Acceso denegado a la cola privada.' }, { status: 403 });
    }
    const qItem = await getQueueUploadById(versionId);
    if (!qItem) {
      return NextResponse.json({ error: 'Archivo no encontrado en la cola privada.' }, { status: 404 });
    }
    const streamRes = await streamV3DriveFile({
      provider: qItem.storage_provider,
      driveFileId: qItem.drive_file_id,
      localRelFolder: qItem.drive_folder_path,
    });
    if (!streamRes) {
      return NextResponse.json({ error: 'Binario no disponible en almacenamiento.' }, { status: 404 });
    }

    const headers = new Headers();
    const qMime = qItem.mime_type || 'application/octet-stream';
    const isQueueSvg = qMime.toLowerCase().includes('svg') || qItem.file_name.toLowerCase().endsWith('.svg');
    const safeQueueDisposition = isQueueSvg ? 'attachment' : disposition;
    headers.set('Content-Type', isQueueSvg ? 'image/svg+xml' : qMime);
    headers.set(
      'Content-Disposition',
      `${safeQueueDisposition}; filename="${encodeURIComponent(qItem.file_name)}"; filename*=UTF-8''${encodeURIComponent(qItem.file_name)}`
    );
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (isQueueSvg) {
      headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
    }
    if (streamRes.contentLength) headers.set('Content-Length', String(streamRes.contentLength));

    return new NextResponse(streamRes.stream, { status: 200, headers });
  }

  // MODO PUBLICACIÓN: separación explícita entre actor PM (?actor=pm) y actor Cliente (sesión aislada /clientes)
  const requestedActor = req.nextUrl.searchParams.get('actor');
  let isClientActor = false;
  let clientCheck: Awaited<ReturnType<typeof requireClientAreaSession>> | null = null;
  let internalActor: { id: string; name: string; role: string } | null = null;

  if (requestedActor === 'pm') {
    const internal = await requireActiveUser(req);
    if (internal.errorResponse || !internal.profile || !isManagerRole(internal.profile.role)) {
      return NextResponse.json(
        { error: 'Solo Coordinación o Dirección puede descargar con vista Project Manager.' },
        { status: 403 }
      );
    }
    internalActor = {
      id: internal.profile.id,
      name: internal.profile.full_name || internal.user?.email || 'Coordinación',
      role: internal.profile.role,
    };
  } else {
    clientCheck = await requireClientAreaSession(req);
    if (!clientCheck.errorResponse && clientCheck.account && clientCheck.company) {
      isClientActor = true;
    } else {
      const internal = await requireActiveUser(req);
      if (internal.errorResponse || !internal.profile || !isManagerRole(internal.profile.role)) {
        return NextResponse.json(
          { error: 'Debes iniciar sesión para acceder a este archivo.' },
          { status: 401 }
        );
      }
      internalActor = {
        id: internal.profile.id,
        name: internal.profile.full_name || internal.user?.email || 'Coordinación',
        role: internal.profile.role,
      };
    }
  }

  const version = await getPublicationVersionById(versionId);
  if (!version) {
    return NextResponse.json({ error: 'Archivo no encontrado.' }, { status: 404 });
  }

  if (isClientActor && clientCheck?.company) {
    if (version.company_id !== clientCheck.company.id) {
      return NextResponse.json({ error: 'No tienes permiso para acceder a este archivo.' }, { status: 403 });
    }
    if (version.status !== 'published' || isVersionExpired(version.status, version.expires_at)) {
      return NextResponse.json(
        { error: 'Este archivo ya ha caducado o fue retirado del Área de Clientes.' },
        { status: 410 }
      );
    }
  }

  const company =
    isClientActor && clientCheck?.company
      ? clientCheck.company
      : await getClientAreaCompany(version.company_id);

  const folders = company ? await listCompanyFolders(company.id) : [];
  const folderPath = buildFolderPathLabel(version.folder_id, folders);

  // Abrir stream privado desde Drive / local
  const streamRes = await streamV3DriveFile({
    provider: version.storage_provider,
    driveFileId: version.drive_file_id,
    localRelFolder: version.drive_folder_path,
  });

  if (!streamRes) {
    if (isClientActor && clientCheck?.account && disposition === 'attachment') {
      await appendMovement({
        companyId: version.company_id,
        eventType: 'download_failed',
        actorId: clientCheck.account.id,
        actorName: clientCheck.account.full_name,
        actorRole: 'client',
        party: 'client',
        fileName: version.file_name,
        folderPath,
        publicationVersionId: version.id,
        details: { summary: 'No se encontró el archivo físico al intentar la descarga.' },
      });
    }
    return NextResponse.json({ error: 'El archivo físico no está disponible en este momento.' }, { status: 404 });
  }

  // Si es el cliente, marcar como visto (retira "Nuevo")
  if (isClientActor && clientCheck?.account) {
    await markVersionSeen(clientCheck.account.id, version.id);
  }

  let finalStream: ReadableStream<Uint8Array> = streamRes.stream;

  // Confirmación real de descarga (solo cuando es attachment por el cliente)
  if (isClientActor && clientCheck?.account && disposition === 'attachment') {
    const account = clientCheck.account;
    const nowIso = new Date().toISOString();
    const isFirstStart = !version.download_started_at;
    const wasPending = version.source_origin !== 'client' && !version.download_confirmed_at;

    await appendMovement({
      companyId: version.company_id,
      eventType: 'download_started',
      actorId: account.id,
      actorName: account.full_name,
      actorRole: 'client',
      party: 'client',
      fileName: version.file_name,
      folderPath,
      publicationVersionId: version.id,
      details: { summary: `Descarga iniciada por ${account.full_name}` },
    });

    if (isFirstStart) {
      await updatePublicationVersion(version.id, { download_started_at: nowIso });
      // Aviso inicial a la PM/buzón interno
      const pmInbox = company?.internal_inbox_email || process.env.GMAIL_USER;
      if (pmInbox && pmInbox.includes('@') && company && version.source_origin !== 'client') {
        const mail = buildPmActivityEmail({
          companyName: company.name,
          clientCode: company.client_code,
          kind: 'download_started',
          actorName: account.full_name,
          fileName: version.file_name,
          folderPath,
          whenIso: nowIso,
        });
        dispatchClientAreaEmail({
          to: pmInbox,
          eventType: 'download_started_pm',
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        })
          .then((sent) =>
            appendEmailLog({
              company_id: company.id,
              recipient_email: pmInbox,
              event_type: 'download_started_pm',
              subject: mail.subject,
              body_snapshot: mail.text,
              status: sent.status,
              provider_message_id: sent.providerMessageId,
              error_message: sent.errorMessage,
              retry_count: 0,
              related_version_ids: [version.id],
              next_reminder_at: null,
            })
          )
          .catch(() => {});
      }
    }

    // TransformStream que confirma descarga completada SOLO tras enviar todos los bytes
    let streamedBytes = 0;
    const tracker = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        streamedBytes += chunk.byteLength;
        controller.enqueue(chunk);
      },
      async flush() {
        const completedIso = new Date().toISOString();
        await updatePublicationVersion(version.id, {
          download_confirmed_at: version.download_confirmed_at || completedIso,
          download_confirmed_by: version.download_confirmed_by || account.id,
          download_count: (version.download_count || 0) + 1,
        });

        await appendMovement({
          companyId: version.company_id,
          eventType: 'download_completed',
          actorId: account.id,
          actorName: account.full_name,
          actorRole: 'client',
          party: 'client',
          fileName: version.file_name,
          folderPath,
          publicationVersionId: version.id,
          details: {
            streamed_bytes: streamedBytes,
            summary: `Descarga completada y confirmada (${streamedBytes} bytes entregados).`,
          },
        });

        if (wasPending && company) {
          const pmInbox = company.internal_inbox_email || process.env.GMAIL_USER;
          if (pmInbox && pmInbox.includes('@')) {
            const mail = buildPmActivityEmail({
              companyName: company.name,
              clientCode: company.client_code,
              kind: 'download_completed',
              actorName: account.full_name,
              fileName: version.file_name,
              folderPath,
              whenIso: completedIso,
            });
            const sent = await dispatchClientAreaEmail({
              to: pmInbox,
              eventType: 'download_completed_pm',
              subject: mail.subject,
              html: mail.html,
              text: mail.text,
            });
            await appendEmailLog({
              company_id: company.id,
              recipient_email: pmInbox,
              event_type: 'download_completed_pm',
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
        }
      },
    });

    finalStream = streamRes.stream.pipeThrough(tracker);
  } else if (internalActor && disposition === 'attachment') {
    await appendMovement({
      companyId: version.company_id,
      eventType: 'download_completed',
      actorId: internalActor.id,
      actorName: internalActor.name,
      actorRole: internalActor.role,
      party: 'brainup',
      fileName: version.file_name,
      folderPath,
      publicationVersionId: version.id,
      details: { summary: `Descargado internamente por ${internalActor.name}` },
    });
  }

  const headers = new Headers();
  const rawMime = version.mime_type || 'application/octet-stream';
  const isSvg = rawMime.toLowerCase().includes('svg') || version.file_name.toLowerCase().endsWith('.svg');
  const safeDisposition = isSvg ? 'attachment' : disposition;
  const safeMime = isSvg ? 'image/svg+xml' : rawMime;
  headers.set('Content-Type', safeMime);
  headers.set(
    'Content-Disposition',
    `${safeDisposition}; filename="${encodeURIComponent(version.file_name)}"; filename*=UTF-8''${encodeURIComponent(version.file_name)}`
  );
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (isSvg) {
    headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
  }
  if (streamRes.contentLength) {
    headers.set('Content-Length', String(streamRes.contentLength));
  }

  return new NextResponse(finalStream, { status: 200, headers });
}
