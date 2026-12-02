/**
 * Cliente navegador para subidas directas reanudables por bloques (chunks).
 * Funciona idénticamente contra:
 *  - Google Drive API v3 (`uploadType=resumable` directo navegador -> Google, sin límite 4.5 MB Vercel)
 *  - Simulador local (`/api/client-area/upload/local/[uploadId]`)
 */

export interface ResumableUploadParams {
  file: File;
  companyId: string;
  targetScope: 'queue' | 'client_material' | 'pm_direct';
  folderId?: string | null;
  relativePath?: string | null;
  batchId?: string | null;
  internalNote?: string | null;
  signal?: AbortSignal;
  onProgress?: (percent: number, uploadedBytes: number, totalBytes: number) => void;
}

export interface ResumableUploadOutput {
  ok: boolean;
  provider: 'google_drive' | 'simulator';
  driveFileId: string;
  queueUpload?: unknown;
  version?: unknown;
}

export async function uploadFileResumableV3(params: ResumableUploadParams): Promise<ResumableUploadOutput> {
  const { file, companyId, targetScope, folderId, relativePath, batchId, internalNote, signal, onProgress } = params;
  const totalBytes = file.size;

  // 1. Solicitar sesión de subida validada al servidor IAIAHUB
  const sessionRes = await fetch('/api/client-area/upload/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      companyId,
      targetScope,
      folderId: folderId || null,
      fileName: file.name,
      relativePath: relativePath || null,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: totalBytes,
    }),
  });

  const sessionData = await sessionRes.json().catch(() => ({}));
  if (!sessionRes.ok || !sessionData.ok) {
    throw new Error(sessionData.error || 'No se pudo iniciar la subida del archivo.');
  }

  const provider = sessionData.provider as 'google_drive' | 'simulator';
  const uploadUrl = String(sessionData.uploadUrl);
  const uploadId = String(sessionData.uploadId);
  const chunkSize = Number(sessionData.chunkSizeBytes) || (provider === 'google_drive' ? 8 * 1024 * 1024 : 2 * 1024 * 1024);

  let offset = 0;
  let driveFileId = uploadId;

  // 2. Enviar fragmentos secuenciales con progreso real
  while (offset < totalBytes) {
    if (signal?.aborted) {
      throw new Error('Subida cancelada por el usuario.');
    }
    const end = Math.min(offset + chunkSize, totalBytes);
    const slice = file.slice(offset, end);

    const headers: Record<string, string> = {
      'Content-Type': file.type || 'application/octet-stream',
      'Content-Range': `bytes ${offset}-${end - 1}/${totalBytes}`,
    };
    if (provider === 'simulator') {
      headers['x-upload-offset'] = String(offset);
      headers['x-upload-total'] = String(totalBytes);
    }

    const chunkRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers,
      body: slice,
      signal,
    });

    if (provider === 'google_drive') {
      // Google Drive responde 308 Resume Incomplete mientras queden bloques, y 200/201 al completar con { id }
      if (chunkRes.status === 308) {
        offset = end;
        onProgress?.(Math.min(98, Math.round((offset / totalBytes) * 100)), offset, totalBytes);
        continue;
      }
      if (!chunkRes.ok) {
        const errBody = await chunkRes.text().catch(() => '');
        throw new Error(`Error subiendo bloque a Google Drive (${chunkRes.status}): ${errBody.slice(0, 140)}`);
      }
      const meta = await chunkRes.json().catch(() => ({}));
      if (meta?.id) {
        driveFileId = String(meta.id);
      }
      offset = end;
      onProgress?.(99, offset, totalBytes);
    } else {
      const localJson = await chunkRes.json().catch(() => ({}));
      if (!chunkRes.ok || !localJson.ok) {
        throw new Error(localJson.error || `Error subiendo bloque (${chunkRes.status}).`);
      }
      if (localJson.driveFileId) {
        driveFileId = String(localJson.driveFileId);
      }
      offset = end;
      onProgress?.(Math.min(99, Math.round((offset / totalBytes) * 100)), offset, totalBytes);
    }
  }

  // 3. Confirmar en servidor IAIAHUB (verifica driveFileId contra Drive API y persiste en Supabase)
  const completeRes = await fetch('/api/client-area/upload/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      companyId,
      targetScope,
      folderId: folderId || null,
      uploadId,
      driveFileId,
      fileName: file.name,
      relativePath: relativePath || null,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: totalBytes,
      localRelFolder: sessionData.localRelFolder || null,
      batchId: batchId || null,
      internalNote: internalNote || null,
    }),
  });

  const completeData = await completeRes.json().catch(() => ({}));
  if (!completeRes.ok || !completeData.ok) {
    throw new Error(completeData.error || 'Error confirmando la recepción del archivo.');
  }

  onProgress?.(100, totalBytes, totalBytes);
  return {
    ok: true,
    provider,
    driveFileId,
    queueUpload: completeData.queueUpload,
    version: completeData.version,
  };
}
