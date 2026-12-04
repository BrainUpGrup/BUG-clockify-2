'use client';

import React, { useMemo } from 'react';
import {
  AlertCircle,
  Brain,
  Building2,
  CheckCircle2,
  Shield,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { Company } from '@/types/database';
import { AppSelect, SelectOption } from '@/components/ui/app-select';
import { CompanyLogo } from '@/components/ui/company-logo';
import { useLogoTheme } from '@/lib/logo-color';
import { SmartPredictionResult } from '@/lib/smart-company-predictor';

interface CompanyHeroBannerProps {
  companies: Company[];
  selectedCompanyId: string;
  onSelectCompany: (companyId: string) => void;
  disabled?: boolean;
  smartModeEnabled?: boolean;
  onToggleSmartMode?: (enabled: boolean) => void;
  predictionResult?: SmartPredictionResult | null;
  selectionSource?: 'smart' | 'manual';
  onApplyTopPrediction?: () => void;
}

export function CompanyHeroBanner({
  companies,
  selectedCompanyId,
  onSelectCompany,
  disabled = false,
  smartModeEnabled = false,
  onToggleSmartMode,
  predictionResult = null,
  selectionSource = 'manual',
  onApplyTopPrediction,
}: CompanyHeroBannerProps) {
  const selectedCompany = companies.find((c) => c.id === selectedCompanyId);
  const activeCompanies = useMemo(() => companies.filter((c) => c.is_active), [companies]);

  const predictions = predictionResult?.predictions || [];
  const topPrediction = predictionResult?.topPrediction || null;
  const topChips = predictions.slice(0, 4);

  const predictionById = useMemo(() => {
    const map = new Map<string, (typeof predictions)[number]>();
    for (const p of predictions) {
      map.set(p.company.id, p);
    }
    return map;
  }, [predictions]);

  const selectedPrediction = selectedCompany ? predictionById.get(selectedCompany.id) || null : null;
  const isShowingSmartSelection =
    Boolean(selectedCompany) && smartModeEnabled && selectionSource === 'smart' && Boolean(selectedPrediction);

  // Cuando Modo Inteligente está activo, los clientes más probables aparecen primero en el desplegable
  const selectOptions: SelectOption[] = useMemo(() => {
    const baseOption: SelectOption = { value: '', label: 'Sin empresa' };

    if (smartModeEnabled && predictions.length > 0) {
      const predictedIds = new Set(predictions.map((p) => p.company.id));
      const predictedOpts: SelectOption[] = predictions.map((p, idx) => ({
        value: p.company.id,
        label:
          p.company.client_type === 'cuota'
            ? `${p.company.name} [Cuota: ${p.company.monthly_hours_quota}h]`
            : `${p.company.name} [Puntual]`,
        icon: <CompanyLogo company={p.company} size="sm" />,
        badge: `${p.confidencePercent}% · ${p.shortTag}`,
        badgeHighlight: idx === 0,
      }));

      const remainingOpts: SelectOption[] = activeCompanies
        .filter((c) => !predictedIds.has(c.id))
        .map((c) => ({
          value: c.id,
          label:
            c.client_type === 'cuota'
              ? `${c.name} [Cuota: ${c.monthly_hours_quota}h]`
              : `${c.name} [Puntual]`,
          icon: <CompanyLogo company={c} size="sm" />,
        }));

      return [baseOption, ...predictedOpts, ...remainingOpts];
    }

    return [
      baseOption,
      ...activeCompanies.map((c) => ({
        value: c.id,
        label:
          c.client_type === 'cuota'
            ? `${c.name} [Cuota: ${c.monthly_hours_quota}h]`
            : `${c.name} [Puntual]`,
        icon: <CompanyLogo company={c} size="sm" />,
      })),
    ];
  }, [activeCompanies, predictions, smartModeEnabled]);

  const hasCompany = !!selectedCompany;
  const logoTheme = useLogoTheme(hasCompany ? selectedCompany?.logo_url : null);
  const activeTheme = hasCompany ? logoTheme : null;

  return (
    <div
      style={
        activeTheme
          ? {
              background: activeTheme.bannerGradient,
              borderColor: activeTheme.borderColor,
              boxShadow: activeTheme.boxShadow,
            }
          : undefined
      }
      className={`w-full relative rounded-2xl border-2 p-5 sm:p-7 lg:p-8 shadow-md transition-all duration-300 ${
        hasCompany
          ? activeTheme
            ? ''
            : 'border-[#8E0E75] bg-gradient-to-r from-[#E3D2EB] via-[#D5BCE3] to-[#E3D2EB] shadow-[#8E0E75]/10'
          : 'border-[#D8CFF0] bg-gradient-to-r from-[#F8F6FC] via-white to-[#F8F6FC] shadow-slate-200/40'
      }`}
    >
      {/* Badge flotante superior de cliente fijado / predicción inteligente / sin empresa */}
      <div
        style={activeTheme ? { backgroundColor: activeTheme.badgeBg } : undefined}
        title={isShowingSmartSelection ? selectedPrediction?.detailTooltip : undefined}
        className={`absolute -top-3.5 left-8 flex items-center gap-1.5 text-white text-xs sm:text-sm font-black uppercase tracking-tight px-4 py-1 rounded-full shadow-md transition-colors duration-300 ${
          hasCompany ? (activeTheme ? '' : 'bg-[#8E0E75]') : 'bg-[#191654]'
        }`}
      >
        {isShowingSmartSelection && selectedPrediction ? (
          <>
            <Brain className="h-3.5 w-3.5" />
            <span>Modo Inteligente · Predicción ({selectedPrediction.confidencePercent}%)</span>
          </>
        ) : hasCompany ? (
          <>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Cliente Activo (Fijado)</span>
          </>
        ) : (
          <>
            <AlertCircle className="h-3.5 w-3.5 text-amber-300" />
            <span>Sin Cliente Fijado</span>
          </>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pt-2 sm:pt-0">
        {/* Lado izquierdo: Hueco para Logo + Nombre Gigante + Cuota + Razón Predictiva */}
        <div className="flex items-center gap-5 sm:gap-6 flex-1 min-w-0">
          {/* HUECO PARA EL LOGO */}
          <div
            style={activeTheme ? { borderColor: activeTheme.borderColor } : undefined}
            className={`group/hero-logo relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 rounded-2xl border-2 bg-white flex flex-col items-center justify-center p-2 shadow-xs transition-all ${
              hasCompany
                ? activeTheme
                  ? ''
                  : 'border-[#8E0E75]'
                : 'border-[#D8CFF0] hover:border-[#8E0E75]'
            }`}
          >
            {selectedCompany?.logo_url ? (
              <CompanyLogo
                company={selectedCompany}
                size="lg"
                interactive
                welcomeTrigger
                className="h-full w-full rounded-xl"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center">
                <Building2 className={`h-8 w-8 ${hasCompany ? 'text-[#8E0E75]/70' : 'text-slate-400'}`} />
                <span
                  className={`text-[11px] font-black uppercase tracking-tight leading-none mt-1 ${
                    hasCompany ? 'text-[#8E0E75]' : 'text-slate-400'
                  }`}
                >
                  {hasCompany ? 'LOGO' : 'VACÍO'}
                </span>
              </div>
            )}
          </div>

          {/* Nombre de la Empresa y tipo de cuota */}
          <div className="min-w-0 flex-1">
            <h2
              style={activeTheme ? { color: activeTheme.titleColor } : undefined}
              className={`text-2xl sm:text-3xl font-black tracking-tight truncate leading-tight transition-colors duration-300 ${
                hasCompany ? (activeTheme ? '' : 'text-[#191654]') : 'text-[#4A4A4A]'
              }`}
            >
              {selectedCompany?.name || 'Sin empresa'}
            </h2>

            <div className="flex items-center gap-2.5 mt-2 flex-wrap">
              {hasCompany ? (
                <>
                  {selectedCompany.client_type === 'cuota' ? (
                    <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white border-2 border-emerald-300 text-emerald-800 text-xs sm:text-sm font-extrabold uppercase tracking-tight shadow-2xs">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Cuota Mensual: {selectedCompany.monthly_hours_quota}h Pactadas
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white border-2 border-slate-300 text-[#4A4A4A] text-xs sm:text-sm font-extrabold uppercase tracking-tight shadow-2xs">
                      <Shield className="h-4 w-4 text-[#4A4A4A]" />
                      Cliente Puntual
                    </span>
                  )}

                  {smartModeEnabled && selectedPrediction && (
                    <span
                      title={selectedPrediction.detailTooltip}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 border-2 border-[#D8CFF0] text-[#191654] text-xs font-extrabold shadow-2xs"
                    >
                      <TrendingUp className="h-3.5 w-3.5 text-[#8E0E75] shrink-0" />
                      <span>{selectedPrediction.primaryReason}</span>
                    </span>
                  )}
                </>
              ) : (
                <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-amber-50 border-2 border-amber-300 text-[#191654] text-xs sm:text-sm font-extrabold shadow-xs">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>
                    Selecciona un cliente para comenzar a contabilizar tus horas por cliente
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lado derecho: Selector + Interruptor compacto de Modo Inteligente */}
        <div
          style={activeTheme ? { borderColor: activeTheme.dividerColor } : undefined}
          className={`sm:w-80 lg:w-96 shrink-0 border-t sm:border-t-0 sm:border-l-2 pt-4 sm:pt-0 sm:pl-6 ${
            hasCompany ? (activeTheme ? '' : 'border-[#8E0E75]/25') : 'border-[#D8CFF0]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <label
              style={activeTheme ? { color: activeTheme.labelColor } : undefined}
              className={`text-xs sm:text-sm font-extrabold uppercase tracking-tight flex items-center gap-1.5 ${
                activeTheme ? '' : 'text-[#8E0E75]'
              }`}
            >
              <Building2
                style={activeTheme ? { color: activeTheme.labelColor } : undefined}
                className={`h-4 w-4 ${activeTheme ? '' : 'text-[#8E0E75]'}`}
              />
              <span>{hasCompany ? 'Cambiar Cliente:' : 'Seleccionar Cliente:'}</span>
            </label>

            {onToggleSmartMode && (
              <button
                type="button"
                onClick={() => onToggleSmartMode(!smartModeEnabled)}
                aria-pressed={smartModeEnabled}
                title={
                  smartModeEnabled
                    ? 'Modo Inteligente activado: predice el cliente más probable según tus tendencias semanales, franja horaria y últimos usos. Clic para desactivar.'
                    : 'Activar Modo Inteligente para predecir automáticamente tu cliente más probable.'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-tight border transition-all cursor-pointer shadow-2xs shrink-0 ${
                  smartModeEnabled
                    ? 'bg-[#8E0E75] text-white border-[#8E0E75] hover:bg-[#700B5C]'
                    : 'bg-white/95 text-[#4A4A4A] border-[#D8CFF0] hover:border-[#8E0E75] hover:text-[#8E0E75]'
                }`}
              >
                <Brain className="h-3.5 w-3.5" />
                <span>Inteligente: {smartModeEnabled ? 'ON' : 'OFF'}</span>
              </button>
            )}
          </div>

          <AppSelect
            value={selectedCompanyId}
            onChange={onSelectCompany}
            disabled={disabled}
            placeholder="Sin empresa"
            ariaLabel="Seleccionar cliente"
            searchable
            icon={!hasCompany ? <Building2 className="h-4 w-4 text-[#8E0E75]" /> : undefined}
            options={selectOptions}
            className="w-full text-sm sm:text-base font-bold"
          />
        </div>
      </div>

      {/* Franja compacta de Predicciones Inteligentes (1 clic para saltar al cliente probable) */}
      {smartModeEnabled && (
        <div
          style={activeTheme ? { borderColor: activeTheme.dividerColor } : undefined}
          className={`mt-4 pt-3.5 border-t flex flex-wrap items-center justify-between gap-2.5 ${
            hasCompany ? (activeTheme ? '' : 'border-[#8E0E75]/20') : 'border-[#D8CFF0]'
          }`}
        >
          {predictionResult?.hasEnoughData && topChips.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                <span
                  style={activeTheme ? { color: activeTheme.labelColor } : undefined}
                  className={`inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider shrink-0 ${
                    activeTheme ? '' : 'text-[#8E0E75]'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Probables ahora ({predictionResult.contextLabel}):</span>
                </span>

                {topChips.map((pred, idx) => {
                  const isCurrent = pred.company.id === selectedCompanyId;
                  return (
                    <button
                      key={pred.company.id}
                      type="button"
                      disabled={disabled || isCurrent}
                      onClick={() => onSelectCompany(pred.company.id)}
                      title={pred.detailTooltip}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-extrabold border transition-all ${
                        isCurrent
                          ? 'bg-[#8E0E75] text-white border-[#8E0E75] shadow-xs cursor-default'
                          : disabled
                          ? 'bg-white/70 text-slate-400 border-[#D8CFF0] cursor-not-allowed opacity-60'
                          : 'bg-white/95 hover:bg-white text-[#191654] border-[#D8CFF0] hover:border-[#8E0E75] hover:text-[#8E0E75] cursor-pointer shadow-2xs hover:shadow-xs'
                      }`}
                    >
                      <CompanyLogo company={pred.company} size="xs" />
                      <span className="max-w-[140px] truncate">{pred.company.name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                          isCurrent
                            ? 'bg-white/20 text-white'
                            : idx === 0
                            ? 'bg-[#8E0E75]/12 text-[#8E0E75]'
                            : 'bg-[#F8F6FC] text-[#4A4A4A]'
                        }`}
                      >
                        {pred.confidencePercent}%
                      </span>
                    </button>
                  );
                })}
              </div>

              {topPrediction &&
                topPrediction.company.id !== selectedCompanyId &&
                onApplyTopPrediction &&
                !disabled && (
                  <button
                    type="button"
                    onClick={onApplyTopPrediction}
                    title={topPrediction.detailTooltip}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white hover:bg-[#FAF8FD] text-[#8E0E75] border-2 border-[#8E0E75]/40 hover:border-[#8E0E75] text-[11px] font-black uppercase tracking-tight transition-all cursor-pointer shadow-2xs shrink-0"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Ir al #1 ({topPrediction.company.name})</span>
                  </button>
                )}
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#4A4A4A]">
              <Brain className="h-4 w-4 text-[#8E0E75] shrink-0" />
              <span>
                Modo Inteligente activo: aprenderá tus tendencias semanales, franjas horarias y últimos usos al registrar tus primeras horas.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
