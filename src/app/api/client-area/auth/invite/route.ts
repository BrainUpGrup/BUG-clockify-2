import { NextRequest, NextResponse } from 'next/server';
import {
  hashClientPassword,
  sha256Hex,
  signClientAreaSession,
  validateClientPasswordStrength,
} from '@/lib/client-area/auth';
import {
  getClientAccountByInviteHash,
  getClientAccountByResetHash,
  getClientAreaCompany,
  sanitizePublicAccount,
  updateClientAccount,
} from '@/lib/client-area/store';
import { attachClientAreaCookie } from '@/lib/client-area/server-auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/client-area/auth/invite?token=...&mode=invite|reset
 * Comprueba validez de un enlace de invitación o recuperación sin exponer datos internos.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token')?.trim() || '';
  const mode = req.nextUrl.searchParams.get('mode') === 'reset' ? 'reset' : 'invite';
  if (!token || token.length < 20) {
    return NextResponse.json({ ok: false, error: 'Enlace no válido o caducado.' }, { status: 400 });
  }

  const hash = await sha256Hex(token);
  const account =
    mode === 'reset'
      ? await getClientAccountByResetHash(hash)
      : await getClientAccountByInviteHash(hash);

  if (!account) {
    return NextResponse.json({ ok: false, error: 'Este enlace no es válido o ya fue utilizado.' }, { status: 404 });
  }

  const expIso = mode === 'reset' ? account.reset_expires_at : account.invite_expires_at;
  if (expIso && Date.parse(expIso) <= Date.now()) {
    return NextResponse.json(
      { ok: false, error: 'Este enlace ha caducado. Solicita uno nuevo a Brain Up Grup.' },
      { status: 410 }
    );
  }

  const company = await getClientAreaCompany(account.company_id);
  return NextResponse.json({
    ok: true,
    mode,
    email: account.email,
    fullName: account.full_name,
    companyName: company?.name || 'Empresa Cliente',
    clientCode: company?.client_code || '',
  });
}

/**
 * POST /api/client-area/auth/invite
 * Activa la cuenta (o completa recuperación) estableciendo la contraseña PBKDF2-SHA256 e iniciando sesión.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = String(body.token || '').trim();
    const password = String(body.password || '');
    const mode = body.mode === 'reset' ? 'reset' : 'invite';

    if (!token || token.length < 20) {
      return NextResponse.json({ error: 'Enlace no válido.' }, { status: 400 });
    }

    const strength = validateClientPasswordStrength(password);
    if (!strength.valid) {
      return NextResponse.json({ error: strength.error }, { status: 400 });
    }

    const hash = await sha256Hex(token);
    const account =
      mode === 'reset'
        ? await getClientAccountByResetHash(hash)
        : await getClientAccountByInviteHash(hash);

    if (!account) {
      return NextResponse.json({ error: 'El enlace no es válido o ya se ha utilizado.' }, { status: 404 });
    }

    const expIso = mode === 'reset' ? account.reset_expires_at : account.invite_expires_at;
    if (expIso && Date.parse(expIso) <= Date.now()) {
      return NextResponse.json({ error: 'El enlace ha caducado.' }, { status: 410 });
    }

    const passwordHash = await hashClientPassword(password);
    const nextSessionVersion = account.session_version + 1;
    const updated = await updateClientAccount(account.id, {
      password_hash: passwordHash,
      status: 'active',
      invite_token_hash: null,
      invite_expires_at: null,
      reset_token_hash: null,
      reset_expires_at: null,
      session_version: nextSessionVersion,
      last_login_at: new Date().toISOString(),
    });

    if (!updated) {
      return NextResponse.json({ error: 'No se pudo activar la cuenta.' }, { status: 500 });
    }

    const signed = await signClientAreaSession({
      accountId: updated.id,
      companyId: updated.company_id,
      email: updated.email,
      fullName: updated.full_name,
      sessionVersion: updated.session_version,
    });

    const res = NextResponse.json({
      ok: true,
      account: sanitizePublicAccount(updated),
    });
    attachClientAreaCookie(res, signed);
    return res;
  } catch (err: unknown) {
    console.error('[client-area/auth/invite] Error:', err);
    return NextResponse.json({ error: 'Error interno al configurar la contraseña.' }, { status: 500 });
  }
}
