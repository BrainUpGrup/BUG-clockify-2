import { NextRequest, NextResponse } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';
import { emitTimerRealtimeSignal } from '@/lib/realtime-broadcast';
import { getEffectiveAllowedAppsForUser, requireHubAppAccess } from '@/lib/server-hub-permissions';
import { createDataSupabaseClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingActiveTimerTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('active_timers');
}

/**
 * GET /api/data/active-timer
 * Recupera la sesión activa del cronómetro del usuario autenticado (para sincronización entre dispositivos).
 */
export async function GET(req: NextRequest) {
  const { profile, errorResponse } = await requireActiveUser(req);
  if (errorResponse || !profile) return errorResponse!;

  if (!isManagerRole(profile.role)) {
    const allowedApps = await getEffectiveAllowedAppsForUser(profile.id, profile.role);
    if (!allowedApps.includes('clockify')) {
      return NextResponse.json({ success: true, tableReady: false, timer: null });
    }
  }

  if (!UUID_RE.test(profile.id)) {
    return NextResponse.json({ success: true, tableReady: false, timer: null });
  }

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ success: true, tableReady: false, timer: null });
  }

  const { data, error } = await supabase
    .from('active_timers')
    .select('*')
    .eq('user_id', profile.id)
    .maybeSingle();

  if (error) {
    if (isMissingActiveTimerTableError(error)) {
      return NextResponse.json({ success: true, tableReady: false, timer: null });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ success: true, tableReady: true, timer: null });
  }

  let company = null;
  if (data.company_id && UUID_RE.test(String(data.company_id))) {
    const { data: compData } = await supabase
      .from('companies')
      .select('*')
      .eq('id', data.company_id)
      .maybeSingle();
    if (compData) {
      company = compData;
    }
  }

  return NextResponse.json({
    success: true,
    tableReady: true,
    timer: {
      ...data,
      company,
    },
  });
}

/**
 * PUT /api/data/active-timer
 * Crea o actualiza en Supabase el cronómetro activo del usuario autenticado.
 */
export async function PUT(req: NextRequest) {
  const { profile, errorResponse } = await requireHubAppAccess(req, 'clockify');
  if (errorResponse || !profile) return errorResponse!;

  if (!UUID_RE.test(profile.id)) {
    return NextResponse.json({ success: true, tableReady: false });
  }

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ success: true, tableReady: false });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawStartedAt = typeof body?.started_at === 'string' ? body.started_at.trim() : '';
    const nowMs = Date.now();
    const parsedStart = rawStartedAt ? Date.parse(rawStartedAt) : nowMs;
    const boundedStart =
      Number.isFinite(parsedStart) &&
      parsedStart >= nowMs - 7 * 86400 * 1000 &&
      parsedStart <= nowMs + 60 * 1000
        ? parsedStart
        : nowMs;
    const startedAtIso = new Date(boundedStart).toISOString();

    const companyId = body?.company_id ? String(body.company_id).trim().slice(0, 120) : null;
    const companyName = body?.company_name ? String(body.company_name).trim().slice(0, 200) : null;
    const rawLogoUrl = body?.company_logo_url ? String(body.company_logo_url).trim() : '';
    const companyLogoUrl =
      rawLogoUrl && rawLogoUrl.length <= 600 && !rawLogoUrl.startsWith('data:')
        ? rawLogoUrl
        : null;
    const companyClientType = body?.company_client_type === 'puntual' ? 'puntual' : body?.company_client_type === 'cuota' ? 'cuota' : null;
    const description = String(body?.description || '').slice(0, 500);
    const computeType = body?.compute_type === 'puntual' ? 'puntual' : 'cuota';
    const deviceId = body?.device_id ? String(body.device_id).trim().slice(0, 80) : null;
    const action = body?.action === 'updated' ? 'updated' : 'started';

    const payload = {
      user_id: profile.id,
      company_id: companyId,
      company_name: companyName,
      company_logo_url: companyLogoUrl,
      company_client_type: companyClientType,
      description,
      started_at: startedAtIso,
      compute_type: computeType,
      device_id: deviceId,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('active_timers')
      .upsert(payload, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) {
      if (isMissingActiveTimerTableError(error)) {
        return NextResponse.json({ success: true, tableReady: false });
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await emitTimerRealtimeSignal({
      userId: profile.id,
      deviceId: deviceId || undefined,
      action,
    });

    return NextResponse.json({ success: true, tableReady: true, timer: data });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error sincronizando cronómetro activo';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * DELETE /api/data/active-timer
 * Elimina el cronómetro activo del usuario en Supabase al detener o reiniciar el contador.
 */
export async function DELETE(req: NextRequest) {
  const { profile, errorResponse } = await requireHubAppAccess(req, 'clockify');
  if (errorResponse || !profile) return errorResponse!;

  if (!UUID_RE.test(profile.id)) {
    return NextResponse.json({ success: true, tableReady: false, deleted: false });
  }

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ success: true, tableReady: false, deleted: false });
  }

  const deviceId = req.nextUrl.searchParams.get('deviceId')?.trim() || undefined;

  const { data, error } = await supabase
    .from('active_timers')
    .delete()
    .eq('user_id', profile.id)
    .select('user_id');

  if (error) {
    if (isMissingActiveTimerTableError(error)) {
      return NextResponse.json({ success: true, tableReady: false, deleted: false });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const deleted = Array.isArray(data) && data.length > 0;
  await emitTimerRealtimeSignal({
    userId: profile.id,
    deviceId,
    action: 'stopped',
  });

  return NextResponse.json({ success: true, tableReady: true, deleted });
}
