'use client';

import React, { useEffect, useState } from 'react';

export interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
  imgClassName?: string;
  showOnline?: boolean;
  isOnline?: boolean;
  alt?: string;
}

const SIZE_MAP: Record<string, { container: string; text: string; online: string }> = {
  xs: {
    container: 'h-6 w-6',
    text: 'text-[11px] font-black',
    online: 'h-1.5 w-1.5 ring-1',
  },
  sm: {
    container: 'h-8 w-8',
    text: 'text-xs font-black',
    online: 'h-2 w-2 ring-1.5',
  },
  md: {
    container: 'h-10 w-10 sm:h-11 sm:w-11',
    text: 'text-sm sm:text-base font-black',
    online: 'h-3 w-3 ring-2',
  },
  lg: {
    container: 'h-12 w-12',
    text: 'text-base font-black',
    online: 'h-3.5 w-3.5 ring-2',
  },
  xl: {
    container: 'h-16 w-16',
    text: 'text-xl font-black',
    online: 'h-4 w-4 ring-2',
  },
  '2xl': {
    container: 'h-24 w-24',
    text: 'text-3xl font-black',
    online: 'h-5 w-5 ring-2',
  },
};

function sanitizeAvatarSrc(src?: string | null): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  if (!trimmed || trimmed === '/abuela-avatar.png') return null;

  const isSafeDataImage = /^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  const isSafeHttpUrl = /^https?:\/\//i.test(trimmed);
  const isSafeLocalPath = trimmed.startsWith('/') && !trimmed.startsWith('//');

  return isSafeDataImage || isSafeHttpUrl || isSafeLocalPath ? trimmed : null;
}

export function UserAvatar({
  src,
  name,
  size = 'md',
  className = '',
  imgClassName = '',
  showOnline = false,
  isOnline = true,
  alt,
}: UserAvatarProps) {
  const [hasError, setHasError] = useState(false);
  const sizeConfig = SIZE_MAP[size] || SIZE_MAP.md;

  useEffect(() => {
    setHasError(false);
  }, [src]);

  // Obtiene la primera letra del nombre en mayúscula (ej. "Alejandro" -> "A")
  const firstLetter = name && name.trim().length > 0
    ? name.trim().charAt(0).toUpperCase()
    : 'U';

  const safeSrc = sanitizeAvatarSrc(src);
  // Si existe una fotografía válida cargada por el usuario, se renderiza la imagen.
  // En caso contrario, se muestra la primera letra del nombre sobre el degradado corporativo Brain Up.
  const hasCustomPhoto = Boolean(safeSrc && !hasError);

  return (
    <div
      className={`relative shrink-0 rounded-full select-none ${sizeConfig.container} ${className}`}
      title={name || 'Perfil de usuario'}
    >
      <div className="relative h-full w-full rounded-full overflow-hidden bg-gradient-to-tr from-[#191654] via-[#700B5C] to-[#8E0E75] flex items-center justify-center ring-2 ring-[#8E0E75]/25 shadow-2xs">
        {hasCustomPhoto && safeSrc ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={safeSrc}
            alt={alt || name || 'Foto de perfil'}
            className={`h-full w-full object-cover object-center ${imgClassName}`}
            onError={() => setHasError(true)}
          />
        ) : (
          <span className={`text-white font-black uppercase leading-none select-none ${sizeConfig.text}`}>
            {firstLetter}
          </span>
        )}
      </div>

      {showOnline && (
        <span
          className={`absolute bottom-0 right-0 rounded-full ring-white ${
            isOnline ? 'bg-emerald-500' : 'bg-slate-400'
          } ${sizeConfig.online}`}
          title={isOnline ? 'En línea' : 'Desconectado'}
        />
      )}
    </div>
  );
}
