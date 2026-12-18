import type { UserRole } from '@/types/database';

/**
 * Identidad canónica de la cuenta maestra Superadmin (Admin Supremo).
 * Centralizada aquí para evitar duplicación de literales entre proxy, APIs, contextos y vistas.
 */
export const SUPER_ADMIN_EMAIL = 'desarrollo@brainupgrup.com';
export const SUPER_ADMIN_DEFAULT_NAME = 'Manu';

export function isSuperAdminEmail(email?: string | null): boolean {
  return (email || '').toLowerCase().trim() === SUPER_ADMIN_EMAIL;
}

/**
 * Garantiza que la cuenta maestra `desarrollo@brainupgrup.com` muestre "Manu"
 * en lugar del correo o de nombres genéricos heredados, respetando cualquier
 * nombre personalizado posterior que edite desde /profile.
 */
export function resolveProfileDisplayName(fullName?: string | null, email?: string | null): string {
  const clean = (fullName || '').trim();
  if (isSuperAdminEmail(email)) {
    const lower = clean.toLowerCase();
    if (
      !clean ||
      clean.includes('@') ||
      lower === 'desarrollo' ||
      lower === 'superadmin' ||
      lower === 'super administrador'
    ) {
      return SUPER_ADMIN_DEFAULT_NAME;
    }
  }
  return clean;
}

/**
 * Normaliza cualquier valor de rol (incluyendo sesiones/registros heredados `app_chief`)
 * hacia la pirámide vigente de 4 niveles: `employee` < `coordinator` < `admin` (Amo de llaves) < `superadmin`.
 */
export function normalizeUserRole(role?: string | null, email?: string | null): UserRole {
  if (isSuperAdminEmail(email)) return 'superadmin';
  const raw = (role || '').toLowerCase().trim();
  if (raw === 'superadmin' || raw === 'app_chief') return 'superadmin';
  if (raw === 'admin') return 'admin';
  if (raw === 'coordinator') return 'coordinator';
  return 'employee';
}

/**
 * Etiqueta oficial legible de cada rol en toda la aplicación (DM-01: Cero Emojis).
 */
export function getRoleDisplayLabel(role?: string | null): string {
  const normalized = normalizeUserRole(role);
  if (normalized === 'superadmin') return 'Superadmin';
  if (normalized === 'admin') return 'Admin · Amo de llaves';
  if (normalized === 'coordinator') return 'Coordinador';
  return 'Empleado';
}
