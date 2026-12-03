'use client';

import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { Company } from '@/types/database';
import { safeGetLocalStorage } from '@/lib/utils';
import { resolveLogoAnimationProfile } from '@/lib/logo-animations';
import { LogoAccentOverlay } from '@/components/ui/logo-accent-overlay';

type LogoSize = 'xs' | 'sm' | 'md' | 'lg';

const ICON_SIZES: Record<LogoSize, string> = {
  xs: 'h-3.5 w-3.5',
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-8 w-8',
};

const IMG_SIZES: Record<LogoSize, string> = {
  xs: 'h-3.5 w-3.5',
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-full w-full',
};

interface ResolvedCompanyLogoOptions {
  company?: Pick<Company, 'id' | 'name' | 'logo_url'> | null;
  logoUrl?: string | null;
  companyId?: string;
  name?: string | null;
  fallbackToActiveCompany?: boolean;
}

/**
 * Resuelve la URL/Base64 del logotipo corporativo de forma reactiva desde props o caché local.
 */
export function useResolvedCompanyLogoSrc({
  company,
  logoUrl,
  companyId,
  name,
  fallbackToActiveCompany = false,
}: ResolvedCompanyLogoOptions) {
  const directSrc = logoUrl !== undefined ? logoUrl : company?.logo_url;
  const targetId = companyId ?? company?.id;
  const targetName = name ?? company?.name;

  const [cachedSrc, setCachedSrc] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
    if (directSrc) {
      setCachedSrc(null);
      return;
    }

    const resolveFromCache = () => {
      if (targetId || targetName) {
        const cached = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
        const normalized = targetName?.trim().toLowerCase();
        const match = cached.find(
          (c) =>
            (targetId && c.id === targetId) ||
            (normalized && c.name.trim().toLowerCase() === normalized)
        );
        setCachedSrc(match?.logo_url || null);
        return;
      }

      if (fallbackToActiveCompany) {
        const activeObj = safeGetLocalStorage<Company | null>('bug_clockify_active_company_obj', null);
        if (activeObj?.logo_url) {
          setCachedSrc(activeObj.logo_url);
          return;
        }
        const activeId = safeGetLocalStorage<string>('bug_clockify_active_company_id', '');
        if (activeId) {
          const cached = safeGetLocalStorage<Company[]>('bug_clockify_cache_companies', []);
          const match = cached.find((c) => c.id === activeId);
          setCachedSrc(match?.logo_url || null);
          return;
        }
      }

      setCachedSrc(null);
    };

    resolveFromCache();

    const handleUpdate = (ev: Event) => {
      const updated = (ev as CustomEvent<Company>).detail;
      if (!updated) {
        if (fallbackToActiveCompany) resolveFromCache();
        return;
      }
      const matchesId = targetId && updated.id === targetId;
      const matchesName =
        targetName && updated.name.trim().toLowerCase() === targetName.trim().toLowerCase();
      if (matchesId || matchesName || (!targetId && !targetName && fallbackToActiveCompany)) {
        setCachedSrc(updated.logo_url || null);
        setHasError(false);
      }
    };

    window.addEventListener('bug-company-updated', handleUpdate);
    return () => window.removeEventListener('bug-company-updated', handleUpdate);
  }, [directSrc, targetId, targetName, fallbackToActiveCompany]);

  return {
    src: directSrc || cachedSrc,
    hasError,
    handleError: () => setHasError(true),
  };
}

interface CompanyLogoProps {
  company?: Pick<Company, 'id' | 'name' | 'logo_url'> | null;
  logoUrl?: string | null;
  companyId?: string;
  name?: string;
  size?: LogoSize;
  className?: string;
  iconClassName?: string;
  /** Activa animación propia al pasar el ratón por encima */
  interactive?: boolean;
  /** Dispara la animación breve de bienvenida al mostrar o cambiar de empresa */
  welcomeTrigger?: boolean;
}

/**
 * Muestra el logotipo corporativo (WebP/URL) de la empresa con ajuste contain
 * o el icono estándar Building2 si aún no tiene logotipo o falla la carga.
 * Si no recibe `logo_url` directo, intenta resolverlo por ID o nombre desde la caché local.
 * Opcionalmente activa animación propia (bienvenida al cambiar cliente + hover suave).
 */
export function CompanyLogo({
  company,
  logoUrl,
  companyId,
  name,
  size = 'sm',
  className = '',
  iconClassName = 'text-[#8E0E75]',
  interactive = false,
  welcomeTrigger = false,
}: CompanyLogoProps) {
  const targetName = name ?? company?.name;
  const alt = targetName || 'Empresa';
  const { src, hasError, handleError } = useResolvedCompanyLogoSrc({
    company,
    logoUrl,
    companyId,
    name,
  });

  const [isWelcoming, setIsWelcoming] = useState(false);

  const resolvedProfile = resolveLogoAnimationProfile(company, src, targetName);

  // Dispara una única animación de bienvenida limpia cuando cambia la empresa/logo
  useEffect(() => {
    if (!welcomeTrigger || !src || hasError) {
      setIsWelcoming(false);
      return;
    }

    setIsWelcoming(false);
    const durationMs = resolvedProfile.key === 'el-se7-restaurant' ? 2550 : 1450;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      setIsWelcoming(true);
      timeoutId = setTimeout(() => {
        setIsWelcoming(false);
      }, durationMs);
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [welcomeTrigger, src, hasError, company?.id, companyId, targetName, resolvedProfile.key]);

  if (src && !hasError) {
    if (!interactive && !welcomeTrigger) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          onError={handleError}
          className={`${IMG_SIZES[size]} object-contain rounded-xs shrink-0 ${className}`.trim()}
        />
      );
    }

    const profile = resolvedProfile;

    return (
      <span
        data-logo-profile={profile.key}
        className={`logo-anim-stage relative inline-flex items-center justify-center ${
          profile.accent === 'ember-sparks' ? 'overflow-visible hover:z-30' : 'overflow-hidden'
        } rounded-[inherit] shrink-0 ${
          IMG_SIZES[size]
        } ${interactive ? 'logo-anim-hoverable' : ''} ${
          isWelcoming ? 'logo-anim-welcome z-30' : ''
        } ${className}`.trim()}
      >
        {profile.motion === 'blade-slash' ? (
          <>
            {/* Imagen base intacta en reposo */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              onError={handleError}
              className="h-full w-full object-contain rounded-xs select-none logo-slash-base logo-motion-blade-slash"
            />
            {/* Mitad superior-izquierda separándose orgánicamente tras el espadazo */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-contain rounded-xs select-none opacity-0 mix-blend-multiply logo-slash-half-top"
              style={{ clipPath: 'polygon(0% 0%, 100% 0%, 100% 12%, 0% 88%)' }}
            />
            {/* Mitad inferior-derecha separándose orgánicamente tras el espadazo */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-contain rounded-xs select-none opacity-0 mix-blend-multiply logo-slash-half-bottom"
              style={{ clipPath: 'polygon(0% 88%, 100% 12%, 100% 100%, 0% 100%)' }}
            />
          </>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={alt}
            onError={handleError}
            className={`h-full w-full object-contain rounded-xs select-none logo-motion-${profile.motion}`}
          />
        )}
        <LogoAccentOverlay profile={profile} />
      </span>
    );
  }

  return <Building2 className={`${ICON_SIZES[size]} shrink-0 ${iconClassName} ${className}`.trim()} />;
}
