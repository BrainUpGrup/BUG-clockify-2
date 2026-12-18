'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimeSignalKind, RealtimeSignalPayload } from '@/lib/realtime-broadcast';

export type RealtimeChannelKey = 'chat' | 'storage' | 'timer' | 'executive';
export type RealtimeConnectionStatus = 'idle' | 'connecting' | 'subscribed' | 'fallback';

interface RealtimeTopicsResponse {
  ok: boolean;
  realtimeAvailable: boolean;
  chatTopic: string;
  storageTopics: string[];
  timerTopic: string;
  executiveTopic?: string | null;
}

const LOCAL_BROADCAST_CHANNEL = 'bug_clockify_realtime_bc_v1';

let cachedTopicsUserId: string | null = null;
let cachedTopicsPromise: Promise<RealtimeTopicsResponse | null> | null = null;

async function fetchUserRealtimeTopics(userId: string): Promise<RealtimeTopicsResponse | null> {
  if (cachedTopicsUserId !== userId) {
    cachedTopicsUserId = userId;
    cachedTopicsPromise = null;
  }

  if (!cachedTopicsPromise) {
    cachedTopicsPromise = fetch('/api/realtime/topics', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        const json = (await res.json()) as RealtimeTopicsResponse;
        return json?.ok ? json : null;
      })
      .catch(() => null);
  }

  return cachedTopicsPromise;
}

/** Limpia la caché de tópicos al cerrar sesión o cambiar de usuario. */
export function resetRealtimeTopicsCache() {
  cachedTopicsUserId = null;
  cachedTopicsPromise = null;
}

/** Emite una señal instantánea entre pestañas del mismo navegador (modo local/offline). */
export function postLocalRealtimeSignal(payload: RealtimeSignalPayload) {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const bc = new BroadcastChannel(LOCAL_BROADCAST_CHANNEL);
    bc.postMessage(payload);
    bc.close();
  } catch {
    // Ignorar si BroadcastChannel no está disponible
  }
}

interface SharedTopicEntry {
  channel: ReturnType<ReturnType<typeof createClient>['channel']>;
  status: RealtimeConnectionStatus;
  wasSubscribed: boolean;
  listeners: Set<{
    onSignal: (payload: RealtimeSignalPayload) => void;
    onStatus: (status: RealtimeConnectionStatus, isReconnect: boolean) => void;
  }>;
}

const sharedTopicRegistry = new Map<string, SharedTopicEntry>();

function subscribeSharedTopic(
  topic: string,
  listener: {
    onSignal: (payload: RealtimeSignalPayload) => void;
    onStatus: (status: RealtimeConnectionStatus, isReconnect: boolean) => void;
  }
): () => void {
  const supabase = createClient();
  let entry = sharedTopicRegistry.get(topic);

  if (!entry) {
    const channel = supabase
      .channel(topic, {
        config: { broadcast: { self: false } },
      })
      .on<RealtimeSignalPayload>('broadcast', { event: 'sync' }, (msg) => {
        const signalPayload = msg?.payload;
        if (!signalPayload) return;
        const current = sharedTopicRegistry.get(topic);
        if (!current) return;
        current.listeners.forEach((l) => {
          try {
            l.onSignal(signalPayload);
          } catch {
            // Aislar errores de un consumidor concreto
          }
        });
      });

    entry = {
      channel,
      status: 'connecting',
      wasSubscribed: false,
      listeners: new Set(),
    };
    sharedTopicRegistry.set(topic, entry);

    channel.subscribe((subStatus) => {
      const current = sharedTopicRegistry.get(topic);
      if (!current) return;

      if (subStatus === 'SUBSCRIBED') {
        const isReconnect = current.wasSubscribed;
        current.status = 'subscribed';
        current.wasSubscribed = true;
        current.listeners.forEach((l) => l.onStatus('subscribed', isReconnect));
      } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
        current.status = 'fallback';
        current.listeners.forEach((l) => l.onStatus('fallback', false));
      }
    });
  }

  entry.listeners.add(listener);
  listener.onStatus(entry.status, false);

  return () => {
    const current = sharedTopicRegistry.get(topic);
    if (!current) return;
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      sharedTopicRegistry.delete(topic);
      supabase.removeChannel(current.channel);
    }
  };
}

export const DEFAULT_REALTIME_IDLE_DISCONNECT_MS = 60 * 1000;

interface UseRealtimeSignalOptions {
  userId?: string | null;
  channelKey: RealtimeChannelKey;
  enabled?: boolean;
  idleDisconnectMs?: number;
  onSignal: (payload: RealtimeSignalPayload) => void;
  onReconnect?: () => void;
}

/**
 * Suscripción WebSocket multiplexada (Supabase Realtime Broadcast sobre tópicos HMAC opacos)
 * con soporte multi-pestaña local y desconexión automática tras inactividad en pestañas ocultas
 * para proteger la cuota gratuita de conexiones simultáneas de Supabase Realtime.
 */
export function useRealtimeSignal({
  userId,
  channelKey,
  enabled = true,
  idleDisconnectMs = DEFAULT_REALTIME_IDLE_DISCONNECT_MS,
  onSignal,
  onReconnect,
}: UseRealtimeSignalOptions): RealtimeConnectionStatus {
  const [status, setStatus] = useState<RealtimeConnectionStatus>('idle');
  const onSignalRef = useRef(onSignal);
  const onReconnectRef = useRef(onReconnect);
  onSignalRef.current = onSignal;
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!enabled || !userId) {
      setStatus('idle');
      return;
    }

    let cancelled = false;
    let connectGen = 0;
    let wasIdleDisconnected = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const expectedKind: RealtimeSignalKind = channelKey;
    const unsubscribes: Array<() => void> = [];

    // Canal local BroadcastChannel para sincronización instantánea entre pestañas del mismo navegador (sin consumo en servidor)
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(LOCAL_BROADCAST_CHANNEL);
        bc.onmessage = (ev: MessageEvent<RealtimeSignalPayload>) => {
          if (
            ev.data?.kind === expectedKind ||
            (channelKey === 'executive' && ev.data?.kind === 'timer')
          ) {
            onSignalRef.current(ev.data);
          }
        };
      } catch {
        bc = null;
      }
    }

    const clearIdleTimer = () => {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const disconnectRemoteChannels = (markIdle = false) => {
      connectGen += 1;
      if (unsubscribes.length > 0) {
        unsubscribes.splice(0).forEach((fn) => fn());
      }
      if (markIdle && !cancelled) {
        wasIdleDisconnected = true;
        setStatus('idle');
      }
    };

    async function connect(triggerReconnectCallback = false) {
      const myGen = ++connectGen;
      if (unsubscribes.length > 0) {
        unsubscribes.splice(0).forEach((fn) => fn());
      }

      setStatus('connecting');
      const data = await fetchUserRealtimeTopics(userId!);
      if (cancelled || myGen !== connectGen) return;

      if (!data || !data.realtimeAvailable) {
        setStatus('fallback');
        return;
      }

      const targetTopics =
        channelKey === 'chat'
          ? [data.chatTopic]
          : channelKey === 'timer'
          ? [data.timerTopic]
          : channelKey === 'executive'
          ? data.executiveTopic
            ? [data.executiveTopic]
            : []
          : data.storageTopics;

      if (!targetTopics || targetTopics.length === 0) {
        setStatus('fallback');
        return;
      }

      if (triggerReconnectCallback) {
        onReconnectRef.current?.();
      }

      const topicStatuses = new Map<string, RealtimeConnectionStatus>();

      for (const topic of targetTopics) {
        topicStatuses.set(topic, 'connecting');
        const unsub = subscribeSharedTopic(topic, {
          onSignal: (payload) => {
            if (cancelled || myGen !== connectGen) return;
            if (
              payload.kind === expectedKind ||
              (channelKey === 'executive' && payload.kind === 'timer')
            ) {
              onSignalRef.current(payload);
            }
          },
          onStatus: (topicStatus, isReconnect) => {
            if (cancelled || myGen !== connectGen) return;
            topicStatuses.set(topic, topicStatus);
            const values = Array.from(topicStatuses.values());
            if (values.some((v) => v === 'subscribed')) {
              setStatus('subscribed');
              if (isReconnect) {
                onReconnectRef.current?.();
              }
            } else if (values.every((v) => v === 'fallback')) {
              setStatus('fallback');
            } else {
              setStatus('connecting');
            }
          },
        });
        unsubscribes.push(unsub);
      }
    }

    const scheduleIdleDisconnect = () => {
      if (idleDisconnectMs <= 0) return;
      clearIdleTimer();
      idleTimer = setTimeout(() => {
        idleTimer = null;
        if (!cancelled && typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          disconnectRemoteChannels(true);
        }
      }, idleDisconnectMs);
    };

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined' || cancelled) return;
      if (document.visibilityState === 'hidden') {
        scheduleIdleDisconnect();
      } else {
        clearIdleTimer();
        if (wasIdleDisconnected) {
          wasIdleDisconnected = false;
          connect(true);
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
      if (document.visibilityState === 'hidden' && idleDisconnectMs > 0) {
        wasIdleDisconnected = true;
        setStatus('idle');
      } else {
        connect(false);
      }
    } else {
      connect(false);
    }

    return () => {
      cancelled = true;
      clearIdleTimer();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
      disconnectRemoteChannels(false);
    };
  }, [userId, channelKey, enabled, idleDisconnectMs]);

  return status;
}
