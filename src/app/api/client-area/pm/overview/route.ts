import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import {
  appendMovement,
  buildFolderPathLabel,
  ensureDefaultCompanyFolders,
  getActiveClientAccountForCompany,
  getClientAreaCompany,
  getClientAreaDiagnostics,
  getQueueUploadById,
  listClientAreaCompanies,
  listEmailLogs,
  listMovements,
  listPublicationVersions,
  listQueueUploads,
  sanitizePublicAccount,
  updateQueueUpload,
} from '@/lib/client-area/store';
import { deleteV3DriveFile } from '@/lib/storage/drive-adapter';

export const dynamic = 'force-dynamic';

/**
 * GET /api/client-area/pm/overview
 * Vista exclusiva para PM (coordinator) y Superadmin. Bloqueada a empleados y Admin (403).
 */
export async function GET(req: NextRequest) {
  const auth = await requireRole(
    req,
    ['coordinator', 'superadmin'],
    'Solo Project Managers y Superadmin pueden acceder a la gestión del Área de Clientes.'
  );
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  try {
    const companyId = req.nextUrl.searchParams.get('companyId')?.trim() || '';
    const diagnostics = await getClientAreaDiagnostics();

    if (companyId) {
      const company = await getClientAreaCompany(companyId);
      if (!company) {
        return NextResponse.json({ error: 'Cliente no encontrado.' }, { status: 404 });
      }

      const [folders, account, queueUploads, versions, movements, emailLogs] = await Promise.all([
        ensureDefaultCompanyFolders(company),
        getActiveClientAccountForCompany(company.id),
        listQueueUploads({ companyId: company.id, onlyPending: true }),
        listPublicationVersions({ companyId: company.id }),
        listMovements(company.id, 400),
        listEmailLogs(company.id, 100),
      ]);

      const enrichedVersions = versions.map((v) => ({
        ...v,
        folder_path: buildFolderPathLabel(v.folder_id, folders),
        is_pending_download: v.status === 'published' && v.source_origin === 'brainup' && !v.download_confirmed_at,
      }));

      return NextResponse.json({
        ok: true,
        diagnostics,
        company,
        account: sanitizePublicAccount(account),
        folders,
        queueUploads,
        versions: enrichedVersions,
        movements,
        emailLogs,
      });
    }

    // Vista global de cartera y cola
    const [companies, allPendingQueue, allVersions] = await Promise.all([
      listClientAreaCompanies(),
      listQueueUploads({ onlyPending: true }),
      listPublicationVersions(),
    ]);

    const companyMap = new Map(companies.map((c) => [c.id, c]));

    const portfolio = await Promise.all(
      companies.map(async (c) => {
        const queueCount = allPendingQueue.filter((q) => q.company_id === c.id).length;
        const compVersions = allVersions.filter((v) => v.company_id === c.id);
        const publishedCount = compVersions.filter(
          (v) => v.status === 'published' && v.source_origin === 'brainup'
        ).length;
        const pendingDownloadCount = compVersions.filter(
          (v) => v.status === 'published' && v.source_origin === 'brainup' && !v.download_confirmed_at
        ).length;
        const clientUploadsCount = compVersions.filter((v) => v.source_origin === 'client').length;
        const account = await getActiveClientAccountForCompany(c.id);
        return {
          ...c,
          queueCount,
          publishedCount,
          pendingDownloadCount,
          clientUploadsCount,
          accountStatus: account?.status || 'none',
          accountEmail: account?.email || null,
          accountName: account?.full_name || null,
          accountJobTitle: account?.job_title || null,
          accountPhone: account?.phone || null,
          hasPassword: Boolean(account?.password_hash),
          lastLoginAt: account?.last_login_at || null,
        };
      })
    );

    const enrichedQueue = allPendingQueue.map((q) => {
      const comp = companyMap.get(q.company_id);
      return {
        ...q,
        company_name: comp?.name || 'Empresa',
        client_code: comp?.client_code || 'BU-000',
      };
    });

    return NextResponse.json({
      ok: true,
      diagnostics,
      portfolio,
      queue: enrichedQueue,
      summary: {
        totalCompanies: companies.length,
        totalPendingQueue: allPendingQueue.length,
        totalPendingDownloads: portfolio.reduce((sum, p) => sum + p.pendingDownloadCount, 0),
        activeClientAccounts: portfolio.filter((p) => p.accountStatus === 'active').length,
      },
    });
  } catch (err: unknown) {
    console.error('[client-area/pm/overview] Error:', err);
    return NextResponse.json({ error: 'Error cargando el panel Project Manager del Área de Clientes.' }, { status: 500 });
  }
}

/**
 * DELETE /api/client-area/pm/overview?queueUploadId=...
 * Descarta un archivo de la cola privada (sin que jamás lo haya visto el cliente).
 */
export async function DELETE(req: NextRequest) {
  const auth = await requireRole(req, ['coordinator', 'superadmin']);
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  const queueUploadId = req.nextUrl.searchParams.get('queueUploadId')?.trim() || '';
  if (!queueUploadId) {
    return NextResponse.json({ error: 'Falta queueUploadId.' }, { status: 400 });
  }

  const item = await getQueueUploadById(queueUploadId);
  if (!item) {
    return NextResponse.json({ error: 'Archivo no encontrado en la cola.' }, { status: 404 });
  }

  await deleteV3DriveFile({
    provider: item.storage_provider,
    driveFileId: item.drive_file_id,
    localRelFolder: item.drive_folder_path,
  });

  await updateQueueUpload(item.id, { upload_status: 'discarded' });
  await appendMovement({
    companyId: item.company_id,
    eventType: 'deleted',
    actorId: auth.profile.id,
    actorName: auth.profile.full_name || auth.user?.email || 'Coordinación',
    actorRole: auth.profile.role,
    party: 'brainup',
    fileName: item.file_name,
    folderPath: 'Cola privada Project Manager',
    queueUploadId: item.id,
    details: { summary: 'Archivo descartado de la cola privada antes de su publicación.' },
  });

  return NextResponse.json({ ok: true });
}
