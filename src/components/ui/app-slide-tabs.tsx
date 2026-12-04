'use client';

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface AppSlideTabOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  badgeTone?: 'green' | 'neutral' | 'plum' | 'rose';
  title?: string;
  disabled?: boolean;
}

interface AppSlideTabsProps<T extends string = string> {
  options: AppSlideTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'gradient' | 'plum' | 'indigo';
  size?: 'sm' | 'md' | 'lg';
  surface?: 'lilac' | 'white';
  className?: string;
  itemClassName?: string;
}

const INDICATOR_STYLES: Record<'gradient' | 'plum' | 'indigo', string> = {
  gradient: 'bg-gradient-to-r from-[#191654] to-[#8E0E75] shadow-md shadow-[#8E0E75]/25',
  plum: 'bg-[#8E0E75] shadow-md shadow-[#8E0E75]/30',
  indigo: 'bg-[#191654] shadow-md shadow-[#191654]/25',
};

const SIZE_STYLES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 rounded-lg',
  md: 'px-4 py-2 text-sm gap-2 rounded-lg',
  lg: 'px-5 py-2.5 text-base gap-2.5 rounded-xl',
};

const BADGE_INACTIVE_STYLES: Record<'green' | 'neutral' | 'plum' | 'rose', string> = {
  green: 'bg-[#3BB54A] text-white',
  neutral: 'bg-[#EAE4F7] text-[#191654]',
  plum: 'bg-[#8E0E75] text-white',
  rose: 'bg-red-600 text-white',
};

export function AppSlideTabs<T extends string = string>({
  options,
  value,
  onChange,
  variant = 'gradient',
  size = 'md',
  surface = 'lilac',
  className = '',
  itemClassName = '',
}: AppSlideTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [hoveredValue, setHoveredValue] = useState<T | null>(null);
  const [pill, setPill] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [hasAnimated, setHasAnimated] = useState(false);

  const targetValue = hoveredValue ?? value;

  const measure = useCallback(() => {
    const container = containerRef.current;
    const targetBtn = itemRefs.current[targetValue];
    if (!container || !targetBtn) {
      setPill(null);
      return;
    }

    setPill({
      left: targetBtn.offsetLeft,
      top: targetBtn.offsetTop,
      width: targetBtn.offsetWidth,
      height: targetBtn.offsetHeight,
    });
  }, [targetValue]);

  useLayoutEffect(() => {
    measure();
    const raf = requestAnimationFrame(() => {
      measure();
      setHasAnimated(true);
    });

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => measure()).catch(() => {});
    }

    const container = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measure());
      observer.observe(container);
      Object.values(itemRefs.current).forEach((btn) => {
        if (btn) observer?.observe(btn);
      });
    }

    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, options]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      onMouseLeave={() => setHoveredValue(null)}
      className={`relative inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-[#D8CFF0] select-none ${
        surface === 'white' ? 'bg-white shadow-xs' : 'bg-[#F8F6FC]'
      } ${className}`}
    >
      {/* Pastilla deslizante animada (sigue suavemente el hover y se ancla en la pestaña activa) */}
      {pill && (
        <span
          aria-hidden="true"
          style={{
            transform: `translate3d(${pill.left}px, ${pill.top}px, 0)`,
            width: `${pill.width}px`,
            height: `${pill.height}px`,
          }}
          className={`pointer-events-none absolute left-0 top-0 z-0 rounded-lg ${INDICATOR_STYLES[variant]} ${
            hasAnimated
              ? 'transition-[transform,width,height] duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]'
              : ''
          }`}
        />
      )}

      {options.map((opt) => {
        const isActive = opt.value === value;
        const isTargeted = opt.value === targetValue;
        const badgeTone = opt.badgeTone || 'neutral';
        return (
          <button
            key={opt.value}
            ref={(el) => {
              itemRefs.current[opt.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={opt.disabled}
            title={opt.title}
            onMouseEnter={() => {
              if (!opt.disabled) setHoveredValue(opt.value);
            }}
            onClick={() => {
              setHoveredValue(null);
              onChange(opt.value);
            }}
            className={`relative z-10 inline-flex items-center justify-center font-extrabold select-none cursor-pointer transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed ${
              SIZE_STYLES[size]
            } ${isTargeted ? 'text-white' : 'text-[#191654] hover:text-[#8E0E75]'} ${itemClassName}`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.badge !== undefined && opt.badge !== null && (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-extrabold tabular-nums transition-colors duration-200 ${
                  badgeTone === 'rose'
                    ? isTargeted
                      ? 'bg-red-600 text-white ring-1 ring-white/50'
                      : BADGE_INACTIVE_STYLES.rose
                    : isTargeted
                    ? 'bg-white/25 text-white'
                    : BADGE_INACTIVE_STYLES[badgeTone]
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
