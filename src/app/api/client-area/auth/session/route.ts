import { NextRequest, NextResponse } from 'next/server';
import {
  clearClientAreaCookie,
  requireClientAreaSession,
} from '@/lib/client-area/server-auth';
import { sanitizePublicAccount } from '@/lib/client-area/store';

export const dynamic = 'force-dynamic';

/**
 * GET /api/client-area/auth/session -> Devuelve la sesión activa del interlocutor cliente.
 */
export async function GET(req: NextRequest) {
  const verified = await requireClientAreaSession(req);
  if (verified.errorResponse || !verified.account || !verified.company) {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 200 });
  }

  return NextResponse.json({
    ok: true,
    authenticated: true,
    account: sanitizePublicAccount(verified.account),
    company: {
      id: verified.company.id,
      name: verified.company.name,
      client_code: verified.company.client_code,
      logo_url: verified.company.logo_url,
    },
  });
}

/**
 * DELETE /api/client-area/auth/session -> Cierra sesión del Área de Clientes.
 */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  clearClientAreaCookie(res);
  return res;
}
