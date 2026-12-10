'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  Clock,
  FileText,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { UserAvatar } from '@/components/ui/user-avatar';
import type { AuditLog, TimeEntry } from '@/types/database';
import { formatMinutes } from './admin-shared';

export interface AdminAuditTabProps {
  isSupabaseConnected: boolean;
}

/** Pestaña de auditoría global (seguridad forense y operaciones horarias). */
export function AdminAuditTab({ isSupabaseConnected }: AdminAuditTabProps) {
  const [auditEntries, setAuditEntries] = useState<TimeEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditNotice, setAuditNotice] = useState<string | null>(null);
  const [auditCategory, setAuditCategory] = useState<'security' | 'operations'>('security');
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditSearchTerm, setAuditSearchTerm] = useState('');
  const [auditSeverityFilter, setAuditSeverityFilter] = useState<string>('all');

  const loadAuditData = async () => {
    setIsLoadingAudit(true);
    try {
      // 1. Cargar Logs de Seguridad Inmutables desde API route
      try {
        const auditRes = await fetch('/api/audit/logs?limit=150');
        const auditJson = await auditRes.json();
        if (auditJson && auditJson.success && Array.isArray(auditJson.logs)) {
          setAuditLogs(auditJson.logs);
          setAuditNotice(auditJson.message || null);
        }
      } catch (err) {
        console.warn('Aviso cargando logs de auditoría forense:', err);
      }

      // 2. Cargar registros horarios vía API autenticada
      if (isSupabaseConnected) {
        const res = await fetch('/api/data/time-entries?scope=all&limit=60', { cache: 'no-store' });
        const json = await res.json();

        if (res.ok && json?.success && Array.isArray(json.entries)) {
          setAuditEntries(json.entries as TimeEntry[]);
          setIsLoadingAudit(false);
          return;
        }
      }

      // Fallback: LocalStorage
      const stored = localStorage.getItem('bug_clockify_time_entries');
      if (stored) {
        const parsed = JSON.parse(stored) as TimeEntry[];
        setAuditEntries(parsed.slice(0, 60));
      } else {
        setAuditEntries([]);
      }
    } catch (e) {
      console.error('Error al cargar datos de auditoría:', e);
    } finally {
      setIsLoadingAudit(false);
    }
  };

  useEffect(() => {
    loadAuditData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSupabaseConnected]);

  const auditFiltered = useMemo(() => {
    if (!auditSearchTerm.trim()) return auditEntries;
    const term = auditSearchTerm.toLowerCase();
    return auditEntries.filter((entry) => {
      const userMatch = entry.profile?.full_name?.toLowerCase().includes(term) || entry.profile?.email?.toLowerCase().includes(term);
      const companyMatch = entry.company?.name?.toLowerCase().includes(term);
      const descMatch = entry.description?.toLowerCase().includes(term);
      return userMatch || companyMatch || descMatch;
    });
  }, [auditEntries, auditSearchTerm]);

  const auditStats = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    const currentMonth = today.slice(0, 7); // YYYY-MM

    let todayMins = 0;
    let monthMins = 0;
    const activeCompanies = new Set<string>();
    const activeUsers = new Set<string>();

    auditEntries.forEach((entry) => {
      if (entry.work_date === today) {
        todayMins += entry.duration_minutes || 0;
      }
      if (entry.work_date && entry.work_date.startsWith(currentMonth)) {
        monthMins += entry.duration_minutes || 0;
      }
      if (entry.company_id) activeCompanies.add(entry.company_id);
      if (entry.user_id) activeUsers.add(entry.user_id);
    });

    return {
      todayHours: formatMinutes(todayMins),
      monthHours: formatMinutes(monthMins),
      companiesCount: activeCompanies.size,
      usersCount: activeUsers.size,
    };
  }, [auditEntries]);

  // Filtrado y estadísticas de Auditoría de Seguridad Forense (WORM)
  const auditSecurityFiltered = useMemo(() => {
    return auditLogs.filter((log) => {
      const term = auditSearchTerm.toLowerCase();
      const matchesSearch =
        !term ||
        log.action.toLowerCase().includes(term) ||
        log.user_email.toLowerCase().includes(term) ||
        log.entity_type.toLowerCase().includes(term) ||
        (log.details && JSON.stringify(log.details).toLowerCase().includes(term));

      const matchesSeverity =
        auditSeverityFilter === 'all' || log.severity === auditSeverityFilter;

      return matchesSearch && matchesSeverity;
    });
  }, [auditLogs, auditSearchTerm, auditSeverityFilter]);

  const auditSecurityStats = useMemo(() => {
    let criticalCount = 0;
    let warningCount = 0;
    let infoCount = 0;
    const uniqueActors = new Set<string>();

    auditLogs.forEach((l) => {
      if (l.severity === 'critical') criticalCount++;
      else if (l.severity === 'warning') warningCount++;
      else infoCount++;
      if (l.user_email) uniqueActors.add(l.user_email);
    });

    return {
      total: auditLogs.length,
      critical: criticalCount,
      warning: warningCount,
      info: infoCount,
      actorsCount: uniqueActors.size,
    };
  }, [auditLogs]);

  return (
            <div className="space-y-6">
              
              {/* Selector de Subcapa de Auditoría: Seguridad vs Operaciones */}
              <div className="bg-white border-2 border-[#D8CFF0] p-2 rounded-2xl shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setAuditCategory('security')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      auditCategory === 'security'
                        ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white shadow-xs'
                        : 'bg-[#F8F6FC] text-[#4A4A4A] hover:text-[#8E0E75] border border-[#D8CFF0]'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span>Seguridad & Gobernanza Forense</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/20 text-current">
                      {auditLogs.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAuditCategory('operations')}
                    className={`flex-1 sm:flex-initial flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      auditCategory === 'operations'
                        ? 'bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white shadow-xs'
                        : 'bg-[#F8F6FC] text-[#4A4A4A] hover:text-[#8E0E75] border border-[#D8CFF0]'
                    }`}
                  >
                    <Clock className="h-4 w-4" />
                    <span>Control Horario Operativo</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-white/20 text-current">
                      {auditEntries.length}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 pr-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>WORM: Registro Inmutable & No Modificable</span>
                </div>
              </div>

              {/* VISTA 1: AUDITORÍA DE SEGURIDAD & GOBERNANZA FORENSE (audit_logs) */}
              {auditCategory === 'security' && (
                <div className="space-y-6">
                  {/* Tarjetas de Métricas de Seguridad */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
                      <div className="space-y-0.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Total Eventos Forenses</span>
                        <p className="text-2xl font-extrabold text-[#191654] tabular-nums">{auditSecurityStats.total}</p>
                      </div>
                      <div className="p-3 bg-[#191654]/10 text-[#191654] border border-[#191654]/20 rounded-lg">
                        <FileText className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="bg-white border border-red-200 p-4 rounded-2xl shadow-xs flex items-center justify-between">
                      <div className="space-y-0.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">Eventos Críticos</span>
                        <p className="text-2xl font-extrabold text-red-600 tabular-nums">{auditSecurityStats.critical}</p>
                      </div>
                      <div className="p-3 bg-red-50 text-red-600 border border-red-200 rounded-lg">
                        <AlertTriangle className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="bg-white border border-amber-200 p-4 rounded-2xl shadow-xs flex items-center justify-between">
                      <div className="space-y-0.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Advertencias</span>
                        <p className="text-2xl font-extrabold text-amber-600 tabular-nums">{auditSecurityStats.warning}</p>
                      </div>
                      <div className="p-3 bg-amber-50 text-amber-600 border border-amber-200 rounded-lg">
                        <AlertCircle className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
                      <div className="space-y-0.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Actores Únicos</span>
                        <p className="text-2xl font-extrabold text-[#8E0E75] tabular-nums">{auditSecurityStats.actorsCount}</p>
                      </div>
                      <div className="p-3 bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30 rounded-lg">
                        <Users className="h-5 w-5" />
                      </div>
                    </div>
                  </div>

                  {/* Barra de Filtros de Auditoría de Seguridad */}
                  <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                      <input
                        type="text"
                        placeholder="Buscar por acción, usuario, entidad o detalle forense..."
                        value={auditSearchTerm}
                        onChange={(e) => setAuditSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 bg-[#F8F6FC] p-1 rounded-xl border border-[#D8CFF0] text-[11px] font-bold">
                        {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
                          <button
                            key={sev}
                            type="button"
                            onClick={() => setAuditSeverityFilter(sev)}
                            className={`px-2.5 py-1 rounded-lg uppercase tracking-wider transition-all cursor-pointer ${
                              auditSeverityFilter === sev
                                ? sev === 'critical'
                                  ? 'bg-red-600 text-white'
                                  : sev === 'warning'
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-[#191654] text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {sev === 'all' ? 'Todos' : sev}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={loadAuditData}
                        className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#8E0E75] hover:bg-[#720B5E] text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-xs shrink-0"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
                        <span>Sincronizar</span>
                      </button>
                    </div>
                  </div>

                  {/* Tabla Inmutable de Logs de Seguridad */}
                  <div className="bg-white border border-[#D8CFF0] rounded-2xl shadow-xs overflow-hidden">
                    <div className="px-5 py-3.5 bg-[#F8F6FC] border-b border-[#D8CFF0] flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#8E0E75]" />
                        <span className="text-xs font-extrabold uppercase tracking-wider text-[#292929]">
                          Bóveda Inmutable de Eventos de Seguridad ({auditSecurityFiltered.length})
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#8E0E75] font-bold">WORM Immutability Activa</span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-white border-b border-[#EAE4F5] text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                            <th className="py-3 px-4">Fecha & Hora</th>
                            <th className="py-3 px-4">Severidad</th>
                            <th className="py-3 px-4">Acción</th>
                            <th className="py-3 px-4">Actor / Rol</th>
                            <th className="py-3 px-4">Entidad</th>
                            <th className="py-3 px-4">Detalles Forenses</th>
                            <th className="py-3 px-4">IP / Origen</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAE4F5] text-xs">
                          {isLoadingAudit ? (
                            <tr>
                              <td colSpan={7} className="py-8 text-center text-[#4A4A4A]">
                                <div className="flex items-center justify-center gap-2">
                                  <RefreshCw className="h-4 w-4 animate-spin text-[#8E0E75]" />
                                  <span>Cargando eventos de auditoría inmutables...</span>
                                </div>
                              </td>
                            </tr>
                          ) : auditSecurityFiltered.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-8 text-center text-[#4A4A4A]">
                                <p className="font-bold">No hay eventos de seguridad que coincidan con la búsqueda.</p>
                                <p className="text-[11px] text-slate-500 mt-1">
                                  {auditNotice || 'Cuando se produzcan accesos o cambios administrativos aparecerán aquí en tiempo real.'}
                                </p>
                              </td>
                            </tr>
                          ) : (
                            auditSecurityFiltered.map((log) => {
                              const dateObj = new Date(log.created_at);
                              const formattedDate = dateObj.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
                              const formattedTime = dateObj.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

                              return (
                                <tr key={log.id} className="hover:bg-[#F8F6FC]/60 transition-colors">
                                  {/* Fecha & Hora */}
                                  <td className="py-3 px-4 font-mono text-[11px] text-[#292929] whitespace-nowrap">
                                    <span className="font-bold block">{formattedDate}</span>
                                    <span className="text-[#8E0E75] text-[10px]">{formattedTime}</span>
                                  </td>

                                  {/* Severidad */}
                                  <td className="py-3 px-4">
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                                        log.severity === 'critical'
                                          ? 'bg-red-100 text-red-800 border border-red-200'
                                          : log.severity === 'warning'
                                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                          : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      }`}
                                    >
                                      {log.severity}
                                    </span>
                                  </td>

                                  {/* Acción */}
                                  <td className="py-3 px-4 font-mono font-bold text-xs text-[#191654]">
                                    {log.action}
                                  </td>

                                  {/* Actor / Rol */}
                                  <td className="py-3 px-4">
                                    <div className="space-y-0.5">
                                      <span className="font-bold text-[#292929] block">{log.user_email}</span>
                                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-bold uppercase">
                                        {log.user_role}
                                      </span>
                                    </div>
                                  </td>

                                  {/* Entidad */}
                                  <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                                    <span className="font-bold uppercase text-[#8E0E75] block">{log.entity_type}</span>
                                    {log.entity_id && <span className="text-[10px] text-slate-400 truncate block max-w-[120px]">{log.entity_id}</span>}
                                  </td>

                                  {/* Detalles Forenses */}
                                  <td className="py-3 px-4 max-w-xs">
                                    {log.details && Object.keys(log.details).length > 0 ? (
                                      <pre className="text-[10px] font-mono bg-slate-50 p-1.5 rounded border border-slate-200 text-slate-700 overflow-x-auto max-h-16">
                                        {JSON.stringify(log.details, null, 1)}
                                      </pre>
                                    ) : (
                                      <span className="text-slate-400 italic text-[11px]">Sin detalles adicionales</span>
                                    )}
                                  </td>

                                  {/* IP / Origen */}
                                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                    {log.ip_address || 'Servidor Interno'}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* VISTA 2: AUDITORÍA DE IMPUTACIONES OPERATIVAS (Brain Time) */}
              {auditCategory === 'operations' && (
                <div className="space-y-6">
              
              {/* Tarjetas de Métricas de Auditoría */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Horas Imputadas Hoy</span>
                    <p className="text-2xl font-extrabold text-[#8E0E75] tabular-nums">{auditStats.todayHours}</p>
                  </div>
                  <div className="p-3 bg-[#8E0E75]/10 text-[#8E0E75] border border-[#8E0E75]/30 rounded-lg">
                    <Clock className="h-5 w-5" />
                  </div>
                </div>

                <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Horas Este Mes</span>
                    <p className="text-2xl font-extrabold text-blue-700 tabular-nums">{auditStats.monthHours}</p>
                  </div>
                  <div className="p-3 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg">
                    <Calendar className="h-5 w-5" />
                  </div>
                </div>

                <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Clientes Activos</span>
                    <p className="text-2xl font-extrabold text-[#292929] tabular-nums">{auditStats.companiesCount}</p>
                  </div>
                  <div className="p-3 bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0] rounded-lg">
                    <Building2 className="h-5 w-5" />
                  </div>
                </div>

                <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A]">Usuarios Imputando</span>
                    <p className="text-2xl font-extrabold text-emerald-700 tabular-nums">{auditStats.usersCount}</p>
                  </div>
                  <div className="p-3 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg">
                    <Users className="h-5 w-5" />
                  </div>
                </div>
              </div>

              {/* Barra de Filtro y Refresco de Auditoría */}
              <div className="bg-white border border-[#D8CFF0] p-4 rounded-2xl shadow-xs flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#4A4A4A]" />
                  <input
                    type="text"
                    placeholder="Filtrar registros por empleado, cliente o tarea..."
                    value={auditSearchTerm}
                    onChange={(e) => setAuditSearchTerm(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 border border-[#D8CFF0] rounded-xl text-xs focus:outline-hidden focus:border-[#8E0E75] bg-[#F8F6FC]"
                  />
                </div>

                <button
                  type="button"
                  onClick={loadAuditData}
                  className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#8E0E75] hover:bg-[#720B5E] text-white text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-xs shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoadingAudit ? 'animate-spin' : ''}`} />
                  <span>Actualizar Auditoría</span>
                </button>
              </div>

              {/* Feed de Actividad en Vivo */}
              <div className="bg-white border border-[#D8CFF0] rounded-2xl shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 bg-[#F8F6FC] border-b border-[#D8CFF0] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="h-4 w-4 text-[#8E0E75]" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#292929]">
                      Registro Cronológico de Actividad en Brain Time ({auditFiltered.length})
                    </span>
                  </div>
                  <span className="text-[11px] text-[#4A4A4A]">Últimas imputaciones en vivo</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-white border-b border-[#EAE4F5] text-[11px] font-extrabold uppercase tracking-wider text-[#4A4A4A]">
                        <th className="py-3 px-4">Fecha & Hora</th>
                        <th className="py-3 px-4">Empleado</th>
                        <th className="py-3 px-4">Cliente / Empresa</th>
                        <th className="py-3 px-4">Duración</th>
                        <th className="py-3 px-4">Tipo</th>
                        <th className="py-3 px-4">Tarea / Descripción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE4F5] text-xs">
                      {isLoadingAudit ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#4A4A4A]">
                            <div className="flex items-center justify-center gap-2">
                              <RefreshCw className="h-4 w-4 animate-spin text-[#8E0E75]" />
                              <span>Cargando registros de auditoría en vivo...</span>
                            </div>
                          </td>
                        </tr>
                      ) : auditFiltered.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#4A4A4A]">
                            No hay registros de tiempo que coincidan con la búsqueda.
                          </td>
                        </tr>
                      ) : (
                        auditFiltered.map((entry) => {
                          const dateStr = entry.work_date || (entry.created_at ? entry.created_at.split('T')[0] : 'Hoy');
                          const timeStr = entry.start_time ? `${entry.start_time} - ${entry.end_time || '...'}` : '';

                          return (
                            <tr key={entry.id} className="hover:bg-[#F8F6FC]/60 transition-colors">
                              {/* Fecha & Hora */}
                              <td className="py-3 px-4 font-mono text-[11px] text-[#292929] whitespace-nowrap">
                                <span className="font-bold block">{dateStr}</span>
                                {timeStr && <span className="text-[#8E0E75] text-[10px]">{timeStr}</span>}
                              </td>

                              {/* Empleado */}
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2 min-w-0">
                                  <UserAvatar
                                    src={entry.profile?.avatar_url}
                                    name={entry.profile?.full_name || 'Empleado'}
                                    size="sm"
                                    className="ring-1 ring-[#D8CFF0]"
                                  />
                                  <div className="min-w-0">
                                    <span className="font-bold text-[#292929] block truncate">
                                      {entry.profile?.full_name || 'Empleado'}
                                    </span>
                                    <span className="text-[10px] text-[#4A4A4A] block truncate">
                                      {entry.profile?.email || ''}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              {/* Empresa */}
                              <td className="py-3 px-4">
                                <span className="font-bold text-[#292929]">
                                  {entry.company?.name || 'Cliente'}
                                </span>
                              </td>

                              {/* Duración */}
                              <td className="py-3 px-4 font-mono font-bold text-[#8E0E75] tabular-nums whitespace-nowrap">
                                {formatMinutes(entry.duration_minutes || 0)}
                              </td>

                              {/* Tipo de Cómputo */}
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${
                                    entry.compute_type === 'puntual'
                                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                  }`}
                                >
                                  {entry.compute_type === 'puntual' ? 'Extra' : 'Cuota'}
                                </span>
                              </td>

                              {/* Descripción */}
                              <td className="py-3 px-4 text-[#4A4A4A] max-w-xs truncate" title={entry.description || ''}>
                                {entry.description || <span className="italic text-neutral-400">Sin descripción</span>}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
            )}
          </div>
  );
}
