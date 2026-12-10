'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Home, RotateCw, SearchX } from 'lucide-react';

interface BrandedErrorViewProps {
  mode: 'error' | 'not-found';
  badge: string;
  title: string;
  description: string;
  referenceCode?: string;
  onRetry?: () => void;
  primaryHref?: string;
  primaryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}

/**
 * Pantalla controlada de error o ruta inexistente con identidad corporativa Brain Up ("La Abuela").
 * Cumple DM-01 (cero emojis), DM-13 (paleta #191654 / #8E0E75 / #F8F6FC) y DM-15 (sin scroll).
 */
export function BrandedErrorView({
  mode,
  badge,
  title,
  description,
  referenceCode,
  onRetry,
  primaryHref = '/hub',
  primaryLabel = 'Volver al Hub',
  secondaryHref = '/login',
  secondaryLabel = 'Ir al acceso',
}: BrandedErrorViewProps) {
  const Icon = mode === 'not-found' ? SearchX : AlertTriangle;

  return (
    <div className="min-h-screen w-full bg-[#F8F6FC] flex items-center justify-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-lg bg-white border-2 border-[#D8CFF0] rounded-3xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="bg-gradient-to-r from-[#191654] to-[#8E0E75] px-6 py-5 text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white p-1.5 flex items-center justify-center shrink-0 shadow-sm">
              <img
                src="/isotipo.png"
                alt="Brain Up Grup"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-widest text-purple-200 truncate">
                Brain Up Grup · Suite Corporativa
              </p>
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-white truncate">
                {badge}
              </h1>
            </div>
          </div>

          <div className="h-11 w-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Icon className="h-6 w-6 text-white" />
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          <div className="space-y-2">
            <h2 className="text-xl font-extrabold text-[#191654] tracking-tight leading-snug">
              {title}
            </h2>
            <p className="text-sm text-[#4A4A4A] leading-relaxed">
              {description}
            </p>
          </div>

          {referenceCode && (
            <div className="px-3.5 py-2 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#4A4A4A]">Referencia técnica</span>
              <code className="font-mono font-bold text-[#8E0E75]">{referenceCode}</code>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#191654] to-[#8E0E75] hover:opacity-95 text-white text-xs font-extrabold uppercase tracking-wider shadow-md cursor-pointer transition-opacity"
              >
                <RotateCw className="h-4 w-4" />
                <span>Reintentar vista</span>
              </button>
            )}

            <Link
              href={primaryHref}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-colors ${
                onRetry
                  ? 'border-2 border-[#D8CFF0] bg-[#F8F6FC] hover:bg-white text-[#191654]'
                  : 'bg-gradient-to-r from-[#191654] to-[#8E0E75] hover:opacity-95 text-white shadow-md'
              }`}
            >
              <Home className="h-4 w-4" />
              <span>{primaryLabel}</span>
            </Link>

            {secondaryHref && (
              <Link
                href={secondaryHref}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D8CFF0] bg-white hover:bg-[#F8F6FC] text-xs font-bold text-[#4A4A4A] hover:text-[#191654] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>{secondaryLabel}</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
