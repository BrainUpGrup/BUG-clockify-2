import type { NextRequest } from 'next/server';
import { createDataSupabaseClient } from '@/lib/supabase/server';

export interface RateLimitOptions {
  maxAttempts?: number;
  windowMs?: number;
}

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_WINDOW_MS = 60 * 1000;

const memoryRateLimitMap = new Map<string, { count: number; firstAttempt: number }>();

export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'local'
  );
}

function isMissingRateLimitTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === 'PGRST205' || code === '42P01' || msg.includes('login_rate_limits');
}

function checkMemoryRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): { blocked: boolean; remainingSeconds: number } {
  const now = Date.now();
  const entry = memoryRateLimitMap.get(key);
  if (!entry) return { blocked: false, remainingSeconds: 0 };
  if (now - entry.firstAttempt > windowMs) {
    memoryRateLimitMap.delete(key);
    return { blocked: false, remainingSeconds: 0 };
  }
  if (entry.count >= maxAttempts) {
    const remaining = Math.ceil((windowMs - (now - entry.firstAttempt)) / 1000);
    return { blocked: true, remainingSeconds: Math.max(1, remaining) };
  }
  return { blocked: false, remainingSeconds: 0 };
}

function recordMemoryFailedAttempt(key: string, windowMs: number) {
  const now = Date.now();
  const entry = memoryRateLimitMap.get(key);
  if (!entry || now - entry.firstAttempt > windowMs) {
    memoryRateLimitMap.set(key, { count: 1, firstAttempt: now });
  } else {
    entry.count += 1;
  }
}

export async function checkRateLimit(
  key: string,
  options: RateLimitOptions = {}
): Promise<{ blocked: boolean; remainingSeconds: number }> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;

  const dataSupabase = createDataSupabaseClient();
  if (dataSupabase) {
    try {
      const { data, error } = await dataSupabase
        .from('login_rate_limits')
        .select('attempts, window_started_at')
        .eq('rate_key', key)
        .maybeSingle();

      if (!error) {
        if (!data) return { blocked: false, remainingSeconds: 0 };
        const startedMs = new Date(data.window_started_at).getTime();
        const now = Date.now();
        if (Number.isNaN(startedMs) || now - startedMs > windowMs) {
          return { blocked: false, remainingSeconds: 0 };
        }
        if ((data.attempts || 0) >= maxAttempts) {
          const remaining = Math.ceil((windowMs - (now - startedMs)) / 1000);
          return { blocked: true, remainingSeconds: Math.max(1, remaining) };
        }
        return { blocked: false, remainingSeconds: 0 };
      }

      if (!isMissingRateLimitTableError(error)) {
        console.warn('Aviso lectura login_rate_limits:', error.message);
      }
    } catch {
      // Fallback a memoria
    }
  }

  return checkMemoryRateLimit(key, maxAttempts, windowMs);
}

export async function recordFailedAttempt(
  key: string,
  options: RateLimitOptions = {}
): Promise<void> {
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  recordMemoryFailedAttempt(key, windowMs);

  const dataSupabase = createDataSupabaseClient();
  if (!dataSupabase) return;

  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await dataSupabase
      .from('login_rate_limits')
      .select('attempts, window_started_at')
      .eq('rate_key', key)
      .maybeSingle();

    if (error && isMissingRateLimitTableError(error)) return;

    const startedMs = data?.window_started_at ? new Date(data.window_started_at).getTime() : 0;
    const isExpired = !data || Number.isNaN(startedMs) || Date.now() - startedMs > windowMs;

    await dataSupabase.from('login_rate_limits').upsert(
      {
        rate_key: key,
        attempts: isExpired ? 1 : (data.attempts || 0) + 1,
        window_started_at: isExpired ? nowIso : data.window_started_at,
        updated_at: nowIso,
      },
      { onConflict: 'rate_key' }
    );
  } catch {
    // Mantener resiliencia
  }
}

export async function resetFailedAttempts(key: string): Promise<void> {
  memoryRateLimitMap.delete(key);
  const dataSupabase = createDataSupabaseClient();
  if (!dataSupabase) return;

  try {
    await dataSupabase.from('login_rate_limits').delete().eq('rate_key', key);
  } catch {
    // Ignorar si la tabla aún no existe
  }
}

export function resetMemoryRateLimitsForTests(): void {
  memoryRateLimitMap.clear();
}
