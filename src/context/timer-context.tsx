'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { Company, EntryComputeType } from '@/types/database';
import { saveStoppedTimerEntry, SaveTimerResult } from '@/lib/services/timer-persistence';
import { safeGetLocalStorage, formatSecondsToTimer } from '@/lib/utils';
import { useAuth } from '@/context/auth-context';
import { useRealtimeSignal, postLocalRealtimeSignal } from '@/hooks/use-realtime-signal';
import { notify } from '@/lib/feedback';

// Favicon dinámico en formato SVG vectorial activo (estilo Clockify) con indicador de grabación esmeralda pulsante
const ACTIVE_TIMER_FAVICON_DATA_URI = (() => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#191654" />
        <stop offset="100%" stop-color="#8E0E75" />
      </linearGradient>
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="0" stdDeviation="2" flood-color="#3BB54A" flood-opacity="0.8" />
      </filter>
    </defs>
    <circle cx="32" cy="32" r="30" fill="url(#bg)" stroke="#D8CFF0" stroke-width="2.5" />
    <rect x="28" y="10" width="8" height="4" rx="1.5" fill="#FFFFFF" />
    <line x1="32" y1="14" x2="32" y2="18" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" />
    <circle cx="32" cy="36" r="17" fill="none" stroke="#FFFFFF" stroke-width="3" />
    <circle cx="32" cy="36" r="2.5" fill="#3BB54A" />
    <line x1="32" y1="36" x2="32" y2="25" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" />
    <line x1="32" y1="36" x2="42" y2="30" stroke="#3BB54A" stroke-width="2.5" stroke-linecap="round" />
    <g filter="url(#glow)">
      <circle cx="49" cy="15" r="9" fill="#3BB54A" stroke="#FFFFFF" stroke-width="2">
        <animate attributeName="opacity" values="1;0.45;1" dur="1.2s" repeatCount="indefinite" />
      </circle>
      <circle cx="49" cy="15" r="3.5" fill="#FFFFFF" />
    </g>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg.trim())}`;
})();

function formatActiveTabTitle(seconds: number, companyName?: string, desc?: string): string {
  const time = formatSecondsToTimer(seconds);
  const cleanDesc = desc?.trim();
  const cleanCompany = companyName?.trim();

  if (cleanDesc && cleanCompany) {
    return `(${time}) ${cleanDesc} • ${cleanCompany} - Brain Up Clockify`;
  }
  if (cleanCompany) {
    return `(${time}) ${cleanCompany} - Brain Up Clockify`;
  }
  if (cleanDesc) {
    return `(${time}) ${cleanDesc} - Brain Up Clockify`;
  }
  return `(${time}) En curso - Brain Up Clockify`;
}

export interface TimerContextType {
  activeCompany: Company | null;
  activeCompanyId: string;
  setActiveCompanyId: (id: string) => void;
  setActiveCompany: (company: Company | null) => void;
  isTimerRunning: boolean;
  startTimeIso: string | null;
  activeDescription: string;
  setActiveDescription: (desc: string) => void;
  startTimer: (companyId?: string) => void;
  startTimerWithEntry: (companyId: string, description: string) => void;
  stopTimer: () => { durationSeconds: number; startTimeIso: string | null; endTimeIso: string };
  stopAndSaveTimer: (options?: {
    companyId?: string;
    description?: string;
    computeType?: EntryComputeType;
  }) => Promise<SaveTimerResult>;
  resetTimer: () => void;
  getElapsedSeconds: () => number;
}

interface RemoteActiveTimerRow {
  user_id: string;
  company_id: string | null;
  company_name: string | null;
  company_logo_url: string | null;
  company_client_type: 'cuota' | 'puntual' | null;
  description: string | null;
  started_at: string;
  compute_type: 'cuota' | 'puntual' | null;
  device_id: string | null;
  company?: Company | null;
}

const TimerStateContext = createContext<TimerContextType | undefined>(undefined);
const TimerSecondsContext = createContext<number>(0);

const TIMER_STORAGE_KEY_RUNNING = 'bug_clockify_timer_running';
const TIMER_STORAGE_KEY_START_TS = 'bug_clockify_timer_start_ts';
const TIMER_STORAGE_KEY_START_ISO = 'bug_clockify_timer_start_iso';
const TIMER_STORAGE_KEY_COMPANY = 'bug_clockify_active_company_id';
const TIMER_STORAGE_KEY_COMPANY_OBJ = 'bug_clockify_active_company_obj';
const TIMER_STORAGE_KEY_DESC = 'bug_clockify_active_timer_desc';
const TIMER_STORAGE_KEY_CLOUD_SYNCED = 'bug_clockify_timer_cloud_synced';
const DEVICE_ID_STORAGE_KEY = 'bug_clockify_device_id_v1';

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let existing = sessionStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(DEVICE_ID_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return `dev_${Date.now()}`;
  }
}

export function TimerProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isSupabaseConnected } = useAuth();

  const [activeCompany, setActiveCompanyState] = useState<Company | null>(null);
  const [activeCompanyId, setActiveCompanyIdState] = useState<string>('');
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [startTimeIso, setStartTimeIso] = useState<string | null>(null);
  const [activeDescription, setActiveDescriptionState] = useState<string>('');

  const startTimestampRef = useRef<number | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const defaultTitleRef = useRef<string>('');
  const defaultFaviconRef = useRef<string>('');
  const deviceIdRef = useRef<string>('');
  const syncedToCloudRef = useRef<boolean>(false);
  const pendingCloudSyncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastLocalStartTsRef = useRef<number>(0);

  // Refs estables para evitar cierres obsoletos en handlers asíncronos
  const isTimerRunningRef = useRef(isTimerRunning);
  const activeCompanyRef = useRef(activeCompany);
  const activeCompanyIdRef = useRef(activeCompanyId);
  const activeDescriptionRef = useRef(activeDescription);
  const startTimeIsoRef = useRef(startTimeIso);

  isTimerRunningRef.current = isTimerRunning;
  activeCompanyRef.current = activeCompany;
  activeCompanyIdRef.current = activeCompanyId;
  activeDescriptionRef.current = activeDescription;
  startTimeIsoRef.current = startTimeIso;

  const isInternalSyncRoute = useMemo(() => {
    if (!pathname) return false;
    return (
      !pathname.startsWith('/clientes') &&
      !pathname.startsWith('/portal') &&
      pathname !== '/login' &&
      pathname !== '/register'
    );
  }, [pathname]);

  const canCloudSync = Boolean(user?.id && isSupabaseConnected && isInternalSyncRoute);

  if (typeof window !== 'undefined' && !deviceIdRef.current) {
    deviceIdRef.current = getOrCreateDeviceId();
  }

  const clearCloudDebounce = useCallback(() => {
    if (pendingCloudSyncTimeoutRef.current) {
      clearTimeout(pendingCloudSyncTimeoutRef.current);
      pendingCloudSyncTimeoutRef.current = null;
    }
  }, []);

  const clearLocalRunningStorage = useCallback(() => {
    try {
      localStorage.removeItem(TIMER_STORAGE_KEY_RUNNING);
      localStorage.removeItem(TIMER_STORAGE_KEY_START_TS);
      localStorage.removeItem(TIMER_STORAGE_KEY_START_ISO);
      localStorage.removeItem(TIMER_STORAGE_KEY_DESC);
      localStorage.removeItem(TIMER_STORAGE_KEY_CLOUD_SYNCED);
    } catch (e) {
      console.warn('Error clearing timer storage:', e);
    }
  }, []);

  const applyRemoteTimerCleared = useCallback(
    (showRemoteNotice = false) => {
      clearCloudDebounce();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      startTimestampRef.current = null;
      syncedToCloudRef.current = false;
      setIsTimerRunning(false);
      setTimerSeconds(0);
      setStartTimeIso(null);
      setActiveDescriptionState('');
      clearLocalRunningStorage();

      if (showRemoteNotice) {
        notify('Cronómetro detenido desde otro dispositivo.', { type: 'info' });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bug_clockify_entry_synced'));
        }
      }
    },
    [clearCloudDebounce, clearLocalRunningStorage]
  );

  const pushActiveTimerToCloud = useCallback(
    async (params: {
      companyId: string;
      company?: Company | null;
      description: string;
      startedAtIso: string;
      action: 'started' | 'updated';
    }): Promise<boolean> => {
      if (!canCloudSync) return false;

      let resolvedComp = params.company || activeCompanyRef.current;
      if (!resolvedComp && params.companyId) {
        const cachedComps = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
        resolvedComp = cachedComps.find((c) => c.id === params.companyId) || null;
      }

      try {
        const res = await fetch('/api/data/active-timer', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            company_id: params.companyId || null,
            company_name: resolvedComp?.name || null,
            company_logo_url: resolvedComp?.logo_url || null,
            company_client_type: resolvedComp?.client_type || null,
            description: params.description || '',
            started_at: params.startedAtIso,
            compute_type: resolvedComp?.client_type === 'puntual' ? 'puntual' : 'cuota',
            device_id: deviceIdRef.current,
            action: params.action,
          }),
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success && json?.tableReady) {
          syncedToCloudRef.current = true;
          try {
            localStorage.setItem(TIMER_STORAGE_KEY_CLOUD_SYNCED, 'true');
          } catch {}
          return true;
        }
      } catch {
        // Mantener resiliencia offline
      }
      return false;
    },
    [canCloudSync]
  );

  const deleteActiveTimerFromCloud = useCallback(async (): Promise<{
    tableReady: boolean;
    deleted: boolean;
  }> => {
    if (!canCloudSync) {
      return { tableReady: false, deleted: false };
    }
    try {
      const res = await fetch(
        `/api/data/active-timer?deviceId=${encodeURIComponent(deviceIdRef.current)}`,
        { method: 'DELETE' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        return {
          tableReady: Boolean(json.tableReady),
          deleted: Boolean(json.deleted),
        };
      }
    } catch {
      // Ignorar si no hay red
    }
    return { tableReady: false, deleted: false };
  }, [canCloudSync]);

  const applyRemoteActiveTimer = useCallback((remote: RemoteActiveTimerRow) => {
    const remoteStartTs = Date.parse(remote.started_at);
    if (!Number.isFinite(remoteStartTs) || remoteStartTs <= 0) return;

    const cachedComps = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
    const matchedComp =
      remote.company ||
      (remote.company_id ? cachedComps.find((c) => c.id === remote.company_id) : undefined) ||
      (remote.company_id && remote.company_name
        ? ({
            id: remote.company_id,
            name: remote.company_name,
            logo_url: remote.company_logo_url || undefined,
            client_type: remote.company_client_type === 'puntual' ? 'puntual' : 'cuota',
            monthly_hours_quota: 0,
            is_active: true,
            created_at: remote.started_at,
          } as Company)
        : null);

    if (matchedComp) {
      setActiveCompanyState(matchedComp);
      setActiveCompanyIdState(matchedComp.id);
      try {
        localStorage.setItem(TIMER_STORAGE_KEY_COMPANY, matchedComp.id);
        localStorage.setItem(TIMER_STORAGE_KEY_COMPANY_OBJ, JSON.stringify(matchedComp));
      } catch {}
    } else if (remote.company_id) {
      setActiveCompanyIdState(remote.company_id);
      try {
        localStorage.setItem(TIMER_STORAGE_KEY_COMPANY, remote.company_id);
      } catch {}
    }

    const remoteDesc = remote.description || '';
    setActiveDescriptionState(remoteDesc);

    startTimestampRef.current = remoteStartTs;
    syncedToCloudRef.current = true;
    const elapsed = Math.max(0, Math.floor((Date.now() - remoteStartTs) / 1000));
    setTimerSeconds(elapsed);
    setStartTimeIso(remote.started_at);
    setIsTimerRunning(true);

    try {
      localStorage.setItem(TIMER_STORAGE_KEY_RUNNING, 'true');
      localStorage.setItem(TIMER_STORAGE_KEY_START_TS, String(remoteStartTs));
      localStorage.setItem(TIMER_STORAGE_KEY_START_ISO, remote.started_at);
      localStorage.setItem(TIMER_STORAGE_KEY_DESC, remoteDesc);
      localStorage.setItem(TIMER_STORAGE_KEY_CLOUD_SYNCED, 'true');
    } catch {}
  }, []);

  const syncFromCloud = useCallback(
    async (notifyIfStoppedRemotely = false) => {
      if (!canCloudSync) return;

      try {
        const res = await fetch('/api/data/active-timer', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (!json?.success || !json?.tableReady) return;

        const remoteTimer = json.timer as RemoteActiveTimerRow | null;

        if (remoteTimer) {
          applyRemoteActiveTimer(remoteTimer);
          return;
        }

        // Si en la nube ya no hay sesión activa:
        // - Si la sesión local ya estaba sincronizada con la nube y no acaba de arrancar hace <4s,
        //   significa que otro dispositivo la detuvo.
        // - Si la sesión local estaba en marcha offline sin subir aún (`cloudSynced === false`), subirla ahora.
        const justStartedLocally = Date.now() - lastLocalStartTsRef.current < 4000;
        const localWasSynced =
          syncedToCloudRef.current ||
          localStorage.getItem(TIMER_STORAGE_KEY_CLOUD_SYNCED) === 'true';

        if (isTimerRunningRef.current) {
          if (!localWasSynced && startTimeIsoRef.current) {
            await pushActiveTimerToCloud({
              companyId: activeCompanyIdRef.current,
              company: activeCompanyRef.current,
              description: activeDescriptionRef.current,
              startedAtIso: startTimeIsoRef.current,
              action: 'started',
            });
          } else if (localWasSynced && !justStartedLocally) {
            applyRemoteTimerCleared(notifyIfStoppedRemotely);
          }
        }
      } catch {
        // Silencioso ante cortes momentáneos de red
      }
    },
    [canCloudSync, applyRemoteActiveTimer, pushActiveTimerToCloud, applyRemoteTimerCleared]
  );

  // Restaurar de forma persistente el cliente seleccionado (y el cronómetro si estaba corriendo)
  // al recargar o cambiar entre apartados de la suite.
  useEffect(() => {
    try {
      const savedCompanyId =
        localStorage.getItem(TIMER_STORAGE_KEY_COMPANY) ||
        localStorage.getItem('bug_clockify_last_company_id');
      if (savedCompanyId) {
        setActiveCompanyIdState(savedCompanyId);
      }

      const savedCompObj = localStorage.getItem(TIMER_STORAGE_KEY_COMPANY_OBJ);
      if (savedCompObj) {
        try {
          const comp = JSON.parse(savedCompObj) as Company;
          if (!savedCompanyId || comp.id === savedCompanyId) {
            setActiveCompanyState(comp);
          }
        } catch {}
      }

      if (savedCompanyId) {
        const cachedComps = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
        const found = cachedComps.find((c) => c.id === savedCompanyId);
        if (found) {
          setActiveCompanyState(found);
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY_OBJ, JSON.stringify(found));
        }
      }

      const wasRunning = localStorage.getItem(TIMER_STORAGE_KEY_RUNNING) === 'true';
      const savedStartTs = localStorage.getItem(TIMER_STORAGE_KEY_START_TS);
      const savedStartIso = localStorage.getItem(TIMER_STORAGE_KEY_START_ISO);
      syncedToCloudRef.current = localStorage.getItem(TIMER_STORAGE_KEY_CLOUD_SYNCED) === 'true';

      if (wasRunning && savedStartTs) {
        const savedDesc = localStorage.getItem(TIMER_STORAGE_KEY_DESC);
        if (savedDesc) {
          setActiveDescriptionState(savedDesc);
        }

        const startTs = parseInt(savedStartTs, 10);
        if (!isNaN(startTs) && startTs > 0) {
          startTimestampRef.current = startTs;
          const elapsed = Math.max(0, Math.floor((Date.now() - startTs) / 1000));
          setTimerSeconds(elapsed);
          setStartTimeIso(savedStartIso || new Date(startTs).toISOString());
          setIsTimerRunning(true);
        }
      }
    } catch (e) {
      console.warn('Error restoring timer state:', e);
    }
  }, []);

  // Hidratar y reconciliar cronómetro activo desde Supabase al autenticar
  useEffect(() => {
    if (!canCloudSync) return;
    syncFromCloud(false);
  }, [canCloudSync, syncFromCloud]);

  // Reintento automático y heartbeat mientras el cronómetro está en marcha:
  // Si el primer PUT falló (red o tabla aún en despliegue), re-sube cada 15s hasta confirmar
  // sincronización en la nube; una vez sincronizado, reconcilia cada 45s en pestaña visible.
  useEffect(() => {
    if (!canCloudSync || !isTimerRunning) return;

    const retryId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (!isTimerRunningRef.current || !startTimeIsoRef.current) return;

      if (!syncedToCloudRef.current) {
        void pushActiveTimerToCloud({
          companyId: activeCompanyIdRef.current,
          company: activeCompanyRef.current,
          description: activeDescriptionRef.current,
          startedAtIso: startTimeIsoRef.current,
          action: 'started',
        });
      }
    }, 15000);

    const reconcileId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void syncFromCloud(true);
    }, 45000);

    return () => {
      clearInterval(retryId);
      clearInterval(reconcileId);
    };
  }, [canCloudSync, isTimerRunning, pushActiveTimerToCloud, syncFromCloud]);

  // Suscripción WebSocket multi-dispositivo (Supabase Realtime) + multi-pestaña local
  useRealtimeSignal({
    userId: user?.id,
    channelKey: 'timer',
    enabled: canCloudSync,
    onSignal: (payload) => {
      if (payload.deviceId && payload.deviceId === deviceIdRef.current) return;
      if (payload.action === 'stopped') {
        applyRemoteTimerCleared(isTimerRunningRef.current);
      } else {
        syncFromCloud(false);
      }
    },
    onReconnect: () => {
      syncFromCloud(true);
    },
  });

  // Sincronización multi-pestaña y multi-ventana (Floating Timer) en tiempo real
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith('bug_clockify_')) {
        try {
          const wasRunning = localStorage.getItem(TIMER_STORAGE_KEY_RUNNING) === 'true';
          const savedStartTs = localStorage.getItem(TIMER_STORAGE_KEY_START_TS);
          const savedCompany = localStorage.getItem(TIMER_STORAGE_KEY_COMPANY);
          const savedCompObj = localStorage.getItem(TIMER_STORAGE_KEY_COMPANY_OBJ);
          const savedDesc = localStorage.getItem(TIMER_STORAGE_KEY_DESC);

          if (savedDesc !== null && savedDesc !== activeDescription) {
            setActiveDescriptionState(savedDesc);
          }

          if (savedCompObj) {
            try {
              const comp = JSON.parse(savedCompObj) as Company;
              setActiveCompanyState(comp);
              if (comp.id !== activeCompanyId) {
                setActiveCompanyIdState(comp.id);
              }
            } catch {}
          } else if (savedCompany && savedCompany !== activeCompanyId) {
            setActiveCompanyIdState(savedCompany);
          }

          if (wasRunning && savedStartTs) {
            const startTs = parseInt(savedStartTs, 10);
            if (!isNaN(startTs) && startTs > 0) {
              startTimestampRef.current = startTs;
              const elapsed = Math.max(0, Math.floor((Date.now() - startTs) / 1000));
              setTimerSeconds(elapsed);
              setIsTimerRunning(true);
            }
          } else {
            startTimestampRef.current = null;
            setIsTimerRunning(false);
            setTimerSeconds(0);
          }
        } catch (err) {
          console.warn('Error syncing storage in timer:', err);
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);

    const handleCompanyUpdated = (ev: Event) => {
      const updated = (ev as CustomEvent<Company>).detail;
      if (!updated?.id) return;
      setActiveCompanyState((prev) => {
        if (prev?.id !== updated.id) return prev;
        try {
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY_OBJ, JSON.stringify(updated));
        } catch {}
        return updated;
      });
    };
    window.addEventListener('bug-company-updated', handleCompanyUpdated);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('bug-company-updated', handleCompanyUpdated);
    };
  }, [activeCompanyId, activeDescription]);

  // Intervalo de cálculo preciso basado en timestamp
  useEffect(() => {
    if (isTimerRunning && startTimestampRef.current) {
      intervalRef.current = setInterval(() => {
        if (startTimestampRef.current) {
          const elapsed = Math.max(0, Math.floor((Date.now() - startTimestampRef.current) / 1000));
          setTimerSeconds(elapsed);
        }
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isTimerRunning]);

  // Sincronización activa estilo Clockify: Document Title y Favicon dinámico en tiempo real
  useEffect(() => {
    if (typeof document === 'undefined') return;

    // Guardar título por defecto la primera vez que se detecta un título limpio (sin temporizador)
    if (!document.title.startsWith('(')) {
      defaultTitleRef.current = document.title;
    }

    // Localizar o inicializar enlaces de favicon en el DOM
    const iconLinks = document.querySelectorAll<HTMLLinkElement>("link[rel*='icon']");
    if (!defaultFaviconRef.current && iconLinks.length > 0) {
      defaultFaviconRef.current = iconLinks[0].href;
    }

    if (isTimerRunning) {
      // 1. Actualizar título de la pestaña con formato Clockify en vivo: (00:04:12) Cliente • Brain Up Clockify
      document.title = formatActiveTabTitle(timerSeconds, activeCompany?.name, activeDescription);

      // 2. Cambiar favicon al isotipo vectorial activo con indicador esmeralda de grabación
      if (iconLinks.length === 0) {
        const newLink = document.createElement('link');
        newLink.rel = 'icon';
        newLink.type = 'image/svg+xml';
        newLink.href = ACTIVE_TIMER_FAVICON_DATA_URI;
        document.head.appendChild(newLink);
      } else {
        iconLinks.forEach((link) => {
          link.type = 'image/svg+xml';
          link.href = ACTIVE_TIMER_FAVICON_DATA_URI;
        });
      }
    } else {
      // Restaurar título original cuando el temporizador se detiene
      if (defaultTitleRef.current) {
        document.title = defaultTitleRef.current;
      } else {
        document.title = 'Brain Up Hub | Suite Oficial de Aplicaciones';
      }

      // Restaurar favicon por defecto (/isotipo.png)
      const fallbackHref = defaultFaviconRef.current || '/isotipo.png';
      if (iconLinks.length > 0) {
        iconLinks.forEach((link) => {
          link.type = fallbackHref.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
          link.href = fallbackHref;
        });
      }
    }
  }, [isTimerRunning, timerSeconds, activeCompany?.name, activeDescription]);

  // Manejador de visibilidad/foco: recalcula al instante y reconcilia estado con Supabase entre dispositivos
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (isTimerRunning && startTimestampRef.current) {
          const elapsed = Math.max(0, Math.floor((Date.now() - startTimestampRef.current) / 1000));
          setTimerSeconds(elapsed);
          document.title = formatActiveTabTitle(elapsed, activeCompany?.name, activeDescription);
        }
        syncFromCloud(true);
      }
    };

    const handleWindowFocus = () => {
      syncFromCloud(true);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [isTimerRunning, activeCompany?.name, activeDescription, syncFromCloud]);

  const scheduleCloudUpdateIfRunning = useCallback(
    (nextCompanyId: string, nextCompany: Company | null, nextDesc: string) => {
      if (!canCloudSync || !isTimerRunningRef.current || !startTimeIsoRef.current) return;
      clearCloudDebounce();
      const startedIso = startTimeIsoRef.current;
      pendingCloudSyncTimeoutRef.current = setTimeout(() => {
        pushActiveTimerToCloud({
          companyId: nextCompanyId,
          company: nextCompany,
          description: nextDesc,
          startedAtIso: startedIso,
          action: 'updated',
        });
      }, 450);
    },
    [canCloudSync, clearCloudDebounce, pushActiveTimerToCloud]
  );

  const setActiveCompanyId = useCallback(
    (id: string) => {
      setActiveCompanyIdState(id);
      let resolved: Company | null = null;
      try {
        if (!id) {
          setActiveCompanyState(null);
          localStorage.removeItem(TIMER_STORAGE_KEY_COMPANY);
          localStorage.removeItem(TIMER_STORAGE_KEY_COMPANY_OBJ);
          scheduleCloudUpdateIfRunning('', null, activeDescriptionRef.current);
          return;
        }

        localStorage.setItem(TIMER_STORAGE_KEY_COMPANY, id);
        localStorage.setItem('bug_clockify_last_company_id', id);

        const cachedComps = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
        const found = cachedComps.find((c) => c.id === id);
        if (found) {
          resolved = found;
          setActiveCompanyState(found);
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY_OBJ, JSON.stringify(found));
        }
      } catch (e) {
        console.warn('Error saving company id:', e);
      }
      scheduleCloudUpdateIfRunning(id, resolved, activeDescriptionRef.current);
    },
    [scheduleCloudUpdateIfRunning]
  );

  const setActiveCompany = useCallback(
    (company: Company | null) => {
      setActiveCompanyState(company);
      if (company) {
        setActiveCompanyIdState(company.id);
        try {
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY, company.id);
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY_OBJ, JSON.stringify(company));
          localStorage.setItem('bug_clockify_last_company_id', company.id);
        } catch (e) {
          console.warn('Error saving company:', e);
        }
        scheduleCloudUpdateIfRunning(company.id, company, activeDescriptionRef.current);
      } else {
        setActiveCompanyIdState('');
        try {
          localStorage.removeItem(TIMER_STORAGE_KEY_COMPANY);
          localStorage.removeItem(TIMER_STORAGE_KEY_COMPANY_OBJ);
        } catch {}
        scheduleCloudUpdateIfRunning('', null, activeDescriptionRef.current);
      }
    },
    [scheduleCloudUpdateIfRunning]
  );

  const setActiveDescription = useCallback(
    (desc: string) => {
      setActiveDescriptionState(desc);
      try {
        localStorage.setItem(TIMER_STORAGE_KEY_DESC, desc);
      } catch (e) {
        console.warn('Error saving description:', e);
      }
      scheduleCloudUpdateIfRunning(activeCompanyIdRef.current, activeCompanyRef.current, desc);
    },
    [scheduleCloudUpdateIfRunning]
  );

  const startTimer = useCallback(
    (companyId?: string) => {
      clearCloudDebounce();
      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      lastLocalStartTsRef.current = nowTs;
      syncedToCloudRef.current = false;
      startTimestampRef.current = nowTs;
      setStartTimeIso(nowIso);
      setTimerSeconds(0);
      setIsTimerRunning(true);

      const targetCompanyId = companyId || activeCompanyIdRef.current;

      try {
        localStorage.setItem(TIMER_STORAGE_KEY_RUNNING, 'true');
        localStorage.setItem(TIMER_STORAGE_KEY_START_TS, nowTs.toString());
        localStorage.setItem(TIMER_STORAGE_KEY_START_ISO, nowIso);
        localStorage.setItem(TIMER_STORAGE_KEY_CLOUD_SYNCED, 'false');
        if (targetCompanyId) {
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY, targetCompanyId);
        }
      } catch (e) {
        console.warn('Error persisting start timer:', e);
      }

      postLocalRealtimeSignal({
        kind: 'timer',
        action: 'started',
        deviceId: deviceIdRef.current,
        ts: nowTs,
      });

      void pushActiveTimerToCloud({
        companyId: targetCompanyId,
        company: activeCompanyRef.current,
        description: activeDescriptionRef.current,
        startedAtIso: nowIso,
        action: 'started',
      });
    },
    [clearCloudDebounce, pushActiveTimerToCloud]
  );

  const startTimerWithEntry = useCallback(
    (companyId: string, desc: string) => {
      clearCloudDebounce();
      setActiveCompanyIdState(companyId);
      setActiveDescriptionState(desc);
      const cachedComps = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
      const resolvedComp = cachedComps.find((c) => c.id === companyId) || null;
      if (resolvedComp) {
        setActiveCompanyState(resolvedComp);
      }

      const nowTs = Date.now();
      const nowIso = new Date(nowTs).toISOString();
      lastLocalStartTsRef.current = nowTs;
      syncedToCloudRef.current = false;
      startTimestampRef.current = nowTs;
      setStartTimeIso(nowIso);
      setTimerSeconds(0);
      setIsTimerRunning(true);

      try {
        localStorage.setItem(TIMER_STORAGE_KEY_RUNNING, 'true');
        localStorage.setItem(TIMER_STORAGE_KEY_START_TS, nowTs.toString());
        localStorage.setItem(TIMER_STORAGE_KEY_START_ISO, nowIso);
        localStorage.setItem(TIMER_STORAGE_KEY_COMPANY, companyId);
        if (resolvedComp) {
          localStorage.setItem(TIMER_STORAGE_KEY_COMPANY_OBJ, JSON.stringify(resolvedComp));
        }
        localStorage.setItem(TIMER_STORAGE_KEY_DESC, desc);
        localStorage.setItem(TIMER_STORAGE_KEY_CLOUD_SYNCED, 'false');
      } catch (e) {
        console.warn('Error persisting repeated timer:', e);
      }

      postLocalRealtimeSignal({
        kind: 'timer',
        action: 'started',
        deviceId: deviceIdRef.current,
        ts: nowTs,
      });

      void pushActiveTimerToCloud({
        companyId,
        company: resolvedComp,
        description: desc,
        startedAtIso: nowIso,
        action: 'started',
      });
    },
    [clearCloudDebounce, pushActiveTimerToCloud]
  );

  const stopTimerLocalOnly = useCallback(() => {
    clearCloudDebounce();
    const endTimeIso = new Date().toISOString();
    const totalDuration = startTimestampRef.current
      ? Math.max(1, Math.floor((Date.now() - startTimestampRef.current) / 1000))
      : timerSeconds;

    const savedIso = startTimeIso;

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    startTimestampRef.current = null;
    setIsTimerRunning(false);
    setTimerSeconds(0);
    setStartTimeIso(null);
    clearLocalRunningStorage();

    return {
      durationSeconds: totalDuration,
      startTimeIso: savedIso,
      endTimeIso,
    };
  }, [clearCloudDebounce, clearLocalRunningStorage, startTimeIso, timerSeconds]);

  // Detiene el temporizador en memoria, limpia localStorage y borra la sesión activa en Supabase
  const stopTimer = useCallback(() => {
    const result = stopTimerLocalOnly();
    syncedToCloudRef.current = false;

    postLocalRealtimeSignal({
      kind: 'timer',
      action: 'stopped',
      deviceId: deviceIdRef.current,
      ts: Date.now(),
    });
    void deleteActiveTimerFromCloud();

    return result;
  }, [stopTimerLocalOnly, deleteActiveTimerFromCloud]);

  // Detiene el cronómetro Y persiste automáticamente en Supabase / Caché evitando duplicados entre dispositivos
  const stopAndSaveTimer = useCallback(
    async (options?: {
      companyId?: string;
      description?: string;
      computeType?: EntryComputeType;
    }): Promise<SaveTimerResult> => {
      const wasCloudSynced =
        syncedToCloudRef.current ||
        (typeof window !== 'undefined' && localStorage.getItem(TIMER_STORAGE_KEY_CLOUD_SYNCED) === 'true');

      const stopResult = stopTimerLocalOnly();
      syncedToCloudRef.current = false;

      postLocalRealtimeSignal({
        kind: 'timer',
        action: 'stopped',
        deviceId: deviceIdRef.current,
        ts: Date.now(),
      });

      const cloudDelete = await deleteActiveTimerFromCloud();

      // Si el cronómetro ya estaba sincronizado en nube y otro dispositivo ya lo detuvo antes:
      if (wasCloudSynced && cloudDelete.tableReady && !cloudDelete.deleted) {
        notify('Este cronómetro ya había sido detenido e imputado desde otro dispositivo.', {
          type: 'info',
        });
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bug_clockify_entry_synced'));
        }
        return {
          success: false,
          durationMinutes: 0,
          error: 'Cronómetro ya detenido en otro dispositivo',
        };
      }

      const targetCompanyId = options?.companyId || activeCompanyId || activeCompany?.id;
      const targetDesc = options?.description ?? activeDescription;

      const result = await saveStoppedTimerEntry({
        companyId: targetCompanyId,
        company: activeCompany,
        durationSeconds: stopResult.durationSeconds,
        startTimeIso: stopResult.startTimeIso,
        endTimeIso: stopResult.endTimeIso,
        description: targetDesc,
        computeType: options?.computeType,
      });

      return result;
    },
    [
      stopTimerLocalOnly,
      deleteActiveTimerFromCloud,
      activeCompanyId,
      activeCompany,
      activeDescription,
    ]
  );

  const resetTimer = useCallback(() => {
    clearCloudDebounce();
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    startTimestampRef.current = null;
    syncedToCloudRef.current = false;
    setIsTimerRunning(false);
    setTimerSeconds(0);
    setStartTimeIso(null);
    clearLocalRunningStorage();

    postLocalRealtimeSignal({
      kind: 'timer',
      action: 'stopped',
      deviceId: deviceIdRef.current,
      ts: Date.now(),
    });
    void deleteActiveTimerFromCloud();
  }, [clearCloudDebounce, clearLocalRunningStorage, deleteActiveTimerFromCloud]);

  const getElapsedSeconds = useCallback(() => {
    if (!startTimestampRef.current) return 0;
    return Math.max(0, Math.floor((Date.now() - startTimestampRef.current) / 1000));
  }, []);

  const stateValue = useMemo<TimerContextType>(
    () => ({
      activeCompany,
      activeCompanyId,
      setActiveCompanyId,
      setActiveCompany,
      isTimerRunning,
      startTimeIso,
      activeDescription,
      setActiveDescription,
      startTimer,
      startTimerWithEntry,
      stopTimer,
      stopAndSaveTimer,
      resetTimer,
      getElapsedSeconds,
    }),
    [
      activeCompany,
      activeCompanyId,
      setActiveCompanyId,
      setActiveCompany,
      isTimerRunning,
      startTimeIso,
      activeDescription,
      setActiveDescription,
      startTimer,
      startTimerWithEntry,
      stopTimer,
      stopAndSaveTimer,
      resetTimer,
      getElapsedSeconds,
    ]
  );

  return (
    <TimerStateContext.Provider value={stateValue}>
      <TimerSecondsContext.Provider value={timerSeconds}>
        {children}
      </TimerSecondsContext.Provider>
    </TimerStateContext.Provider>
  );
}

export function useTimer() {
  const context = useContext(TimerStateContext);
  if (!context) {
    throw new Error('useTimer debe ser usado dentro de un TimerProvider');
  }
  return context;
}

export function useTimerSeconds() {
  return useContext(TimerSecondsContext);
}
