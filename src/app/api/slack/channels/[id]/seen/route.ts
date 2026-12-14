import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireHubAppAccess } from '@/lib/server-hub-permissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Marca un canal como visto por el usuario (pone a cero su contador "nuevos" del Hub). */
export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const { profile, errorResponse } = await requireHubAppAccess(req, 'chat');
  if (errorResponse || !profile) return errorResponse || NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from('slack_channel_reads').upsert({
    profile_id: profile.id,
    slack_channel_id: id,
    last_seen_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
