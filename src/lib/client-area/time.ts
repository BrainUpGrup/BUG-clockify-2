/**
 * Utilidades de zona horaria Europe/Madrid y cálculo de caducidades del Área de Clientes V3.
 */

import { ExpiryPreset } from '@/types/client-area';

export const EUROPE_MADRID_TZ = 'Europe/Madrid';

export const EXPIRY_PRESET_LABELS: Record<ExpiryPreset, string> = {
  '24h': '24 horas',
  '7d': '7 días',
  '1m': '1 mes',
  indefinite: 'Indefinido',
};

/**
 * Calcula el timestamp UTC exacto de caducidad a partir del preset elegido por la PM.
 */
export function computeExpiryDate(preset: ExpiryPreset, from: Date = new Date()): string | null {
  const base = new Date(from.getTime());
  if (preset === '24h') {
    base.setTime(base.getTime() + 24 * 60 * 60 * 1000);
    return base.toISOString();
  }
  if (preset === '7d') {
    base.setTime(base.getTime() + 7 * 24 * 60 * 60 * 1000);
    return base.toISOString();
  }
  if (preset === '1m') {
    base.setMonth(base.getMonth() + 1);
    return base.toISOString();
  }
  return null;
}

/**
 * Comprueba al segundo si una versión publicada ha caducado.
 */
export function isVersionExpired(
  status: string,
  expiresAt: string | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (status === 'expired') return true;
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return false;
  return ts <= nowMs;
}

/**
 * Formatea una fecha ISO UTC en hora oficial Europe/Madrid legible (dd/mm/yyyy HH:mm).
 */
export function formatMadridDateTime(iso: string | null | undefined, includeTz = true): string {
  if (!iso) return 'Sin caducidad (Indefinido)';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';

  const parts = new Intl.DateTimeFormat('es-ES', {
    timeZone: EUROPE_MADRID_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);

  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const base = `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
  return includeTz ? `${base} (Europe/Madrid)` : base;
}

/**
 * Formatea fecha corta sin zona para tablas densas.
 */
export function formatMadridCompact(iso: string | null | undefined): string {
  if (!iso) return 'Indefinido';
  return formatMadridDateTime(iso, false);
}

/**
 * Formatea bytes de forma legible (KB, MB, GB).
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

/**
 * Describe el tiempo restante hasta la caducidad en español claro.
 */
export function describeRemainingExpiry(expiresAt: string | null | undefined): {
  label: string;
  urgency: 'expired' | 'critical' | 'warning' | 'normal' | 'indefinite';
} {
  if (!expiresAt) {
    return { label: 'Sin caducidad', urgency: 'indefinite' };
  }
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return { label: 'Caducado', urgency: 'expired' };
  }
  const hours = Math.floor(diffMs / (60 * 60 * 1000));
  const mins = Math.floor((diffMs % (60 * 60 * 1000)) / (60 * 1000));
  if (hours < 24) {
    return {
      label: hours > 0 ? `Caduca en ${hours}h ${mins}m` : `Caduca en ${Math.max(1, mins)}m`,
      urgency: 'critical',
    };
  }
  const days = Math.floor(hours / 24);
  if (days <= 3) {
    return { label: `Caduca en ${days} día${days === 1 ? '' : 's'}`, urgency: 'warning' };
  }
  return { label: `Disponible hasta ${formatMadridCompact(expiresAt)}`, urgency: 'normal' };
}
