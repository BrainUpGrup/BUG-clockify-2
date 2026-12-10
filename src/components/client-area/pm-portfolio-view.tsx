'use client';

import React from 'react';
import { ChevronRight, LayoutGrid, List, Search } from 'lucide-react';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { CompanyAvatarTile, PortfolioCompany } from './pm-shared';

export interface PmPortfolioViewProps {
  searchQuery: string;
  setSearchQuery: (v: string) => void;
  clientsViewMode: 'cards' | 'list';
  onChangeClientsViewMode: (mode: 'cards' | 'list') => void;
  loadingGlobal: boolean;
  filteredPortfolio: PortfolioCompany[];
  topView: 'clients' | 'pending' | 'access';
  totalPortfolioCount: number;
  onShowAllClients: () => void;
  setSelectedCompanyId: (companyId: string) => void;
}

/** Cartera de clientes en formato tarjetas grandes o tabla compacta. */
export function PmPortfolioView({
  searchQuery,
  setSearchQuery,
  clientsViewMode,
  onChangeClientsViewMode,
  loadingGlobal,
  filteredPortfolio,
  topView,
  totalPortfolioCount,
  onShowAllClients,
  setSelectedCompanyId,
}: PmPortfolioViewProps) {
  return (
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="relative flex-1 min-w-[260px] max-w-xl">
              <Search className="h-5 w-5 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente por nombre o correo..."
                className="w-full h-12 pl-12 pr-4 text-base font-medium rounded-xl border-2 border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
              />
            </div>

            {/* Selector deslizante de formato GRANDE: Tarjetas / Lista */}
            <AppSlideTabs
              value={clientsViewMode}
              onChange={(next) => onChangeClientsViewMode(next)}
              variant="plum"
              size="lg"
              surface="white"
              options={[
                {
                  value: 'cards',
                  label: 'Tarjetas',
                  icon: <LayoutGrid className="h-5 w-5" />,
                },
                {
                  value: 'list',
                  label: 'Lista',
                  icon: <List className="h-5 w-5" />,
                },
              ]}
            />
          </div>

          {loadingGlobal ? (
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-12 text-center text-sm font-bold text-slate-500">
              Cargando cartera de empresas...
            </div>
          ) : filteredPortfolio.length === 0 ? (
            <div className="bg-white border border-[#D8CFF0] rounded-2xl p-12 text-center space-y-2">
              <p className="text-base font-extrabold text-[#191654]">
                {topView === 'pending'
                  ? 'No hay empresas con archivos pendientes ahora mismo.'
                  : 'No se encontraron empresas con ese criterio de búsqueda.'}
              </p>
              {topView === 'pending' && (
                <button
                  type="button"
                  onClick={onShowAllClients}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-extrabold bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0] hover:bg-[#EFE8FA]"
                >
                  Ver todos los clientes ({totalPortfolioCount})
                </button>
              )}
            </div>
          ) : clientsViewMode === 'list' ? (
            /* FORMATO LISTA AMPLIA Y LEGIBLE CON SCROLL INTERNO (DM-15 + DM-17) */
            <div className="flex-1 min-h-0 bg-white border-2 border-[#D8CFF0] rounded-2xl overflow-hidden shadow-sm flex flex-col">
              <div className="flex-1 min-h-0 overflow-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="bg-[#191654] text-white sticky top-0 z-10">
                    <tr className="text-xs font-extrabold uppercase tracking-wide border-b-2 border-[#8E0E75]">
                      <th className="px-4 py-3">Empresa</th>
                      <th className="px-3 py-3 text-center">En cola</th>
                      <th className="px-3 py-3 text-center">Pend. descarga</th>
                      <th className="px-3 py-3 text-center">Publicados</th>
                      <th className="px-3 py-3">Interlocutor / Acceso</th>
                      <th className="px-4 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE4F7]">
                    {filteredPortfolio.map((c) => {
                      const pendingTotal = c.queueCount + c.pendingDownloadCount;
                      const hasAttention = pendingTotal > 0;
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setSelectedCompanyId(c.id)}
                          className={`cursor-pointer transition-colors ${
                            hasAttention
                              ? 'bg-[#FAF5FF] hover:bg-[#F3E8FC]'
                              : 'bg-white hover:bg-[#F8F6FC]'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3.5">
                              <CompanyAvatarTile
                                companyId={c.id}
                                name={c.name}
                                logoUrl={c.logo_url}
                                variant="row"
                              />
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="text-xl font-extrabold text-[#191654] leading-tight">
                                  {c.name}
                                </span>
                                {pendingTotal > 0 && (
                                  <span
                                    title={`${pendingTotal} pendientes`}
                                    className="w-6 h-6 rounded-full bg-red-600 text-white text-xs font-extrabold inline-flex items-center justify-center shadow-xs tabular-nums shrink-0"
                                  >
                                    {pendingTotal}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center tabular-nums">
                            <span
                              className={`inline-block min-w-[40px] px-2.5 py-1 rounded-full text-sm font-extrabold ${
                                c.queueCount > 0
                                  ? 'bg-[#8E0E75] text-white'
                                  : 'bg-[#F8F6FC] text-slate-400 border border-[#EAE4F7]'
                              }`}
                            >
                              {c.queueCount}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-center tabular-nums">
                            <span
                              className={`inline-block min-w-[40px] px-2.5 py-1 rounded-full text-sm font-extrabold ${
                                c.pendingDownloadCount > 0
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-[#F8F6FC] text-slate-400 border border-[#EAE4F7]'
                              }`}
                            >
                              {c.pendingDownloadCount}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-center text-base font-extrabold text-emerald-700 tabular-nums">
                            {c.publishedCount}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                                  c.accountStatus === 'active'
                                    ? 'bg-[#3BB54A]'
                                    : c.accountStatus === 'suspended'
                                    ? 'bg-rose-500'
                                    : c.accountStatus === 'invited'
                                    ? 'bg-amber-400'
                                    : 'bg-slate-300'
                                }`}
                              />
                              <span className="text-sm text-slate-600 truncate max-w-[230px]">
                                {c.accountEmail || 'Sin interlocutor'}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0]">
                              Abrir
                              <ChevronRight className="h-4 w-4" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* FORMATO TARJETAS GRANDES DE 5 COLUMNAS CON SCROLL INTERNO (DM-15 + DM-17) */
            <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm shrink-0">
                <span className="text-slate-600">
                  Mostrando <strong className="text-[#191654]">{filteredPortfolio.length}</strong> empresas
                </span>
                <span className="text-xs font-bold text-[#8E0E75]">
                  5 tarjetas grandes por fila para máxima legibilidad
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pr-1 pt-3 pb-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
                {filteredPortfolio.map((c) => {
                  const pendingTotal = c.queueCount + c.pendingDownloadCount;
                  const hasAttention = pendingTotal > 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCompanyId(c.id)}
                      className={`relative hover:z-20 text-left rounded-2xl p-4 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4 group ${
                        hasAttention
                          ? 'bg-gradient-to-br from-[#F7F0FD] to-[#EFE2FA] border-2 border-[#8E0E75] shadow-md'
                          : 'bg-white border border-[#D8CFF0] hover:border-[#8E0E75]'
                      }`}
                    >
                      {/* Burbuja roja dentro de la tarjeta arriba a la derecha con márgenes limpios */}
                      {pendingTotal > 0 && (
                        <span
                          title={`${pendingTotal} archivo${pendingTotal === 1 ? '' : 's'} pendiente${pendingTotal === 1 ? '' : 's'}`}
                          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-red-600 text-white text-sm font-extrabold flex items-center justify-center shadow-sm ring-2 ring-white tabular-nums"
                        >
                          {pendingTotal}
                        </span>
                      )}

                      {/* Logo grande (64x64) + Nombre MUY GRANDE sin código BU-xxx */}
                      <div className={`flex items-center gap-3.5 min-w-0 ${pendingTotal > 0 ? 'pr-10' : ''}`}>
                        <CompanyAvatarTile
                          companyId={c.id}
                          name={c.name}
                          logoUrl={c.logo_url}
                          variant="card"
                        />
                        <div className="min-w-0 flex-1">
                          <p
                            className="text-xl sm:text-2xl font-extrabold text-[#191654] leading-tight line-clamp-2 group-hover:text-[#8E0E75] transition-colors"
                            title={c.name}
                          >
                            {c.name}
                          </p>
                        </div>
                      </div>

                      {/* 3 cajones verticales grandes (COLA / PEND. / PUB.) */}
                      <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                        <div
                          className={`rounded-xl py-2 px-1.5 border ${
                            c.queueCount > 0
                              ? 'bg-[#8E0E75] border-[#8E0E75] text-white'
                              : 'bg-[#F8F6FC] border-[#EAE4F7] text-[#191654]'
                          }`}
                        >
                          <div
                            className={`text-[11px] font-extrabold uppercase tracking-wider ${
                              c.queueCount > 0 ? 'text-purple-100' : 'text-slate-500'
                            }`}
                          >
                            COLA
                          </div>
                          <div className="text-xl font-extrabold leading-tight mt-0.5">{c.queueCount}</div>
                        </div>

                        <div
                          className={`rounded-xl py-2 px-1.5 border ${
                            c.pendingDownloadCount > 0
                              ? 'bg-amber-50 border-amber-300 text-amber-800'
                              : 'bg-[#FAF7FD] border-[#EAE4F7] text-[#8E0E75]'
                          }`}
                        >
                          <div
                            className={`text-[11px] font-extrabold uppercase tracking-wider ${
                              c.pendingDownloadCount > 0 ? 'text-amber-700' : 'text-slate-500'
                            }`}
                          >
                            PEND.
                          </div>
                          <div className="text-xl font-extrabold leading-tight mt-0.5">
                            {c.pendingDownloadCount}
                          </div>
                        </div>

                        <div className="rounded-xl py-2 px-1.5 border bg-emerald-50/90 border-emerald-200/80 text-emerald-700">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                            PUB.
                          </div>
                          <div className="text-xl font-extrabold leading-tight mt-0.5">{c.publishedCount}</div>
                        </div>
                      </div>
                    </button>
                  );
                })}
                </div>
              </div>
            </div>
          )}
        </div>
  );
}
