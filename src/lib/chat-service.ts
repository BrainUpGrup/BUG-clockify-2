import { Channel, ChatMessage } from '@/types/chat';
import { SEED_CHANNELS, SEED_MESSAGES } from './chat-mock-data';
import { postLocalRealtimeSignal } from '@/hooks/use-realtime-signal';
import {
  classifyHttpFailure,
  createReliableSyncQueue,
} from '@/lib/services/offline-sync-queue';

const STORAGE_KEY_CHANNELS = 'bug_chat_channels_v1';
const STORAGE_KEY_MESSAGES = 'bug_chat_messages_v2';
const CHAT_SYNC_QUEUE_KEY = 'bug_chat_sync_queue_v1';
export const CHAT_SYNC_STATUS_EVENT = 'bug_chat_sync_status_changed';
export const CHAT_QUEUE_FLUSHED_EVENT = 'bug_chat_queue_flushed';

export type ChatQueuedOp =
  | {
      kind: 'send_message';
      localId: string;
      channel_id: string;
      content: string;
      is_action_item: boolean;
      assigned_to: string | null;
      priority: 'normal' | 'urgent';
    }
  | {
      kind: 'patch_message';
      messageId: string;
      action: 'toggle_complete' | 'toggle_pin' | 'convert_to_task';
      is_completed?: boolean;
      is_pinned?: boolean;
      assigned_to?: string | null;
      priority?: 'normal' | 'urgent';
    }
  | {
      kind: 'create_channel';
      localId: string;
      name: string;
      type: 'client' | 'group' | 'dm';
      company_id: string | null;
    };

function readStoredChannelsRaw(): Channel[] {
  if (typeof window === 'undefined') return SEED_CHANNELS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CHANNELS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return SEED_CHANNELS;
}

function writeStoredChannelsRaw(channels: Channel[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_CHANNELS, JSON.stringify(channels));
  } catch (e) {
    console.warn('Error saving chat channels:', e);
  }
}

function readStoredMessagesRaw(): ChatMessage[] {
  if (typeof window === 'undefined') return SEED_MESSAGES;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MESSAGES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return SEED_MESSAGES;
}

function writeStoredMessagesRaw(messages: ChatMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_MESSAGES, JSON.stringify(messages));
  } catch (e) {
    console.warn('Error saving chat messages:', e);
  }
}

const chatSyncQueue = createReliableSyncQueue<ChatQueuedOp>({
  storageKey: CHAT_SYNC_QUEUE_KEY,
  statusEventName: CHAT_SYNC_STATUS_EVENT,
  flushedEventName: CHAT_QUEUE_FLUSHED_EVENT,
  offlineWarningMessage:
    'Sin conexión o error temporal en Brain Chat: los cambios se guardaron en cola y se reintentarán automáticamente.',
  syncedRecoveryMessage: 'Mensajes y cambios pendientes de Brain Chat sincronizados con la nube.',
  processItem: async ({ payload }) => {
    if (payload.kind === 'create_channel') {
      const res = await fetch('/api/data/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'channel',
          name: payload.name,
          type: payload.type,
          company_id: payload.company_id,
        }),
      });

      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'crear el canal en Brain Chat');
        return fail.terminal
          ? { status: 'fatal', error: fail.errorMessage }
          : { status: 'retry', error: fail.errorMessage };
      }

      const json = await res.json().catch(() => ({}));
      const realChannelId: string | undefined = json?.channel?.id;
      if (realChannelId && realChannelId !== payload.localId) {
        const channels = readStoredChannelsRaw().map((c) =>
          c.id === payload.localId ? { ...c, id: realChannelId } : c
        );
        writeStoredChannelsRaw(channels);

        const msgs = readStoredMessagesRaw().map((m) =>
          m.channel_id === payload.localId ? { ...m, channel_id: realChannelId } : m
        );
        writeStoredMessagesRaw(msgs);

        return {
          status: 'ok',
          transformRemaining: (tail) =>
            tail.map((next) =>
              next.payload.kind === 'send_message' && next.payload.channel_id === payload.localId
                ? {
                    ...next,
                    payload: { ...next.payload, channel_id: realChannelId },
                  }
                : next
            ),
        };
      }

      return { status: 'ok' };
    }

    if (payload.kind === 'send_message') {
      const res = await fetch('/api/data/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'message',
          id: payload.localId,
          channel_id: payload.channel_id,
          content: payload.content,
          is_action_item: payload.is_action_item,
          assigned_to: payload.assigned_to,
          priority: payload.priority,
        }),
      });

      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'enviar el mensaje en Brain Chat');
        return fail.terminal
          ? { status: 'fatal', error: fail.errorMessage }
          : { status: 'retry', error: fail.errorMessage };
      }

      return { status: 'ok' };
    }

    const res = await fetch('/api/data/chat', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: payload.messageId,
        action: payload.action,
        is_completed: payload.is_completed,
        is_pinned: payload.is_pinned,
        assigned_to: payload.assigned_to,
        priority: payload.priority,
      }),
    });

    if (!res.ok) {
      const fail = await classifyHttpFailure(res, 'actualizar el mensaje en Brain Chat');
      return fail.terminal
        ? { status: 'fatal', error: fail.errorMessage }
        : { status: 'retry', error: fail.errorMessage };
    }

    return { status: 'ok' };
  },
});

export function getPendingChatSyncCount(): number {
  return chatSyncQueue.getPendingCount();
}

export async function syncPendingChatOperations(): Promise<{ synced: number; remaining: number }> {
  return chatSyncQueue.flush();
}

export function initChatSyncListeners(onStatusChange?: (count: number) => void): () => void {
  return chatSyncQueue.initListeners(onStatusChange);
}

export class ChatService {
  private static getStoredChannels(): Channel[] {
    if (typeof window === 'undefined') return SEED_CHANNELS;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CHANNELS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      localStorage.setItem(STORAGE_KEY_CHANNELS, JSON.stringify(SEED_CHANNELS));
      return SEED_CHANNELS;
    } catch {
      return SEED_CHANNELS;
    }
  }

  private static saveStoredChannels(channels: Channel[]): void {
    writeStoredChannelsRaw(channels);
  }

  private static getStoredMessages(): ChatMessage[] {
    if (typeof window === 'undefined') return SEED_MESSAGES;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_MESSAGES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      localStorage.setItem(STORAGE_KEY_MESSAGES, JSON.stringify(SEED_MESSAGES));
      return SEED_MESSAGES;
    } catch {
      return SEED_MESSAGES;
    }
  }

  private static saveStoredMessages(messages: ChatMessage[]): void {
    writeStoredMessagesRaw(messages);
  }

  /**
   * Carga la lista completa de canales vía `/api/data/chat` preservando canales locales pendientes de subir.
   */
  public static async getChannels(): Promise<Channel[]> {
    const pendingOps = chatSyncQueue.getQueue();
    const pendingChannels = pendingOps
      .filter((op) => op.payload.kind === 'create_channel')
      .map((op) => op.payload as Extract<ChatQueuedOp, { kind: 'create_channel' }>);

    try {
      const res = await fetch('/api/data/chat?resource=channels', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
          const remote = json.data as Channel[];
          if (pendingChannels.length === 0) {
            return remote;
          }
          const localStored = this.getStoredChannels();
          const localOnly = localStored.filter((c) =>
            pendingChannels.some((p) => p.localId === c.id)
          );
          return [...remote, ...localOnly.filter((l) => !remote.some((r) => r.id === l.id))];
        }
      }
    } catch {
      // Fallback a localStorage
    }
    return this.getStoredChannels();
  }

  /**
   * Carga mensajes de un canal específico vía `/api/data/chat`, mezclando los pendientes en cola local.
   */
  public static async getMessages(channelId: string): Promise<ChatMessage[]> {
    const pendingMessageIds = new Set(
      chatSyncQueue
        .getQueue()
        .filter((op) => op.payload.kind === 'send_message' && op.payload.channel_id === channelId)
        .map((op) => (op.payload as Extract<ChatQueuedOp, { kind: 'send_message' }>).localId)
    );

    try {
      const res = await fetch(
        `/api/data/chat?resource=messages&channelId=${encodeURIComponent(channelId)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
          const remote = json.data as ChatMessage[];
          if (pendingMessageIds.size === 0) return remote;
          const localUnsynced = this.getStoredMessages().filter(
            (m) => m.channel_id === channelId && pendingMessageIds.has(m.id)
          );
          return [...remote, ...localUnsynced.filter((u) => !remote.some((r) => r.id === u.id))];
        }
      }
    } catch {
      // Fallback
    }

    const all = this.getStoredMessages();
    return all.filter((m) => m.channel_id === channelId);
  }

  /**
   * Obtiene todos los mensajes accionables (tareas/revisiones) pendientes vía `/api/data/chat`.
   */
  public static async getActionItems(userId?: string): Promise<ChatMessage[]> {
    try {
      const res = await fetch('/api/data/chat?resource=actions', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
          return json.data as ChatMessage[];
        }
      }
    } catch {
      // Fallback local
    }

    const all = this.getStoredMessages();
    return all.filter((m) => {
      if (!m.is_action_item) return false;
      if (userId && m.assigned_to !== 'current_user' && m.assigned_to !== userId) return false;
      return true;
    });
  }

  /**
   * Carga todos los mensajes fijados (pinned) en una única petición vía `/api/data/chat`.
   */
  public static async getPinnedMessages(): Promise<ChatMessage[]> {
    try {
      const res = await fetch('/api/data/chat?resource=pinned', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
          return json.data as ChatMessage[];
        }
      }
    } catch {
      // Fallback local
    }

    const all = this.getStoredMessages();
    return all.filter((m) => m.is_pinned);
  }

  /**
   * Envía un nuevo mensaje al canal vía `POST /api/data/chat` con cola fiable de reintento ante fallos.
   */
  public static async sendMessage(
    channelId: string,
    content: string,
    senderId: string,
    senderName: string,
    isActionItem: boolean = false,
    assignedTo?: string | null,
    assignedName?: string,
    priority: 'normal' | 'urgent' = 'normal',
    channelName?: string,
    companyName?: string,
    attachments?: import('@/types/chat').ChatAttachment[]
  ): Promise<ChatMessage> {
    const newMsg: ChatMessage = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
              const r = (Math.random() * 16) | 0;
              return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
            }),
      channel_id: channelId,
      sender_id: senderId,
      sender_name: senderName,
      content,
      attachments: attachments && attachments.length > 0 ? attachments : undefined,
      is_action_item: isActionItem,
      assigned_to: assignedTo,
      assigned_name: assignedName,
      priority,
      is_completed: false,
      is_pinned: false,
      created_at: new Date().toISOString(),
      channel_name: channelName,
      company_name: companyName,
    };

    const all = this.getStoredMessages();
    this.saveStoredMessages([...all, newMsg]);

    const channels = this.getStoredChannels();
    this.saveStoredChannels(
      channels.map((c) =>
        c.id === channelId ? { ...c, last_message_at: newMsg.created_at } : c
      )
    );

    const opPayload: ChatQueuedOp = {
      kind: 'send_message',
      localId: newMsg.id,
      channel_id: newMsg.channel_id,
      content: newMsg.content,
      is_action_item: newMsg.is_action_item,
      assigned_to: assignedTo || null,
      priority: newMsg.priority,
    };

    try {
      const res = await fetch('/api/data/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'message',
          id: newMsg.id,
          channel_id: newMsg.channel_id,
          content: newMsg.content,
          is_action_item: newMsg.is_action_item,
          assigned_to: assignedTo || null,
          priority: newMsg.priority,
        }),
      });
      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'enviar el mensaje en Brain Chat');
        if (fail.terminal) {
          chatSyncQueue.notifyFatal(fail.errorMessage);
        } else {
          chatSyncQueue.enqueue(opPayload);
        }
      }
    } catch {
      chatSyncQueue.enqueue(opPayload);
    }

    postLocalRealtimeSignal({ kind: 'chat', scope: 'message', channelId, ts: Date.now() });
    return newMsg;
  }

  /**
   * Conmuta el estado de completado / revisado de una tarea con cola de reintento.
   */
  public static async toggleActionItemCompleted(
    messageId: string,
    isCompleted: boolean
  ): Promise<void> {
    const all = this.getStoredMessages();
    this.saveStoredMessages(
      all.map((m) => (m.id === messageId ? { ...m, is_completed: isCompleted } : m))
    );

    const opPayload: ChatQueuedOp = {
      kind: 'patch_message',
      messageId,
      action: 'toggle_complete',
      is_completed: isCompleted,
    };

    try {
      const res = await fetch('/api/data/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: messageId,
          action: 'toggle_complete',
          is_completed: isCompleted,
        }),
      });
      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'actualizar el estado de la tarea');
        if (fail.terminal) {
          chatSyncQueue.notifyFatal(fail.errorMessage);
        } else {
          chatSyncQueue.enqueue(opPayload, {
            coalesceKey: `toggle_complete:${messageId}`,
          });
        }
      }
    } catch {
      chatSyncQueue.enqueue(opPayload, {
        coalesceKey: `toggle_complete:${messageId}`,
      });
    }

    postLocalRealtimeSignal({ kind: 'chat', scope: 'action', ts: Date.now() });
  }

  /**
   * Conmuta la fijación de un mensaje como importante (pin) con cola de reintento.
   */
  public static async toggleMessagePinned(
    messageId: string,
    isPinned: boolean
  ): Promise<void> {
    const all = this.getStoredMessages();
    this.saveStoredMessages(
      all.map((m) => (m.id === messageId ? { ...m, is_pinned: isPinned } : m))
    );

    const opPayload: ChatQueuedOp = {
      kind: 'patch_message',
      messageId,
      action: 'toggle_pin',
      is_pinned: isPinned,
    };

    try {
      const res = await fetch('/api/data/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: messageId,
          action: 'toggle_pin',
          is_pinned: isPinned,
        }),
      });
      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'fijar el mensaje');
        if (fail.terminal) {
          chatSyncQueue.notifyFatal(fail.errorMessage);
        } else {
          chatSyncQueue.enqueue(opPayload, {
            coalesceKey: `toggle_pin:${messageId}`,
          });
        }
      }
    } catch {
      chatSyncQueue.enqueue(opPayload, {
        coalesceKey: `toggle_pin:${messageId}`,
      });
    }

    postLocalRealtimeSignal({ kind: 'chat', scope: 'action', ts: Date.now() });
  }

  /**
   * Convierte un mensaje ordinario en tarea accionable con cola de reintento.
   */
  public static async convertToTask(
    messageId: string,
    assignedTo: string,
    assignedName: string,
    priority: 'normal' | 'urgent' = 'normal'
  ): Promise<void> {
    const all = this.getStoredMessages();
    this.saveStoredMessages(
      all.map((m) =>
        m.id === messageId
          ? {
              ...m,
              is_action_item: true,
              assigned_to: assignedTo,
              assigned_name: assignedName,
              priority,
              is_completed: false,
            }
          : m
      )
    );

    const opPayload: ChatQueuedOp = {
      kind: 'patch_message',
      messageId,
      action: 'convert_to_task',
      assigned_to: assignedTo,
      priority,
    };

    try {
      const res = await fetch('/api/data/chat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: messageId,
          action: 'convert_to_task',
          assigned_to: assignedTo,
          priority,
        }),
      });
      if (!res.ok) {
        const fail = await classifyHttpFailure(res, 'convertir el mensaje en tarea');
        if (fail.terminal) {
          chatSyncQueue.notifyFatal(fail.errorMessage);
        } else {
          chatSyncQueue.enqueue(opPayload, {
            coalesceKey: `convert_to_task:${messageId}`,
          });
        }
      }
    } catch {
      chatSyncQueue.enqueue(opPayload, {
        coalesceKey: `convert_to_task:${messageId}`,
      });
    }

    postLocalRealtimeSignal({ kind: 'chat', scope: 'action', ts: Date.now() });
  }

  /**
   * Marca el canal como leído limpiando su contador local.
   */
  public static markChannelRead(channelId: string): void {
    const channels = this.getStoredChannels();
    const updated = channels.map((c) =>
      c.id === channelId ? { ...c, unread_count: 0 } : c
    );
    this.saveStoredChannels(updated);
  }

  /**
   * Crea un nuevo canal vía `POST /api/data/chat` con cola de reintento ante fallos.
   */
  public static async createChannel(
    name: string,
    type: 'client' | 'group' | 'dm',
    companyId?: string | null,
    description?: string,
    createdById?: string
  ): Promise<Channel> {
    const newChan: Channel = {
      id: 'chan-' + Date.now(),
      name: name.toLowerCase().replace(/\s+/g, '-'),
      type,
      company_id: companyId || null,
      description,
      created_by: createdById,
      created_at: new Date().toISOString(),
      unread_count: 0,
      last_message_at: new Date().toISOString(),
    };

    const opPayload: ChatQueuedOp = {
      kind: 'create_channel',
      localId: newChan.id,
      name: newChan.name,
      type: newChan.type,
      company_id: companyId || null,
    };

    try {
      const res = await fetch('/api/data/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resource: 'channel',
          name: newChan.name,
          type: newChan.type,
          company_id: companyId || null,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.channel?.id) {
          newChan.id = json.channel.id;
        }
      } else {
        const fail = await classifyHttpFailure(res, 'crear el canal en Brain Chat');
        if (fail.terminal) {
          chatSyncQueue.notifyFatal(fail.errorMessage);
        } else {
          chatSyncQueue.enqueue(opPayload, { coalesceKey: `channel:${newChan.id}` });
        }
      }
    } catch {
      chatSyncQueue.enqueue(opPayload, { coalesceKey: `channel:${newChan.id}` });
    }

    const channels = this.getStoredChannels();
    this.saveStoredChannels([...channels, newChan]);
    postLocalRealtimeSignal({ kind: 'chat', scope: 'channel', channelId: newChan.id, ts: Date.now() });

    return newChan;
  }
}
