import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import {
  appendEmailLog,
  appendMovement,
  getActiveClientAccountForCompany,
  getClientAreaCompany,
  sanitizePublicAccount,
  updateClientAccount,
  updateClientAreaCompany,
  upsertClientAccountForCompany,
} from '@/lib/client-area/store';
import { generateSecureToken, sha256Hex } from '@/lib/client-area/auth';
import {
  buildClientInviteEmail,
  dispatchClientAreaEmail,
  getClientPortalUrl,
} from '@/lib/client-area/email';

export const dynamic = 'force-dynamic';

/**
 * PATCH /api/client-area/pm/company/[companyId]
 * Actualiza la pestaña Ficha (datos fiscales, avisos por correo e interlocutor único con invitación y revocación inmediata).
 */
export async function PATCH(
  req: NextRequest,
  context: { params: { companyId: string } }
) {
  const auth = await requireRole(req, ['coordinator', 'admin']);
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  try {
    const companyId = context.params.companyId;
    const company = await getClientAreaCompany(companyId);
    if (!company) {
      return NextResponse.json({ error: 'Empresa no encontrada.' }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const pmName = auth.profile.full_name || auth.user?.email || 'Coordinación';

    // 1. Actualizar campos de empresa / avisos si vienen en companyPatch
    let updatedCompany = company;
    if (body.companyPatch && typeof body.companyPatch === 'object') {
      const p = body.companyPatch;
      const saved = await updateClientAreaCompany(company.id, {
        ...(p.client_code !== undefined ? { client_code: String(p.client_code).trim().toUpperCase() } : {}),
        ...(p.legal_name !== undefined ? { legal_name: String(p.legal_name).trim() || null } : {}),
        ...(p.cif !== undefined ? { cif: String(p.cif).trim() || null } : {}),
        ...(p.fiscal_address !== undefined ? { fiscal_address: String(p.fiscal_address).trim() || null } : {}),
        ...(p.postal_code !== undefined ? { postal_code: String(p.postal_code).trim() || null } : {}),
        ...(p.city !== undefined ? { city: String(p.city).trim() || null } : {}),
        ...(p.province !== undefined ? { province: String(p.province).trim() || null } : {}),
        ...(p.country !== undefined ? { country: String(p.country).trim() || 'España' } : {}),
        ...(p.billing_email !== undefined ? { billing_email: String(p.billing_email).trim() || null } : {}),
        ...(p.notifications_email !== undefined ? { notifications_email: String(p.notifications_email).trim() || null } : {}),
        ...(p.internal_inbox_email !== undefined ? { internal_inbox_email: String(p.internal_inbox_email).trim() || null } : {}),
        ...(p.account_manager !== undefined ? { account_manager: String(p.account_manager).trim() || null } : {}),
        ...(p.internal_notes !== undefined ? { internal_notes: String(p.internal_notes) } : {}),
      });
      if (saved) updatedCompany = saved;
    }

    // 2. Gestión de cuenta de interlocutor (invitar, cambiar con revocación inmediata, suspender o reactivar)
    let inviteUrl: string | null = null;
    let account = await getActiveClientAccountForCompany(company.id);

    if (body.accountAction === 'suspend' && account) {
      account = await updateClientAccount(account.id, {
        status: 'suspended',
        session_version: account.session_version + 1,
      });
      await appendMovement({
        companyId: company.id,
        eventType: 'account_changed',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        details: { summary: `Acceso del interlocutor ${account?.email || ''} suspendido y sesión revocada.` },
      });
    } else if (body.accountAction === 'reactivate' && account) {
      account = await updateClientAccount(account.id, {
        status: account.password_hash ? 'active' : 'invited',
      });
      await appendMovement({
        companyId: company.id,
        eventType: 'account_changed',
        actorId: auth.profile.id,
        actorName: pmName,
        actorRole: auth.profile.role,
        party: 'brainup',
        details: { summary: `Acceso del interlocutor ${account?.email || ''} reactivado.` },
      });
    } else if (body.interlocutor && typeof body.interlocutor === 'object') {
      const email = String(body.interlocutor.email || '').trim().toLowerCase();
      const fullName = String(body.interlocutor.full_name || '').trim();
      const jobTitle = String(body.interlocutor.job_title || '').trim() || null;
      const phone = String(body.interlocutor.phone || '').trim() || null;
      const sendInvite = body.interlocutor.sendInvite === true;

      if (!email || !email.includes('@') || !fullName) {
        return NextResponse.json(
          { error: 'Indica nombre completo y correo válido para el interlocutor.' },
          { status: 400 }
        );
      }

      const needsNewInvite =
        sendInvite || !account || account.email.toLowerCase() !== email || !account.password_hash;

      let rawInviteToken: string | null = null;
      let inviteTokenHash: string | null = null;
      let inviteExpiresAt: string | null = null;

      if (needsNewInvite) {
        rawInviteToken = generateSecureToken(32);
        inviteTokenHash = await sha256Hex(rawInviteToken);
        inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 días
      }

      const resUpsert = await upsertClientAccountForCompany({
        companyId: company.id,
        email,
        fullName,
        jobTitle,
        phone,
        inviteTokenHash,
        inviteExpiresAt,
        createdBy: auth.profile.id,
      });

      account = resUpsert.account;

      if (resUpsert.replacedPrevious) {
        await appendMovement({
          companyId: company.id,
          eventType: 'account_changed',
          actorId: auth.profile.id,
          actorName: pmName,
          actorRole: auth.profile.role,
          party: 'brainup',
          details: {
            previous_email: resUpsert.previousEmail,
            new_email: email,
            summary: `Cambio de interlocutor (${resUpsert.previousEmail} revocado al instante -> ${email})`,
          },
        });
      }

      if (rawInviteToken && inviteExpiresAt) {
        const origin = req.headers.get('origin') || req.nextUrl.origin;
        inviteUrl = getClientPortalUrl(`/clientes/login?mode=invite&token=${rawInviteToken}`, origin);

        const mail = buildClientInviteEmail({
          companyName: updatedCompany.name,
          clientCode: updatedCompany.client_code,
          recipientName: fullName,
          inviteUrl,
          expiresAtIso: inviteExpiresAt,
        });

        const sent = await dispatchClientAreaEmail({
          to: email,
          eventType: 'account_invite',
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });

        await appendEmailLog({
          company_id: company.id,
          recipient_email: email,
          event_type: 'account_invite',
          subject: mail.subject,
          body_snapshot: mail.text,
          status: sent.status,
          provider_message_id: sent.providerMessageId,
          error_message: sent.errorMessage,
          retry_count: 0,
          related_version_ids: [],
          next_reminder_at: null,
        });

        await appendMovement({
          companyId: company.id,
          eventType: sent.status === 'sent' ? 'email_sent' : 'email_failed',
          actorId: auth.profile.id,
          actorName: pmName,
          actorRole: auth.profile.role,
          party: 'brainup',
          details: {
            recipient: email,
            summary: `Invitación de acceso al Área de Clientes enviada a ${email}`,
          },
        });
      }
    }

    return NextResponse.json({
      ok: true,
      company: updatedCompany,
      account: sanitizePublicAccount(account),
      inviteUrl,
    });
  } catch (err: unknown) {
    console.error('[client-area/pm/company] PATCH error:', err);
    return NextResponse.json({ error: 'Error actualizando la ficha del cliente.' }, { status: 500 });
  }
}
