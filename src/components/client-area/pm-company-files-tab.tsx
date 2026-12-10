'use client';

import React from 'react';
import {
  CloudUpload,
  Eye,
  Folder,
  FolderPlus,
  Inbox,
  Mail,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { AppSelect, SelectOption } from '@/components/ui/app-select';
import { AppSlideTabs } from '@/components/ui/app-slide-tabs';
import { AnimatedDownloadIcon } from '@/components/ui/animated-download-icon';
import {
  describeRemainingExpiry,
  EXPIRY_PRESET_LABELS,
  formatFileSize,
  formatMadridCompact,
} from '@/lib/client-area/time';
import type {
  ClientAreaCompany,
  ClientFolder,
  ClientPublicationVersion,
  ClientQueueUpload,
  ExpiryPreset,
} from '@/types/client-area';
import { EXPIRY_CHANGE_OPTIONS, PreviewTargetState } from './pm-shared';

export interface PmCompanyFilesTabProps {
  detailCompany: ClientAreaCompany;
  detailFolders: ClientFolder[];
  detailQueue: ClientQueueUpload[];
  detailVersions: ClientPublicationVersion[];
  selectedQueueIds: Set<string>;
  setSelectedQueueIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  rightSubView: 'folders' | 'published';
  setRightSubView: (view: 'folders' | 'published') => void;
  selectedFolderId: string | null;
  setSelectedFolderId: (id: string | null) => void;
  newFolderName: string;
  setNewFolderName: (v: string) => void;
  newFolderParentId: string;
  setNewFolderParentId: (v: string) => void;
  renamingFolderId: string | null;
  setRenamingFolderId: (id: string | null) => void;
  renamingFolderValue: string;
  setRenamingFolderValue: (v: string) => void;
  isDraggingDirect: boolean;
  setIsDraggingDirect: (v: boolean) => void;
  isUploadingDirect: boolean;
  directFileRef: React.RefObject<HTMLInputElement>;
  folderParentOptions: SelectOption[];
  visibleVersionsInRightPanel: ClientPublicationVersion[];
  handleDirectPmUpload: (files: FileList | File[]) => void;
  handleDiscardQueueItem: (queueId: string) => void;
  openPublishForItems: (companyId: string, items: ClientQueueUpload[]) => void;
  handleCreateFolder: (e: React.FormEvent) => void;
  handleRenameFolder: (folderId: string) => void;
  handlePublicationAction: (versionId: string, payload: Record<string, unknown>, successMsg: string) => Promise<void>;
  setRepublishTarget: (ver: ClientPublicationVersion | null) => void;
  setRepublishDesc: (desc: string) => void;
  setRepublishExpiry: (preset: ExpiryPreset) => void;
  setPreviewTarget: (target: PreviewTargetState | null) => void;
}

/** Pestaña de gestión de cola, subidas directas y archivos publicados del cliente. */
export function PmCompanyFilesTab({
  detailCompany,
  detailFolders,
  detailQueue,
  detailVersions,
  selectedQueueIds,
  setSelectedQueueIds,
  rightSubView,
  setRightSubView,
  selectedFolderId,
  setSelectedFolderId,
  newFolderName,
  setNewFolderName,
  newFolderParentId,
  setNewFolderParentId,
  renamingFolderId,
  setRenamingFolderId,
  renamingFolderValue,
  setRenamingFolderValue,
  isDraggingDirect,
  setIsDraggingDirect,
  isUploadingDirect,
  directFileRef,
  folderParentOptions,
  visibleVersionsInRightPanel,
  handleDirectPmUpload,
  handleDiscardQueueItem,
  openPublishForItems,
  handleCreateFolder,
  handleRenameFolder,
  handlePublicationAction,
  setRepublishTarget,
  setRepublishDesc,
  setRepublishExpiry,
  setPreviewTarget,
}: PmCompanyFilesTabProps) {
  const selectedQueueItems = detailQueue.filter((q) => selectedQueueIds.has(q.id));

  return (
              <div className="flex-1 min-h-0 flex flex-col gap-3.5 overflow-hidden">
                {/* FILA SUPERIOR: 2 recuadros paralelos con altura equilibrada */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch shrink-0">
                  {/* RECUADRO 1 (Arriba Izquierda): Archivos pendientes de confirmar */}
                  <div className="lg:col-span-7 bg-amber-50/75 border-2 border-amber-400 rounded-2xl overflow-hidden shadow-md flex flex-col lg:h-[265px]">
                    <div className="bg-gradient-to-r from-amber-600 to-amber-500 px-5 py-3.5 text-white flex items-center justify-between gap-3 shrink-0">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                          <Inbox className="h-5 w-5 text-white" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xl sm:text-2xl font-extrabold leading-tight flex items-center gap-2.5">
                            <span>Archivos pendientes de confirmar</span>
                            <span className="px-3 py-0.5 rounded-full text-base font-extrabold bg-white text-amber-700 tabular-nums">
                              {detailQueue.length}
                            </span>
                          </h3>
                          <p className="text-xs sm:text-sm text-amber-50 font-medium">
                            Solo visibles para Brain Up hasta que los confirmes y publiques.
                          </p>
                        </div>
                      </div>
                      {selectedQueueItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => openPublishForItems(detailCompany.id, selectedQueueItems)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-extrabold bg-white text-amber-700 hover:bg-amber-50 shadow-sm shrink-0"
                        >
                          <Send className="h-4 w-4" />
                          Publicar ({selectedQueueItems.length})
                        </button>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col min-h-0">
                      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                        {detailQueue.length === 0 ? (
                          <div className="py-7 px-4 text-center rounded-xl bg-white/85 border-2 border-amber-200 text-sm font-semibold text-amber-900/75">
                            No hay archivos pendientes de confirmar para este cliente.
                          </div>
                        ) : (
                          detailQueue.map((item) => {
                            const checked = selectedQueueIds.has(item.id);
                            return (
                              <div
                                key={item.id}
                                className={`p-3 rounded-xl border-2 transition-colors ${
                                  checked
                                    ? 'border-[#8E0E75] bg-white shadow-sm'
                                    : 'border-amber-300 bg-white hover:border-amber-500'
                                }`}
                              >
                                <div className="flex items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const next = new Set(selectedQueueIds);
                                      if (e.target.checked) next.add(item.id);
                                      else next.delete(item.id);
                                      setSelectedQueueIds(next);
                                    }}
                                    className="mt-1 h-4 w-4 rounded border-amber-400 text-[#8E0E75] focus:ring-[#8E0E75]"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm sm:text-base font-extrabold text-[#191654] truncate" title={item.file_name}>
                                      {item.file_name}
                                    </p>
                                    <p className="text-xs font-semibold text-slate-600 mt-0.5">
                                      {formatFileSize(item.size_bytes)} · {item.uploaded_by_name} ·{' '}
                                      {formatMadridCompact(item.created_at)}
                                    </p>
                                    {item.internal_note && (
                                      <p className="mt-1 text-xs font-semibold text-[#8E0E75] bg-[#F8F6FC] border border-[#D8CFF0] px-2.5 py-0.5 rounded-lg truncate">
                                        Nota interna: {item.internal_note}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-2.5 flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewTarget({
                                        title: item.file_name,
                                        fileName: item.file_name,
                                        mimeType: item.mime_type,
                                        sizeBytes: item.size_bytes,
                                        contentUrl: `/api/client-area/download/${item.id}?source=queue&disposition=inline`,
                                        folderPath: 'Cola privada Project Manager',
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-[#F8F6FC] border border-[#D8CFF0] text-[#191654] hover:bg-[#EAE4F7]"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Ver
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDiscardQueueItem(item.id)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Descartar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openPublishForItems(detailCompany.id, [item])}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-xs"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    Preparar publicación
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* RECUADRO 2 (Arriba Derecha): Subir archivos */}
                  <div className="lg:col-span-5 bg-[#FAF5FF] border-2 border-[#8E0E75]/55 rounded-2xl overflow-hidden shadow-md flex flex-col lg:h-[265px]">
                    <div className="bg-gradient-to-r from-[#8E0E75] to-[#6B106A] px-5 py-3.5 text-white flex items-center gap-3 shrink-0">
                      <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                        <CloudUpload className="h-5 w-5 text-white" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xl sm:text-2xl font-extrabold leading-tight">Subir archivos</h3>
                        <p className="text-xs sm:text-sm text-purple-100 font-medium">
                          Carga directa Project Manager a la cola de {detailCompany.name}
                        </p>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-center min-h-0">
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setIsDraggingDirect(true);
                        }}
                        onDragLeave={() => setIsDraggingDirect(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDraggingDirect(false);
                          if (e.dataTransfer.files?.length) handleDirectPmUpload(e.dataTransfer.files);
                        }}
                        className={`p-5 rounded-2xl border-2 border-dashed text-center flex flex-col items-center justify-center gap-3 transition-colors h-full min-h-[190px] ${
                          isDraggingDirect
                            ? 'border-[#8E0E75] bg-[#EFE6FB]'
                            : 'border-[#CBB5EC] bg-white hover:border-[#8E0E75]'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-2xl bg-[#EFE6FB] text-[#8E0E75] flex items-center justify-center">
                          <CloudUpload className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-lg font-extrabold text-[#191654]">
                            Arrastra aquí tus archivos
                          </p>
                          <p className="text-sm font-medium text-slate-600">
                            Se añadirán a pendientes de confirmar antes de publicarse
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isUploadingDirect}
                          onClick={() => directFileRef.current?.click()}
                          className="mt-1 inline-flex items-center gap-2 px-6 py-3 rounded-xl text-base font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] shadow-sm transition-colors disabled:opacity-50"
                        >
                          <CloudUpload className="h-5 w-5" />
                          {isUploadingDirect ? 'Subiendo archivos...' : 'Seleccionar archivos'}
                        </button>
                        <input
                          ref={directFileRef}
                          type="file"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files) handleDirectPmUpload(e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* RECUADRO 3 (Parte baja de punta a punta con SCROLL INTERNO DM-15): Archivos publicados y Carpetas compartidas */}
                <div className="w-full flex-1 min-h-0 bg-white border-2 border-[#191654]/35 rounded-2xl overflow-hidden shadow-md flex flex-col">
                  <div className="bg-gradient-to-r from-[#191654] to-[#2B2580] px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <AppSlideTabs
                      value={rightSubView}
                      onChange={(next) => {
                        setRightSubView(next);
                        if (next === 'published') setSelectedFolderId(null);
                      }}
                      size="lg"
                      variant="indigo"
                      surface="white"
                      options={[
                        { value: 'published', label: `Archivos publicados (${detailVersions.length})` },
                        { value: 'folders', label: `Carpetas compartidas (${detailFolders.length})` },
                      ]}
                    />
                  </div>

                  <div className="p-4 flex-1 min-h-0 flex flex-col overflow-hidden">

                  {/* Gestor compacto de carpetas cuando rightSubView === 'folders' */}
                  {rightSubView === 'folders' && (
                    <div className="mt-3 space-y-3 overflow-y-auto pr-1">
                      <form
                        onSubmit={handleCreateFolder}
                        className="p-3 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <div className="sm:col-span-5">
                          <AppSelect
                            value={newFolderParentId}
                            onChange={setNewFolderParentId}
                            options={folderParentOptions}
                            placeholder="Ubicación"
                            searchable={false}
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            value={newFolderName}
                            onChange={(e) => setNewFolderName(e.target.value)}
                            placeholder="Nombre de carpeta o proyecto..."
                            className="w-full px-3 py-2 text-xs rounded-xl border border-[#D8CFF0] bg-white text-[#191654] focus:outline-none focus:border-[#8E0E75]"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <button
                            type="submit"
                            disabled={!newFolderName.trim()}
                            className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C] disabled:opacity-40"
                          >
                            <FolderPlus className="h-3.5 w-3.5" />
                            Crear
                          </button>
                        </div>
                      </form>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {detailFolders.map((f) => {
                          const countInFolder = detailVersions.filter((v) => v.folder_id === f.id).length;
                          const isSelected = selectedFolderId === f.id;
                          return (
                            <div
                              key={f.id}
                              className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                                isSelected
                                  ? 'border-[#8E0E75] bg-[#F8F6FC]'
                                  : 'border-[#EAE4F7] bg-white hover:border-[#D8CFF0]'
                              }`}
                            >
                              {renamingFolderId === f.id ? (
                                <div className="flex items-center gap-1.5 flex-1">
                                  <input
                                    type="text"
                                    value={renamingFolderValue}
                                    onChange={(e) => setRenamingFolderValue(e.target.value)}
                                    className="flex-1 px-2 py-1 text-xs rounded-lg border border-[#8E0E75]"
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRenameFolder(f.id)}
                                    className="px-2 py-1 rounded-lg bg-[#8E0E75] text-white text-[10px] font-bold"
                                  >
                                    Guardar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingFolderId(null)}
                                    className="p-1 text-slate-400"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedFolderId(isSelected ? null : f.id)}
                                    className="flex items-center gap-2 min-w-0 text-left flex-1"
                                  >
                                    <Folder className="h-4 w-4 text-[#8E0E75] shrink-0" />
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-[#191654] truncate">{f.name}</p>
                                      <p className="text-[10px] text-slate-500">
                                        {countInFolder} {countInFolder === 1 ? 'archivo' : 'archivos'} ·{' '}
                                        {f.folder_kind === 'client_material' ? 'Material del cliente' : 'Compartida'}
                                      </p>
                                    </div>
                                  </button>
                                  {f.created_by_role !== 'system' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRenamingFolderId(f.id);
                                        setRenamingFolderValue(f.name);
                                      }}
                                      title="Renombrar carpeta"
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#8E0E75] hover:bg-[#F8F6FC]"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Listado de publicaciones / archivos de carpeta */}
                  <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1">
                    {visibleVersionsInRightPanel.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        {selectedFolderId
                          ? 'Esta carpeta todavía no contiene archivos publicados.'
                          : 'Aún no hay archivos publicados ni material enviado por este cliente.'}
                      </div>
                    ) : (
                      visibleVersionsInRightPanel.map((ver) => {
                        const isClientUpload = ver.source_origin === 'client';
                        const expInfo = describeRemainingExpiry(ver.expires_at);
                        const isPublished = ver.status === 'published';
                        return (
                          <div
                            key={ver.id}
                            className="p-3 rounded-xl border border-[#EAE4F7] bg-[#FAF8FE] space-y-2"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-extrabold text-[#191654] truncate">
                                    {ver.file_name}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#191654]">
                                    v{ver.version_number}
                                  </span>
                                  {isClientUpload ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">
                                      Enviado por cliente
                                    </span>
                                  ) : ver.status === 'withdrawn' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600">
                                      Retirado
                                    </span>
                                  ) : ver.status === 'expired' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                                      Caducado
                                    </span>
                                  ) : ver.download_confirmed_at ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      Descargado ({ver.download_count})
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                                      Pendiente de descarga
                                    </span>
                                  )}
                                </div>

                                <p className="text-[11px] text-slate-700 mt-1">{ver.description}</p>
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  {ver.folder_path || 'Mis archivos'} · {formatFileSize(ver.size_bytes)} ·{' '}
                                  {isClientUpload ? 'Subido' : 'Publicado'} {formatMadridCompact(ver.published_at)}
                                  {!isClientUpload && (
                                    <span className="ml-1.5 font-bold text-[#8E0E75]">
                                      · {EXPIRY_PRESET_LABELS[ver.expiry_preset]} ({expInfo.label})
                                    </span>
                                  )}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewTarget({
                                      title: ver.file_name,
                                      fileName: ver.file_name,
                                      mimeType: ver.mime_type,
                                      sizeBytes: ver.size_bytes,
                                      contentUrl: `/api/client-area/download/${ver.id}?actor=pm&disposition=inline`,
                                      folderPath: ver.folder_path,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
                                >
                                  <Eye className="h-3 w-3" />
                                  Ver
                                </button>
                                <a
                                  href={`/api/client-area/download/${ver.id}?actor=pm`}
                                  className="group/download inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#191654] hover:bg-[#F8F6FC]"
                                >
                                  <AnimatedDownloadIcon className="h-3 w-3 text-[#8E0E75]" />
                                  Bajar
                                </a>

                                {!isClientUpload && isPublished && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePublicationAction(
                                          ver.id,
                                          { action: 'resend_email' },
                                          'Aviso por correo reenviado al cliente.'
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-white border border-[#D8CFF0] text-[#8E0E75] hover:bg-[#F4EFFA]"
                                    >
                                      <Mail className="h-3 w-3" />
                                      Reenviar aviso
                                    </button>
                                    <div className="w-36">
                                      <AppSelect
                                        value={ver.expiry_preset}
                                        onChange={(nextPreset) =>
                                          handlePublicationAction(
                                            ver.id,
                                            { action: 'change_expiry', expiryPreset: nextPreset },
                                            'Caducidad actualizada.'
                                          )
                                        }
                                        options={EXPIRY_CHANGE_OPTIONS}
                                        searchable={false}
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handlePublicationAction(
                                          ver.id,
                                          { action: 'withdraw' },
                                          'Archivo retirado del Área de Clientes.'
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    >
                                      Retirar
                                    </button>
                                  </>
                                )}

                                {!isClientUpload && !isPublished && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRepublishTarget(ver);
                                      setRepublishDesc(ver.description);
                                      setRepublishExpiry('7d');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-[#8E0E75] text-white hover:bg-[#700B5C]"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Preparar republicación
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  </div>
                </div>
              </div>
  );
}
