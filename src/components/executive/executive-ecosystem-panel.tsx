'use client';

import React from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Flag,
  FolderCheck,
  Send,
  Server,
  Trash2,
} from 'lucide-react';
import { formatDateSpanish } from '@/lib/utils';
import type {
  ExecutiveAlertRecord,
  ExecutiveEcosystemAlerts,
  ExecutiveWatchlistEntry,
} from '@/types/executive';

interface ExecutiveEcosystemPanelProps {
  ecosystem: ExecutiveEcosystemAlerts;
  watchlist: ExecutiveWatchlistEntry[];
  recentAlerts: ExecutiveAlertRecord[];
  onRemoveWatchlist: (companyId: string) => void;
  onAlertCompany: (opts: {
    companyId?: string | null;
    companyName?: string | null;
    title?: string;
    message?: string;
  }) => void;
}

export function ExecutiveEcosystemPanel({
  ecosystem,
  watchlist,
  recentAlerts,
  onRemoveWatchlist,
  onAlertCompany,
}: ExecutiveEcosystemPanelProps) {
  return (
    <div className="space-y-6">
      {/* 3 columnas transversales del ecosistema Brain Up */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* 1. HOSTING CONTROL */}
        <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 shadow-xs flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
                <Server className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#292929]">
                  HOSTING <span className="text-[#8E0E75]">CONTROL</span>
                </h3>
                <p className="text-xs text-[#4A4A4A]">Vencidos o próximos (&lt;= 30 días)</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black tabular-nums bg-red-50 text-red-700 border border-red-200">
              {ecosystem.hostingExpiring.length}
            </span>
          </div>

          {ecosystem.hostingExpiring.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-sm text-[#4A4A4A] bg-[#F8F6FC] rounded-2xl border border-dashed border-[#D8CFF0]">
              <CheckCircle2 className="h-7 w-7 text-[#3BB54A] mb-2" />
              Sin vencimientos críticos en los próximos 30 días.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {ecosystem.hostingExpiring.map((h) => {
                const isExpired = h.daysRemaining < 0;
                const isUrgent = h.daysRemaining <= 7;
                return (
                  <div
                    key={h.id}
                    className={`p-3.5 rounded-2xl border-2 space-y-2 ${
                      isExpired
                        ? 'bg-red-50/70 border-red-300'
                        : isUrgent
                        ? 'bg-amber-50/70 border-amber-300'
                        : 'bg-[#F8F6FC] border-[#EAE4F5]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#292929] truncate">{h.name}</p>
                        <p className="text-xs text-[#4A4A4A] truncate">
                          {h.clientName || 'Sin cliente'} · {h.provider} ({h.serviceType})
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-xs font-black tabular-nums shrink-0 ${
                          isExpired
                            ? 'bg-red-600 text-white'
                            : isUrgent
                            ? 'bg-amber-600 text-white'
                            : 'bg-white text-[#191654] border border-[#D8CFF0]'
                        }`}
                      >
                        {isExpired ? `Vencido (${Math.abs(h.daysRemaining)}d)` : `${h.daysRemaining}d`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#4A4A4A] tabular-nums">
                        Caduca: <strong>{formatDateSpanish(h.expirationDate)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onAlertCompany({
                            companyId: h.companyId,
                            companyName: h.clientName || h.name,
                            title: `Renovación urgente de ${h.serviceType}: ${h.name}`,
                            message: `El servicio ${h.name} (${h.provider}) ${isExpired ? `lleva vencido ${Math.abs(h.daysRemaining)} días` : `vence en ${h.daysRemaining} días`} (${h.expirationDate}). Por favor confirmad su renovación.`,
                          })
                        }
                        className="inline-flex items-center gap-1 font-extrabold text-[#8E0E75] hover:underline cursor-pointer"
                      >
                        <Send className="h-3 w-3" />
                        Avisar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. BRAIN STORAGE (Área de Clientes V3) */}
        <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 shadow-xs flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-[#8E0E75]/10 border border-[#8E0E75]/25 text-[#8E0E75] flex items-center justify-center shrink-0">
                <FolderCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#292929]">
                  BRAIN <span className="text-[#8E0E75]">STORAGE</span>
                </h3>
                <p className="text-xs text-[#4A4A4A]">Cola PM pendiente y sin descarga (&gt;24h)</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black tabular-nums bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/25">
              {ecosystem.storageQueuePending.length + ecosystem.storageUndownloaded.length}
            </span>
          </div>

          {ecosystem.storageQueuePending.length === 0 && ecosystem.storageUndownloaded.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-sm text-[#4A4A4A] bg-[#F8F6FC] rounded-2xl border border-dashed border-[#D8CFF0]">
              <CheckCircle2 className="h-7 w-7 text-[#3BB54A] mb-2" />
              Cola de publicaciones al día y entregas descargadas.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {ecosystem.storageQueuePending.map((q) => (
                <div
                  key={`q-${q.id}`}
                  className="p-3.5 rounded-2xl bg-[#FAF6FD] border-2 border-[#D8CFF0] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#8E0E75] text-white text-[10px] font-extrabold uppercase tracking-wider">
                      Cola PM
                    </span>
                    <span className="text-xs font-extrabold text-[#8E0E75] tabular-nums">
                      Hace {q.hoursWaiting}h
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-[#292929] truncate" title={q.fileName}>
                    {q.fileName}
                  </p>
                  <div className="flex items-center justify-between text-xs text-[#4A4A4A]">
                    <span className="truncate">
                      <strong>{q.companyName}</strong> · {q.uploadedByName}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onAlertCompany({
                          companyId: q.companyId,
                          companyName: q.companyName,
                          title: `Publicación pendiente en Brain Storage (${q.companyName})`,
                          message: `El archivo "${q.fileName}" subido por ${q.uploadedByName} lleva ${q.hoursWaiting}h esperando publicación al cliente.`,
                        })
                      }
                      className="inline-flex items-center gap-1 font-extrabold text-[#8E0E75] hover:underline cursor-pointer shrink-0 ml-2"
                    >
                      <Send className="h-3 w-3" />
                      Avisar
                    </button>
                  </div>
                </div>
              ))}

              {ecosystem.storageUndownloaded.map((u) => (
                <div
                  key={`u-${u.id}`}
                  className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-300 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                      Sin descargar
                    </span>
                    <span className="text-xs font-extrabold text-amber-800 tabular-nums">
                      {u.daysPendingDownload}d publicado
                    </span>
                  </div>
                  <p className="text-sm font-extrabold text-[#292929] truncate" title={u.fileName}>
                    {u.fileName}
                  </p>
                  <p className="text-xs text-[#4A4A4A] truncate">
                    <strong>{u.companyName}</strong> · Publicado por {u.publishedByName}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. TASKFLOW / BRAIN SCHEDULE */}
        <section className="bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 shadow-xs flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-amber-50 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
                <CalendarClock className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#292929]">
                  BRAIN <span className="text-[#8E0E75]">SCHEDULE</span>
                </h3>
                <p className="text-xs text-[#4A4A4A]">Tareas vencidas sin completar</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black tabular-nums bg-amber-100 text-amber-900 border border-amber-300">
              {ecosystem.overdueTasks.length}
            </span>
          </div>

          {ecosystem.overdueTasks.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-sm text-[#4A4A4A] bg-[#F8F6FC] rounded-2xl border border-dashed border-[#D8CFF0]">
              <CheckCircle2 className="h-7 w-7 text-[#3BB54A] mb-2" />
              Ninguna tarea vencida en el calendario de equipo.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {ecosystem.overdueTasks.map((t) => (
                <div
                  key={t.id}
                  className="p-3.5 rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-extrabold text-[#292929] line-clamp-2">{t.title}</p>
                    <span className="px-2 py-0.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-black tabular-nums shrink-0">
                      -{t.daysOverdue}d
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#4A4A4A]">
                    <span className="truncate">
                      <strong>{t.companyName}</strong> · {formatDateSpanish(t.date)}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onAlertCompany({
                          companyId: t.companyId,
                          companyName: t.companyName,
                          title: `Tarea vencida en Brain Schedule: ${t.title}`,
                          message: `La tarea "${t.title}" (${t.companyName}) venció hace ${t.daysOverdue} días (${t.date}). Por favor confirmad su estado.`,
                        })
                      }
                      className="inline-flex items-center gap-1 font-extrabold text-[#8E0E75] hover:underline cursor-pointer shrink-0 ml-2"
                    >
                      <Send className="h-3 w-3" />
                      Avisar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Fila inferior: Watchlist de Dirección + Historial de Avisos enviados a Coordinación */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Clientes en Seguimiento */}
        <section className="xl:col-span-5 bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-[#191654] text-white flex items-center justify-center shrink-0">
                <Flag className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#292929]">
                  CLIENTES EN <span className="text-[#8E0E75]">SEGUIMIENTO</span>
                </h3>
                <p className="text-xs text-[#4A4A4A]">Empresas marcadas bajo foco prioritario</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black tabular-nums bg-[#191654] text-white">
              {watchlist.length}
            </span>
          </div>

          {watchlist.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F6FC] border border-dashed border-[#D8CFF0] p-8 text-center text-sm text-[#4A4A4A]">
              No hay empresas marcadas en seguimiento. Pulsa <strong>Seguir</strong> en cualquier cliente para fijarlo aquí.
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {watchlist.map((w) => (
                <div
                  key={w.companyId}
                  className="p-4 rounded-2xl bg-[#FAF6FD] border-2 border-[#D8CFF0] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-[#191654]">
                        {w.companyName || 'Cliente'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                          w.priority === 'alta'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-[#EAE4F5] text-[#191654]'
                        }`}
                      >
                        Prioridad {w.priority}
                      </span>
                    </div>
                    {w.note && <p className="text-xs text-[#4A4A4A]">{w.note}</p>}
                    <p className="text-[11px] text-slate-500">
                      Marcado por {w.flaggedByName} · {formatDateSpanish(w.updatedAt.slice(0, 10))}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onAlertCompany({
                          companyId: w.companyId,
                          companyName: w.companyName,
                          title: `Seguimiento de Dirección: ${w.companyName || 'Cliente'}`,
                          message: w.note || `Solicito actualización de estado sobre ${w.companyName || 'este cliente'}.`,
                        })
                      }
                      className="p-2 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white transition-colors cursor-pointer"
                      title="Enviar aviso a Coordinación sobre este cliente"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveWatchlist(w.companyId)}
                      className="p-2 rounded-xl bg-white hover:bg-red-50 text-slate-500 hover:text-red-600 border border-[#D8CFF0] hover:border-red-300 transition-colors cursor-pointer"
                      title="Retirar del seguimiento"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Historial de Avisos a Coordinación */}
        <section className="xl:col-span-7 bg-white border-2 border-[#D8CFF0] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#EAE4F5]">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-[#191654] to-[#8E0E75] text-white flex items-center justify-center shrink-0">
                <Bell className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#292929]">
                  HISTORIAL DE <span className="text-[#8E0E75]">AVISOS A COORDINACIÓN</span>
                </h3>
                <p className="text-xs text-[#4A4A4A]">
                  Directrices internas entregadas en tiempo real a las cuentas de Coordinación
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-black tabular-nums bg-[#F8F6FC] text-[#191654] border border-[#D8CFF0]">
              {recentAlerts.length}
            </span>
          </div>

          {recentAlerts.length === 0 ? (
            <div className="rounded-2xl bg-[#F8F6FC] border border-dashed border-[#D8CFF0] p-8 text-center text-sm text-[#4A4A4A]">
              Todavía no se han enviado avisos internos a Coordinación.
            </div>
          ) : (
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {recentAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-4 rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] space-y-2"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold uppercase ${
                          alert.urgency === 'alta'
                            ? 'bg-red-100 text-red-700 border border-red-200'
                            : 'bg-white text-[#191654] border border-[#D8CFF0]'
                        }`}
                      >
                        {alert.urgency === 'alta' && <AlertTriangle className="h-3 w-3" />}
                        {alert.urgency === 'alta' ? 'Prioritario' : 'Normal'}
                      </span>
                      {alert.companyName && (
                        <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/25">
                          {alert.companyName}
                        </span>
                      )}
                      <h4 className="text-sm font-extrabold text-[#292929]">{alert.title}</h4>
                    </div>
                    <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
                      {new Date(alert.createdAt).toLocaleString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-sm text-[#4A4A4A]">{alert.message}</p>
                  <p className="text-xs text-slate-500 font-semibold">
                    Enviado por {alert.senderName} · Entregado a {alert.recipientsCount}{' '}
                    {alert.recipientsCount === 1 ? 'coordinador' : 'coordinadores'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
