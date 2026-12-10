import { NextRequest, NextResponse } from 'next/server';
import { requireActiveUser } from '@/lib/api-auth';
import {
  getRealtimeTopicsForUser,
  isSupabaseClientConfigured,
} from '@/lib/realtime-broadcast';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/realtime/topics
 * Entrega al usuario autenticado los tópicos opacos firmados con HMAC
 * para recibir eventos WebSocket de chat, notificaciones de archivos y cronómetro.
 */
export async function GET(req: NextRequest) {
  const { profile, errorResponse } = await requireActiveUser(req);
  if (errorResponse || !profile) {
    return errorResponse || NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  const realtimeAvailable = isSupabaseClientConfigured();
  const topics = getRealtimeTopicsForUser(profile.id, profile.role);

  return NextResponse.json(
    {
      ok: true,
      realtimeAvailable,
      ...topics,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
