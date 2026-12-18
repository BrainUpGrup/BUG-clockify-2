import { NextRequest, NextResponse } from 'next/server';
import { createDataSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { verifySessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { normalizeUserRole, resolveProfileDisplayName } from '@/lib/admin-identity';
import type { UserRole } from '@/types/database';

export interface AuthenticatedUserResult {
  user: { id: string; email?: string } | null;
  profile: { id: string; role: UserRole; status: string; full_name?: string } | null;
  errorResponse: NextResponse | null;
}

/**
 * Validador de sesión y permisos para Route Handlers (API).
 * Bloquea accesos anónimos, usuarios suspendidos y cuentas pendientes de aprobación.
 */
export async function requireActiveUser(req?: NextRequest): Promise<AuthenticatedUserResult> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const isMockEnv = !supabaseUrl || supabaseUrl.includes('your-project') || supabaseUrl.includes('tu-proyecto');

  // En entorno local sin Supabase configurado, permite continuar en modo desarrollo
  if (isMockEnv && process.env.NODE_ENV !== 'production') {
    return {
      user: { id: '00000000-0000-0000-0000-000000000001', email: 'demo@brainupgrup.com' },
      profile: {
        id: '00000000-0000-0000-0000-000000000001',
        role: 'superadmin',
        status: 'active',
        full_name: 'Demo Superadmin',
      },
      errorResponse: null,
    };
  }

  try {
    // 1. Prioridad: Cookie de sesión criptográfica firmada (HMAC-SHA256)
    const sessionCookie = req?.cookies.get(SESSION_COOKIE_NAME)?.value;
    if (sessionCookie) {
      const verified = await verifySessionToken(sessionCookie);
      if (verified && verified.status === 'active') {
        return {
          user: { id: verified.id, email: verified.email },
          profile: {
            id: verified.id,
            role: normalizeUserRole(verified.role, verified.email),
            status: verified.status,
            full_name: resolveProfileDisplayName(verified.email.split('@')[0], verified.email),
          },
          errorResponse: null,
        };
      }
    }

    // 2. Fallback: Sesión nativa JWT de Supabase Auth
    let user: { id: string; email?: string } | null = null;
    try {
      const supabase = await createServerSupabaseClient();
      const { data, error: authError } = await supabase.auth.getUser();
      if (!authError && data?.user) {
        user = data.user;
      }
    } catch {
      user = null;
    }

    if (!user) {
      return {
        user: null,
        profile: null,
        errorResponse: NextResponse.json(
          { error: 'No autorizado. Se requiere iniciar sesión con una cuenta activa.' },
          { status: 401 }
        ),
      };
    }

    const dataSupabase = createDataSupabaseClient();
    if (!dataSupabase) {
      return {
        user: null,
        profile: null,
        errorResponse: NextResponse.json(
          { error: 'Base de datos no configurada' },
          { status: 503 }
        ),
      };
    }
    const { data: profile, error: profError } = await dataSupabase
      .from('profiles')
      .select('id, role, status, full_name')
      .eq('id', user.id)
      .single();

    if (profError || !profile) {
      return {
        user,
        profile: null,
        errorResponse: NextResponse.json(
          { error: 'Perfil de usuario no encontrado en el sistema.' },
          { status: 403 }
        ),
      };
    }

    if (profile.status !== 'active') {
      return {
        user,
        profile: null,
        errorResponse: NextResponse.json(
          { error: 'Tu cuenta está pendiente de validación o ha sido desactivada por la dirección.' },
          { status: 403 }
        ),
      };
    }

    return {
      user,
      profile: {
        ...profile,
        full_name: resolveProfileDisplayName(profile.full_name, user.email),
        role: normalizeUserRole(profile.role, user.email),
      },
      errorResponse: null,
    };
  } catch (err: any) {
    return {
      user: null,
      profile: null,
      errorResponse: NextResponse.json(
        { error: 'Error al verificar autenticación: ' + (err?.message || 'Error interno') },
        { status: 500 }
      ),
    };
  }
}

/**
 * Superadmin (Admin Supremo): acceso total sin restricciones a todas las capas del sistema.
 */
export function isSuperAdminRole(role?: string | null): boolean {
  return role === 'superadmin';
}

/**
 * Panel de Administración / Amo de llaves: `admin` (claves, cuentas, auditoría) y `superadmin`.
 */
export function isAdminPanelRole(role?: string | null): boolean {
  return role === 'admin' || role === 'superadmin';
}

/**
 * Gestión Operativa y Coordinación (empresas, horas globales, HUB, archivos, hosting, Slack):
 * exclusivamente `coordinator` y `superadmin`. `admin` (Amo de llaves) queda aislado de datos operativos.
 */
export function isManagerRole(role?: string | null): boolean {
  return role === 'coordinator' || role === 'superadmin';
}

/**
 * Torre de Control / Radar Ejecutivo (`/dashboard/executive` y `/api/executive/*`):
 * exclusivo de `superadmin` (Admin Supremo).
 */
export function isExecutiveRole(role?: string | null): boolean {
  return role === 'superadmin';
}

export async function requireRole(
  req: NextRequest,
  allowedRoles: Array<UserRole>,
  deniedMessage = 'Acceso restringido. No dispones de permisos suficientes.'
): Promise<AuthenticatedUserResult> {
  const auth = await requireActiveUser(req);
  if (auth.errorResponse || !auth.profile) return auth;

  if (!allowedRoles.includes(auth.profile.role)) {
    return {
      user: auth.user,
      profile: auth.profile,
      errorResponse: NextResponse.json({ error: deniedMessage }, { status: 403 }),
    };
  }

  return auth;
}
