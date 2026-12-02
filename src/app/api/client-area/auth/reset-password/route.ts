import { NextRequest, NextResponse } from 'next/server';
import { generateSecureToken, sha256Hex } from '@/lib/client-area/auth';
import {
  appendEmailLog,
  getClientAccountByEmail,
  getClientAreaCompany,
  updateClientAccount,
} from '@/lib/client-area/store';
import {
  buildPasswordResetEmail,
  dispatchClientAreaEmail,
  getClientPortalUrl,
} from '@/lib/client-area/email';

export const dynamic = 'force-dynamic';

/**
 * POST /api/client-area/auth/reset-password
 * Solicita recuperación de contraseña SIN revelar nunca si el correo existe o no (anti-enumeración).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();

    const neutralResponse = {
      ok: true,
      message:
        'Si existe una cuenta activa asociada a ese correo, recibirás en unos instantes un enlace para restablecer tu contraseña.',
    };

    if (!email || !email.includes('@')) {
      return NextResponse.json(neutralResponse);
    }

    const account = await getClientAccountByEmail(email);
    if (!account || account.status === 'revoked' || account.status === 'suspended') {
      return NextResponse.json(neutralResponse);
    }

    const company = await getClientAreaCompany(account.company_id);
    const rawToken = generateSecureToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const expiresAtIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(); // 2 horas

    await updateClientAccount(account.id, {
      reset_token_hash: tokenHash,
      reset_expires_at: expiresAtIso,
    });

    const origin = req.headers.get('origin') || req.nextUrl.origin;
    const resetUrl = getClientPortalUrl(`/clientes/login?mode=reset&token=${rawToken}`, origin);
    const mail = buildPasswordResetEmail({
      companyName: company?.name || 'Brain Up Grup',
      recipientName: account.full_name,
      resetUrl,
      expiresAtIso,
    });

    const sent = await dispatchClientAreaEmail({
      to: account.email,
      eventType: 'password_reset',
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });

    await appendEmailLog({
      company_id: account.company_id,
      recipient_email: account.email,
      event_type: 'password_reset',
      subject: mail.subject,
      body_snapshot: mail.text,
      status: sent.status,
      provider_message_id: sent.providerMessageId,
      error_message: sent.errorMessage,
      retry_count: 0,
      related_version_ids: [],
      next_reminder_at: null,
    });

    // En desarrollo sin SMTP real, adjuntamos enlace de prueba solo fuera de producción
    if (process.env.NODE_ENV !== 'production' && sent.simulated) {
      return NextResponse.json({ ...neutralResponse, devResetUrl: resetUrl });
    }

    return NextResponse.json(neutralResponse);
  } catch (err: unknown) {
    console.error('[client-area/auth/reset-password] Error:', err);
    return NextResponse.json(
      {
        ok: true,
        message:
          'Si existe una cuenta activa asociada a ese correo, recibirás en unos instantes un enlace para restablecer tu contraseña.',
      },
      { status: 200 }
    );
  }
}
