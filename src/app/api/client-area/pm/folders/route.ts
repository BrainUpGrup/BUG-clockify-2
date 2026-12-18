import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import {
  appendMovement,
  buildFolderPathLabel,
  createCompanyFolder,
  getClientAreaCompany,
  listCompanyFolders,
  renameCompanyFolder,
} from '@/lib/client-area/store';
import { renameV3DriveFolder } from '@/lib/storage/drive-adapter';
import { ClientFolderKind } from '@/types/client-area';

export const dynamic = 'force-dynamic';

/**
 * POST /api/client-area/pm/folders
 * Crea una carpeta o proyecto en el árbol compartido de un cliente.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ['coordinator', 'superadmin']);
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  try {
    const body = await req.json().catch(() => ({}));
    const companyId = String(body.companyId || '');
    const parentId = body.parentId ? String(body.parentId) : null;
    const name = String(body.name || '').trim();
    const folderKind = (body.folderKind as ClientFolderKind) || 'custom';

    if (!companyId || !name || name.length > 120) {
      return NextResponse.json({ error: 'Indica empresa y un nombre de carpeta válido (1-120 caracteres).' }, { status: 400 });
    }

    const company = await getClientAreaCompany(companyId);
    if (!company) {
      return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });
    }

    const folder = await createCompanyFolder({
      company,
      parentId,
      name,
      folderKind,
      createdByRole: auth.profile.role === 'superadmin' ? 'admin' : 'pm',
      createdById: auth.profile.id,
    });

    const allFolders = await listCompanyFolders(company.id);
    const fullPath = buildFolderPathLabel(folder.id, allFolders);

    await appendMovement({
      companyId: company.id,
      eventType: 'folder_created',
      actorId: auth.profile.id,
      actorName: auth.profile.full_name || auth.user?.email || 'Coordinación',
      actorRole: auth.profile.role,
      party: 'brainup',
      folderPath: fullPath,
      details: { summary: `Carpeta creada: ${fullPath}` },
    });

    return NextResponse.json({ ok: true, folder, folders: allFolders });
  } catch (err: unknown) {
    console.error('[client-area/pm/folders] POST error:', err);
    return NextResponse.json({ error: 'Error creando la carpeta.' }, { status: 500 });
  }
}

/**
 * PATCH /api/client-area/pm/folders
 * Renombra una carpeta existente.
 */
export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ['coordinator', 'superadmin']);
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  try {
    const body = await req.json().catch(() => ({}));
    const companyId = String(body.companyId || '');
    const folderId = String(body.folderId || '');
    const newName = String(body.name || '').trim();

    if (!companyId || !folderId || !newName || newName.length > 120) {
      return NextResponse.json({ error: 'Datos incompletos para renombrar la carpeta.' }, { status: 400 });
    }

    const folders = await listCompanyFolders(companyId);
    const existing = folders.find((f) => f.id === folderId);
    if (!existing) {
      return NextResponse.json({ error: 'Carpeta no encontrada.' }, { status: 404 });
    }

    await renameV3DriveFolder({ driveFolderId: existing.drive_folder_id, newName });
    const updated = await renameCompanyFolder(folderId, newName);
    const refreshed = await listCompanyFolders(companyId);

    await appendMovement({
      companyId,
      eventType: 'folder_renamed',
      actorId: auth.profile.id,
      actorName: auth.profile.full_name || auth.user?.email || 'Coordinación',
      actorRole: auth.profile.role,
      party: 'brainup',
      folderPath: buildFolderPathLabel(folderId, refreshed),
      details: { summary: `Carpeta renombrada de "${existing.name}" a "${newName}"` },
    });

    return NextResponse.json({ ok: true, folder: updated, folders: refreshed });
  } catch (err: unknown) {
    console.error('[client-area/pm/folders] PATCH error:', err);
    return NextResponse.json({ error: 'Error renombrando la carpeta.' }, { status: 500 });
  }
}
