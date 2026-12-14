/**
 * Resuelve la clave secreta HMAC-SHA256 de servidor (compatible con Edge Runtime y Node.js).
 * En producción exige `SESSION_SECRET` (o `SUPABASE_SERVICE_ROLE_KEY` como respaldo heredado);
 * nunca usa un literal estático en producción para impedir la falsificación de cookies.
 */
export function resolveServerHmacSecret(scopePrefix?: string): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const raw = explicit || serviceKey;

  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        '[Security] SESSION_SECRET no configurada en producción. Define SESSION_SECRET en las variables de entorno.'
      );
    }
    const devBase = 'brainup-local-dev-only-ephemeral-secret';
    return scopePrefix ? `${scopePrefix}:${devBase}` : devBase;
  }

  return scopePrefix ? `${scopePrefix}:${raw}` : raw;
}
