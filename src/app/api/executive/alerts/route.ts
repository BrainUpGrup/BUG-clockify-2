import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { createDataSupabaseClient } from '@/lib/supabase/server';
import { emitStorageRealtimeSignal } from '@/lib/realtime-broadcast';
import { normalizeUserRole, resolveProfileDisplayName } from '@/lib/admin-identity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingTable(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('does not exist');
}

/**
 * POST /api/executive/alerts
 * Envía un aviso interno desde Torre de Control (Superadmin) a todas las cuentas
 * de Coordinación activas (`user_notifications`) y guarda el registro en `executive_alerts`.
 */
export async function POST(req: NextRequest) {
  const { user, profile, errorResponse } = await requireRole(
    req,
    ['superadmin'],
    'Solo Superadmin puede enviar avisos a Coordinación desde la Torre de Control.'
  );
  if (errorResponse || !profile) return errorResponse!;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const title = String(body?.title || '').trim().slice(0, 180);
    const message = String(body?.message || '').trim().slice(0, 900);
    const urgency = body?.urgency === 'normal' ? 'normal' : 'alta';
    const rawCompanyId = body?.companyId ? String(body.companyId).trim() : null;
    const companyId = rawCompanyId && UUID_RE.test(rawCompanyId) ? rawCompanyId : null;
    const companyName = body?.companyName ? String(body.companyName).trim().slice(0, 160) : null;

    if (title.length < 3 || message.length < 5) {
      return NextResponse.json(
        { error: 'Indica un asunto (mín. 3 caracteres) y un mensaje claro (mín. 5 caracteres).' },
        { status: 400 }
      );
    }

    // 1. Localizar a todos los coordinadores activos (y el nombre completo del remitente)
    const [coordinatorsRes, senderRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('role', 'coordinator')
        .eq('status', 'active'),
      UUID_RE.test(profile.id)
        ? supabase.from('profiles').select('full_name').eq('id', profile.id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const coordinators = (coordinatorsRes.data || []) as Array<{ id: string; full_name: string; email: string }>;
    const senderName =
      resolveProfileDisplayName(
        (senderRes?.data as { full_name?: string } | null)?.full_name || profile.full_name,
        user?.email
      ) ||
      user?.email ||
      'Dirección';

    const nowIso = new Date().toISOString();
    const alertIdPrefix = `exec-alert-${Date.now()}`;

    // 2. Entregar notificación interna a cada coordinador activo en `user_notifications`
    if (coordinators.length > 0) {
      const notificationTitle = companyName
        ? `[Dirección · ${companyName}] ${title}`
        : `[Dirección] ${title}`;

      const notificationRows = coordinators.map((coord) => ({
        id: `${alertIdPrefix}-${coord.id.slice(0, 8)}`,
        user_id: coord.id,
        title: notificationTitle.slice(0, 240),
        message: `${message}\n— Enviado por ${senderName}`.slice(0, 1000),
        source: 'system',
        date: nowIso,
        read: false,
        urgency,
        related_id: companyId,
        reminder_label: urgency === 'alta' ? 'Aviso Prioritario Dirección' : 'Aviso Dirección',
        link: '/dashboard/coordinator',
      }));

      const { error: notifErr } = await supabase
        .from('user_notifications')
        .upsert(notificationRows, { onConflict: 'user_id,id', ignoreDuplicates: true });

      if (notifErr && !isMissingTable(notifErr)) {
        return NextResponse.json({ error: notifErr.message }, { status: 500 });
      }
    }

    // 3. Persistir en el historial de `executive_alerts`
    let savedAlert = {
      id: alertIdPrefix,
      senderName,
      senderRole: profile.role,
      companyId,
      companyName,
      title,
      message,
      urgency,
      recipientsCount: coordinators.length,
      createdAt: nowIso,
    };

    const { data: insertedAlert, error: alertErr } = await supabase
      .from('executive_alerts')
      .insert({
        sender_id: UUID_RE.test(profile.id) ? profile.id : null,
        sender_name: senderName,
        sender_role: profile.role,
        company_id: companyId,
        company_name: companyName,
        title,
        message,
        urgency,
        recipients_count: coordinators.length,
      })
      .select('id, sender_name, sender_role, company_id, company_name, title, message, urgency, recipients_count, created_at')
      .single();

    if (!alertErr && insertedAlert) {
      savedAlert = {
        id: String(insertedAlert.id),
        senderName: String(insertedAlert.sender_name),
        senderRole: normalizeUserRole(insertedAlert.sender_role),
        companyId: insertedAlert.company_id || null,
        companyName: insertedAlert.company_name || null,
        title: String(insertedAlert.title),
        message: String(insertedAlert.message),
        urgency: insertedAlert.urgency === 'normal' ? 'normal' : 'alta',
        recipientsCount: Number(insertedAlert.recipients_count) || 0,
        createdAt: insertedAlert.created_at || nowIso,
      };
    }

    // 4. Notificar en tiempo real al canal de gestores
    await emitStorageRealtimeSignal({
      scope: 'notifications',
      recipientRole: 'coordinator',
      companyId: companyId || undefined,
    });

    return NextResponse.json({
      ok: true,
      alert: savedAlert,
      recipientsCount: coordinators.length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error enviando aviso a Coordinación.' }, { status: 500 });
  }
}
