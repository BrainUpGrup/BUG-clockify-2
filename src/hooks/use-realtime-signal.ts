'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { RealtimeSignalKind, RealtimeSignalPayload } from '@/lib/realtime-broadcast';

export type RealtimeChannelKey = 'chat' | 'storage' | 'timer';
export type RealtimeConnectionStatus = 'idle' | 'connecting' | 'subscribed' | 'fallback';

interface RealtimeTopicsResponse {
  ok: boolean;
  realtimeAvailable: boolean;
  chatTopic: string;
  storageTopics: string[];
  timerTopic: string;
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

interface UseRealtimeSignalOptions {
  userId?: string | null;
  channelKey: RealtimeChannelKey;
  enabled?: boolean;
  onSignal: (payload: RealtimeSignalPayload) => void;
  onReconnect?: () => void;
}

/**
 * Suscripción WebSocket multiplexada (Supabase Realtime Broadcast sobre tópicos HMAC opacos)
 * con soporte multi-pestaña local y estado reactivo para evitar el polling repetitivo.
 */
export function useRealtimeSignal({
  userId,
  channelKey,
  enabled = true,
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
    const expectedKind: RealtimeSignalKind = channelKey;
    const unsubscribes: Array<() => void> = [];

    // Canal local BroadcastChannel para sincronización instantánea entre pestañas del mismo navegador
    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(LOCAL_BROADCAST_CHANNEL);
        bc.onmessage = (ev: MessageEvent<RealtimeSignalPayload>) => {
          if (ev.data?.kind === expectedKind) {
            onSignalRef.current(ev.data);
          }
        };
      } catch {
        bc = null;
      }
    }

    async function connect() {
      setStatus('connecting');
      const data = await fetchUserRealtimeTopics(userId!);
      if (cancelled) return;

      if (!data || !data.realtimeAvailable) {
        setStatus('fallback');
        return;
      }

      const targetTopics =
        channelKey === 'chat'
          ? [data.chatTopic]
          : channelKey === 'timer'
          ? [data.timerTopic]
          : data.storageTopics;

      if (!targetTopics || targetTopics.length === 0) {
        setStatus('fallback');
        return;
      }

      const topicStatuses = new Map<string, RealtimeConnectionStatus>();

      for (const topic of targetTopics) {
        topicStatuses.set(topic, 'connecting');
        const unsub = subscribeSharedTopic(topic, {
          onSignal: (payload) => {
            if (cancelled) return;
            if (payload.kind === expectedKind) {
              onSignalRef.current(payload);
            }
          },
          onStatus: (topicStatus, isReconnect) => {
            if (cancelled) return;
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

    connect();

    return () => {
      cancelled = true;
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
      unsubscribes.forEach((fn) => fn());
    };
  }, [userId, channelKey, enabled]);

  return status;
}
