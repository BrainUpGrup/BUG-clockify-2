import { NextRequest, NextResponse } from 'next/server';
import { requireActiveUser } from '@/lib/api-auth';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import { getPendingLocalUpload } from '@/lib/client-area/store';
import { writeLocalV3UploadChunk } from '@/lib/storage/drive-adapter';

export const dynamic = 'force-dynamic';

/**
 * PUT /api/client-area/upload/local/[uploadId]
 * Receptor seguro de bloques (chunks) en modo desarrollo/simulador local.
 */
export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ uploadId: string }> }
) {
  try {
    const { uploadId } = await context.params;
    const pending = getPendingLocalUpload(uploadId);
    if (!pending) {
      return NextResponse.json({ error: 'Sesión de subida no encontrada o caducada.' }, { status: 404 });
    }

    // Verificar identidad coincidente con el creador de la sesión
    if (pending.targetScope === 'client_material') {
      const clientAuth = await requireClientAreaSession(req);
      if (clientAuth.errorResponse || !clientAuth.account || clientAuth.account.id !== pending.actorId) {
        return NextResponse.json({ error: 'No autorizado para esta subida.' }, { status: 403 });
      }
    } else {
      const internalAuth = await requireActiveUser(req);
      if (internalAuth.errorResponse || !internalAuth.profile || internalAuth.profile.id !== pending.actorId) {
        return NextResponse.json({ error: 'No autorizado para esta subida.' }, { status: 403 });
      }
    }

    const offset = parseInt(req.headers.get('x-upload-offset') || '0', 10) || 0;
    const arr = await req.arrayBuffer();
    const chunk = Buffer.from(arr);

    if (chunk.length === 0) {
      return NextResponse.json({ error: 'Bloque vacío recibido.' }, { status: 400 });
    }
    if (offset + chunk.length > pending.sizeBytes + 1024) {
      return NextResponse.json({ error: 'El archivo excede el tamaño declarado.' }, { status: 413 });
    }

    const res = writeLocalV3UploadChunk({
      uploadId,
      fileName: pending.fileName,
      localRelFolder: pending.localRelFolder,
      chunk,
      offset,
    });

    return NextResponse.json({
      ok: true,
      driveFileId: res.driveFileId,
      totalWrittenBytes: res.totalWrittenBytes,
    });
  } catch (err: unknown) {
    console.error('[client-area/upload/local] Error:', err);
    return NextResponse.json({ error: 'Error guardando bloque de archivo.' }, { status: 500 });
  }
}
