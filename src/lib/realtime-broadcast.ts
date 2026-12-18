import crypto from 'crypto';
import { isExecutiveRole, isManagerRole } from '@/lib/api-auth';

export type RealtimeSignalKind = 'chat' | 'storage' | 'timer' | 'executive';

export interface RealtimeSignalPayload {
  kind: RealtimeSignalKind;
  scope?: string;
  action?: string;
  channelId?: string;
  companyId?: string;
  deviceId?: string;
  ts: number;
}

function getRealtimeTopicSecret(): string {
  if (process.env.SESSION_SECRET?.trim()) {
    return process.env.SESSION_SECRET.trim();
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
  }
  return 'brainup-realtime-hmac-fallback-key-2026';
}

function deriveOpaqueTopic(prefix: string, seed: string): string {
  const digest = crypto
    .createHmac('sha256', getRealtimeTopicSecret())
    .update(seed)
    .digest('hex')
    .slice(0, 28);
  return `${prefix}_${digest}`;
}

export function isRealtimeBroadcastConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  return Boolean(
    url &&
      serviceKey &&
      !url.includes('your-project') &&
      !url.includes('tu-proyecto')
  );
}

export function isSupabaseClientConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
  return Boolean(
    url &&
      anonKey &&
      !url.includes('your-project') &&
      !url.includes('tu-proyecto')
  );
}

export function getChatRealtimeTopic(): string {
  return deriveOpaqueTopic('rt_chat', 'brainup:chat:global:v1');
}

export function getManagerStorageRealtimeTopic(): string {
  return deriveOpaqueTopic('rt_stor_mgr', 'brainup:storage:managers:v1');
}

export function getTeamStorageRealtimeTopic(): string {
  return deriveOpaqueTopic('rt_stor_team', 'brainup:storage:team:v1');
}

export function getUserStorageRealtimeTopic(userId: string): string {
  return deriveOpaqueTopic('rt_stor_u', `brainup:storage:user:${userId}`);
}

export function getTimerRealtimeTopic(userId: string): string {
  return deriveOpaqueTopic('rt_timer', `brainup:timer:user:${userId}`);
}

export function getExecutiveRadarRealtimeTopic(): string {
  return deriveOpaqueTopic('rt_exec_radar', 'brainup:executive:radar:v1');
}

export function getRealtimeTopicsForUser(userId: string, role?: string | null) {
  const storageTopics = [
    getUserStorageRealtimeTopic(userId),
    getTeamStorageRealtimeTopic(),
  ];

  if (isManagerRole(role)) {
    storageTopics.push(getManagerStorageRealtimeTopic());
  }

  return {
    chatTopic: getChatRealtimeTopic(),
    storageTopics,
    timerTopic: getTimerRealtimeTopic(userId),
    executiveTopic: isExecutiveRole(role) ? getExecutiveRadarRealtimeTopic() : null,
  };
}

/**
 * Envía señales de sincronización WebSocket mediante el endpoint REST oficial de Supabase Realtime.
 * Nunca incluye texto de mensajes, nombres de archivo, emails ni datos sensibles en el payload.
 */
async function sendRealtimeBroadcast(topics: string[], payload: RealtimeSignalPayload): Promise<void> {
  if (!isRealtimeBroadcastConfigured() || topics.length === 0) return;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!.trim().replace(/\/+$/, '');
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();
  const uniqueTopics = Array.from(new Set(topics.filter(Boolean)));

  if (uniqueTopics.length === 0) return;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    try {
      await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: uniqueTopics.map((topic) => ({
            topic,
            event: 'sync',
            payload,
          })),
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    // Nunca bloquear operaciones de negocio por un fallo transitorio de señalización
  }
}

export async function emitChatRealtimeSignal(params: {
  scope: 'message' | 'action' | 'channel';
  channelId?: string;
}): Promise<void> {
  await sendRealtimeBroadcast([getChatRealtimeTopic()], {
    kind: 'chat',
    scope: params.scope,
    channelId: params.channelId,
    ts: Date.now(),
  });
}

export async function emitStorageRealtimeSignal(params: {
  scope: 'files_hub' | 'client_area' | 'notifications';
  recipientRole?: 'coordinator' | 'admin' | 'employee' | 'all';
  recipientUserId?: string;
  companyId?: string;
}): Promise<void> {
  const topics: string[] = [];

  if (params.recipientUserId) {
    topics.push(getUserStorageRealtimeTopic(params.recipientUserId));
  }

  if (params.recipientRole === 'coordinator' || params.recipientRole === 'admin') {
    topics.push(getManagerStorageRealtimeTopic());
  } else if (params.recipientRole === 'all') {
    topics.push(getTeamStorageRealtimeTopic(), getManagerStorageRealtimeTopic());
  } else if (!params.recipientUserId) {
    topics.push(getManagerStorageRealtimeTopic());
  }

  await sendRealtimeBroadcast(topics, {
    kind: 'storage',
    scope: params.scope,
    companyId: params.companyId,
    ts: Date.now(),
  });
}

export async function emitTimerRealtimeSignal(params: {
  userId: string;
  deviceId?: string;
  action: 'started' | 'updated' | 'stopped';
}): Promise<void> {
  if (!params.userId) return;
  await sendRealtimeBroadcast(
    [getTimerRealtimeTopic(params.userId), getExecutiveRadarRealtimeTopic()],
    {
      kind: 'timer',
      action: params.action,
      deviceId: params.deviceId,
      ts: Date.now(),
    }
  );
}
