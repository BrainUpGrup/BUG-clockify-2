import { NextRequest, NextResponse } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import { validateV3UploadedFile } from '@/lib/client-area/auth';
import {
  ensureDefaultCompanyFolders,
  ensureNestedSubfolders,
  getClientAreaCompany,
  listCompanyFolders,
  savePendingLocalUpload,
  updateClientAreaCompany,
} from '@/lib/client-area/store';
import {
  createV3ResumableUploadSession,
  ensureV3CompanyDriveRoots,
  getActiveStorageMode,
} from '@/lib/storage/drive-adapter';

export const dynamic = 'force-dynamic';

/**
 * POST /api/client-area/upload/session
 * Inicia sesión de subida directa reanudable a Google Drive 5 TB (o simulador local).
 * Soporta 3 ámbitos estrictamente aislados por rol:
 *  - 'queue': Empleado / PM / Admin -> 00_COLA_PRIVADA_IAIAHUB
 *  - 'pm_direct': Solo PM / Admin -> cola privada lista para publicación inmediata
 *  - 'client_material': Solo Cliente autenticado -> su propia carpeta Material que has enviado
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const targetScope = body.targetScope as 'queue' | 'client_material' | 'pm_direct';
    const fileName = String(body.fileName || '');
    const relativePath = body.relativePath ? String(body.relativePath) : null;
    const mimeType = String(body.mimeType || 'application/octet-stream');
    const sizeBytes = Number(body.sizeBytes || 0);
    const requestedCompanyId = String(body.companyId || '');
    const requestedFolderId = body.folderId ? String(body.folderId) : null;

    if (!['queue', 'client_material', 'pm_direct'].includes(targetScope)) {
      return NextResponse.json({ error: 'Ámbito de subida no válido.' }, { status: 400 });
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

    let companyId = requestedCompanyId;
    let actorId = '';
    let actorName = '';
    let actorRole = '';

    if (targetScope === 'client_material') {
      const clientAuth = await requireClientAreaSession(req);
      if (clientAuth.errorResponse || !clientAuth.account || !clientAuth.company) {
        return clientAuth.errorResponse!;
      }
      // Aislamiento estricto: un cliente SOLO puede subir a su propia empresa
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
        return NextResponse.json(
          { error: 'El rol Admin (Amo de llaves) no tiene acceso operativo al Área de Clientes.' },
          { status: 403 }
        );
      }
      if (targetScope === 'pm_direct' && !isManagerRole(internalAuth.profile.role)) {
        return NextResponse.json({ error: 'Solo Coordinación o Superadmin puede usar carga directa de Project Manager.' }, { status: 403 });
      }
      if (!companyId) {
        return NextResponse.json({ error: 'Selecciona un cliente antes de subir archivos.' }, { status: 400 });
      }
      actorId = internalAuth.profile.id;
      actorName = internalAuth.profile.full_name || internalAuth.user?.email || 'Equipo Brain Up';
      actorRole = internalAuth.profile.role;
    }

    const company = await getClientAreaCompany(companyId);
    if (!company || !company.is_active) {
      return NextResponse.json({ error: 'Cliente no encontrado o inactivo.' }, { status: 404 });
    }

    const roots = await ensureV3CompanyDriveRoots({
      clientCode: company.client_code,
      companyName: company.name,
      existingRootId: company.drive_root_folder_id,
      existingQueueId: company.drive_queue_folder_id,
    });
    if (
      roots.rootFolderId !== company.drive_root_folder_id ||
      roots.queueFolderId !== company.drive_queue_folder_id
    ) {
      await updateClientAreaCompany(company.id, {
        drive_root_folder_id: roots.rootFolderId,
        drive_queue_folder_id: roots.queueFolderId,
      });
    }

    let parentDriveFolderId: string | null = roots.queueFolderId;
    let localRelFolder = `${roots.companySlug}/00_COLA_PRIVADA_IAIAHUB`;
    let resolvedFolderId: string | null = null;

    if (targetScope === 'client_material') {
      const folders = await ensureDefaultCompanyFolders(company);
      const clientRoot =
        folders.find((f) => f.folder_kind === 'client_material' && !f.parent_id) || folders[0];

      // Comprobar que la carpeta elegida pertenece a la rama de material del cliente
      let baseFolder = clientRoot;
      if (requestedFolderId) {
        const candidate = folders.find((f) => f.id === requestedFolderId);
        if (candidate && candidate.folder_kind === 'client_material') {
          baseFolder = candidate;
        }
      }

      // Si el cliente sube una carpeta entera, conservar su jerarquía de subcarpetas
      const relDir =
        validation.sanitizedRelativePath && validation.sanitizedRelativePath.includes('/')
          ? validation.sanitizedRelativePath.split('/').slice(0, -1).join('/')
          : null;

      const finalFolder = await ensureNestedSubfolders({
        company,
        rootFolderId: baseFolder.id,
        relativeDirPath: relDir,
        folderKind: 'client_material',
        createdByRole: 'client',
        createdById: actorId,
      });

      resolvedFolderId = finalFolder.id;
      parentDriveFolderId = finalFolder.drive_folder_id || roots.rootFolderId;
      localRelFolder = finalFolder.drive_relative_path || `${roots.companySlug}/Material_Cliente`;
    } else if (requestedFolderId) {
      const folders = await listCompanyFolders(company.id);
      if (folders.some((f) => f.id === requestedFolderId)) {
        resolvedFolderId = requestedFolderId;
      }
    }

    const origin = req.headers.get('origin') || req.nextUrl.origin;
    const session = await createV3ResumableUploadSession({
      fileName: validation.sanitizedName,
      mimeType,
      sizeBytes,
      parentDriveFolderId,
      localRelFolder,
      origin,
    });

    if (session.provider === 'simulator') {
      savePendingLocalUpload({
        uploadId: session.uploadId,
        companyId: company.id,
        targetScope,
        folderId: resolvedFolderId,
        fileName: validation.sanitizedName,
        relativePath: validation.sanitizedRelativePath,
        mimeType,
        sizeBytes,
        localRelFolder: session.localRelFolder,
        actorId,
        actorName,
        actorRole,
        createdAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      ok: true,
      provider: session.provider,
      uploadUrl: session.uploadUrl,
      uploadId: session.uploadId,
      localRelFolder: session.localRelFolder,
      folderId: resolvedFolderId,
      chunkSizeBytes: session.chunkSizeBytes,
      sanitizedName: validation.sanitizedName,
    });
  } catch (err: unknown) {
    console.error('[client-area/upload/session] Error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Error iniciando la sesión de subida.' },
      { status: 500 }
    );
  }
}
