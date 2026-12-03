'use client';

import React, { useState } from 'react';
import { 
  Building2, 
  Plus, 
  Trash2, 
  Archive, 
  Layers,
  Clock, 
  Tag, 
  Mail, 
  User, 
  FileSpreadsheet,
  Pencil,
  Search,
  CheckCircle2,
  Upload,
  Download,
  RotateCcw
} from 'lucide-react';
import { Company, TimeEntry, ClientType, CompanyQuotaActivity } from '@/types/database';
import { EditCompanyModal } from '@/components/coordinator/edit-company-modal';
import { DeleteCompanyModal } from '@/components/coordinator/delete-company-modal';
import { CompanyImportModal } from '@/components/coordinator/company-import-modal';
import { QuotaActivitiesTooltipCell } from '@/components/coordinator/quota-activities-tooltip';
import { CompanyLogo } from '@/components/ui/company-logo';
import { AnimatedTrashIcon } from '@/components/ui/animated-trash-icon';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import { 
  downloadCompanyCSVTemplate, 
  exportCompaniesToCSV, 
  ParsedCompanyItem 
} from '@/lib/company-csv-service';

interface CompanyCrudProps {
  companies: Company[];
  entries: TimeEntry[];
  onCreateCompany: (
    name: string,
    clientType: ClientType,
    quotaHours: number | null,
    cif?: string,
    contactName?: string,
    contactEmail?: string
  ) => Promise<void>;
  onUpdateCompany: (
    id: string,
    updates: {
      name: string;
      client_type: ClientType;
      monthly_hours_quota: number | null;
      cif?: string | null;
      contact_name?: string | null;
      contact_email?: string | null;
      is_active?: boolean;
      logo_url?: string | null;
      quota_activities?: CompanyQuotaActivity[];
    }
  ) => Promise<void>;
  onBatchImportCompanies: (companies: ParsedCompanyItem[], replaceAll: boolean) => Promise<void>;
  onToggleCompanyStatus: (id: string, currentStatus: boolean) => Promise<void>;
  onDeleteCompany: (id: string) => Promise<void>;
}

export function CompanyCrud({
  companies,
  entries,
  onCreateCompany,
  onUpdateCompany,
  onBatchImportCompanies,
  onToggleCompanyStatus,
  onDeleteCompany,
}: CompanyCrudProps) {
  const [newCompanyName, setNewCompanyName] = useState('');
  const [clientType, setClientType] = useState<ClientType>('cuota');
  const [monthlyQuota, setMonthlyQuota] = useState<string>('15');
  const [cif, setCif] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isCreatingCompany, setIsCreatingCompany] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [deletingCompany, setDeletingCompany] = useState<Company | null>(null);
  const [isDeletingCompany, setIsDeletingCompany] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived'>('active');
  const [searchQuery, setSearchQuery] = useState('');

  const handleCreateCompanySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompanyName.trim()) return;

    setIsCreatingCompany(true);
    try {
      const quota = clientType === 'cuota' ? parseFloat(monthlyQuota) || 15 : null;
      await onCreateCompany(
        newCompanyName.trim(),
        clientType,
        quota,
        cif.trim() || undefined,
        contactName.trim() || undefined,
        contactEmail.trim() || undefined
      );
      setNewCompanyName('');
      setMonthlyQuota('15');
      setCif('');
      setContactName('');
      setContactEmail('');
      setShowAdvanced(false);
    } finally {
      setIsCreatingCompany(false);
    }
  };

  const activeCount = companies.filter((c) => c.is_active).length;
  const archivedCount = companies.filter((c) => !c.is_active).length;

  const filteredCompanies = companies.filter((company) => {
    const matchesStatus = statusFilter === 'active' ? company.is_active : !company.is_active;
    if (!matchesStatus) return false;

    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase().trim();
    return (
      company.name.toLowerCase().includes(term) ||
      (company.cif && company.cif.toLowerCase().includes(term)) ||
      (company.contact_name && company.contact_name.toLowerCase().includes(term)) ||
      (company.contact_email && company.contact_email.toLowerCase().includes(term))
    );
  });

  const deletingCompanyEntries = deletingCompany
    ? entries.filter((e) => e.company_id === deletingCompany.id)
    : [];
  const deletingCompanyTotalMinutes = deletingCompanyEntries.reduce(
    (sum, e) => sum + e.duration_minutes,
    0
  );

  const handleConfirmDeleteCompany = async () => {
    if (!deletingCompany) return;
    setIsDeletingCompany(true);
    try {
      await onDeleteCompany(deletingCompany.id);
      setDeletingCompany(null);
    } finally {
      setIsDeletingCompany(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      {/* Formulario de Alta de Empresa / Cliente con Datos Detallados */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white p-6 shadow-md shadow-[#191654]/6 transition-shadow hover:shadow-lg hover:shadow-[#191654]/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#EAE4F5] mb-4 gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#F8F6FC] text-[#8E0E75] border border-[#D8CFF0]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-extrabold uppercase tracking-tight text-base text-[#292929]">
                DAR DE ALTA <span className="text-[#8E0E75]">EMPRESA / CLIENTE</span>
              </h3>
              <p className="text-xs text-[#4A4A4A] font-light">
                Configura el tipo de cliente (cuota mensual o trabajos puntuales) e información fiscal y de contacto oficial.
              </p>
            </div>
          </div>

          {/* Accesos rápidos de CSV */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={downloadCompanyCSVTemplate}
              className="group/download inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] hover:border-[#8E0E75] text-[#8E0E75] text-xs font-bold transition-all shadow-2xs cursor-pointer"
              title="Descargar plantilla .CSV para rellenar en Excel"
            >
              <AnimatedDownloadIcon className="h-3.5 w-3.5" />
              <span>Plantilla CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#8E0E75] text-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-xs font-extrabold uppercase tracking-wider transition-all shadow-2xs cursor-pointer"
              title="Importar múltiples empresas desde archivo CSV"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Importar CSV</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleCreateCompanySubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {/* Nombre de la empresa */}
            <div className="md:col-span-5">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#292929] mb-1.5">
                Nombre de la Empresa / Cliente
              </label>
              <input
                type="text"
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                placeholder="ej. BrandStudio SL, InnovaTech..."
                className="w-full px-4 py-2.5 rounded-xl border border-[#D8CFF0] bg-white text-sm text-[#292929] placeholder:text-slate-400 focus:border-[#8E0E75] focus:ring-2 focus:ring-[#8E0E75]/15 outline-none transition-all"
                required
              />
            </div>

            {/* Selector de Tipo de Cliente (Cuota vs Puntual) */}
            <div className="md:col-span-4">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#292929] mb-1.5">
                Tipo de Relación Comercial
              </label>
              <div className="flex items-center rounded-xl bg-[#F8F6FC] p-1 border border-[#D8CFF0]">
                <button
                  type="button"
                  onClick={() => setClientType('cuota')}
                  className={`flex-1 py-1.5 text-xs font-extrabold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    clientType === 'cuota'
                      ? 'bg-[#8E0E75] text-white shadow-xs'
                      : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                  }`}
                >
                  Cliente Cuota
                </button>
                <button
                  type="button"
                  onClick={() => setClientType('puntual')}
                  className={`flex-1 py-1.5 text-xs font-extrabold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
                    clientType === 'puntual'
                      ? 'bg-[#191654] text-white shadow-xs'
                      : 'text-[#4A4A4A] hover:text-[#191654]'
                  }`}
                >
                  Cliente Puntual
                </button>
              </div>
            </div>

            {/* Input de Cuota Mensual (Solo si es Cliente Cuota) */}
            <div className="md:col-span-3">
              {clientType === 'cuota' ? (
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[#292929] mb-1.5">
                    Cuota Mensual (Horas)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={monthlyQuota}
                      onChange={(e) => setMonthlyQuota(e.target.value)}
                      placeholder="ej. 15"
                      className="w-full px-3 py-2 rounded-xl border border-[#D8CFF0] bg-white text-sm font-extrabold font-mono tabular-nums text-[#8E0E75] focus:border-[#8E0E75] outline-none"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#4A4A4A]">
                      h / mes
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#4A4A4A] italic py-2.5">
                  Sin cuota fija pactada (por tarea)
                </div>
              )}
            </div>
          </div>

          {/* Botón para desplegar campos opcionales de información detallada */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-xs font-bold text-[#8E0E75] hover:text-[#700B5C] uppercase tracking-wider cursor-pointer"
            >
              {showAdvanced ? 'Ocultar datos de contacto y CIF' : 'Añadir CIF y persona de contacto (opcional)'}
            </button>
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0]">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A] mb-1">
                  NIF / CIF
                </label>
                <input
                  type="text"
                  value={cif}
                  onChange={(e) => setCif(e.target.value)}
                  placeholder="ej. B-87654321"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CFF0] bg-white text-xs text-[#292929] focus:border-[#8E0E75] outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A] mb-1">
                  Persona de Contacto
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="ej. Laura Gómez (Dir. Marketing)"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CFF0] bg-white text-xs text-[#292929] focus:border-[#8E0E75] outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#4A4A4A] mb-1">
                  Email de Contacto
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="ej. contacto@empresa.com"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CFF0] bg-white text-xs text-[#292929] focus:border-[#8E0E75] outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8E0E75] hover:text-[#700B5C] hover:underline cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>¿Tienes muchas empresas? Importa un archivo CSV con un clic</span>
            </button>

            <button
              type="submit"
              disabled={isCreatingCompany || !newCompanyName.trim()}
              className="flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#8E0E75] text-white text-xs font-extrabold uppercase tracking-wider hover:bg-[#700B5C] active:scale-95 disabled:opacity-50 transition-all shadow-md shadow-[#8E0E75]/25 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{isCreatingCompany ? 'Creando...' : 'Guardar Empresa'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Listado Líquido de Empresas con Búsqueda, Importación y Edición Completa */}
      <div className="w-full rounded-2xl border-2 border-[#D0C4EB] bg-white overflow-hidden shadow-md shadow-[#191654]/6 transition-shadow hover:shadow-lg hover:shadow-[#191654]/10">
        <div className="px-6 py-4 bg-[#F8F6FC] border-b border-[#D8CFF0] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h4 className="font-extrabold uppercase tracking-tight text-sm text-[#292929]">
              EMPRESAS Y CLIENTES <span className="text-[#8E0E75]">REGISTRADOS</span> ({companies.length})
            </h4>
            <p className="text-xs text-[#4A4A4A] font-light">
              Pasa el ratón por las horas pactadas para ver en qué actividades se dedican o haz clic para editar la empresa
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro Activos / Archivados */}
            <div
              className="inline-flex items-center rounded-xl bg-white p-1 border border-[#D8CFF0] shadow-2xs"
              role="tablist"
              aria-label="Filtrar empresas por estado"
            >
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'active'}
                onClick={() => setStatusFilter('active')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold uppercase tracking-tight transition-all cursor-pointer ${
                  statusFilter === 'active'
                    ? 'bg-[#8E0E75] text-white shadow-xs'
                    : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Activos ({activeCount})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={statusFilter === 'archived'}
                onClick={() => setStatusFilter('archived')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold uppercase tracking-tight transition-all cursor-pointer ${
                  statusFilter === 'archived'
                    ? 'bg-[#191654] text-white shadow-xs'
                    : 'text-[#4A4A4A] hover:text-[#191654]'
                }`}
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Archivados ({archivedCount})</span>
              </button>
            </div>

            {/* Buscador Rápido de Empresas */}
            <div className="relative w-full sm:w-56">
              <Search className="h-4 w-4 text-[#8E0E75] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar cliente, CIF..."
                className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-[#D8CFF0] bg-white text-xs text-[#292929] placeholder:text-slate-400 focus:border-[#8E0E75] focus:ring-1 focus:ring-[#8E0E75]/20 outline-none transition-all"
              />
            </div>

            {/* Descargar Plantilla */}
            <button
              type="button"
              onClick={downloadCompanyCSVTemplate}
              className="group/download inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#F8F6FC] text-[#8E0E75] text-xs font-bold transition-all shadow-2xs cursor-pointer"
              title="Descargar plantilla oficial CSV para rellenar en Excel"
            >
              <AnimatedDownloadIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Plantilla CSV</span>
            </button>

            {/* Importar CSV */}
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-extrabold uppercase tracking-wider transition-all shadow-2xs cursor-pointer hover:scale-105 active:scale-95"
              title="Importar catálogo de empresas desde archivo CSV"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Importar CSV</span>
            </button>

            {/* Exportar CSV */}
            <button
              type="button"
              onClick={() => exportCompaniesToCSV(companies)}
              disabled={companies.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#F8F6FC] text-[#4A4A4A] hover:text-[#8E0E75] text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-50"
              title="Exportar catálogo actual de empresas a CSV"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exportar</span>
            </button>
          </div>
        </div>

        {companies.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4A4A4A]">
            No hay empresas registradas todavía. Añade la primera arriba o importa un archivo CSV.
          </div>
        ) : filteredCompanies.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4A4A4A]">
            {searchQuery.trim()
              ? `No se encontraron empresas en ${statusFilter === 'active' ? 'Activos' : 'Archivados'} con el término "${searchQuery}".`
              : statusFilter === 'active'
              ? 'No hay empresas activas en este momento.'
              : 'No hay empresas archivadas en este apartado.'}
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F6FC] text-[#292929] font-extrabold uppercase tracking-wider border-b border-[#D8CFF0]">
                <tr>
                  <th className="px-6 py-3.5">Empresa / Cliente</th>
                  <th className="px-6 py-3.5 text-center">Tipo de Cliente</th>
                  <th className="px-6 py-3.5 text-center">Cuota Pactada</th>
                  <th className="px-6 py-3.5 text-center">Contacto / CIF</th>
                  <th className="px-6 py-3.5 text-center">Estado</th>
                  <th className="px-6 py-3.5 text-center">Horas Imputadas</th>
                  <th className="px-6 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4F5]">
                {filteredCompanies.map((company) => {
                  const companyEntries = entries.filter((e) => e.company_id === company.id);
                  const totalCompanyMinutes = companyEntries.reduce((sum, e) => sum + e.duration_minutes, 0);

                  return (
                    <tr key={company.id} className="group/company-row hover:bg-[#F8F6FC] transition-colors border-b border-[#F0EAF8] last:border-b-0">
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-lg bg-white border border-[#D8CFF0] flex items-center justify-center shrink-0 overflow-visible p-1 shadow-2xs">
                            <CompanyLogo company={company} size="md" interactive className="h-full w-full" />
                          </div>
                          <div>
                            <button
                              type="button"
                              onClick={() => setEditingCompany(company)}
                              className="font-bold text-sm text-[#292929] hover:text-[#8E0E75] flex items-center gap-1.5 transition-colors text-left cursor-pointer group"
                              title="Haz clic para editar los datos de esta empresa"
                            >
                              <span>{company.name}</span>
                              <Pencil className="h-3 w-3 text-slate-300 group-hover:text-[#8E0E75] transition-colors" />
                            </button>
                            {company.cif && (
                              <span className="text-[11px] text-[#4A4A4A] font-mono block">CIF: {company.cif}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider border ${
                            company.client_type === 'cuota'
                              ? 'bg-[#8E0E75]/10 text-[#8E0E75] border-[#8E0E75]/30'
                              : 'bg-[#191654]/10 text-[#191654] border-[#191654]/30'
                          }`}
                        >
                          {company.client_type === 'cuota' ? (
                            <>
                              <Clock className="h-3 w-3" />
                              <span>Cuota</span>
                            </>
                          ) : (
                            <>
                              <Tag className="h-3 w-3" />
                              <span>Puntual</span>
                            </>
                          )}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-center font-mono tabular-nums font-extrabold text-xs">
                        <QuotaActivitiesTooltipCell
                          company={company}
                          onEdit={() => setEditingCompany(company)}
                        />
                      </td>
                      <td className="px-6 py-3.5 text-center text-[11px] text-[#4A4A4A]">
                        {company.contact_name ? (
                          <div>
                            <span className="font-medium text-[#292929] block">{company.contact_name}</span>
                            {company.contact_email && (
                              <span className="text-[11px] text-slate-500 font-mono block">{company.contact_email}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">No especificado</span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wider border ${
                            company.is_active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-red-50 text-red-700 border-red-300'
                          }`}
                        >
                          {company.is_active ? 'Activa' : 'Archivada'}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-center font-mono tabular-nums font-bold text-[#8E0E75]">
                        {(totalCompanyMinutes / 60).toFixed(1)} hrs ({companyEntries.length} reg.)
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Botón Editar Empresa */}
                          <button
                            type="button"
                            onClick={() => setEditingCompany(company)}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-xl border-2 border-[#D8CFF0] bg-white text-[#8E0E75] hover:bg-[#F8F6FC] hover:border-[#8E0E75] transition-colors cursor-pointer"
                            title="Editar Empresa / Cuota / Contacto"
                            aria-label={`Editar ${company.name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>

                          {/* Botón Archivar/Reactivar */}
                          <button
                            type="button"
                            onClick={() => onToggleCompanyStatus(company.id, company.is_active)}
                            className={`h-9 w-9 inline-flex items-center justify-center rounded-xl border-2 border-[#D8CFF0] bg-white transition-colors cursor-pointer ${
                              company.is_active
                                ? 'text-[#4A4A4A] hover:bg-[#F8F6FC] hover:text-[#8E0E75] hover:border-[#8E0E75]'
                                : 'text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300'
                            }`}
                            title={company.is_active ? 'Archivar Empresa' : 'Reactivar Empresa'}
                            aria-label={company.is_active ? `Archivar ${company.name}` : `Reactivar ${company.name}`}
                          >
                            {company.is_active ? <Archive className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
                          </button>

                          {/* Botón Eliminar Definitivamente */}
                          <button
                            type="button"
                            onClick={() => setDeletingCompany(company)}
                            aria-label={`Eliminar empresa ${company.name}`}
                            className="group/trash h-9 w-9 inline-flex items-center justify-center rounded-xl border-2 border-rose-200 bg-white text-rose-500 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 transition-colors cursor-pointer"
                            title="Eliminar Empresa y todas sus horas"
                          >
                            <AnimatedTrashIcon className="h-4 w-4" company={company} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Edición de Empresa */}
      <EditCompanyModal
        isOpen={!!editingCompany}
        company={editingCompany}
        onClose={() => setEditingCompany(null)}
        onSave={onUpdateCompany}
      />

      {/* Modal de Confirmación Crítica de Eliminación */}
      <DeleteCompanyModal
        company={deletingCompany}
        entriesCount={deletingCompanyEntries.length}
        totalMinutes={deletingCompanyTotalMinutes}
        isDeleting={isDeletingCompany}
        onClose={() => !isDeletingCompany && setDeletingCompany(null)}
        onConfirmDelete={handleConfirmDeleteCompany}
      />

      {/* Modal de Importación CSV de Empresas */}
      <CompanyImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={onBatchImportCompanies}
      />
    </div>
  );
}
