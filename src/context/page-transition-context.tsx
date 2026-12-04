'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';

export interface TransitionNavigateOptions {
  replace?: boolean;
}

interface PageTransitionContextValue {
  /** Navega limpiamente activando barra superior discreta solo si la carga tarda */
  navigateWithTransition: (
    href: string,
    _sourceEl?: HTMLElement | null,
    options?: TransitionNavigateOptions
  ) => void;
  /** Registra el contenedor principal del contenido de página */
  registerStageElement: (el: HTMLDivElement | null) => void;
  /** Registra el contenedor de la barra superior para alinear la barra de progreso */
  registerNavbarElement: (el: HTMLDivElement | null) => void;
}

const PageTransitionContext = createContext<PageTransitionContextValue | null>(null);

const PROGRESS_SHOW_DELAY_MS = 120;
const PROGRESS_MAX_TTL_MS = 6500;
const PAGE_REVEAL_DURATION_MS = 195;
const EASE_CLEAN = 'cubic-bezier(0.22, 1, 0.36, 1)';

function normalizePathname(rawHref: string): string {
  if (!rawHref) return '/';
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const parsed = new URL(rawHref, base);
    const clean = parsed.pathname.replace(/\/+$/, '');
    return clean || '/';
  } catch {
    const stripped = rawHref.split('?')[0].split('#')[0].replace(/\/+$/, '');
    return stripped || '/';
  }
}

function isExcludedRoute(pathname: string): boolean {
  if (!pathname || pathname === '/') return true;
  if (pathname === '/login' || pathname === '/register' || pathname === '/floating-timer') {
    return true;
  }
  if (pathname.startsWith('/clientes') || pathname.startsWith('/portal')) {
    return true;
  }
  return false;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PageTransitionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const router = useRouter();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const navbarRef = useRef<HTMLDivElement | null>(null);
  const currentPathnameRef = useRef<string>(pathname);
  const activeRevealAnimRef = useRef<Animation | null>(null);
  const progressBarElRef = useRef<HTMLDivElement | null>(null);
  const progressDelayTimerRef = useRef<number | null>(null);
  const progressTtlTimerRef = useRef<number | null>(null);
  const pendingNavSeqRef = useRef<number>(0);

  const registerStageElement = useCallback((el: HTMLDivElement | null) => {
    stageRef.current = el;
  }, []);

  const registerNavbarElement = useCallback((el: HTMLDivElement | null) => {
    navbarRef.current = el;
  }, []);

  const getHeaderBottom = useCallback((): number => {
    if (!navbarRef.current) return 0;
    const headerEl = navbarRef.current.querySelector('header');
    const rect = headerEl?.getBoundingClientRect() || navbarRef.current.getBoundingClientRect();
    return rect && rect.height > 0 && rect.bottom > 0 ? Math.round(rect.bottom) : 0;
  }, []);

  const hideProgressBar = useCallback((completeFast = false) => {
    if (progressDelayTimerRef.current !== null) {
      window.clearTimeout(progressDelayTimerRef.current);
      progressDelayTimerRef.current = null;
    }
    if (progressTtlTimerRef.current !== null) {
      window.clearTimeout(progressTtlTimerRef.current);
      progressTtlTimerRef.current = null;
    }

    const bar = progressBarElRef.current;
    if (!bar) return;
    progressBarElRef.current = null;

    if (completeFast && bar.parentNode) {
      const inner = bar.firstElementChild as HTMLElement | null;
      if (inner) {
        inner.style.transition = 'transform 140ms ease-out, opacity 180ms ease-out 70ms';
        inner.style.transform = 'scaleX(1)';
        inner.style.opacity = '0';
      }
      window.setTimeout(() => {
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      }, 260);
    } else if (bar.parentNode) {
      bar.parentNode.removeChild(bar);
    }
  }, []);

  const startPendingProgress = useCallback(
    (targetPath: string) => {
      const fromPath = normalizePathname(currentPathnameRef.current);
      if (!targetPath || targetPath === fromPath) return;
      if (isExcludedRoute(fromPath) || isExcludedRoute(targetPath)) return;

      hideProgressBar(false);
      const seq = pendingNavSeqRef.current + 1;
      pendingNavSeqRef.current = seq;
      const top = getHeaderBottom();

      progressDelayTimerRef.current = window.setTimeout(() => {
        progressDelayTimerRef.current = null;
        if (pendingNavSeqRef.current !== seq) return;

        const barHost = document.createElement('div');
        barHost.className = 'page-transition-progress-host';
        barHost.setAttribute('aria-hidden', 'true');
        barHost.style.top = `${Math.max(0, top - 2)}px`;

        const barFill = document.createElement('div');
        barFill.className = 'page-transition-progress-fill';
        barHost.appendChild(barFill);

        document.body.appendChild(barHost);
        progressBarElRef.current = barHost;
      }, PROGRESS_SHOW_DELAY_MS);

      progressTtlTimerRef.current = window.setTimeout(() => {
        progressTtlTimerRef.current = null;
        if (pendingNavSeqRef.current === seq) {
          hideProgressBar(false);
        }
      }, PROGRESS_MAX_TTL_MS);
    },
    [getHeaderBottom, hideProgressBar]
  );

  const navigateWithTransition = useCallback(
    (
      href: string,
      _sourceEl?: HTMLElement | null,
      options?: TransitionNavigateOptions
    ) => {
      const targetPath = normalizePathname(href);
      const currentPath = normalizePathname(currentPathnameRef.current);
      if (targetPath === currentPath) return;

      startPendingProgress(targetPath);
      if (options?.replace) {
        router.replace(href);
      } else {
        router.push(href);
      }
    },
    [router, startPendingProgress]
  );

  // Escuchar clics en <Link> internos solo para mostrar la barra fina superior si la ruta tarda en responder
  useEffect(() => {
    const handleCaptureClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor) return;
      if (anchor.hasAttribute('download')) return;
      const targetAttr = anchor.getAttribute('target');
      if (targetAttr && targetAttr !== '_self') return;

      const rawHref = anchor.getAttribute('href') || '';
      if (
        !rawHref ||
        rawHref.startsWith('#') ||
        rawHref.startsWith('mailto:') ||
        rawHref.startsWith('tel:') ||
        rawHref.startsWith('javascript:')
      ) {
        return;
      }

      try {
        const parsed = new URL(anchor.href, window.location.origin);
        if (parsed.origin !== window.location.origin) return;
        startPendingProgress(normalizePathname(parsed.pathname));
      } catch {
        // Ignorar URLs no válidas
      }
    };

    document.addEventListener('click', handleCaptureClick, { capture: true });
    return () => {
      document.removeEventListener('click', handleCaptureClick, { capture: true });
    };
  }, [startPendingProgress]);

  // Transición limpia y minimalista al montarse la nueva página (sin clonados ni encogimientos)
  useLayoutEffect(() => {
    const newPath = normalizePathname(pathname);
    const prevPath = normalizePathname(currentPathnameRef.current);
    currentPathnameRef.current = newPath;

    if (newPath === prevPath) return;

    pendingNavSeqRef.current += 1;
    hideProgressBar(true);

    if (activeRevealAnimRef.current) {
      try {
        activeRevealAnimRef.current.cancel();
      } catch {}
      activeRevealAnimRef.current = null;
    }

    const stageEl = stageRef.current;
    if (!stageEl || prefersReducedMotion() || isExcludedRoute(newPath)) {
      return;
    }

    const anim = stageEl.animate(
      [
        { opacity: 0, transform: 'translate3d(0, 6px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
      ],
      {
        duration: PAGE_REVEAL_DURATION_MS,
        easing: EASE_CLEAN,
        fill: 'none',
      }
    );

    activeRevealAnimRef.current = anim;
    anim.addEventListener(
      'finish',
      () => {
        if (activeRevealAnimRef.current === anim) {
          activeRevealAnimRef.current = null;
        }
      },
      { once: true }
    );
  }, [pathname, hideProgressBar]);

  useEffect(() => {
    return () => {
      hideProgressBar(false);
      if (activeRevealAnimRef.current) {
        try {
          activeRevealAnimRef.current.cancel();
        } catch {}
      }
    };
  }, [hideProgressBar]);

  const value = useMemo<PageTransitionContextValue>(
    () => ({
      navigateWithTransition,
      registerStageElement,
      registerNavbarElement,
    }),
    [navigateWithTransition, registerStageElement, registerNavbarElement]
  );

  return (
    <PageTransitionContext.Provider value={value}>
      {children}
    </PageTransitionContext.Provider>
  );
}

export function usePageTransition(): PageTransitionContextValue {
  const ctx = useContext(PageTransitionContext);
  const router = useRouter();

  if (ctx) return ctx;

  return {
    navigateWithTransition: (href, _sourceEl, options) => {
      if (options?.replace) {
        router.replace(href);
      } else {
        router.push(href);
      }
    },
    registerStageElement: () => {},
    registerNavbarElement: () => {},
  };
}
