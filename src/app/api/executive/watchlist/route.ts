import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
import { createDataSupabaseClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isMissingTable(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('executive_company_watchlist');
}

/**
 * POST /api/executive/watchlist
 * Marca o actualiza una empresa en seguimiento prioritario desde Torre de Control (Superadmin).
 */
export async function POST(req: NextRequest) {
  const { user, profile, errorResponse } = await requireRole(
    req,
    ['superadmin'],
    'Solo Superadmin puede gestionar clientes en seguimiento desde la Torre de Control.'
  );
  if (errorResponse || !profile) return errorResponse!;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const companyId = String(body?.companyId || '').trim();
    const priority = body?.priority === 'normal' ? 'normal' : 'alta';
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 400) : null;

    if (!companyId || !UUID_RE.test(companyId)) {
      return NextResponse.json({ error: 'ID de empresa no válido.' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('executive_company_watchlist')
      .upsert(
        {
          company_id: companyId,
          flagged_by: UUID_RE.test(profile.id) ? profile.id : null,
          flagged_by_name: profile.full_name || user?.email || 'Dirección',
          priority,
          note: note || null,
          updated_at: nowIso,
        },
        { onConflict: 'company_id' }
      )
      .select('company_id, flagged_by, flagged_by_name, priority, note, created_at, updated_at')
      .single();

    if (error) {
      if (isMissingTable(error)) {
        return NextResponse.json(
          { error: 'Aplica las migraciones 0020 y 0021_migration_superadmin_role.sql en Supabase para persistir el seguimiento.' },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      entry: {
        companyId: data.company_id,
        flaggedBy: data.flagged_by,
        flaggedByName: data.flagged_by_name,
        priority: data.priority,
        note: data.note,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error guardando seguimiento.' }, { status: 500 });
  }
}

/**
 * DELETE /api/executive/watchlist?companyId=...
 * Retira una empresa de la lista de seguimiento prioritario de Dirección.
 */
export async function DELETE(req: NextRequest) {
  const { errorResponse } = await requireRole(
    req,
    ['superadmin'],
    'Solo Superadmin puede gestionar clientes en seguimiento desde la Torre de Control.'
  );
  if (errorResponse) return errorResponse;

  const companyId = String(req.nextUrl.searchParams.get('companyId') || '').trim();
  if (!companyId || !UUID_RE.test(companyId)) {
    return NextResponse.json({ error: 'ID de empresa obligatorio y válido.' }, { status: 400 });
  }

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  const { error } = await supabase
    .from('executive_company_watchlist')
    .delete()
    .eq('company_id', companyId);

  if (error) {
    if (isMissingTable(error)) {
      return NextResponse.json({ ok: true, tableReady: false });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
