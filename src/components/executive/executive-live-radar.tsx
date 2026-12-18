'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Clock,
  Radio,
  Send,
  Users,
} from 'lucide-react';
import { UserAvatar } from '@/components/ui/user-avatar';
import { CompanyLogo } from '@/components/ui/company-logo';
import { formatMinutes, formatSecondsToTimer } from '@/lib/utils';
import type { ExecutiveIdleWorker, ExecutiveLiveWorker } from '@/types/executive';

function LiveElapsedClock({ startedAt }: { startedAt: string }) {
  const [elapsedSec, setElapsedSec] = useState<number>(() => {
    const startMs = Date.parse(startedAt);
    return Number.isFinite(startMs) ? Math.max(0, Math.floor((Date.now() - startMs) / 1000)) : 0;
  });

  useEffect(() => {
    const compute = () => {
      const startMs = Date.parse(startedAt);
      setElapsedSec(
        Number.isFinite(startMs) ? Math.max(0, Math.floor((Date.now() - startMs) / 1000)) : 0
      );
    };
    compute();
    const id = setInterval(compute, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  return (
    <span className="font-mono tabular-nums font-black text-base sm:text-lg text-[#191654]">
      {formatSecondsToTimer(elapsedSec)}
    </span>
  );
}

interface ExecutiveLiveRadarProps {
  liveRadar: ExecutiveLiveWorker[];
  idleTeam: ExecutiveIdleWorker[];
  totalTeamCount: number;
  tableReady?: boolean;
  compact?: boolean;
  className?: string;
  onViewAll?: () => void;
  onAlertCompany: (opts: { companyId?: string | null; companyName?: string | null; title?: string; message?: string }) => void;
}

export function ExecutiveLiveRadar({
  liveRadar,
  idleTeam,
  totalTeamCount,
  tableReady = true,
  compact = false,
  className = '',
  onViewAll,
  onAlertCompany,
}: ExecutiveLiveRadarProps) {
  const visibleLive = compact ? liveRadar.slice(0, 4) : liveRadar;
  const activeRatio =
    totalTeamCount > 0 ? Math.min(100, Math.round((liveRadar.length / totalTeamCount) * 100)) : 0;

  // Agrupación en vivo por cliente para la vista completa
  const activeByCompany = React.useMemo(() => {
    const map = new Map<string, { name: string; logoUrl: string | null; count: number; workers: string[] }>();
    for (const item of liveRadar) {
      const key = item.companyId || item.companyName;
      const prev = map.get(key) || {
        name: item.companyName,
        logoUrl: item.companyLogoUrl,
        count: 0,
        workers: [],
      };
      prev.count += 1;
      prev.workers.push(item.fullName.split(' ')[0]);
      map.set(key, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [liveRadar]);

  return (
    <section
      className={`bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col gap-5 ${className}`.trim()}
    >
      {/* Cabecera del módulo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EAE4F5]">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center shadow-sm shrink-0 relative">
            <Radio className="h-6 w-6" />
            {liveRadar.length > 0 && (
              <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#3BB54A] opacity-75" />
                <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#3BB54A] border-2 border-white" />
              </span>
            )}
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#292929]">
                RADAR <span className="text-[#8E0E75]">EN VIVO</span>
              </h2>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300 tabular-nums">
                <span className="h-2 w-2 rounded-full bg-[#3BB54A] animate-pulse" />
                {liveRadar.length} de {totalTeamCount} en marcha ({activeRatio}%)
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
              Actividad en tiempo real del equipo sincronizada automáticamente al iniciar o detener cada cronómetro.
            </p>
          </div>
        </div>

        {compact && onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border-[1.5px] border-[#8E0E75] bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer shrink-0"
          >
            <Users className="h-4 w-4" />
            <span>Ver todo el equipo</span>
          </button>
        )}
      </div>

      {/* Tarjetas de trabajadores en vivo */}
      {!tableReady ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-amber-50/80 border-2 border-dashed border-amber-300 px-6 py-8 text-center space-y-2.5">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-white border border-amber-300 flex items-center justify-center text-amber-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h3 className="text-base font-extrabold text-amber-950">
            Falta crear la tabla active_timers en Supabase
          </h3>
          <p className="text-xs sm:text-sm text-amber-900 max-w-md mx-auto leading-relaxed">
            Para sincronizar en tiempo real los cronómetros activos del equipo, ejecuta{' '}
            <code className="font-mono font-bold bg-white/90 px-1.5 py-0.5 rounded border border-amber-200">
              supabase/migrations/0021_migration_superadmin_role.sql
            </code>{' '}
            (o <code className="font-mono font-bold">0018_migration_v4_7_sync_and_cron.sql</code>) en el SQL Editor de Supabase.
          </p>
        </div>
      ) : visibleLive.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-2xl bg-[#F8F6FC] border-2 border-dashed border-[#D8CFF0] px-6 py-10 text-center space-y-2.5">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-white border border-[#D8CFF0] flex items-center justify-center text-[#8E0E75]">
            <Clock className="h-6 w-6" />
          </div>
          <h3 className="text-base font-extrabold text-[#292929]">
            Ningún cronómetro activo en este momento
          </h3>
          <p className="text-sm text-[#4A4A4A] max-w-md mx-auto">
            En cuanto cualquier miembro del equipo pulse Iniciar en Brain Time, aparecerá aquí al instante con el cliente, la tarea y el tiempo transcurrido en vivo.
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-4 ${
            compact
              ? 'grid-cols-1 sm:grid-cols-2 flex-1 auto-rows-fr'
              : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
          }`}
        >
          {visibleLive.map((worker) => (
            <div
              key={worker.userId}
              className="group relative rounded-2xl bg-[#F8F6FC] hover:bg-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md flex flex-col justify-between gap-4"
            >
              {/* Cabecera trabajador + cronómetro en directo */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    src={worker.avatarUrl}
                    name={worker.fullName}
                    size="lg"
                    showOnline={true}
                    isOnline={true}
                    className="ring-2 ring-[#3BB54A]/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-[#292929] truncate">
                      {worker.fullName}
                    </h3>
                    <p className="text-xs font-semibold text-[#4A4A4A] truncate">
                      {worker.department ||
                        (worker.role === 'superadmin'
                          ? 'Superadmin'
                          : worker.role === 'coordinator'
                          ? 'Coordinación'
                          : 'Equipo Agencia')}
                    </p>
                  </div>
                </div>

                <div className="px-3 py-1.5 rounded-xl bg-white border-2 border-[#D8CFF0] shadow-2xs flex items-center gap-2 shrink-0">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#3BB54A] animate-pulse" />
                  <LiveElapsedClock startedAt={worker.startedAt} />
                </div>
              </div>

              {/* Bloque cliente + descripción de tarea */}
              <div className="rounded-xl bg-white border border-[#EAE4F5] p-3.5 flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-[#F8F6FC] border border-[#EAE4F5] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  <CompanyLogo
                    logoUrl={worker.companyLogoUrl}
                    name={worker.companyName}
                    size="lg"
                    iconClassName="text-[#8E0E75] !h-4 !w-4"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-extrabold text-[#191654] truncate">
                      {worker.companyName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider border ${
                        worker.computeType === 'puntual'
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/25'
                      }`}
                    >
                      {worker.computeType === 'puntual' ? 'Extra / Puntual' : 'Cuota'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#4A4A4A] line-clamp-2 mt-1">
                    {worker.description?.trim() || 'Trabajando sin descripción detallada'}
                  </p>
                </div>
              </div>

              {/* Pie con hora de inicio y acción rápida */}
              <div className="flex items-center justify-between gap-2 text-xs text-[#4A4A4A]">
                <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                  <Activity className="h-3.5 w-3.5 text-[#8E0E75]" />
                  Inicio:{' '}
                  {new Date(worker.startedAt).toLocaleTimeString('es-ES', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onAlertCompany({
                      companyId: worker.companyId,
                      companyName: worker.companyName,
                      title: `Consulta sobre actividad en curso (${worker.companyName})`,
                      message: `Respecto al trabajo en curso de ${worker.fullName} en ${worker.companyName}: `,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold text-[#8E0E75] bg-white hover:bg-[#8E0E75] hover:text-white border border-[#D8CFF0] hover:border-[#8E0E75] transition-colors cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Avisar a Coordinación</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bloques extendidos en la vista dedicada Radar en Vivo */}
      {!compact && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
          {/* Concentración actual por empresa */}
          <div className="xl:col-span-5 rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#191654] flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#8E0E75]" />
                Foco actual por cliente
              </h3>
              <span className="text-xs font-bold text-[#8E0E75] tabular-nums">
                {activeByCompany.length} {activeByCompany.length === 1 ? 'cliente' : 'clientes'}
              </span>
            </div>
            {activeByCompany.length === 0 ? (
              <p className="text-sm text-[#4A4A4A]">Sin clientes con cronómetro activo ahora mismo.</p>
            ) : (
              <div className="space-y-2.5">
                {activeByCompany.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-[#EAE4F5]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-8 w-8 rounded-lg bg-[#F8F6FC] border border-[#EAE4F5] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                        <CompanyLogo
                          logoUrl={item.logoUrl}
                          name={item.name}
                          size="lg"
                          iconClassName="text-[#8E0E75] !h-4 !w-4"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="text-sm font-extrabold text-[#292929] block truncate">
                          {item.name}
                        </span>
                        <span className="text-xs text-[#4A4A4A] truncate block">
                          {item.workers.join(', ')}
                        </span>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-lg bg-[#8E0E75] text-white text-xs font-extrabold tabular-nums shrink-0">
                      {item.count} {item.count === 1 ? 'persona' : 'personas'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Miembros del equipo sin cronómetro activo en este instante */}
          <div className="xl:col-span-7 rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#191654] flex items-center gap-2">
                <Users className="h-4 w-4 text-[#8E0E75]" />
                Resto del equipo sin cronómetro en marcha
              </h3>
              <span className="text-xs font-bold text-[#4A4A4A] tabular-nums">
                {idleTeam.length} miembros
              </span>
            </div>

            {idleTeam.length === 0 ? (
              <p className="text-sm text-[#3BB54A] font-bold">
                Todo el equipo operativo tiene un cronómetro activo en este momento.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[320px] overflow-y-auto pr-1">
                {idleTeam.map((member) => (
                  <div
                    key={member.userId}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-[#EAE4F5]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar src={member.avatarUrl} name={member.fullName} size="md" />
                      <div className="min-w-0">
                        <span className="text-sm font-bold text-[#292929] block truncate">
                          {member.fullName}
                        </span>
                        <span className="text-xs text-[#4A4A4A] block truncate">
                          {member.lastCompanyName
                            ? `Último: ${member.lastCompanyName}`
                            : member.department || 'Sin actividad reciente'}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-extrabold tabular-nums shrink-0 border ${
                        member.todayMinutes > 0
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      Hoy: {member.todayMinutes > 0 ? formatMinutes(member.todayMinutes) : '0m'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
