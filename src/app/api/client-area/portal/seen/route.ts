import { NextRequest, NextResponse } from 'next/server';
import { requireClientAreaSession } from '@/lib/client-area/server-auth';
import {
  getPublicationVersionById,
  markVersionSeen,
} from '@/lib/client-area/store';
import { isVersionExpired } from '@/lib/client-area/time';

export const dynamic = 'force-dynamic';

/**
 * POST /api/client-area/portal/seen
 * Marca una versión como vista por la cuenta de usuario:
 * retira la etiqueta "Nuevo" entre dispositivos SIN alterar "Pendiente de descarga".
 */
export async function POST(req: NextRequest) {
  const verified = await requireClientAreaSession(req);
  if (verified.errorResponse || !verified.account || !verified.company) {
    return verified.errorResponse!;
  }

  const body = await req.json().catch(() => ({}));
  const versionId = String(body.versionId || '');
  if (!versionId) {
    return NextResponse.json({ error: 'Falta versionId.' }, { status: 400 });
  }

  const version = await getPublicationVersionById(versionId);
  if (
    !version ||
    version.company_id !== verified.company.id ||
    version.status !== 'published' ||
    isVersionExpired(version.status, version.expires_at)
  ) {
    return NextResponse.json({ error: 'Archivo no disponible o caducado.' }, { status: 404 });
  }

  await markVersionSeen(verified.account.id, version.id);
  return NextResponse.json({ ok: true });
}
