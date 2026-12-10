import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';

/**
 * Comparación en tiempo constante para evitar ataques de temporización sobre CRON_SECRET.
 */
export function timingSafeSecretEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Autoriza ejecuciones automáticas de cron exclusivamente mediante cabecera `Authorization: Bearer <CRON_SECRET>`
 * (sin aceptar secretos en URL query) o mediante sesión activa de Coordinación/Admin.
 */
export async function authorizeCronOrManager(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim() || '';
  const authHeader = req.headers.get('authorization') || '';

  if (secret && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token && timingSafeSecretEquals(token, secret)) {
      return true;
    }
  }

  const internal = await requireActiveUser(req);
  if (!internal.errorResponse && internal.profile && isManagerRole(internal.profile.role)) {
    return true;
  }

  return false;
}
