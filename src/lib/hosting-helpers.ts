import type { HostingAlert, HostingService } from '@/types/hosting';

/**
 * Calcula los días restantes hasta la fecha de expiración respecto a la fecha actual.
 * Devuelve un número entero: negativo si ya caducó, positivo si aún quedan días.
 */
export function calculateDaysRemaining(expirationDateStr: string): number {
  if (!expirationDateStr) return 0;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const expDate = new Date(expirationDateStr);
  expDate.setHours(0, 0, 0, 0);

  const diffTime = expDate.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Determina el nivel de urgencia y la clave de notificación según los días restantes.
 */
export function getAlertUrgency(daysRemaining: number): {
  urgency: HostingAlert['urgency'];
  stageKey: HostingAlert['stageKey'];
} {
  if (daysRemaining < 0) {
    return { urgency: 'expired', stageKey: null };
  }
  if (daysRemaining <= 7) {
    return { urgency: 'critical_7', stageKey: '7' };
  }
  if (daysRemaining <= 15) {
    return { urgency: 'warning_15', stageKey: '15' };
  }
  if (daysRemaining <= 30) {
    return { urgency: 'notice_30', stageKey: '30' };
  }
  if (daysRemaining <= 60) {
    return { urgency: 'pre_60', stageKey: '60' };
  }
  if (daysRemaining <= 90) {
    return { urgency: 'pre_90', stageKey: '90' };
  }
  return { urgency: 'future', stageKey: null };
}

/**
 * Sanitiza y prepara un servicio para inserción o actualización limpia en Supabase.
 */
export function toSupabaseHostingPayload(s: HostingService) {
  return {
    id: s.id,
    name: s.name,
    service_type: s.service_type || 'Hosting',
    renewal_cycle: s.renewal_cycle || 'Anual',
    expiration_date: s.expiration_date,
    auto_renew: Boolean(s.auto_renew),
    payment_method: s.payment_method || 'Manual / No configurado',
    provider: s.provider || 'Cdmon',
    parent_id: s.parent_id && s.parent_id.trim() !== '' ? s.parent_id.trim() : null,
    client_name: s.client_name || null,
    company_id: s.company_id && s.company_id.trim() !== '' ? s.company_id.trim() : null,
    price_cost: Number(s.price_cost) || 0,
    price_client: Number(s.price_client) || 0,
    status: s.status || 'active',
    notes: s.notes || null,
    last_notified_at: s.last_notified_at || null,
    notification_stages: s.notification_stages || {
      '7': false,
      '15': false,
      '30': false,
      '60': false,
      '90': false,
    },
    created_at: s.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}
