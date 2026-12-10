'use client';

import React from 'react';
import { SelectOption } from '@/components/ui/app-select';
import { CompanyLogo, useResolvedCompanyLogoSrc } from '@/components/ui/company-logo';
import type { AccessPortfolioItem } from '@/components/client-area/client-access-manager';
import type { ClientQueueUpload } from '@/types/client-area';

export type PortfolioCompany = AccessPortfolioItem;

export interface EnrichedQueueItem extends ClientQueueUpload {
  company_name?: string;
  client_code?: string;
}

export interface FichaFormState {
  client_code: string;
  legal_name: string;
  cif: string;
  fiscal_address: string;
  postal_code: string;
  city: string;
  province: string;
  billing_email: string;
  notifications_email: string;
  internal_inbox_email: string;
  account_manager: string;
  internal_notes: string;
}

export interface InterlocutorFormState {
  full_name: string;
  email: string;
  job_title: string;
  phone: string;
}

export interface PreviewTargetState {
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentUrl: string;
  folderPath?: string;
}

export interface DirectCredentialsState {
  email: string;
  password: string;
  loginUrl: string;
}

export function getCompanyMonogram(name: string): string {
  const words = (name || 'EM').trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function CompanyAvatarTile({
  companyId,
  name,
  logoUrl,
  variant = 'card',
}: {
  companyId: string;
  name: string;
  logoUrl?: string | null;
  variant?: 'card' | 'row';
}) {
  const { src, hasError } = useResolvedCompanyLogoSrc({ companyId, name, logoUrl });
  const boxCls = variant === 'card' ? 'w-16 h-16 rounded-2xl' : 'w-11 h-11 rounded-xl';
  const textCls = variant === 'card' ? 'text-xl' : 'text-sm';

  if (src && !hasError) {
    return (
      <div
        className={`${boxCls} bg-white border border-[#EAE4F7] p-2 flex items-center justify-center shrink-0 shadow-xs overflow-visible`}
      >
        <CompanyLogo
          companyId={companyId}
          name={name}
          logoUrl={logoUrl}
          size="lg"
          interactive
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxCls} bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white ${textCls} font-extrabold flex items-center justify-center shrink-0 shadow-xs select-none`}
    >
      {getCompanyMonogram(name)}
    </div>
  );
}

export const PERIOD_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todo el historial' },
  { value: 'today', label: 'Hoy' },
  { value: '7d', label: 'Últimos 7 días' },
  { value: '30d', label: 'Últimos 30 días' },
  { value: 'month', label: 'Mes actual' },
];

export const MOVEMENT_FILTER_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todos los movimientos' },
  { value: 'uploads', label: 'Subidas (cola y cliente)' },
  { value: 'published', label: 'Publicaciones y republicaciones' },
  { value: 'downloads', label: 'Descargas (iniciadas / completadas)' },
  { value: 'lifecycle', label: 'Caducidades y retiradas' },
  { value: 'emails', label: 'Correos y recordatorios' },
  { value: 'account', label: 'Carpetas y cambios de interlocutor' },
];

export const ACTOR_PARTY_OPTIONS: SelectOption[] = [
  { value: 'all', label: 'Todos (Brain Up y Cliente)' },
  { value: 'brainup', label: 'Brain Up Grup' },
  { value: 'client', label: 'Cliente' },
  { value: 'system', label: 'Sistema automático' },
];

export const EXPIRY_CHANGE_OPTIONS: SelectOption[] = [
  { value: '24h', label: '24 horas' },
  { value: '7d', label: '7 días' },
  { value: '1m', label: '1 mes' },
  { value: 'indefinite', label: 'Indefinido' },
];
