'use client';

import { HostingService, HostingMetrics, HostingAlert, NotificationStages, ServiceType } from '@/types/hosting';
import {
  calculateDaysRemaining,
  getAlertUrgency,
  toSupabaseHostingPayload,
} from '@/lib/hosting-helpers';
import {
  classifyHttpFailure,
  createReliableSyncQueue,
} from '@/lib/services/offline-sync-queue';
import { safeGetLocalStorage, safeSetLocalStorage } from '@/lib/utils';

export { calculateDaysRemaining, getAlertUrgency, toSupabaseHostingPayload };

const STORAGE_KEY_HOSTING = 'bug_hosting_services_cache';
export const HOSTING_QUEUE_FLUSHED_EVENT = 'bug_hosting_queue_flushed';

type HostingSyncOperation =
  | { type: 'save'; service: HostingService }
  | { type: 'batch'; services: HostingService[] }
  | { type: 'delete'; id: string };

export const hostingSyncQueue = createReliableSyncQueue<HostingSyncOperation>({
  storageKey: 'bug_hosting_pending_sync_v1',
  statusEventName: 'bug_hosting_sync_status',
  flushedEventName: HOSTING_QUEUE_FLUSHED_EVENT,
  offlineWarningMessage: 'Sin conexión estable. Cambios de Hosting guardados en cola para sincronizar.',
  syncedRecoveryMessage: 'Cambios pendientes de Hosting sincronizados con la nube.',
  processItem: async (entry) => {
    try {
      if (entry.payload.type === 'save') {
        const res = await fetch('/api/data/hosting', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ record: toSupabaseHostingPayload(entry.payload.service) }),
        });
        if (!res.ok) {
          const classified = await classifyHttpFailure(res, 'guardar servicio de Hosting');
          return { status: classified.terminal ? 'fatal' : 'retry', error: classified.errorMessage };
        }
        return { status: 'ok' };
      }

      if (entry.payload.type === 'batch') {
        const res = await fetch('/api/data/hosting', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ records: entry.payload.services.map(toSupabaseHostingPayload) }),
        });
        if (!res.ok) {
          const classified = await classifyHttpFailure(res, 'importar lote de Hosting');
          return { status: classified.terminal ? 'fatal' : 'retry', error: classified.errorMessage };
        }
        return { status: 'ok' };
      }

      const res = await fetch(`/api/data/hosting?id=${encodeURIComponent(entry.payload.id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const classified = await classifyHttpFailure(res, 'eliminar servicio de Hosting');
        return { status: classified.terminal ? 'fatal' : 'retry', error: classified.errorMessage };
      }
      return { status: 'ok' };
    } catch (err) {
      return {
        status: 'retry',
        error: err instanceof Error ? err.message : 'Error de red',
      };
    }
  },
});

export function getPendingHostingSyncCount(): number {
  return hostingSyncQueue.getPendingCount();
}

export async function syncPendingHostingOperations(): Promise<{ synced: number; remaining: number }> {
  return hostingSyncQueue.flush();
}

export function initHostingSyncListeners(onStatusChange?: (pendingCount: number) => void): () => void {
  return hostingSyncQueue.initListeners(onStatusChange);
}

function mergePendingHostingOperations(serverList: HostingService[]): HostingService[] {
  const pending = hostingSyncQueue.getQueue();
  if (pending.length === 0) return serverList;

  const map = new Map(serverList.map((s) => [s.id, s]));
  for (const op of pending) {
    if (op.payload.type === 'save') {
      map.set(op.payload.service.id, op.payload.service);
    } else if (op.payload.type === 'batch') {
      for (const s of op.payload.services) {
        map.set(s.id, s);
      }
    } else if (op.payload.type === 'delete') {
      map.delete(op.payload.id);
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    (a.expiration_date || '').localeCompare(b.expiration_date || '')
  );
}

/**
 * Obtiene la lista completa de servicios desde Supabase (con siembra automática en servidor)
 * o desde caché local si el equipo está temporalmente sin conexión.
 */
export async function getHostingServices(): Promise<HostingService[]> {
  if (typeof window !== 'undefined' && hostingSyncQueue.getPendingCount() > 0) {
    await hostingSyncQueue.flush();
  }

  // 1. Cargar mediante API autenticada de servidor
  try {
    const res = await fetch('/api/data/hosting', { cache: 'no-store' });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.success && Array.isArray(json.services)) {
      const merged = mergePendingHostingOperations(json.services as HostingService[]);
      if (typeof window !== 'undefined') {
        safeSetLocalStorage(STORAGE_KEY_HOSTING, merged);
      }
      return merged;
    }
  } catch (err) {
    console.warn('API /api/data/hosting no disponible, recurriendo a caché local:', err);
  }

  // 2. Fallback seguro a caché local
  if (typeof window !== 'undefined') {
    const stored = safeGetLocalStorage<HostingService[]>(STORAGE_KEY_HOSTING, []);
    if (Array.isArray(stored) && stored.length > 0) {
      return mergePendingHostingOperations(stored);
    }
  }

  return [];
}

/**
 * Guarda o actualiza un servicio en Supabase (con cola fiable ante fallos de red) y localmente.
 */
export async function saveHostingService(service: HostingService): Promise<HostingService> {
  const updatedService: HostingService = {
    ...service,
    updated_at: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    const list = safeGetLocalStorage<HostingService[]>(STORAGE_KEY_HOSTING, []);
    const idx = list.findIndex((s) => s.id === updatedService.id);
    if (idx >= 0) {
      list[idx] = updatedService;
    } else {
      list.unshift(updatedService);
    }
    safeSetLocalStorage(STORAGE_KEY_HOSTING, list);
    window.dispatchEvent(new CustomEvent('bug_hosting_updated'));
  }

  const payload = toSupabaseHostingPayload(updatedService);
  try {
    const res = await fetch('/api/data/hosting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ record: payload }),
    });
    if (res.ok) {
      hostingSyncQueue.removeWhere((e) => e.coalesceKey === `save:${updatedService.id}`);
    } else {
      const classified = await classifyHttpFailure(res, 'guardar servicio de Hosting');
      if (classified.terminal) {
        hostingSyncQueue.notifyFatal(classified.errorMessage);
      } else {
        hostingSyncQueue.enqueue(
          { type: 'save', service: updatedService },
          { coalesceKey: `save:${updatedService.id}` }
        );
      }
    }
  } catch {
    hostingSyncQueue.enqueue(
      { type: 'save', service: updatedService },
      { coalesceKey: `save:${updatedService.id}` }
    );
  }

  return updatedService;
}

/**
 * Guarda múltiples servicios en Supabase (con cola fiable) y localmente (usado en importación CSV).
 */
export async function batchSaveHostingServices(services: HostingService[]): Promise<void> {
  if (!services || services.length === 0) return;

  if (typeof window !== 'undefined') {
    safeSetLocalStorage(STORAGE_KEY_HOSTING, services);
    window.dispatchEvent(new CustomEvent('bug_hosting_updated'));
  }

  try {
    const payloads = services.map(toSupabaseHostingPayload);
    const res = await fetch('/api/data/hosting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ records: payloads }),
    });
    if (!res.ok) {
      const classified = await classifyHttpFailure(res, 'importar lote de Hosting');
      if (classified.terminal) {
        hostingSyncQueue.notifyFatal(classified.errorMessage);
      } else {
        hostingSyncQueue.enqueue({ type: 'batch', services }, { coalesceKey: 'batch:latest' });
      }
    }
  } catch {
    hostingSyncQueue.enqueue({ type: 'batch', services }, { coalesceKey: 'batch:latest' });
  }
}

/**
 * Elimina un servicio por ID en Supabase (con cola fiable) y localmente.
 */
export async function deleteHostingService(id: string): Promise<boolean> {
  if (typeof window !== 'undefined') {
    const list = safeGetLocalStorage<HostingService[]>(STORAGE_KEY_HOSTING, []);
    const filtered = list.filter((s) => s.id !== id);
    safeSetLocalStorage(STORAGE_KEY_HOSTING, filtered);
    window.dispatchEvent(new CustomEvent('bug_hosting_updated'));
  }

  try {
    const res = await fetch(`/api/data/hosting?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      hostingSyncQueue.removeWhere(
        (e) => e.coalesceKey === `save:${id}` || e.coalesceKey === `delete:${id}`
      );
    } else {
      const classified = await classifyHttpFailure(res, 'eliminar servicio de Hosting');
      if (classified.terminal) {
        hostingSyncQueue.notifyFatal(classified.errorMessage);
      } else {
        hostingSyncQueue.removeWhere((e) => e.coalesceKey === `save:${id}`);
        hostingSyncQueue.enqueue({ type: 'delete', id }, { coalesceKey: `delete:${id}` });
      }
    }
  } catch {
    hostingSyncQueue.removeWhere((e) => e.coalesceKey === `save:${id}`);
    hostingSyncQueue.enqueue({ type: 'delete', id }, { coalesceKey: `delete:${id}` });
  }

  return true;
}

/**
 * Renueva un servicio sumándole 1 año (u otro ciclo) a su fecha de expiración
 */
export async function renewHostingService(id: string, yearsToAdd = 1): Promise<HostingService | null> {
  const allServices = await getHostingServices();
  const current = allServices.find((s) => s.id === id);
  if (!current) return null;

  const currentExp = new Date(current.expiration_date);
  const baseDate = currentExp < new Date() ? new Date() : currentExp;
  baseDate.setFullYear(baseDate.getFullYear() + yearsToAdd);

  const newExpIso = baseDate.toISOString().split('T')[0];

  const updated: HostingService = {
    ...current,
    expiration_date: newExpIso,
    status: 'active',
    notification_stages: {
      '7': false,
      '15': false,
      '30': false,
      '60': false,
      '90': false,
    },
    updated_at: new Date().toISOString(),
  };

  return await saveHostingService(updated);
}

/**
 * Marca una etapa de notificación como avisada para un servicio
 */
export async function markNotificationSent(id: string, stage: '7' | '15' | '30' | '60' | '90'): Promise<void> {
  const allServices = await getHostingServices();
  const current = allServices.find((s) => s.id === id);
  if (!current) return;

  const currentStages = current.notification_stages || {
    '7': false,
    '15': false,
    '30': false,
    '60': false,
    '90': false,
  };

  const updated: HostingService = {
    ...current,
    last_notified_at: new Date().toISOString(),
    notification_stages: {
      ...currentStages,
      [stage]: true,
    },
    updated_at: new Date().toISOString(),
  };

  await saveHostingService(updated);
}

/**
 * Calcula las métricas ejecutivas de hosting
 */
export function computeHostingMetrics(services: HostingService[]): HostingMetrics {
  let expiredCount = 0;
  let critical7Days = 0;
  let warning15Days = 0;
  let notice30Days = 0;
  let notice60Days = 0;
  let notice90Days = 0;
  let autoRenewDisabled = 0;
  let totalHostings = 0;
  let totalDomains = 0;
  let totalEmails = 0;
  let totalSubhostings = 0;

  services.forEach((s) => {
    const days = calculateDaysRemaining(s.expiration_date);
    if (days < 0) expiredCount++;
    else if (days <= 7) critical7Days++;
    else if (days <= 15) warning15Days++;
    else if (days <= 30) notice30Days++;
    else if (days <= 60) notice60Days++;
    else if (days <= 90) notice90Days++;

    if (!s.auto_renew) autoRenewDisabled++;

    const lowerService = (s.service_type || '').toLowerCase();
    if (lowerService === 'subhosting') {
      totalSubhostings++;
    } else if (lowerService === 'hosting') {
      totalHostings++;
    } else if (lowerService === 'dominio') {
      totalDomains++;
    } else if (lowerService === 'correo') {
      totalEmails++;
    }
  });

  return {
    totalServices: services.length,
    expiredCount,
    critical7Days,
    warning15Days,
    notice30Days,
    notice60Days,
    notice90Days,
    autoRenewDisabled,
    totalHostings,
    totalDomains,
    totalEmails,
    totalSubhostings,
  };
}

/**
 * Genera la lista de alertas activas para el Centro de Notificaciones
 */
export function getHostingAlerts(services: HostingService[]): HostingAlert[] {
  const alerts: HostingAlert[] = [];

  services.forEach((service) => {
    const daysRemaining = calculateDaysRemaining(service.expiration_date);
    const { urgency, stageKey } = getAlertUrgency(daysRemaining);

    // Solo nos interesan servicios caducados o con vencimiento en <= 90 días
    if (daysRemaining <= 90) {
      const isNotified = stageKey && service.notification_stages
        ? Boolean(service.notification_stages[stageKey])
        : false;

      alerts.push({
        service,
        daysRemaining,
        urgency,
        stageKey,
        isNotified,
      });
    }
  });

  // Ordenar por días restantes (los más urgentes / negativos primero)
  alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);

  return alerts;
}

/**
 * Exporta el catálogo completo a un archivo CSV con formato estándar compatible con Excel y Cdmon
 */
export function exportHostingToCSV(services: HostingService[]): string {
  const headers = [
    '"Nombre"',
    '"Servicio"',
    '"Ciclo de renovación"',
    '"Método de pago para renovación automática"',
    '"Tiempo restante"',
    '"Renovación automática"',
    '"Proveedor"',
    '"Cliente Asignado"',
    '"Coste Proveedor"',
    '"PVP Cliente"',
    '"Estado"',
    '"Hosting Padre"',
    '"Notas"'
  ];

  const lines = services.map((s) => {
    // Formato de fecha DD/MM/YYYY para compatibilidad con Cdmon y Excel en español
    let dateStr = s.expiration_date;
    if (s.expiration_date && s.expiration_date.includes('-')) {
      const parts = s.expiration_date.split('-');
      if (parts.length === 3) {
        dateStr = `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
    }

    const autoRenewStr = s.auto_renew ? 'Activada' : 'Desactivada';

    return [
      `"${(s.name || '').replace(/"/g, '""')}"`,
      `"${(s.service_type || 'Hosting').replace(/"/g, '""')}"`,
      `"${(s.renewal_cycle || 'Anual').replace(/"/g, '""')}"`,
      `"${(s.payment_method || '-').replace(/"/g, '""')}"`,
      `"${dateStr}"`,
      `"${autoRenewStr}"`,
      `"${(s.provider || 'Cdmon').replace(/"/g, '""')}"`,
      `"${(s.client_name || '').replace(/"/g, '""')}"`,
      `"${s.price_cost ?? 0}"`,
      `"${s.price_client ?? 0}"`,
      `"${s.status || 'active'}"`,
      `"${(s.parent_id || '').replace(/"/g, '""')}"`,
      `"${(s.notes || '').replace(/"/g, '""')}"`,
    ].join(';');
  });

  return [headers.join(';'), ...lines].join('\r\n');
}

/**
 * Parsea un texto CSV (acepta delimitador ';' o ',') e importa los servicios
 */
export function parseHostingCSV(csvText: string): HostingService[] {
  if (!csvText || !csvText.trim()) return [];

  const rawLines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) return [];

  // Detectar delimitador (punto y coma ';' habitual en España y Cdmon, o coma ',')
  const headerLine = rawLines[0];
  const delimiter = headerLine.includes(';') ? ';' : ',';

  const cleanHeader = (h: string) => h.replace(/^["'\s]+|["'\s]+$/g, '').toLowerCase();
  const headers = headerLine.split(delimiter).map(cleanHeader);

  const idxNombre = headers.findIndex((h) => h.includes('nombre') || h.includes('dominio') || h.includes('servicio'));
  const idxServicio = headers.findIndex((h) => h.includes('servicio') && !h.includes('nombre'));
  const idxCiclo = headers.findIndex((h) => h.includes('ciclo') || h.includes('periodo'));
  const idxPago = headers.findIndex((h) => h.includes('método') || h.includes('metodo') || h.includes('pago'));
  const idxFecha = headers.findIndex((h) => h.includes('tiempo restante') || h.includes('expir') || h.includes('vencimiento') || h.includes('fecha'));
  const idxAuto = headers.findIndex((h) => h.includes('renovación automática') || h.includes('renovacion automatica') || h.includes('auto'));
  const idxProveedor = headers.findIndex((h) => h.includes('proveedor'));
  const idxCliente = headers.findIndex((h) => h.includes('cliente'));
  const idxParent = headers.findIndex((h) => h.includes('padre') || h.includes('parent'));

  const parsedServices: HostingService[] = [];

  for (let i = 1; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (!line.trim()) continue;

    // Parser simple respetando comillas
    const cols: string[] = [];
    let insideQuotes = false;
    let currentCell = '';

    for (let c = 0; c < line.length; c++) {
      const char = line[c];
      if (char === '"') {
        insideQuotes = !insideQuotes;
      } else if (char === delimiter && !insideQuotes) {
        cols.push(currentCell.trim().replace(/^["']|["']$/g, ''));
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    cols.push(currentCell.trim().replace(/^["']|["']$/g, ''));

    const rawName = idxNombre >= 0 && cols[idxNombre] ? cols[idxNombre] : `servicio-${i}`;
    const rawServicio = idxServicio >= 0 && cols[idxServicio] ? cols[idxServicio] : (rawName.includes('.') ? 'Dominio' : 'Hosting');
    const rawCiclo = idxCiclo >= 0 && cols[idxCiclo] ? cols[idxCiclo] : 'Anual';
    const rawPago = idxPago >= 0 && cols[idxPago] ? cols[idxPago] : '-';
    const rawFecha = idxFecha >= 0 && cols[idxFecha] ? cols[idxFecha] : '';
    const rawAuto = idxAuto >= 0 && cols[idxAuto] ? cols[idxAuto] : 'Desactivada';
    const rawProveedor = idxProveedor >= 0 && cols[idxProveedor] ? cols[idxProveedor] : 'Cdmon';
    const rawCliente = idxCliente >= 0 && cols[idxCliente] ? cols[idxCliente] : '';
    const rawParent = idxParent >= 0 && cols[idxParent] ? cols[idxParent] : null;

    // Normalizar a los 4 tipos oficiales: Hosting, Dominio, Correo o Subhosting
    let normalizedService: ServiceType = 'Hosting';
    const sLower = rawServicio.toLowerCase();
    if (sLower.includes('sub')) {
      normalizedService = 'Subhosting';
    } else if (sLower.includes('corr') || sLower.includes('mail')) {
      normalizedService = 'Correo';
    } else if (sLower.includes('dom')) {
      normalizedService = 'Dominio';
    } else {
      normalizedService = 'Hosting';
    }

    // Convertir fecha a ISO YYYY-MM-DD
    let isoDate = new Date().toISOString().split('T')[0];
    if (rawFecha.includes('/')) {
      const parts = rawFecha.split('/');
      if (parts.length === 3) {
        isoDate = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
      }
    } else if (rawFecha.includes('-')) {
      isoDate = rawFecha;
    }

    const domainCore = rawName.split('.')[0] || rawName;
    const clientName = rawCliente || domainCore.replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

    parsedServices.push({
      id: `h_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 7)}`,
      name: rawName,
      service_type: normalizedService,
      renewal_cycle: rawCiclo,
      payment_method: rawPago,
      expiration_date: isoDate,
      auto_renew: rawAuto.toLowerCase().includes('activada') || rawAuto.toLowerCase() === 'true',
      provider: rawProveedor,
      parent_id: rawParent,
      client_name: clientName,
      status: 'active',
      notes: '',
      notification_stages: {
        '7': false,
        '15': false,
        '30': false,
        '60': false,
        '90': false,
      },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }

  return parsedServices;
}

/**
 * Genera una plantilla ejecutiva de correo para avisar al cliente
 */
export function generateClientNotificationEmail(service: HostingService, daysRemaining: number): {
  subject: string;
  body: string;
} {
  const client = service.client_name || 'Estimado/a cliente';
  const serviceName = service.name;
  const serviceType = service.service_type || 'Hosting & Dominio';
  const expDateFormatted = service.expiration_date.split('-').reverse().join('/');

  let subject = `Aviso de renovación de ${serviceType}: ${serviceName} - Brain Up Grup`;
  if (daysRemaining <= 7) {
    subject = `URGENTE: Próxima expiración en ${daysRemaining} días (${serviceName}) - Brain Up Grup`;
  }

  const body = `Hola ${client},

Nos ponemos en contacto desde Brain Up Grup para informarte sobre el estado de tu servicio de ${serviceType}:

- Dominio / Servicio: ${serviceName}
- Fecha de vencimiento: ${expDateFormatted} (${daysRemaining > 0 ? `quedan ${daysRemaining} días` : 'servicio vencido'})
- Ciclo de renovación: ${service.renewal_cycle || 'Anual'}
- Estado actual: Pendiente de confirmación para renovación

Para garantizar la continuidad de tu página web, cuentas de correo corporativas y posicionamiento, precisamos tu confirmación para proceder con la renovación correspondiente del periodo.

Quedamos a tu completa disposición para tramitarlo de inmediato.

Atentamente,
Equipo de Operaciones & Sistemas
Brain Up Grup
soporte@brainupgrup.com | www.brainupgrup.com`;

  return { subject, body };
}

