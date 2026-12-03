'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ActiveTooltip {
  el: Element;
  text: string;
}

interface TooltipPosition {
  top: number;
  left: number;
  arrowLeft: number;
  placement: 'top' | 'bottom';
}

const SKIP_TAGS = new Set(['TITLE', 'IFRAME', 'STYLE', 'SCRIPT', 'META', 'LINK', 'HEAD']);

function sanitizeTitleAttr(el: Element) {
  if (SKIP_TAGS.has(el.tagName)) return;
  if (!el.hasAttribute('title')) return;
  const raw = el.getAttribute('title');
  el.removeAttribute('title');
  const trimmed = (raw ?? '').trim();
  if (trimmed) {
    el.setAttribute('data-app-tooltip', trimmed);
  } else {
    el.removeAttribute('data-app-tooltip');
  }
}

function sanitizeSubtree(root: Node) {
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  sanitizeTitleAttr(el);
  if (el.querySelectorAll) {
    const nodes = el.querySelectorAll('[title]');
    for (let i = 0; i < nodes.length; i++) {
      sanitizeTitleAttr(nodes[i]);
    }
  }
}

function findTooltipHost(start: EventTarget | null): Element | null {
  let node = start instanceof Node ? start : null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      if (el.hasAttribute('title')) {
        sanitizeTitleAttr(el);
      }
      const text = el.getAttribute('data-app-tooltip');
      if (text && text.trim()) {
        return el;
      }
    }
    node = node.parentNode;
  }
  return null;
}

export function AppTooltipProvider() {
  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState<ActiveTooltip | null>(null);
  const [visible, setVisible] = useState(false);
  const [pos, setPos] = useState<TooltipPosition | null>(null);

  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const activeElRef = useRef<Element | null>(null);
  const showTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastClosedAtRef = useRef<number>(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Intercepta TODOS los atributos title existentes y futuros del DOM
  useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return;

    sanitizeSubtree(document.body);

    const observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === 'attributes' && m.attributeName === 'title' && m.target.nodeType === Node.ELEMENT_NODE) {
          sanitizeTitleAttr(m.target as Element);
          const el = m.target as Element;
          if (activeElRef.current === el) {
            const nextText = el.getAttribute('data-app-tooltip') || '';
            if (nextText) {
              setActive({ el, text: nextText });
            } else {
              activeElRef.current = null;
              setVisible(false);
              setActive(null);
            }
          }
        } else if (m.type === 'childList' && m.addedNodes.length > 0) {
          for (let j = 0; j < m.addedNodes.length; j++) {
            sanitizeSubtree(m.addedNodes[j]);
          }
        }
      }
    });

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['title'],
    });

    return () => observer.disconnect();
  }, []);

  // Gestión global de eventos hover / focus / scroll / click / Escape
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const clearTimer = () => {
      if (showTimerRef.current) {
        clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hide = () => {
      clearTimer();
      if (activeElRef.current) {
        lastClosedAtRef.current = Date.now();
      }
      activeElRef.current = null;
      setVisible(false);
      setActive(null);
    };

    const scheduleShow = (el: Element) => {
      const text = (el.getAttribute('data-app-tooltip') || '').trim();
      if (!text) {
        hide();
        return;
      }

      if (activeElRef.current === el) return;

      clearTimer();
      activeElRef.current = el;

      const recentlyOpen = Date.now() - lastClosedAtRef.current < 260;
      const delay = recentlyOpen ? 35 : 150;

      showTimerRef.current = setTimeout(() => {
        if (activeElRef.current !== el || !document.contains(el)) return;
        const latestText = (el.getAttribute('data-app-tooltip') || '').trim();
        if (!latestText) return;
        setActive({ el, text: latestText });
        setVisible(true);
      }, delay);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const host = findTooltipHost(e.target);
      if (host) {
        scheduleShow(host);
      } else if (activeElRef.current) {
        hide();
      }
    };

    const onPointerOut = (e: PointerEvent) => {
      if (!activeElRef.current) return;
      const nextHost = findTooltipHost(e.relatedTarget);
      if (nextHost === activeElRef.current) return;
      if (nextHost) {
        scheduleShow(nextHost);
      } else {
        hide();
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && !target.matches(':focus-visible')) return;
      const host = findTooltipHost(target);
      if (host) scheduleShow(host);
    };

    const onFocusOut = () => {
      hide();
    };

    const onPointerDown = () => {
      hide();
    };

    const onScroll = () => {
      if (activeElRef.current) hide();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      clearTimer();
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  // Recalcula posición exacta respecto al viewport sin salirse de pantalla
  useLayoutEffect(() => {
    if (!active || !visible || !tooltipRef.current) {
      setPos(null);
      return;
    }

    if (!document.contains(active.el)) {
      setVisible(false);
      setActive(null);
      return;
    }

    const triggerRect = active.el.getBoundingClientRect();
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const margin = 10;
    const gap = 9;

    let placement: 'top' | 'bottom' = 'top';
    let top = triggerRect.top - tipRect.height - gap;

    if (top < margin) {
      placement = 'bottom';
      top = triggerRect.bottom + gap;
    }

    if (top + tipRect.height > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - tipRect.height - margin);
    }

    const triggerCenterX = triggerRect.left + triggerRect.width / 2;
    let left = triggerCenterX - tipRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

    const arrowLeft = Math.max(12, Math.min(tipRect.width - 12, triggerCenterX - left));

    setPos({ top, left, arrowLeft, placement });
  }, [active, visible]);

  if (!mounted || !active || !visible) return null;

  return createPortal(
    <div
      ref={tooltipRef}
      role="tooltip"
      style={{
        position: 'fixed',
        top: pos ? `${pos.top}px` : '-9999px',
        left: pos ? `${pos.left}px` : '-9999px',
        opacity: pos ? 1 : 0,
        transform: pos ? 'scale(1)' : 'scale(0.96)',
      }}
      className="z-[99999] pointer-events-none max-w-[290px] px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#191654] via-[#2B145F] to-[#6B106A] text-white text-xs font-semibold leading-snug tracking-tight shadow-xl shadow-[#191654]/30 border border-[#C084FC]/35 transition-[opacity,transform] duration-150 ease-out"
    >
      <span className="block break-words text-center">{active.text}</span>
      {pos && (
        <span
          style={{ left: `${pos.arrowLeft}px` }}
          className={`absolute -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#2B145F] border-[#C084FC]/35 ${
            pos.placement === 'top'
              ? '-bottom-[5px] border-r border-b'
              : '-top-[5px] border-l border-t'
          }`}
        />
      )}
    </div>,
    document.body
  );
}
