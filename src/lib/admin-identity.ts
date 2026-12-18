import type { UserRole } from '@/types/database';

/**
 * Identidad canónica de la cuenta maestra única Superadmin (Admin Supremo)
 * y nombres oficiales de presentación del equipo corporativo.
 * Centralizada aquí para evitar duplicación de literales entre proxy, APIs, contextos y vistas.
 */
export const SUPER_ADMIN_EMAIL = 'desarrollo@brainupgrup.com';
export const SUPER_ADMIN_DEFAULT_NAME = 'Manu';

export const CANONICAL_DISPLAY_NAMES: Record<string, string> = {
  'desarrollo@brainupgrup.com': 'Manu',
  'cristina@brainupgrup.com': 'Cristina',
  'albert@brainupgrup.com': 'Albert',
  'valeria@brainupgrup.com': 'Valeria',
};

export function isSuperAdminEmail(email?: string | null): boolean {
  return (email || '').toLowerCase().trim() === SUPER_ADMIN_EMAIL;
}

/**
 * Garantiza que las cuentas con nombre canónico corporativo (`desarrollo@`, `cristina@`,
 * `albert@`, `valeria@`) muestren su nombre limpio ("Manu", "Cristina", "Albert", "Valeria")
 * en lugar del correo electrónico o alias genéricos heredados, respetando cualquier
 * nombre personalizado posterior editado desde /profile.
 */
export function resolveProfileDisplayName(fullName?: string | null, email?: string | null): string {
  const clean = (fullName || '').trim();
  const cleanEmail = (email || '').toLowerCase().trim();
  const canonical = CANONICAL_DISPLAY_NAMES[cleanEmail];

  if (canonical) {
    const lower = clean.toLowerCase();
    const emailLocal = cleanEmail.split('@')[0] || '';
    if (
      !clean ||
      clean.includes('@') ||
      lower === emailLocal ||
      (isSuperAdminEmail(cleanEmail) &&
        (lower === 'superadmin' || lower === 'super administrador'))
    ) {
      return canonical;
    }
  }
  return clean;
}

/**
 * Normaliza cualquier valor de rol (incluyendo sesiones/registros heredados `app_chief`)
 * hacia la pirámide vigente de 4 niveles: `employee` < `coordinator` < `admin` (Amo de llaves) < `superadmin`.
 * Regla de Superadmin único: únicamente `desarrollo@brainupgrup.com` (Manu) puede ostentar `superadmin`;
 * cualquier otro correo con `superadmin`/`app_chief` heredado se normaliza a `admin` (Amo de llaves).
 */
export function normalizeUserRole(role?: string | null, email?: string | null): UserRole {
  if (isSuperAdminEmail(email)) return 'superadmin';
  const raw = (role || '').toLowerCase().trim();
  if (raw === 'superadmin' || raw === 'app_chief') {
    if (email && email.trim() !== '') return 'admin';
    return 'superadmin';
  }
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
