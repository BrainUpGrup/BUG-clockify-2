import { createDataSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { normalizeUserRole } from '@/lib/admin-identity';
import { UserRole } from '@/types/database';

/** Usuario del Hub autenticado por cookie de Supabase (Route Handlers). */
export async function getHubUser(): Promise<{ id: string; role: UserRole } | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const dataSupabase = createDataSupabaseClient() || supabase;
  const { data: profile } = await dataSupabase
    .from('profiles')
    .select('role, status')
    .eq('id', user.id)
    .maybeSingle();

  // Defensa en profundidad: solo usuarios con estado activo pueden operar
  if (!profile || profile.status !== 'active') return null;
  return { id: user.id, role: normalizeUserRole(profile.role, user.email) };
}

export function isCoordinatorRole(role: UserRole): boolean {
  return role === 'coordinator' || role === 'superadmin';
}
