import { NextRequest, NextResponse } from 'next/server';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import {
  appendMovement,
  buildFolderPathLabel,
  createCompanyFolder,
  ensureDefaultCompanyFolders,
  listCompanyFolders,
  listPublicationVersions,
  listSeenVersionIds,
  renameCompanyFolder,
  sanitizePublicAccount,
  updateClientAccount,
} from '@/lib/client-area/store';
import { renameV3DriveFolder } from '@/lib/storage/drive-adapter';
import { isVersionExpired } from '@/lib/client-area/time';

export const dynamic = 'force-dynamic';

/**
 * GET /api/client-area/portal
 * Datos del Área de Clientes (Inicio, Mis archivos, Material del cliente, Mi empresa).
 * - Nunca expone cola privada, archivos caducados/retirados ni notas internas de Brain Up.
 * - Propaga contadores de "Nuevo" y "Pendiente de descarga" hacia carpetas padre.
 */
export async function GET(req: NextRequest) {
  const verified = await requireClientAreaSession(req);
  if (verified.errorResponse || !verified.account || !verified.company) {
    return verified.errorResponse!;
  }

  const { account, company } = verified;

  try {
    const [folders, rawVersions, seenIds] = await Promise.all([
      ensureDefaultCompanyFolders(company),
      listPublicationVersions({ companyId: company.id, onlyActiveForClient: true }),
      listSeenVersionIds(account.id),
    ]);

    // Filtrado estricto al segundo: ningún archivo caducado se muestra ni se busca
    const activeVersions = rawVersions.filter((v) => !isVersionExpired(v.status, v.expires_at));

    const enrichedFiles = activeVersions.map((v) => {
      const isBrainUp = v.source_origin !== 'client';
      const isNew = isBrainUp && !seenIds.has(v.id);
      const isPendingDownload = isBrainUp && !v.download_confirmed_at;
      return {
        ...v,
        folder_path: buildFolderPathLabel(v.folder_id, folders),
        is_new_for_account: isNew,
        is_pending_download: isPendingDownload,
      };
    });

    // Propagar contadores (newCount, pendingCount, totalCount) por todo el árbol hacia arriba
    const parentById = new Map(folders.map((f) => [f.id, f.parent_id]));
    const folderMetrics = new Map<string, { newCount: number; pendingCount: number; fileCount: number }>();
    folders.forEach((f) => folderMetrics.set(f.id, { newCount: 0, pendingCount: 0, fileCount: 0 }));

    for (const file of enrichedFiles) {
      let currId: string | null | undefined = file.folder_id;
      let guard = 0;
      while (currId && guard < 12) {
        const m = folderMetrics.get(currId);
        if (m) {
          m.fileCount += 1;
          if (file.is_new_for_account) m.newCount += 1;
          if (file.is_pending_download) m.pendingCount += 1;
        }
        currId = parentById.get(currId);
        guard++;
      }
    }

    const foldersWithMetrics = folders.map((f) => ({
      ...f,
      ...(folderMetrics.get(f.id) || { newCount: 0, pendingCount: 0, fileCount: 0 }),
    }));

    const newCount = enrichedFiles.filter((f) => f.is_new_for_account).length;
    const pendingDownloadCount = enrichedFiles.filter((f) => f.is_pending_download).length;
    const clientMaterialCount = enrichedFiles.filter((f) => f.source_origin === 'client').length;

    return NextResponse.json({
      ok: true,
      account: sanitizePublicAccount(account),
      // Solo datos visibles para el cliente (nunca internal_notes ni internal_inbox_email)
      company: {
        id: company.id,
        name: company.name,
        client_code: company.client_code,
        logo_url: company.logo_url || null,
        legal_name: company.legal_name || company.name,
        cif: company.cif || null,
        fiscal_address: company.fiscal_address || null,
        postal_code: company.postal_code || null,
        city: company.city || null,
        province: company.province || null,
        country: company.country || 'España',
        billing_email: company.billing_email || null,
        notifications_email: company.notifications_email || account.email,
        account_manager: company.account_manager || 'Equipo Brain Up Grup',
      },
      folders: foldersWithMetrics,
      files: enrichedFiles,
      summary: {
        newCount,
        pendingDownloadCount,
        totalPublishedCount: enrichedFiles.filter((f) => f.source_origin !== 'client').length,
        clientMaterialCount,
      },
    });
  } catch (err: unknown) {
    console.error('[client-area/portal] GET error:', err);
    return NextResponse.json({ error: 'Error cargando tu Área de Clientes.' }, { status: 500 });
  }
}

/**
 * POST /api/client-area/portal
 * Crea o renombra subcarpetas propias del cliente dentro de "Material que has enviado".
 */
export async function POST(req: NextRequest) {
  const verified = await requireClientAreaSession(req);
  if (verified.errorResponse || !verified.account || !verified.company) {
    return verified.errorResponse!;
  }
  const { account, company } = verified;

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || 'create_folder');
    const folders = await ensureDefaultCompanyFolders(company);
    const clientRoot = folders.find((f) => f.folder_kind === 'client_material' && !f.parent_id);
    if (!clientRoot) {
      return NextResponse.json({ error: 'Carpeta raíz de material no disponible.' }, { status: 500 });
    }

    if (action === 'create_folder') {
      const name = String(body.name || '').trim();
      const parentId = body.parentId ? String(body.parentId) : clientRoot.id;
      if (!name || name.length > 100) {
        return NextResponse.json({ error: 'Introduce un nombre de carpeta válido (1-100 caracteres).' }, { status: 400 });
      }
      const parent = folders.find((f) => f.id === parentId);
      if (!parent || parent.folder_kind !== 'client_material') {
        return NextResponse.json(
          { error: 'Solo puedes crear subcarpetas dentro de "Material que has enviado".' },
          { status: 403 }
        );
      }

      const folder = await createCompanyFolder({
        company,
        parentId: parent.id,
        name,
        folderKind: 'client_material',
        createdByRole: 'client',
        createdById: account.id,
      });

      const refreshed = await listCompanyFolders(company.id);
      await appendMovement({
        companyId: company.id,
        eventType: 'folder_created',
        actorId: account.id,
        actorName: account.full_name,
        actorRole: 'client',
        party: 'client',
        folderPath: buildFolderPathLabel(folder.id, refreshed),
        details: { summary: `Subcarpeta propia creada por cliente: ${name}` },
      });

      return NextResponse.json({ ok: true, folder });
    }

    if (action === 'rename_folder') {
      const folderId = String(body.folderId || '');
      const name = String(body.name || '').trim();
      if (!folderId || !name || name.length > 100) {
        return NextResponse.json({ error: 'Indica carpeta y nuevo nombre válido.' }, { status: 400 });
      }
      const target = folders.find((f) => f.id === folderId);
      if (!target || target.folder_kind !== 'client_material' || !target.parent_id) {
        return NextResponse.json(
          { error: 'Solo puedes renombrar las subcarpetas propias creadas dentro de Material.' },
          { status: 403 }
        );
      }

      await renameV3DriveFolder({ driveFolderId: target.drive_folder_id, newName: name });
      const updated = await renameCompanyFolder(target.id, name);
      const refreshed = await listCompanyFolders(company.id);

      await appendMovement({
        companyId: company.id,
        eventType: 'folder_renamed',
        actorId: account.id,
        actorName: account.full_name,
        actorRole: 'client',
        party: 'client',
        folderPath: buildFolderPathLabel(target.id, refreshed),
        details: { summary: `Subcarpeta renombrada de "${target.name}" a "${name}"` },
      });

      return NextResponse.json({ ok: true, folder: updated });
    }

    return NextResponse.json({ error: 'Acción no válida.' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[client-area/portal] POST error:', err);
    return NextResponse.json({ error: 'No se pudo completar la operación en carpetas.' }, { status: 500 });
  }
}

/**
 * PATCH /api/client-area/portal
 * Sección "Mi empresa": SOLO permite editar Teléfono y Cargo (datos fiscales y email son solo lectura).
 */
export async function PATCH(req: NextRequest) {
  const verified = await requireClientAreaSession(req);
  if (verified.errorResponse || !verified.account) {
    return verified.errorResponse!;
  }

  try {
    const body = await req.json().catch(() => ({}));
    const phone = String(body.phone || '').trim().slice(0, 40) || null;
    const jobTitle = String(body.job_title || '').trim().slice(0, 80) || null;

    const updated = await updateClientAccount(verified.account.id, {
      phone,
      job_title: jobTitle,
    });

    return NextResponse.json({
      ok: true,
      account: sanitizePublicAccount(updated),
    });
  } catch (err: unknown) {
    console.error('[client-area/portal] PATCH error:', err);
    return NextResponse.json({ error: 'No se pudieron guardar los datos de contacto.' }, { status: 500 });
  }
}
