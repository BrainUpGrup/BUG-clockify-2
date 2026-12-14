import { NextRequest, NextResponse } from 'next/server';
import {
  signClientAreaSession,
  verifyClientPassword,
} from '@/lib/client-area/auth';
import {
  getClientAccountByEmail,
  getClientAreaCompany,
  sanitizePublicAccount,
  updateClientAccount,
} from '@/lib/client-area/store';
import { attachClientAreaCookie } from '@/lib/client-area/server-auth';
import {
  checkRateLimit,
  getClientIp,
  recordFailedAttempt,
  resetFailedAttempts,
} from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/client-area/auth/login
 * Acceso del interlocutor cliente por correo y contraseña (sin revelar cuentas ajenas).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Introduce tu correo y contraseña para entrar.' },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(req);
    const ipKey = `client_login:${email}|${clientIp}`;
    const emailKey = `client_login_email:${email}`;
    const [ipStatus, emailStatus] = await Promise.all([
      checkRateLimit(ipKey),
      checkRateLimit(emailKey),
    ]);
    const activeBlock = ipStatus.blocked ? ipStatus : emailStatus;
    if (activeBlock.blocked) {
      return NextResponse.json(
        { error: `Demasiados intentos fallidos. Espera ${activeBlock.remainingSeconds} segundos.` },
        { status: 429 }
      );
    }

    const account = await getClientAccountByEmail(email);
    const genericError = 'Correo o contraseña incorrectos. Si es tu primer acceso, utiliza el enlace de invitación enviado por Brain Up Grup.';

    if (!account || account.status === 'revoked') {
      await Promise.all([recordFailedAttempt(ipKey), recordFailedAttempt(emailKey)]);
      return NextResponse.json({ error: genericError }, { status: 401 });
    }

    if (account.status === 'suspended') {
      return NextResponse.json(
        { error: 'Tu acceso está temporalmente suspendido. Contacta con tu Project Manager en Brain Up Grup.' },
        { status: 403 }
      );
    }

    if (account.status === 'invited' || !account.password_hash) {
      return NextResponse.json(
        { error: 'Tu invitación aún no ha sido activada. Abre el enlace de invitación enviado por correo para crear tu contraseña.' },
        { status: 401 }
      );
    }

    const valid = await verifyClientPassword(password, account.password_hash);
    if (!valid) {
      await Promise.all([recordFailedAttempt(ipKey), recordFailedAttempt(emailKey)]);
      return NextResponse.json({ error: genericError }, { status: 401 });
    }

    await Promise.all([resetFailedAttempts(ipKey), resetFailedAttempts(emailKey)]);

    const company = await getClientAreaCompany(account.company_id);
    if (!company || !company.is_active) {
      return NextResponse.json({ error: genericError }, { status: 401 });
    }

    const updated = await updateClientAccount(account.id, {
      last_login_at: new Date().toISOString(),
    });

    const signed = await signClientAreaSession({
      accountId: account.id,
      companyId: account.company_id,
      email: account.email,
      fullName: account.full_name,
      sessionVersion: account.session_version,
    });

    const res = NextResponse.json({
      ok: true,
      account: sanitizePublicAccount(updated || account),
      company: {
        id: company.id,
        name: company.name,
        client_code: company.client_code,
        logo_url: company.logo_url,
      },
    });
    attachClientAreaCookie(res, signed);
    return res;
  } catch (err: unknown) {
    console.error('[client-area/auth/login] Error:', err);
    return NextResponse.json({ error: 'Error interno al iniciar sesión.' }, { status: 500 });
  }
}
