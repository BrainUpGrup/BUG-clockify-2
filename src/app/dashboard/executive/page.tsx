'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Flag,
  FolderCheck,
  Gauge,
  LayoutDashboard,
  Radar,
  RefreshCw,
  Send,
  Server,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { isSuperAdminEmail } from '@/lib/admin-identity';
import { useRealtimeSignal } from '@/hooks/use-realtime-signal';
import { AppSelect } from '@/components/ui/app-select';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { UserAvatar } from '@/components/ui/user-avatar';
import { notify } from '@/lib/feedback';
import { getQuotaPhaseInfo } from '@/lib/quota-math';
import { formatMinutes } from '@/lib/utils';
import type { ExecutiveChartGranularity, ExecutiveOverviewResponse, ExecutiveViewTab } from '@/types/executive';
import { ExecutiveLiveRadar } from '@/components/executive/executive-live-radar';
import { ExecutiveInactivePanel } from '@/components/executive/executive-inactive-panel';
import {
  ExecutiveQuotasTrends,
  QuotaHealthDonut,
  WeeklyComparisonChart,
} from '@/components/executive/executive-quotas-trends';
import { ExecutiveEcosystemPanel } from '@/components/executive/executive-ecosystem-panel';
import {
  SendCoordinatorAlertModal,
  WatchlistNoteModal,
  type AlertModalInitialState,
  type WatchlistModalTarget,
} from '@/components/executive/executive-action-modals';

function buildRecentMonthOptions(): Array<{ value: string; label: string }> {
  const now = new Date();
  const options: Array<{ value: string; label: string }> = [];
  const fmt = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' });
  for (let i = 0; i < 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const rawLabel = fmt.format(d);
    options.push({
      value: key,
      label: rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1),
    });
  }
  return options;
}

export default function ExecutiveDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const monthOptions = useMemo(() => buildRecentMonthOptions(), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(monthOptions[0].value);
  const [inactiveDays, setInactiveDays] = useState<number>(15);
  const [activeTab, setActiveTab] = useState<ExecutiveViewTab>('overview');
  const [chartGranularity, setChartGranularity] = useState<ExecutiveChartGranularity>('day');

  const [data, setData] = useState<ExecutiveOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modales de acción rápida de Dirección
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertModalInitial, setAlertModalInitial] = useState<AlertModalInitialState | null>(null);
  const [watchlistTarget, setWatchlistTarget] = useState<WatchlistModalTarget | null>(null);

  const canAccess = Boolean(
    user && (user.role === 'superadmin' || isSuperAdminEmail(user.email))
  );

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (!canAccess) {
      router.replace(
        user.role === 'admin'
          ? '/dashboard/admin'
          : user.role === 'coordinator'
          ? '/dashboard/coordinator'
          : '/dashboard/employee'
      );
    }
  }, [authLoading, user, canAccess, router]);

  const loadOverview = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!canAccess) return;
      if (opts?.silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetch(
          `/api/executive/overview?month=${encodeURIComponent(selectedMonth)}&inactiveDays=${inactiveDays}`,
          { cache: 'no-store' }
        );
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json?.error || 'No se pudo cargar el panel ejecutivo.');
          return;
        }
        setData(json as ExecutiveOverviewResponse);
      } catch {
        setErrorMsg('Error de red al consultar la Torre de Control.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canAccess, selectedMonth, inactiveDays]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Suscripción WebSocket en tiempo real: se refresca al instante cuando alguien inicia/para cronómetro
  const radarSocketStatus = useRealtimeSignal({
    userId: user?.id,
    channelKey: 'executive',
    enabled: Boolean(user?.id && canAccess),
    onSignal: () => {
      loadOverview({ silent: true });
    },
    onReconnect: () => {
      loadOverview({ silent: true });
    },
  });

  // Refresco al volver a la pestaña + respaldo conservador solo si WebSocket está en fallback
  useEffect(() => {
    if (!canAccess) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadOverview({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    const intervalMs = radarSocketStatus === 'subscribed' ? 30000 : 12000;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadOverview({ silent: true });
      }
    }, intervalMs);

    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [canAccess, loadOverview, radarSocketStatus]);

  const openAlertModal = useCallback((initial?: AlertModalInitialState) => {
    setAlertModalInitial(initial || null);
    setAlertModalOpen(true);
  }, []);

  const handleRemoveWatchlist = useCallback(
    async (companyId: string) => {
      try {
        const res = await fetch(
          `/api/executive/watchlist?companyId=${encodeURIComponent(companyId)}`,
          { method: 'DELETE' }
        );
        if (res.ok) {
          notify('Cliente retirado de la lista de seguimiento.', { type: 'success' });
          loadOverview({ silent: true });
        }
      } catch {
        notify('No se pudo retirar el seguimiento.', { type: 'error' });
      }
    },
    [loadOverview]
  );

  if (authLoading || !canAccess) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#F8F6FC] min-h-[70vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D8CFF0] border-t-[#8E0E75]" />
          <p className="text-xs font-extrabold uppercase tracking-wider text-[#191654]">
            Cargando Torre de Control...
          </p>
        </div>
      </div>
    );
  }

  const kpis = data?.kpis;
  const trends = data?.trends;
  const quotaRiskTotal =
    (kpis?.quotaOverCount || 0) + (kpis?.quotaLimitCount || 0) + (kpis?.quotaAlertCount || 0);

  return (
    <div className="flex-1 flex flex-col bg-[#F8F6FC] font-sans w-full">
      <main className="page-transition flex-1 w-full max-w-none px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* 1. CABECERA EJECUTIVA EN DEGRADADO CORPORATIVO (DM-13) */}
        <header className="relative z-30 rounded-3xl bg-gradient-to-r from-[#191654] via-[#4A1263] to-[#8E0E75] text-white p-6 sm:p-7 shadow-lg">
          <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs border border-white/25 text-xs font-extrabold uppercase tracking-wider">
                  <Radar className="h-4 w-4 text-[#D8CFF0]" />
                  Torre de Control · Superadmin
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#3BB54A]/25 border border-[#3BB54A]/50 text-xs font-extrabold uppercase tracking-wider text-white">
                  <span className="h-2 w-2 rounded-full bg-[#3BB54A] animate-pulse" />
                  {radarSocketStatus === 'subscribed' ? 'Tiempo real conectado' : 'Pulso activo'}
                </span>
                {data?.generatedAt && (
                  <span className="text-xs text-white/75 font-semibold tabular-nums">
                    Actualizado:{' '}
                    {new Date(data.generatedAt).toLocaleTimeString('es-ES', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
                VISIÓN EJECUTIVA <span className="text-[#E9D5FF]">BRAIN UP</span>
              </h1>
              <p className="text-sm text-white/85 max-w-2xl">
                Supervisión ágil en tiempo real del equipo en marcha, clientes desatendidos, salud de cuotas y alertas críticas del ecosistema.
              </p>
            </div>

            {/* Controles ejecutivos de cabecera */}
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="w-56">
                <AppSelect
                  value={selectedMonth}
                  onChange={setSelectedMonth}
                  options={monthOptions}
                  ariaLabel="Mes de análisis"
                  searchable={false}
                  maxVisibleOptions={3}
                  className="text-sm font-bold text-[#191654]"
                />
              </div>

              <button
                type="button"
                onClick={() => loadOverview({ silent: true })}
                disabled={isRefreshing}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider transition-all cursor-pointer"
                title="Actualizar métricas ahora"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refrescar</span>
              </button>

              <button
                type="button"
                onClick={() => openAlertModal()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#F8F6FC] text-[#8E0E75] text-xs sm:text-sm font-black uppercase tracking-wider shadow-md transition-all cursor-pointer"
              >
                <Send className="h-4 w-4" />
                <span>Avisar a Coordinación</span>
              </button>
            </div>
          </div>
        </header>

        {/* Aviso claro si falta crear active_timers o tablas ejecutivas en Supabase */}
        {data && (!data.tablesStatus.activeTimers || !data.tablesStatus.watchlist || !data.tablesStatus.alerts) && (
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 px-5 py-3.5 flex items-center gap-3 text-sm text-amber-900">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <span>
              {!data.tablesStatus.activeTimers ? (
                <>
                  <strong>El Radar en Vivo está esperando la tabla <code className="font-mono">public.active_timers</code> en Supabase.</strong>{' '}
                  Ejecuta{' '}
                  <code className="font-mono font-bold bg-white/80 px-1.5 py-0.5 rounded">
                    supabase/migrations/0021_migration_superadmin_role.sql
                  </code>{' '}
                  en Supabase SQL Editor para activarla al instante.
                </>
              ) : (
                <>
                  Para persistir clientes en seguimiento e historial de avisos en Supabase, ejecuta las migraciones{' '}
                  <code className="font-mono font-bold bg-white/80 px-1.5 py-0.5 rounded">
                    supabase/migrations/0020_migration_app_chief_role.sql
                  </code>{' '}
                  y{' '}
                  <code className="font-mono font-bold bg-white/80 px-1.5 py-0.5 rounded">
                    supabase/migrations/0021_migration_superadmin_role.sql
                  </code>
                  .
                </>
              )}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl bg-red-50 border-2 border-red-200 px-5 py-4 text-sm font-bold text-red-700">
            {errorMsg}
          </div>
        )}

        {/* 2. FRANJA DE 5 KPIs EJECUTIVOS GRANDES Y CLICABLES (DM-17) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
          {/* KPI 1: Trabajando ahora */}
          <button
            type="button"
            onClick={() => setActiveTab('radar')}
            className={`text-left rounded-2xl bg-white border-2 p-5 transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between gap-3 ${
              activeTab === 'radar' ? 'border-[#8E0E75] ring-2 ring-[#8E0E75]/15' : 'border-[#D8CFF0] hover:border-[#8E0E75]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                Trabajando ahora
              </span>
              <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 text-[#3BB54A] flex items-center justify-center">
                <Activity className="h-5 w-5" />
              </div>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-3xl font-black text-[#191654] tabular-nums leading-none">
                  {kpis?.liveWorkersCount ?? 0}
                  <span className="text-base font-bold text-slate-400">
                    /{kpis?.totalTeamCount ?? 0}
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#3BB54A] mt-1.5">
                  Cronómetros en vivo
                </p>
              </div>
              {data && data.liveRadar.length > 0 && (
                <div className="flex -space-x-2">
                  {data.liveRadar.slice(0, 4).map((w) => (
                    <UserAvatar
                      key={w.userId}
                      src={w.avatarUrl}
                      name={w.fullName}
                      size="sm"
                      className="ring-2 ring-white"
                    />
                  ))}
                </div>
              )}
            </div>
          </button>

          {/* KPI 2: Empresas sin actividad */}
          <button
            type="button"
            onClick={() => setActiveTab('inactive')}
            className={`text-left rounded-2xl bg-white border-2 p-5 transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between gap-3 ${
              activeTab === 'inactive' ? 'border-[#8E0E75] ring-2 ring-[#8E0E75]/15' : 'border-[#D8CFF0] hover:border-[#8E0E75]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                Empresas sin actividad
              </span>
              <div className="h-10 w-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
                <CalendarClock className="h-5 w-5" />
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-[#191654] tabular-nums leading-none">
                {kpis?.inactiveCompaniesCount ?? 0}
              </div>
              <p className="text-xs font-semibold text-amber-700 mt-1.5 tabular-nums">
                Umbral &gt;= {inactiveDays}d · {kpis?.inactiveCuotaCount ?? 0} con cuota
              </p>
            </div>
          </button>

          {/* KPI 3: Estado de cuotas en vigilancia */}
          <button
            type="button"
            onClick={() => setActiveTab('quotas')}
            className={`text-left rounded-2xl bg-white border-2 p-5 transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between gap-3 ${
              activeTab === 'quotas' ? 'border-[#8E0E75] ring-2 ring-[#8E0E75]/15' : 'border-[#D8CFF0] hover:border-[#8E0E75]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                Cuotas en alerta
              </span>
              <div className="h-10 w-10 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center">
                <Gauge className="h-5 w-5" />
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-red-700 tabular-nums leading-none">
                {quotaRiskTotal}
              </div>
              <p className="text-xs font-semibold text-[#4A4A4A] mt-1.5 tabular-nums">
                {kpis?.quotaOverCount ?? 0} PASADOS · {kpis?.quotaLimitCount ?? 0} Al límite · {kpis?.quotaAlertCount ?? 0} Alerta
              </p>
            </div>
          </button>

          {/* KPI 4: Alertas transversales del ecosistema */}
          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`text-left rounded-2xl bg-white border-2 p-5 transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between gap-3 ${
              activeTab === 'alerts' ? 'border-[#8E0E75] ring-2 ring-[#8E0E75]/15' : 'border-[#D8CFF0] hover:border-[#8E0E75]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                Alertas ecosistema
              </span>
              <div className="h-10 w-10 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <div>
              <div className="text-3xl font-black text-red-600 tabular-nums leading-none">
                {kpis?.ecosystemAlertsCount ?? 0}
              </div>
              <p className="text-xs font-semibold text-[#4A4A4A] mt-1.5 tabular-nums">
                Hosting · Storage · Schedule
              </p>
            </div>
          </button>

          {/* KPI 5: Tendencia mensual */}
          <button
            type="button"
            onClick={() => setActiveTab('quotas')}
            className="text-left rounded-2xl bg-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] p-5 transition-all cursor-pointer shadow-xs hover:shadow-md flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                Horas del mes
              </span>
              <div className="h-10 w-10 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] text-[#191654] flex items-center justify-center">
                {trends && (trends.deltaPercent ?? 0) < 0 ? (
                  <TrendingDown className="h-5 w-5 text-amber-600" />
                ) : (
                  <TrendingUp className="h-5 w-5 text-[#3BB54A]" />
                )}
              </div>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-[#191654] tabular-nums leading-none">
                  {formatMinutes(trends?.currentTotalMinutes || 0)}
                </span>
                {trends?.deltaPercent !== null && trends?.deltaPercent !== undefined && (
                  <span
                    className={`text-xs font-extrabold px-2 py-0.5 rounded-md tabular-nums ${
                      trends.deltaPercent >= 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {trends.deltaPercent >= 0 ? `+${trends.deltaPercent}%` : `${trends.deltaPercent}%`}
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold text-[#4A4A4A] mt-1.5 tabular-nums">
                Puntuales / Extras: {formatMinutes(trends?.currentPuntualMinutes || 0)}
              </p>
            </div>
          </button>
        </section>

        {/* 3. NAVEGACIÓN DE VISTAS CON PASTILLA DESLIZANTE (DM-02, DM-15) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <AppSlideTabs<ExecutiveViewTab>
            value={activeTab}
            onChange={setActiveTab}
            variant="gradient"
            size="md"
            surface="white"
            options={[
              {
                value: 'overview',
                label: 'Panorámica',
                icon: <LayoutDashboard className="h-4 w-4" />,
              },
              {
                value: 'radar',
                label: 'Radar en Vivo',
                icon: <Radar className="h-4 w-4" />,
                badge: kpis?.liveWorkersCount ?? 0,
                badgeTone: 'green',
              },
              {
                value: 'inactive',
                label: 'Sin Actividad',
                icon: <CalendarClock className="h-4 w-4" />,
                badge: kpis?.inactiveCompaniesCount ?? 0,
                badgeTone: 'rose',
              },
              {
                value: 'quotas',
                label: 'Cuotas y Tendencias',
                icon: <Gauge className="h-4 w-4" />,
                badge: quotaRiskTotal,
                badgeTone: 'plum',
              },
              {
                value: 'alerts',
                label: 'Alertas y Avisos',
                icon: <Bell className="h-4 w-4" />,
                badge: kpis?.ecosystemAlertsCount ?? 0,
                badgeTone: 'rose',
              },
            ]}
          />

          {kpis && kpis.watchlistCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#191654] text-white text-xs font-extrabold uppercase tracking-wider shadow-xs hover:opacity-95 transition-opacity cursor-pointer self-start sm:self-auto"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>{kpis.watchlistCount} en Seguimiento</span>
            </button>
          )}
        </div>

        {/* 4. CONTENIDO DINÁMICO DE LA VISTA ACTIVA */}
        {isLoading && !data ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="h-80 rounded-3xl bg-white border-2 border-[#D8CFF0] animate-pulse" />
            <div className="h-80 rounded-3xl bg-white border-2 border-[#D8CFF0] animate-pulse" />
          </div>
        ) : data ? (
          <div key={activeTab} className="tab-transition space-y-6">
            {activeTab === 'overview' && (() => {
              const topCriticalQuotas = data.quotaTrafficLight.items
                .filter(
                  (i) =>
                    i.status === 'over' ||
                    i.status === 'limit' ||
                    i.status === 'alert' ||
                    i.status === 'exact'
                )
                .slice(0, 3);

              return (
                <div className="space-y-6">
                  {/* Fila 1 Panorámica: Radar en Vivo y Salud de Cuotas con altura y anchura idénticas */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
                    <ExecutiveLiveRadar
                      liveRadar={data.liveRadar}
                      idleTeam={data.idleTeam}
                      totalTeamCount={data.kpis.totalTeamCount}
                      tableReady={data.tablesStatus.activeTimers}
                      compact={true}
                      className="h-full"
                      onViewAll={() => setActiveTab('radar')}
                      onAlertCompany={openAlertModal}
                    />

                    {/* Semáforo de Cuotas Resumen */}
                    <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col gap-5 h-full">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
                        <div className="flex items-center gap-3.5">
                          <div className="h-12 w-12 rounded-2xl bg-[#F8F6FC] border-2 border-[#D8CFF0] text-[#8E0E75] flex items-center justify-center shrink-0">
                            <Gauge className="h-6 w-6" />
                          </div>
                          <div>
                            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                              SALUD DE <span className="text-[#8E0E75]">CUOTAS</span>
                            </h2>
                            <p className="text-xs sm:text-sm text-[#4A4A4A] tabular-nums mt-0.5">
                              Ritmo laboral esperado hoy: {data.quotaTrafficLight.expectedPacePercent}%
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('quotas')}
                          className="px-4 py-2 rounded-xl border-[1.5px] border-[#8E0E75] bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer shrink-0"
                        >
                          Detalle
                        </button>
                      </div>

                      <div className="flex-1 flex flex-col justify-between gap-4">
                        <QuotaHealthDonut
                          isEndOrClosedMonth={data.quotaTrafficLight.isEndOrClosedMonth}
                          overCount={data.quotaTrafficLight.overCount}
                          limitCount={data.quotaTrafficLight.limitCount}
                          alertCount={data.quotaTrafficLight.alertCount}
                          exactCount={data.quotaTrafficLight.exactCount}
                          onPaceCount={data.quotaTrafficLight.onPaceCount}
                          inProgressCount={data.quotaTrafficLight.inProgressCount}
                          perfectCount={data.quotaTrafficLight.perfectCount}
                        />

                        {topCriticalQuotas.length === 0 ? (
                          <div className="flex-1 flex items-center justify-center gap-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 px-4 py-5 text-sm font-bold text-emerald-800">
                            <CheckCircle2 className="h-5 w-5 text-[#3BB54A] shrink-0" />
                            <span>
                              {data.quotaTrafficLight.isEndOrClosedMonth
                                ? 'Todas las cuotas cerradas están en estado Perfecto.'
                                : 'Todas las cuotas activas están en estado En proceso o En ritmo.'}
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {topCriticalQuotas.map((item) => {
                              const phase = getQuotaPhaseInfo(
                                item.percent,
                                item.deltaMin,
                                data.quotaTrafficLight.isEndOrClosedMonth
                              );
                              return (
                                <div
                                  key={item.companyId}
                                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#F8F6FC] border border-[#EAE4F5]"
                                >
                                  <div className="min-w-0">
                                    <span className="text-sm font-extrabold text-[#292929] block truncate">
                                      {item.name}
                                    </span>
                                    <span className="text-xs text-[#4A4A4A] tabular-nums">
                                      Consumidas a cuota: {formatMinutes(item.cuotaMin)} / {formatMinutes(item.targetMin)} ({Math.round(item.percent)}%)
                                    </span>
                                  </div>
                                  <span
                                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold uppercase tracking-tight shrink-0 tabular-nums ${phase.badgeClass}`}
                                  >
                                    {phase.label} · {phase.detail}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                  </div>

                  {/* Fila 2 Panorámica: Empresas Desatendidas y Comparativa Mensual con altura y anchura idénticas */}
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
                    <ExecutiveInactivePanel
                      companies={data.inactiveCompanies}
                      thresholdDays={inactiveDays}
                      onChangeThresholdDays={setInactiveDays}
                      compact={true}
                      className="h-full"
                      onViewAll={() => setActiveTab('inactive')}
                      onOpenWatchlistModal={setWatchlistTarget}
                      onAlertCompany={openAlertModal}
                    />

                    {/* Comparativa con selector Día / Semana / Mes */}
                    <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col gap-5 h-full">
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
                        <div className="flex items-center gap-3.5">
                          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center shrink-0">
                            <TrendingUp className="h-6 w-6" />
                          </div>
                          <div>
                            <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                              COMPARATIVA <span className="text-[#8E0E75]">MENSUAL</span>
                            </h2>
                            <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
                              Evolución por día, semana o mes y reparto Cuota vs Puntual.
                            </p>
                          </div>
                        </div>
                        <AppSlideTabs<ExecutiveChartGranularity>
                          value={chartGranularity}
                          onChange={setChartGranularity}
                          size="sm"
                          variant="plum"
                          surface="lilac"
                          options={[
                            { value: 'day', label: 'Día' },
                            { value: 'week', label: 'Semana' },
                            { value: 'month', label: 'Mes' },
                          ]}
                        />
                      </div>

                      <WeeklyComparisonChart
                        trends={data.trends}
                        granularity={chartGranularity}
                        fillHeight={true}
                      />
                    </section>
                  </div>

                  {/* Fila 3 Panorámica: Pulso Transversal del Ecosistema a ancho completo equilibrado */}
                  <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
                      <div className="flex items-center gap-3.5">
                        <div className="h-12 w-12 rounded-2xl bg-red-50 border-2 border-red-200 text-red-600 flex items-center justify-center shrink-0">
                          <Bell className="h-6 w-6" />
                        </div>
                        <div>
                          <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                            PULSO DEL <span className="text-[#8E0E75]">ECOSISTEMA</span>
                          </h2>
                          <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
                            Vencimientos de hosting, entregas pendientes en Brain Storage y tareas vencidas en calendario.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('alerts')}
                        className="px-4 py-2 rounded-xl border-[1.5px] border-[#8E0E75] bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer shrink-0"
                      >
                        Abrir todo
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <button
                        type="button"
                        onClick={() => setActiveTab('alerts')}
                        className="p-4 rounded-2xl bg-[#F8F6FC] hover:bg-white border-2 border-[#D8CFF0] hover:border-red-300 flex items-center justify-between gap-4 text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="h-11 w-11 rounded-xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
                            <Server className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-[#292929] truncate">
                              Hostings &lt;= 30d
                            </div>
                            <div className="text-xs text-[#4A4A4A] truncate">
                              Vencidos o próximos a renovar
                            </div>
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-[#191654] tabular-nums shrink-0">
                          {data.ecosystem.hostingExpiring.length}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('alerts')}
                        className="p-4 rounded-2xl bg-[#F8F6FC] hover:bg-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] flex items-center justify-between gap-4 text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="h-11 w-11 rounded-xl bg-[#8E0E75]/10 border border-[#8E0E75]/25 text-[#8E0E75] flex items-center justify-center shrink-0">
                            <FolderCheck className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-[#292929] truncate">
                              Brain Storage
                            </div>
                            <div className="text-xs text-[#4A4A4A] truncate">
                              Cola PM y entregas sin descargar
                            </div>
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-[#191654] tabular-nums shrink-0">
                          {data.ecosystem.storageQueuePending.length +
                            data.ecosystem.storageUndownloaded.length}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('alerts')}
                        className="p-4 rounded-2xl bg-[#F8F6FC] hover:bg-white border-2 border-[#D8CFF0] hover:border-amber-400 flex items-center justify-between gap-4 text-left transition-all cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="h-11 w-11 rounded-xl bg-amber-50 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                            <CalendarClock className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-[#292929] truncate">
                              Tareas vencidas
                            </div>
                            <div className="text-xs text-[#4A4A4A] truncate">
                              Pendientes en Brain Schedule
                            </div>
                          </div>
                        </div>
                        <div className="text-2xl sm:text-3xl font-black text-[#191654] tabular-nums shrink-0">
                          {data.ecosystem.overdueTasks.length}
                        </div>
                      </button>
                    </div>
                  </section>
                </div>
              );
            })()}

            {activeTab === 'radar' && (
              <ExecutiveLiveRadar
                liveRadar={data.liveRadar}
                idleTeam={data.idleTeam}
                totalTeamCount={data.kpis.totalTeamCount}
                tableReady={data.tablesStatus.activeTimers}
                compact={false}
                onAlertCompany={openAlertModal}
              />
            )}

            {activeTab === 'inactive' && (
              <ExecutiveInactivePanel
                companies={data.inactiveCompanies}
                thresholdDays={inactiveDays}
                onChangeThresholdDays={setInactiveDays}
                compact={false}
                onOpenWatchlistModal={setWatchlistTarget}
                onAlertCompany={openAlertModal}
              />
            )}

            {activeTab === 'quotas' && (
              <ExecutiveQuotasTrends
                quotaTrafficLight={data.quotaTrafficLight}
                trends={data.trends}
                onOpenWatchlistModal={setWatchlistTarget}
                onAlertCompany={openAlertModal}
              />
            )}

            {activeTab === 'alerts' && (
              <ExecutiveEcosystemPanel
                ecosystem={data.ecosystem}
                watchlist={data.watchlist}
                recentAlerts={data.recentAlerts}
                onRemoveWatchlist={handleRemoveWatchlist}
                onAlertCompany={openAlertModal}
              />
            )}
          </div>
        ) : null}
      </main>

      {/* Modales Compactos Zero-Scroll de Acciones Rápidas de Dirección */}
      <SendCoordinatorAlertModal
        open={alertModalOpen}
        initial={alertModalInitial}
        companies={data?.allActiveCompanies || []}
        onClose={() => setAlertModalOpen(false)}
        onSent={() => {
          notify('Aviso interno entregado a Coordinación.', { type: 'success' });
          loadOverview({ silent: true });
        }}
      />

      <WatchlistNoteModal
        target={watchlistTarget}
        onClose={() => setWatchlistTarget(null)}
        onSaved={() => {
          notify('Seguimiento de cliente actualizado.', { type: 'success' });
          loadOverview({ silent: true });
        }}
      />
    </div>
  );
}
