'use client';

export interface OriginRectSnapshot {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface OriginEventDetail {
  originEl?: HTMLElement | null;
  originRect?: OriginRectSnapshot | null;
}

export interface OriginWindowAnimationOptions {
  /** Botón o viñeta exacta desde donde nace / hacia donde se pliega la ventana */
  originEl?: HTMLElement | null;
  /** Selector de respaldo si el origen fue disparado por teclado (ej. tecla ?) */
  fallbackSelector?: string;
  /** Rectángulo guardado por si el botón origen ya no estuviera en el DOM */
  savedRect?: OriginRectSnapshot | null;
  /** Fondo translúcido del modal (si existe) */
  backdropEl?: HTMLElement | null;
  /** Duración en ms (por defecto 300ms apertura / 235ms cierre) */
  duration?: number;
}

const EASE_OPEN = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_CLOSE = 'cubic-bezier(0.32, 0.72, 0, 1)';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

export function measureOriginSnapshot(el: HTMLElement | null | undefined): OriginRectSnapshot | null {
  if (!el || typeof window === 'undefined') return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 2 || r.height <= 2) return null;
  return {
    cx: r.left + r.width / 2,
    cy: r.top + r.height / 2,
    width: r.width,
    height: r.height,
  };
}

export function findVisibleOriginElement(selector?: string): HTMLElement | null {
  if (!selector || typeof document === 'undefined') return null;
  try {
    const nodes = document.querySelectorAll<HTMLElement>(selector);
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) return el;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveOriginTarget(options: OriginWindowAnimationOptions): {
  el: HTMLElement | null;
  rect: OriginRectSnapshot | null;
} {
  if (options.originEl && options.originEl.isConnected) {
    const live = measureOriginSnapshot(options.originEl);
    if (live) return { el: options.originEl, rect: live };
  }

  if (options.fallbackSelector) {
    const fallbackEl = findVisibleOriginElement(options.fallbackSelector);
    if (fallbackEl) {
      const live = measureOriginSnapshot(fallbackEl);
      if (live) return { el: fallbackEl, rect: live };
    }
  }

  return { el: null, rect: options.savedRect || null };
}

export function triggerOriginDockPulse(el: HTMLElement | null): void {
  if (!el || !el.isConnected || prefersReducedMotion()) return;
  el.classList.remove('transition-origin-docked');
  void el.offsetWidth;
  el.classList.add('transition-origin-docked');
  window.setTimeout(() => {
    el.classList.remove('transition-origin-docked');
  }, 340);
}

/**
 * Despacha un evento global adjuntando el botón origen y su geometría exacta.
 */
export function dispatchOriginWindowEvent(
  eventName: string,
  sourceEl?: HTMLElement | null
): void {
  if (typeof window === 'undefined') return;
  const detail: OriginEventDetail = {
    originEl: sourceEl || null,
    originRect: measureOriginSnapshot(sourceEl),
  };
  window.dispatchEvent(new CustomEvent<OriginEventDetail>(eventName, { detail }));
}

/**
 * Anima la apertura de un modal o ventana flotante emergiendo desde el botón origen.
 */
export function animateWindowOpenFromOrigin(
  panelEl: HTMLElement,
  options: OriginWindowAnimationOptions = {}
): { cancel: () => void } {
  if (prefersReducedMotion()) {
    return { cancel: () => {} };
  }

  const duration = options.duration ?? 300;
  const panelRect = panelEl.getBoundingClientRect();
  const { rect: originRect } = resolveOriginTarget(options);

  let dx = 0;
  let dy = -16;
  let startScale = 0.88;

  if (originRect && panelRect.width > 10 && panelRect.height > 10) {
    const panelCx = panelRect.left + panelRect.width / 2;
    const panelCy = panelRect.top + panelRect.height / 2;
    dx = Math.round(originRect.cx - panelCx);
    dy = Math.round(originRect.cy - panelCy);
    const ratio = Math.min(originRect.width / panelRect.width, originRect.height / panelRect.height);
    startScale = Number(clamp(ratio * 1.15, 0.08, 0.24).toFixed(3));
  }

  panelEl.style.transformOrigin = '50% 50%';
  panelEl.style.willChange = 'transform, opacity';

  const panelAnim = panelEl.animate(
    [
      {
        transform: `translate3d(${dx}px, ${dy}px, 0) scale(${startScale})`,
        opacity: 0,
        offset: 0,
      },
      {
        transform: `translate3d(${Math.round(dx * 0.26)}px, ${Math.round(dy * 0.26)}px, 0) scale(${Number((0.76 + startScale * 0.24).toFixed(3))})`,
        opacity: 1,
        offset: 0.34,
      },
      {
        transform: 'translate3d(0px, 0px, 0) scale(1)',
        opacity: 1,
        offset: 1,
      },
    ],
    {
      duration,
      easing: EASE_OPEN,
      fill: 'none',
    }
  );

  let backdropAnim: Animation | null = null;
  if (options.backdropEl) {
    backdropAnim = options.backdropEl.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: Math.round(duration * 0.82), easing: 'ease-out', fill: 'none' }
    );
  }

  const cleanupStyles = () => {
    panelEl.style.willChange = '';
    panelEl.style.transformOrigin = '';
  };

  panelAnim.addEventListener('finish', cleanupStyles, { once: true });
  panelAnim.addEventListener('cancel', cleanupStyles, { once: true });

  return {
    cancel: () => {
      try {
        panelAnim.cancel();
      } catch {}
      try {
        backdropAnim?.cancel();
      } catch {}
      cleanupStyles();
    },
  };
}

/**
 * Anima el cierre de un modal o ventana flotante plegándose suavemente hacia el botón origen.
 */
export function animateWindowCloseToOrigin(
  panelEl: HTMLElement,
  options: OriginWindowAnimationOptions = {},
  onComplete: () => void
): { cancel: () => void } {
  if (prefersReducedMotion()) {
    onComplete();
    return { cancel: () => {} };
  }

  const duration = options.duration ?? 235;
  const panelRect = panelEl.getBoundingClientRect();
  const { el: originEl, rect: originRect } = resolveOriginTarget(options);

  let dx = 0;
  let dy = -16;
  let endScale = 0.86;

  if (originRect && panelRect.width > 10 && panelRect.height > 10) {
    const panelCx = panelRect.left + panelRect.width / 2;
    const panelCy = panelRect.top + panelRect.height / 2;
    dx = Math.round(originRect.cx - panelCx);
    dy = Math.round(originRect.cy - panelCy);
    const ratio = Math.min(originRect.width / panelRect.width, originRect.height / panelRect.height);
    endScale = Number(clamp(ratio * 1.15, 0.08, 0.24).toFixed(3));
  }

  panelEl.style.transformOrigin = '50% 50%';
  panelEl.style.willChange = 'transform, opacity';

  const panelAnim = panelEl.animate(
    [
      {
        transform: 'translate3d(0px, 0px, 0) scale(1)',
        opacity: 1,
        offset: 0,
      },
      {
        transform: `translate3d(${Math.round(dx * 0.62)}px, ${Math.round(dy * 0.62)}px, 0) scale(${Number((0.46 + endScale * 0.54).toFixed(3))})`,
        opacity: 0.88,
        offset: 0.6,
      },
      {
        transform: `translate3d(${dx}px, ${dy}px, 0) scale(${endScale})`,
        opacity: 0,
        offset: 1,
      },
    ],
    {
      duration,
      easing: EASE_CLOSE,
      fill: 'forwards',
    }
  );

  let backdropAnim: Animation | null = null;
  if (options.backdropEl) {
    backdropAnim = options.backdropEl.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: Math.round(duration * 0.9), easing: 'ease-in', fill: 'forwards' }
    );
  }

  const dockTimer = window.setTimeout(() => {
    triggerOriginDockPulse(originEl);
  }, Math.round(duration * 0.78));

  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    window.clearTimeout(safetyTimer);
    onComplete();
  };

  const safetyTimer = window.setTimeout(finishOnce, duration + 90);
  panelAnim.addEventListener('finish', finishOnce, { once: true });

  return {
    cancel: () => {
      finished = true;
      window.clearTimeout(dockTimer);
      window.clearTimeout(safetyTimer);
      try {
        panelAnim.cancel();
      } catch {}
      try {
        backdropAnim?.cancel();
      } catch {}
    },
  };
}
