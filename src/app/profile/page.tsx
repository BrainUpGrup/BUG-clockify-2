'use client';

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  ChangeEvent,
  DragEvent,
  FormEvent,
  MouseEvent as ReactMouseEvent,
  TouchEvent as ReactTouchEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { UserAvatar } from '@/components/ui/user-avatar';
import {
  loadImageFromFile,
  exportFramedAvatar,
  formatBytes,
  CompressedImageResult,
  FrameTransform,
} from '@/lib/image-compression';
import {
  ArrowLeft,
  Upload,
  Camera,
  AlertCircle,
  Trash2,
  Sparkles,
  User,
  Building2,
  Check,
  RotateCcw,
  Move,
  ZoomIn,
  ZoomOut,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Mail,
  Save,
  ShieldCheck,
} from 'lucide-react';

export default function ProfilePage() {
  const router = useRouter();
  const { user, role, isLoading: authLoading, updateUserProfile, updateUserAvatar } = useAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedObjectUrlRef = useRef<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Estado edición de nombre de usuario
  const [fullNameInput, setFullNameInput] = useState<string>('');
  const [isSavingName, setIsSavingName] = useState(false);

  // Estado fotografía y encuadre
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [originalFileSize, setOriginalFileSize] = useState<number>(0);

  const [transform, setTransform] = useState<FrameTransform>({
    offsetX: 0,
    offsetY: 25,
    zoom: 0.95,
  });

  const [compressionResult, setCompressionResult] = useState<CompressedImageResult | null>(null);

  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const dragStartRef = useRef<{
    startX: number;
    startY: number;
    initOffsetX: number;
    initOffsetY: number;
  }>({
    startX: 0,
    startY: 0,
    initOffsetX: 0,
    initOffsetY: 25,
  });

  // Protección de ruta si no hay sesión
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  // Sincronizar input de nombre cuando carga o cambia el usuario autenticado
  useEffect(() => {
    if (user?.full_name !== undefined) {
      setFullNameInput(user.full_name);
    }
  }, [user?.full_name]);

  // Limpiar objectURLs y timers al desmontar
  useEffect(() => {
    return () => {
      if (loadedObjectUrlRef.current) {
        URL.revokeObjectURL(loadedObjectUrlRef.current);
        loadedObjectUrlRef.current = null;
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const releaseLoadedImage = useCallback(() => {
    if (loadedObjectUrlRef.current) {
      URL.revokeObjectURL(loadedObjectUrlRef.current);
      loadedObjectUrlRef.current = null;
    }
    setLoadedImage(null);
    setCompressionResult(null);
  }, []);

  const showNotification = useCallback((msg: string) => {
    setSuccessToast(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setSuccessToast(null);
    }, 4500);
  }, []);

  // Renderizado reactivo del lienzo circular de encuadre y exportación en tiempo real
  useEffect(() => {
    if (!loadedImage || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = loadedImage.naturalWidth || loadedImage.width;
    const H = loadedImage.naturalHeight || loadedImage.height;

    const canvasSize = 240;
    const center = canvasSize / 2;
    const circleRadius = 100;

    const fitScale = Math.max((circleRadius * 2) / W, (circleRadius * 2) / H);
    const scale = fitScale * Math.max(0.4, transform.zoom);

    const drawW = W * scale;
    const drawH = H * scale;
    const drawX = center + transform.offsetX - drawW / 2;
    const drawY = center + transform.offsetY - drawH / 2;

    ctx.clearRect(0, 0, canvasSize, canvasSize);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasSize, canvasSize);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(loadedImage, drawX, drawY, drawW, drawH);

    // Viñeta exterior al círculo de recorte
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.beginPath();
    ctx.rect(0, 0, canvasSize, canvasSize);
    ctx.arc(center, center, circleRadius, 0, Math.PI * 2, true);
    ctx.fill();

    // Anillos de guía
    ctx.beginPath();
    ctx.arc(center, center, circleRadius, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, circleRadius + 2, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#8E0E75';
    ctx.stroke();
    ctx.restore();

    try {
      const res = exportFramedAvatar(loadedImage, originalFileSize, transform, 200, 0.78);
      setCompressionResult(res);
    } catch (e) {
      console.error('Error al exportar preview encuadrado:', e);
    }
  }, [loadedImage, transform, originalFileSize]);

  // Listener no pasivo para zoom con rueda sin desplazar la página
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedImage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 0.08 : -0.08;
      setTransform((prev) => ({
        ...prev,
        zoom: Math.max(0.5, Math.min(2.5, parseFloat((prev.zoom + step).toFixed(2)))),
      }));
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [loadedImage]);

  // Guardar nombre de usuario
  const normalizedDraftName = fullNameInput.trim().replace(/\s+/g, ' ');
  const currentSavedName = (user?.full_name || '').trim().replace(/\s+/g, ' ');
  const isNameDirty = normalizedDraftName !== currentSavedName;
  const isNameTooShort = normalizedDraftName.length > 0 && normalizedDraftName.length < 2;
  const isNameEmpty = normalizedDraftName.length === 0;
  const isNameInvalid = isNameEmpty || isNameTooShort || normalizedDraftName.length > 80;

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || isSavingName) return;

    if (isNameInvalid) {
      setErrorMessage('El nombre de usuario debe tener entre 2 y 80 caracteres.');
      return;
    }

    if (!isNameDirty) return;

    setIsSavingName(true);
    setErrorMessage(null);

    try {
      const res = await updateUserProfile({ full_name: normalizedDraftName });
      if (res.error) {
        setErrorMessage(res.error);
      } else {
        setFullNameInput(res.user?.full_name || normalizedDraftName);
        showNotification(`Nombre de usuario actualizado a "${res.user?.full_name || normalizedDraftName}".`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al actualizar el nombre de usuario.';
      setErrorMessage(msg);
    } finally {
      setIsSavingName(false);
    }
  };

  // Cargar fotografía en el editor
  const handleProcessFile = async (file: File) => {
    const looksLikeImageByExt = /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name || '');
    const isSupportedMime = file.type.startsWith('image/') && file.type !== 'image/svg+xml';

    if ((!isSupportedMime && !looksLikeImageByExt) || /\.svg$/i.test(file.name || '')) {
      setErrorMessage('Por favor, selecciona un archivo de imagen válido (JPG, PNG o WebP).');
      return;
    }

    setErrorMessage(null);
    setIsProcessing(true);

    try {
      const img = await loadImageFromFile(file);
      if (loadedObjectUrlRef.current && loadedObjectUrlRef.current !== img.src) {
        URL.revokeObjectURL(loadedObjectUrlRef.current);
      }
      loadedObjectUrlRef.current = img.src;

      const isPortrait = (img.naturalHeight || img.height) > (img.naturalWidth || img.width);
      const initialOffsetY = isPortrait ? 30 : 10;

      setLoadedImage(img);
      setOriginalFileSize(file.size);
      setTransform({
        offsetX: 0,
        offsetY: initialOffsetY,
        zoom: 0.95,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al cargar la fotografía.';
      setErrorMessage(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      handleProcessFile(file);
    }
  };

  const handleDragOverFile = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeaveFile = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const handleDropFile = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleProcessFile(file);
    }
  };

  // Arrastre directo con ratón sobre el lienzo
  const handleMouseDownCanvas = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    setIsDraggingCanvas(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initOffsetX: transform.offsetX,
      initOffsetY: transform.offsetY,
    };
  };

  const handleMouseMoveWindow = useCallback(
    (e: MouseEvent) => {
      if (!isDraggingCanvas) return;
      const dx = e.clientX - dragStartRef.current.startX;
      const dy = e.clientY - dragStartRef.current.startY;
      setTransform((prev) => ({
        ...prev,
        offsetX: Math.round(dragStartRef.current.initOffsetX + dx),
        offsetY: Math.round(dragStartRef.current.initOffsetY + dy),
      }));
    },
    [isDraggingCanvas]
  );

  const handleMouseUpWindow = useCallback(() => {
    setIsDraggingCanvas(false);
  }, []);

  useEffect(() => {
    if (isDraggingCanvas) {
      window.addEventListener('mousemove', handleMouseMoveWindow);
      window.addEventListener('mouseup', handleMouseUpWindow);
      return () => {
        window.removeEventListener('mousemove', handleMouseMoveWindow);
        window.removeEventListener('mouseup', handleMouseUpWindow);
      };
    }
  }, [isDraggingCanvas, handleMouseMoveWindow, handleMouseUpWindow]);

  // Arrastre táctil
  const handleTouchStart = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    const t = e.touches[0];
    if (!t) return;
    setIsDraggingCanvas(true);
    dragStartRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      initOffsetX: transform.offsetX,
      initOffsetY: transform.offsetY,
    };
  };

  const handleTouchMove = (e: ReactTouchEvent<HTMLCanvasElement>) => {
    if (!isDraggingCanvas) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - dragStartRef.current.startX;
    const dy = t.clientY - dragStartRef.current.startY;
    setTransform((prev) => ({
      ...prev,
      offsetX: Math.round(dragStartRef.current.initOffsetX + dx),
      offsetY: Math.round(dragStartRef.current.initOffsetY + dy),
    }));
  };

  const handleTouchEnd = () => {
    setIsDraggingCanvas(false);
  };

  // Guardar la fotografía recortada y comprimida
  const handleSavePhoto = async () => {
    if (!compressionResult || isSavingPhoto) return;
    setIsSavingPhoto(true);
    setErrorMessage(null);

    try {
      const res = await updateUserAvatar(compressionResult.dataUrl);
      if (res.error) {
        setErrorMessage(res.error);
      } else {
        showNotification(
          `Fotografía guardada con éxito (${formatBytes(compressionResult.compressedBytes)}). Perfil actualizado en toda la suite.`
        );
        releaseLoadedImage();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al guardar la fotografía.';
      setErrorMessage(msg);
    } finally {
      setIsSavingPhoto(false);
    }
  };

  // Quitar fotografía y volver a la inicial
  const handleRemovePhoto = async () => {
    if (isSavingPhoto) return;
    setIsSavingPhoto(true);
    setErrorMessage(null);

    try {
      const res = await updateUserAvatar(null);
      if (res.error) {
        setErrorMessage(res.error);
      } else {
        showNotification('Fotografía eliminada. Tu perfil ahora muestra la inicial de tu nombre.');
        releaseLoadedImage();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar la fotografía.';
      setErrorMessage(msg);
    } finally {
      setIsSavingPhoto(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#F4F5F7] py-12">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#D8CFF0] border-t-[#8E0E75]" />
          <p className="text-xs font-bold uppercase tracking-wider text-[#292929]">
            Cargando tu perfil...
          </p>
        </div>
      </div>
    );
  }

  const displayName = normalizedDraftName || user.full_name || 'Usuario';
  const userInitial = displayName.trim() ? displayName.trim().charAt(0).toUpperCase() : 'U';
  const hasCustomPhoto = Boolean(
    user.avatar_url && user.avatar_url.trim().length > 0 && user.avatar_url !== '/abuela-avatar.png'
  );

  return (
    <div className="flex-1 flex flex-col font-sans w-full bg-[#F4F5F7] py-3.5 px-3 sm:px-6 lg:px-8">
      {/* Toast Flotante de Éxito */}
      {successToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-white border-2 border-emerald-500 text-[#292929] px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="p-1 rounded-full bg-emerald-100 text-emerald-700">
            <Check className="h-4 w-4 stroke-[3]" />
          </div>
          <p className="text-xs font-bold leading-tight">{successToast}</p>
        </div>
      )}

      {/* Cabecera de Página */}
      <div className="max-w-5xl mx-auto w-full mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 rounded-xl bg-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#FAF8FD] text-[#8E0E75] transition-all cursor-pointer shadow-2xs group flex items-center gap-1.5 text-xs font-bold"
            title="Volver a la vista anterior"
          >
            <ArrowLeft className="h-4 w-4 group-hover:-translate-x-0.5 transition-transform" />
            <span>Volver</span>
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-[#292929] tracking-tight uppercase">
              Mi Perfil & Identidad
            </h1>
            <p className="text-xs text-[#4A4A4A]">
              Edita tu nombre de usuario y personaliza tu fotografía de perfil en toda la suite
            </p>
          </div>
        </div>

        <Link
          href="/hub"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-[#D8CFF0] bg-white text-[#8E0E75] hover:border-[#8E0E75] text-xs font-bold transition-all shadow-2xs"
        >
          <span>Ir al HUB Principal</span>
        </Link>
      </div>

      {/* Mensaje de Error si ocurre */}
      {errorMessage && (
        <div className="max-w-5xl mx-auto w-full mb-3.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Contenedor Principal: Rejilla Compacta de Dos Columnas */}
      <div className="max-w-5xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Columna Izquierda (lg:col-span-5): Ficha Editable de Identidad */}
        <div className="lg:col-span-5 bg-white border-2 border-[#D8CFF0] rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col space-y-3.5">
          <div className="flex items-center justify-between border-b border-[#EAE4F5] pb-2.5">
            <span className="text-[11px] font-black uppercase tracking-wider text-[#8E0E75]">
              Identidad Activa
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>Sesión verificada</span>
            </span>
          </div>

          {/* Avatar + Resumen */}
          <div className="flex items-center gap-4 pt-0.5">
            <div className="relative group shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="block rounded-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#8E0E75]"
                title="Haz clic para cambiar tu fotografía de perfil"
                aria-label="Cambiar fotografía de perfil"
              >
                <UserAvatar
                  src={user.avatar_url}
                  name={displayName}
                  size="xl"
                  showOnline={false}
                  className="shadow-md group-hover:opacity-90 transition-opacity"
                />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-0.5 -right-0.5 p-1.5 rounded-full bg-[#8E0E75] hover:bg-[#700B5C] text-white shadow-lg border-2 border-white transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                title="Cargar nueva fotografía"
                aria-label="Cargar nueva fotografía"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-black text-[#191654] truncate leading-tight">
                {user.full_name || 'Usuario'}
              </h2>
              <p className="text-xs text-[#4A4A4A] font-medium truncate mt-0.5 flex items-center gap-1">
                <Mail className="h-3 w-3 text-slate-400 shrink-0" />
                <span className="truncate">{user.email || 'usuario@brainupgrup.com'}</span>
              </p>
              <span className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#8E0E75] bg-[#F8F6FC] px-2.5 py-0.5 rounded-full border border-[#D8CFF0]">
                <ShieldCheck className="h-3 w-3" />
                <span>
                  {role === 'superadmin'
                    ? 'Superadmin'
                    : role === 'admin'
                    ? 'Admin · Amo de llaves'
                    : role === 'coordinator'
                    ? 'Coordinador/a'
                    : 'Empleado / Trabajador'}
                </span>
              </span>
            </div>
          </div>

          {/* Formulario de Edición Directa de Nombre de Usuario */}
          <form onSubmit={handleSaveName} className="space-y-2 pt-2 border-t border-[#EAE4F5]">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="profile-full-name"
                className="text-[11px] font-black uppercase tracking-wider text-[#191654] flex items-center gap-1.5"
              >
                <User className="h-3.5 w-3.5 text-[#8E0E75]" />
                <span>Nombre de usuario</span>
              </label>
              {isNameDirty && (
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                  Sin guardar
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                id="profile-full-name"
                type="text"
                value={fullNameInput}
                onChange={(e) => {
                  setFullNameInput(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                maxLength={80}
                placeholder="Tu nombre visible en la suite"
                disabled={isSavingName}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border-2 border-[#D8CFF0] focus:border-[#8E0E75] focus:outline-none bg-[#FAF8FD] focus:bg-white text-sm font-bold text-[#292929] transition-colors"
              />
              {isNameDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setFullNameInput(user.full_name || '');
                    setErrorMessage(null);
                  }}
                  disabled={isSavingName}
                  className="p-2 rounded-xl border-2 border-[#D8CFF0] bg-white hover:bg-[#FAF8FD] text-[#4A4A4A] hover:text-[#8E0E75] transition-colors cursor-pointer shrink-0"
                  title="Restaurar nombre guardado"
                  aria-label="Restaurar nombre guardado"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
            </div>

            {(isNameEmpty || isNameTooShort) && (
              <p className="text-[11px] font-bold text-rose-600">
                Introduce al menos 2 caracteres para tu nombre de usuario.
              </p>
            )}

            <button
              type="submit"
              disabled={!isNameDirty || isNameInvalid || isSavingName}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${
                !isNameDirty || isNameInvalid || isSavingName
                  ? 'bg-[#F0EAF8] text-slate-400 border border-[#D8CFF0] cursor-not-allowed'
                  : 'bg-[#8E0E75] hover:bg-[#700B5C] text-white shadow-sm hover:scale-[1.01] active:scale-[0.99] cursor-pointer'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isSavingName ? 'Guardando nombre...' : 'Guardar nombre de usuario'}</span>
            </button>
          </form>

          {/* Metadatos del Perfil */}
          <div className="space-y-1.5 pt-2 border-t border-[#EAE4F5] text-xs">
            <div className="flex items-center justify-between p-2 rounded-xl bg-[#FAF8FD] border border-[#EAE4F5]">
              <span className="text-[#4A4A4A] font-semibold flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#8E0E75]" />
                <span>Departamento</span>
              </span>
              <span className="font-bold text-[#292929]">
                {user.department || 'Operaciones'}
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-xl bg-[#FAF8FD] border border-[#EAE4F5]">
              <span className="text-[#4A4A4A] font-semibold flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-[#8E0E75]" />
                <span>Modo de Imagen</span>
              </span>
              <span className="font-bold text-[#8E0E75]">
                {hasCustomPhoto ? 'Fotografía Personalizada' : `Inicial ("${userInitial}")`}
              </span>
            </div>
          </div>

          {/* Botón para quitar foto y volver a la inicial */}
          {hasCustomPhoto && (
            <button
              type="button"
              onClick={handleRemovePhoto}
              disabled={isSavingPhoto}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Quitar foto y usar inicial (&quot;{userInitial}&quot;)</span>
            </button>
          )}
        </div>

        {/* Columna Derecha (lg:col-span-7): Carga, Encuadre Manual y Compresión */}
        <div className="lg:col-span-7 bg-white border-2 border-[#D8CFF0] rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="border-b border-[#EAE4F5] pb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-[#8E0E75]" />
              <h3 className="text-xs font-black uppercase tracking-wider text-[#292929]">
                {loadedImage ? 'Ajustar y Guardar Fotografía' : 'Fotografía de Perfil'}
              </h3>
            </div>
            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300">
              Compresión Automática &lt; 15 KB
            </span>
          </div>

          {/* Input Oculto de Archivos */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png, image/jpeg, image/jpg, image/webp, image/gif, image/avif"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Seleccionar fotografía de perfil"
          />

          {/* ESTADO 1: SIN IMAGEN EN EDICIÓN -> ZONA DRAG & DROP */}
          {!loadedImage && !isProcessing && (
            <>
              <div className="p-2.5 rounded-xl bg-[#FAF8FD] border border-[#D8CFF0] text-xs text-[#4A4A4A] flex items-start gap-2.5">
                <Info className="h-4 w-4 text-[#8E0E75] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Sube cualquier fotografía desde tu ordenador o móvil. Podrás{' '}
                  <strong>moverla y hacer zoom para encuadrar el rostro</strong> antes de aplicarla.
                </p>
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOverFile}
                onDragLeave={handleDragLeaveFile}
                onDrop={handleDropFile}
                className={`border-2 border-dashed rounded-2xl p-7 text-center transition-all cursor-pointer flex flex-col items-center justify-center space-y-3 group ${
                  isDraggingFile
                    ? 'border-[#8E0E75] bg-[#8E0E75]/10 scale-[1.01]'
                    : 'border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#FAF8FD]'
                }`}
              >
                <div className="h-12 w-12 rounded-full bg-[#FAF8FD] group-hover:bg-white text-[#8E0E75] border-2 border-[#D8CFF0] group-hover:border-[#8E0E75] flex items-center justify-center transition-transform group-hover:scale-110 shadow-2xs">
                  <Upload className="h-5 w-5" />
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-black text-[#292929] group-hover:text-[#8E0E75] transition-colors">
                    Arrastra una fotografía aquí o haz clic para seleccionarla
                  </p>
                  <p className="text-xs text-[#4A4A4A]">
                    Formatos compatibles: JPG, PNG o WebP.
                  </p>
                </div>

                <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#8E0E75] text-white text-xs font-black uppercase tracking-wider shadow-xs group-hover:bg-[#700B5C] transition-colors">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{hasCustomPhoto ? 'Cambiar fotografía' : 'Subir fotografía'}</span>
                </span>
              </div>
            </>
          )}

          {/* Spinner inicial */}
          {isProcessing && (
            <div className="p-8 rounded-2xl bg-[#F8F6FC] border border-[#D8CFF0] flex flex-col items-center justify-center gap-3">
              <div className="h-6 w-6 animate-spin rounded-full border-3 border-[#D8CFF0] border-t-[#8E0E75]" />
              <span className="text-xs font-bold text-[#8E0E75]">
                Cargando fotografía en el editor de encuadre...
              </span>
            </div>
          )}

          {/* ESTADO 2: EDITOR COMPACTO ZERO-SCROLL */}
          {loadedImage && !isProcessing && (
            <div className="space-y-3 animate-in fade-in duration-200">
              {/* Barra rápida */}
              <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-[#8E0E75] text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <Move className="h-3.5 w-3.5 shrink-0" />
                  <span>Arrastra la foto o usa la rueda para hacer zoom</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTransform({ offsetX: 0, offsetY: 35, zoom: 0.95 })}
                    className="px-2.5 py-1 rounded-lg bg-[#8E0E75] text-white hover:bg-[#700B5C] transition-all text-[11px] font-black uppercase tracking-wider cursor-pointer shadow-2xs"
                    title="Bajar la foto automáticamente para encuadrar la cabeza con aire superior"
                  >
                    Bajar Cabeza
                  </button>
                  <button
                    type="button"
                    onClick={() => setTransform({ offsetX: 0, offsetY: 0, zoom: 1.0 })}
                    className="p-1.5 rounded-lg bg-white border border-[#D8CFF0] hover:border-[#8E0E75] text-[#4A4A4A] hover:text-[#8E0E75] transition-all cursor-pointer"
                    title="Restablecer posición inicial al centro"
                    aria-label="Restablecer encuadre al centro"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Lienzo 240x240 + Controles + Vista previa compacta en paralelo */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
                {/* Lienzo Interactivo */}
                <div className="sm:col-span-5 flex flex-col items-center justify-center">
                  <div className="relative w-[240px] h-[240px] shrink-0 rounded-2xl overflow-hidden border-2 border-[#8E0E75] shadow-lg bg-slate-900">
                    <canvas
                      ref={canvasRef}
                      width={240}
                      height={240}
                      onMouseDown={handleMouseDownCanvas}
                      onTouchStart={handleTouchStart}
                      onTouchMove={handleTouchMove}
                      onTouchEnd={handleTouchEnd}
                      className={`w-[240px] h-[240px] block select-none touch-none ${
                        isDraggingCanvas ? 'cursor-grabbing' : 'cursor-grab'
                      }`}
                      title="Arrastra para desplazar la foto o usa la rueda para zoom"
                    />
                    <div className="absolute top-2 left-1/2 -translate-x-1/2 pointer-events-none px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-xs text-[10px] font-black uppercase tracking-wider text-white whitespace-nowrap shadow-xs">
                      Arrastra para encuadrar
                    </div>
                  </div>
                </div>

                {/* Sliders + Vista Previa Compacta */}
                <div className="sm:col-span-7 space-y-2.5">
                  <div className="space-y-2.5 bg-[#FAF8FD] p-3 rounded-xl border border-[#D8CFF0]">
                    {/* Vertical */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[#292929] flex items-center gap-1">
                          <Move className="h-3 w-3 text-[#8E0E75]" />
                          <span>Posición Vertical</span>
                        </span>
                        <span className="text-[#8E0E75] font-mono font-black tabular-nums">
                          {transform.offsetY > 0 ? `+${transform.offsetY}px` : `${transform.offsetY}px`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTransform((prev) => ({ ...prev, offsetY: prev.offsetY - 12 }))}
                          className="p-1 rounded-md bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] transition-all cursor-pointer"
                          title="Subir foto"
                          aria-label="Subir foto"
                        >
                          <ChevronUp className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="range"
                          min="-150"
                          max="150"
                          step="1"
                          value={transform.offsetY}
                          onChange={(e) =>
                            setTransform((prev) => ({ ...prev, offsetY: parseInt(e.target.value, 10) }))
                          }
                          className="flex-1 accent-[#8E0E75] cursor-pointer"
                          aria-label="Posición vertical"
                        />
                        <button
                          type="button"
                          onClick={() => setTransform((prev) => ({ ...prev, offsetY: prev.offsetY + 12 }))}
                          className="p-1 rounded-md bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] transition-all cursor-pointer"
                          title="Bajar foto"
                          aria-label="Bajar foto"
                        >
                          <ChevronDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Horizontal */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[#292929] flex items-center gap-1">
                          <Move className="h-3 w-3 text-[#8E0E75]" />
                          <span>Posición Horizontal</span>
                        </span>
                        <span className="text-[#8E0E75] font-mono font-black tabular-nums">
                          {transform.offsetX > 0 ? `+${transform.offsetX}px` : `${transform.offsetX}px`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTransform((prev) => ({ ...prev, offsetX: prev.offsetX - 12 }))}
                          className="p-1 rounded-md bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] transition-all cursor-pointer"
                          title="Mover a la izquierda"
                          aria-label="Mover a la izquierda"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="range"
                          min="-150"
                          max="150"
                          step="1"
                          value={transform.offsetX}
                          onChange={(e) =>
                            setTransform((prev) => ({ ...prev, offsetX: parseInt(e.target.value, 10) }))
                          }
                          className="flex-1 accent-[#8E0E75] cursor-pointer"
                          aria-label="Posición horizontal"
                        />
                        <button
                          type="button"
                          onClick={() => setTransform((prev) => ({ ...prev, offsetX: prev.offsetX + 12 }))}
                          className="p-1 rounded-md bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] transition-all cursor-pointer"
                          title="Mover a la derecha"
                          aria-label="Mover a la derecha"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Zoom */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[#292929] flex items-center gap-1">
                          <ZoomIn className="h-3 w-3 text-[#8E0E75]" />
                          <span>Zoom</span>
                        </span>
                        <span className="text-[#8E0E75] font-mono font-black tabular-nums">
                          {transform.zoom.toFixed(2)}x
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setTransform((prev) => ({
                              ...prev,
                              zoom: Math.max(0.5, parseFloat((prev.zoom - 0.08).toFixed(2))),
                            }))
                          }
                          className="p-1 rounded-md bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] transition-all cursor-pointer"
                          title="Alejar foto"
                          aria-label="Alejar foto"
                        >
                          <ZoomOut className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="range"
                          min="0.5"
                          max="2.5"
                          step="0.02"
                          value={transform.zoom}
                          onChange={(e) =>
                            setTransform((prev) => ({ ...prev, zoom: parseFloat(e.target.value) }))
                          }
                          className="flex-1 accent-[#8E0E75] cursor-pointer"
                          aria-label="Zoom de escala"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setTransform((prev) => ({
                              ...prev,
                              zoom: Math.min(2.5, parseFloat((prev.zoom + 0.08).toFixed(2))),
                            }))
                          }
                          className="p-1 rounded-md bg-white border border-[#D8CFF0] hover:border-[#8E0E75] hover:bg-[#8E0E75] hover:text-white text-[#8E0E75] transition-all cursor-pointer"
                          title="Acercar foto"
                          aria-label="Acercar foto"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Tira Compacta de Previsualización */}
                  {compressionResult && (
                    <div className="px-3 py-2 rounded-xl bg-[#FAF8FD] border border-[#D8CFF0] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <UserAvatar src={compressionResult.dataUrl} name={displayName} size="sm" />
                        <UserAvatar src={compressionResult.dataUrl} name={displayName} size="md" />
                        <div className="min-w-0">
                          <span className="text-[11px] font-black text-[#8E0E75] uppercase tracking-wider flex items-center gap-1">
                            <Sparkles className="h-3 w-3" />
                            <span>Vista previa</span>
                          </span>
                          <span className="block text-[10px] font-bold text-[#4A4A4A]">
                            Pendiente de aplicar
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300 tabular-nums shrink-0">
                        -{compressionResult.compressionRatioPercent}% ({formatBytes(compressionResult.compressedBytes)})
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Botones Principales Siempre Visibles */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleSavePhoto}
                  disabled={isSavingPhoto || !compressionResult}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-black uppercase tracking-wider transition-all shadow-md hover:scale-[1.01] active:scale-[0.99] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                  <span>{isSavingPhoto ? 'Guardando fotografía...' : 'Aplicar esta Fotografía'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSavingPhoto}
                  className="py-2.5 px-3.5 rounded-xl border-2 border-[#D8CFF0] bg-white hover:bg-[#FAF8FD] text-[#8E0E75] text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                  title="Seleccionar otra fotografía diferente"
                >
                  <Camera className="h-4 w-4" />
                  <span className="hidden sm:inline">Otra foto</span>
                </button>

                <button
                  type="button"
                  onClick={releaseLoadedImage}
                  disabled={isSavingPhoto}
                  className="py-2.5 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-all cursor-pointer"
                >
                  Descartar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
