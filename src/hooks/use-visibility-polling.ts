'use client';

import { useEffect, useRef } from 'react';

interface UseVisibilityPollingOptions {
  enabled?: boolean;
  immediate?: boolean;
  runOnVisible?: boolean;
  minVisibleGapMs?: number;
}

/**
 * Ejecuta un polling periódico ÚNICAMENTE mientras la pestaña del navegador está visible.
 * Pausa el temporizador en segundo plano para ahorrar invocaciones Serverless y red,
 * y relanza la consulta automáticamente al volver a la pestaña.
 */
export function useVisibilityPolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  options: UseVisibilityPollingOptions = {}
) {
  const {
    enabled = true,
    immediate = false,
    runOnVisible = true,
    minVisibleGapMs = 2000,
  } = options;

  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const lastRunAtRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setInterval> | null = null;

    const invoke = () => {
      lastRunAtRef.current = Date.now();
      void callbackRef.current();
    };

    const startPolling = () => {
      if (timer) return;
      timer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') {
          invoke();
        }
      }, intervalMs);
    };

    const stopPolling = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };

    const isVisibleNow = typeof document === 'undefined' || document.visibilityState === 'visible';
    if (isVisibleNow) {
      if (immediate) invoke();
      startPolling();
    }

    const handleVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'visible') {
        if (runOnVisible && Date.now() - lastRunAtRef.current >= minVisibleGapMs) {
          invoke();
        }
        startPolling();
      } else {
        stopPolling();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      stopPolling();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [enabled, immediate, intervalMs, minVisibleGapMs, runOnVisible]);
}
