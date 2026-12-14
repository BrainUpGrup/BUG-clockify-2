import { NextRequest, NextResponse } from 'next/server';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import {
  appendMovement,
  buildFolderPathLabel,
  listCompanyFolders,
  listPublicationVersions,
  markVersionSeen,
  updatePublicationVersion,
} from '@/lib/client-area/store';
import { readV3DriveFileBuffer } from '@/lib/storage/drive-adapter';
import { buildZipBuffer, ZipEntryInput } from '@/lib/client-area/zip-stream';
import { isVersionExpired } from '@/lib/client-area/time';

export const dynamic = 'force-dynamic';
const MAX_ZIP_FILES = 60;
const MAX_ZIP_TOTAL_BYTES = 200 * 1024 * 1024;

/**
 * POST /api/client-area/download/zip
 * Empaqueta en ZIP varios archivos seleccionados o una carpeta completa (incluyendo subcarpetas)
 * con verificación de vigencia al segundo y confirmación de descarga por archivo.
 */
export async function POST(req: NextRequest) {
  const verified = await requireClientAreaSession(req);
  if (verified.errorResponse || !verified.account || !verified.company) {
    return verified.errorResponse!;
  }

  const { account, company } = verified;

  try {
    const body = await req.json().catch(() => ({}));
    const versionIds: string[] = Array.isArray(body.versionIds) ? body.versionIds.map(String) : [];
    const folderId = body.folderId ? String(body.folderId) : null;

    const [folders, allActive] = await Promise.all([
      listCompanyFolders(company.id),
      listPublicationVersions({ companyId: company.id, onlyActiveForClient: true }),
    ]);

    const nonExpired = allActive.filter((v) => !isVersionExpired(v.status, v.expires_at));
    let selected = nonExpired;

    if (folderId) {
      // Recopilar folderId + todas sus subcarpetas descendientes
      const allowedFolderIds = new Set<string>([folderId]);
      let added = true;
      while (added) {
        added = false;
        for (const f of folders) {
          if (f.parent_id && allowedFolderIds.has(f.parent_id) && !allowedFolderIds.has(f.id)) {
            allowedFolderIds.add(f.id);
            added = true;
          }
        }
      }
      selected = nonExpired.filter((v) => allowedFolderIds.has(v.folder_id));
    } else if (versionIds.length > 0) {
      const idSet = new Set(versionIds);
      selected = nonExpired.filter((v) => idSet.has(v.id));
    } else {
      return NextResponse.json({ error: 'Selecciona archivos o una carpeta para descargar en ZIP.' }, { status: 400 });
    }

    if (selected.length === 0) {
      return NextResponse.json(
        { error: 'No hay archivos vigentes disponibles en la selección o carpeta elegida.' },
        { status: 404 }
      );
    }

    if (selected.length > MAX_ZIP_FILES) {
      return NextResponse.json(
        { error: `El paquete ZIP admite un máximo de ${MAX_ZIP_FILES} archivos por descarga.` },
        { status: 413 }
      );
    }

    const declaredBytes = selected.reduce((sum, v) => sum + (Number(v.size_bytes) || 0), 0);
    if (declaredBytes > MAX_ZIP_TOTAL_BYTES) {
      return NextResponse.json(
        { error: 'El tamaño acumulado supera el límite de 200 MB por descarga ZIP. Descarga por subcarpetas.' },
        { status: 413 }
      );
    }

    const zipEntries: ZipEntryInput[] = [];
    const includedVersions = [];
    const nowIso = new Date().toISOString();
    let accumulatedBytes = 0;

    for (const ver of selected) {
      const buf = await readV3DriveFileBuffer({
        provider: ver.storage_provider,
        driveFileId: ver.drive_file_id,
        localRelFolder: ver.drive_folder_path,
      });
      if (!buf) continue;

      accumulatedBytes += buf.byteLength;
      if (accumulatedBytes > MAX_ZIP_TOTAL_BYTES) {
        return NextResponse.json(
          { error: 'El tamaño real de los archivos supera el límite de 200 MB por descarga ZIP.' },
          { status: 413 }
        );
      }

      const folderLabel = buildFolderPathLabel(ver.folder_id, folders).replace(/\s*\/\s*/g, '/');
      zipEntries.push({
        path: `${folderLabel}/${ver.file_name}`,
        data: buf,
        modifiedAt: new Date(ver.published_at),
      });
      includedVersions.push({ ver, folderLabel });
    }

    if (zipEntries.length === 0) {
      return NextResponse.json({ error: 'No se pudieron leer los archivos físicos para crear el ZIP.' }, { status: 404 });
    }

    const zipBuffer = buildZipBuffer(zipEntries);

    // Confirmar descarga y marcar visto para cada versión empaquetada
    for (const { ver, folderLabel } of includedVersions) {
      await markVersionSeen(account.id, ver.id);
      await updatePublicationVersion(ver.id, {
        download_started_at: ver.download_started_at || nowIso,
        download_confirmed_at: ver.download_confirmed_at || nowIso,
        download_confirmed_by: ver.download_confirmed_by || account.id,
        download_count: (ver.download_count || 0) + 1,
      });
      await appendMovement({
        companyId: company.id,
        eventType: 'download_completed',
        actorId: account.id,
        actorName: account.full_name,
        actorRole: 'client',
        party: 'client',
        fileName: ver.file_name,
        folderPath: folderLabel,
        publicationVersionId: ver.id,
        details: { summary: `Descarga múltiple en ZIP completada (${zipEntries.length} archivos).` },
      });
    }

    const folderObj = folderId ? folders.find((f) => f.id === folderId) : null;
    const zipBaseName = folderObj
      ? `${company.client_code}_${folderObj.name}`
      : `${company.client_code}_seleccion_${zipEntries.length}_archivos`;
    const safeZipName = `${zipBaseName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}.zip`;

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeZipName}"`,
        'Content-Length': String(zipBuffer.length),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: unknown) {
    console.error('[client-area/download/zip] Error:', err);
    return NextResponse.json({ error: 'Error generando el archivo ZIP.' }, { status: 500 });
  }
}
