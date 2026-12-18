'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/auth-context';
import { MOCK_PROFILES } from '@/lib/mock-data';
import { isSuperAdminEmail } from '@/lib/admin-identity';
import { Profile } from '@/types/database';
import { 
  BRAIN_UP_HUB_APPS, 
  HubApp, 
  getAuthorizedAppsForUser,
  getStoredFavoriteApps,
  syncHubPreferencesFromServer,
  saveUserFavoriteAppsRemote
} from '@/lib/hub-apps';
import { HubPermissionsMatrix } from '@/components/coordinator/hub-permissions-matrix';
import { useTimer, useTimerSeconds } from '@/context/timer-context';
import { usePageTransition } from '@/context/page-transition-context';
import { formatSecondsToTimer } from '@/lib/utils';
import { 
  LayoutGrid, 
  Clock, 
  CheckSquare, 
  BarChart3,
  Image, 
  Users, 
  Receipt, 
  BookOpen, 
  Share2, 
  MessageSquare,
  Video,
  Server,
  FolderCheck,
  ArrowRight, 
  ShieldCheck, 
  Sliders, 
  Sparkles,
  Lock,
  Layers,
  ExternalLink,
  Star,
  Radar,
  Key
} from 'lucide-react';

export default function BrainUpHubPage() {
  const router = useRouter();
  const { navigateWithTransition } = usePageTransition();
  const { user, isLoading: authLoading, isSupabaseConnected } = useAuth();
  const { isTimerRunning } = useTimer();
  const timerSeconds = useTimerSeconds();

  const [activeTab, setActiveTab] = useState<'apps' | 'permissions'>('apps');
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [authorizedApps, setAuthorizedApps] = useState<HubApp[]>(() =>
    user ? getAuthorizedAppsForUser(user) : []
  );

  // Gestión de Favoritas (vacío por defecto hasta que el usuario elija sus herramientas preferidas)
  const [favoriteAppIds, setFavoriteAppIds] = useState<string[]>([]);
  const [viewFilter, setViewFilter] = useState<'all' | 'favorites'>('all');

  // Redirigir a login si no hay sesión o a Panel Admin si es Admin (Amo de llaves)
  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.replace('/login');
      } else if (user.role === 'admin' && !isSuperAdminEmail(user.email)) {
        router.replace('/dashboard/admin');
      }
    }
  }, [user, authLoading, router]);

  // Cargar favoritas y permisos desde caché local e hidratar desde Supabase
  useEffect(() => {
    setFavoriteAppIds(getStoredFavoriteApps());
    if (!user?.id) return;
    let mounted = true;
    syncHubPreferencesFromServer(user.id).then((prefs) => {
      if (!mounted || !prefs) return;
      setFavoriteAppIds(prefs.favorite_apps);
      setAuthorizedApps(getAuthorizedAppsForUser(user));
    });
    return () => {
      mounted = false;
    };
  }, [user?.id, user]);

  // Alternar favorita de forma instantánea y sincronizar en Supabase
  const toggleFavorite = (appId: string) => {
    setFavoriteAppIds((prev) => {
      const updated = prev.includes(appId)
        ? prev.filter((id) => id !== appId)
        : [...prev, appId];
      void saveUserFavoriteAppsRemote(updated);
      return updated;
    });
  };

  // Cargar aplicaciones autorizadas para el usuario actual con sincronización en tiempo real
  useEffect(() => {
    if (!user) return;
    const updateApps = () => {
      const apps = getAuthorizedAppsForUser(user);
      setAuthorizedApps(apps);
    };
    updateApps();
    window.addEventListener('bug_permissions_updated', updateApps);
    window.addEventListener('storage', updateApps);
    return () => {
      window.removeEventListener('bug_permissions_updated', updateApps);
      window.removeEventListener('storage', updateApps);
    };
  }, [user, activeTab]);

  // Precargar rutas de las viñetas del HUB para despliegue instantáneo sin latencia
  useEffect(() => {
    if (!user || authorizedApps.length === 0) return;
    authorizedApps.forEach((app) => {
      const route = app.id === 'clockify' ? '/dashboard/employee' : app.route;
      router.prefetch(route);
    });
    if (user.role === 'coordinator' || user.role === 'superadmin' || isSuperAdminEmail(user.email)) {
      router.prefetch('/dashboard/coordinator');
    }
    if (user.role === 'superadmin' || isSuperAdminEmail(user.email)) {
      router.prefetch('/dashboard/executive');
      router.prefetch('/dashboard/admin');
    }
  }, [authorizedApps, router, user]);

  // Apps a mostrar según la vista:
  // - En 'all': todo el catálogo de herramientas autorizadas
  // - En 'favorites': estrictamente las aplicaciones favoritas marcadas
  const displayedApps = React.useMemo(() => {
    if (viewFilter === 'all') {
      return authorizedApps;
    }
    const favSet = new Set(favoriteAppIds);
    return authorizedApps.filter((a) => favSet.has(a.id));
  }, [authorizedApps, favoriteAppIds, viewFilter]);

  // Cargar lista de empleados si es coordinadora o admin
  useEffect(() => {
    if (!user || user.role === 'employee') return;

    async function loadTeam() {
      if (isSupabaseConnected) {
        try {
          const res = await fetch('/api/data/profiles', { cache: 'no-store' });
          const json = await res.json();
          if (res.ok && json?.success && Array.isArray(json.profiles) && json.profiles.length > 0) {
            setAllProfiles(json.profiles as Profile[]);
            return;
          }
        } catch (e) {
          console.warn('Error loading team for hub permissions:', e);
        }
      }

      // Fallback local
      try {
        const stored = localStorage.getItem('bug_clockify_cache_profiles');
        if (stored) {
          const parsed = JSON.parse(stored);
          const existingIds = new Set(parsed.map((p: any) => p.id));
          const merged = [...parsed];
          MOCK_PROFILES.forEach((mockP) => {
            if (!existingIds.has(mockP.id)) merged.push(mockP);
          });
          setAllProfiles(merged);
          return;
        }
      } catch (e) {
        console.warn(e);
      }
      setAllProfiles(MOCK_PROFILES);
    }

    loadTeam();
  }, [user, isSupabaseConnected]);

  const renderAppIcon = (iconName: HubApp['iconName'], className = 'h-6 w-6') => {
    switch (iconName) {
      case 'Clock':
        return <Clock className={className} />;
      case 'CheckSquare':
        return <CheckSquare className={className} />;
      case 'Image':
        return <Image className={className} />;
      case 'Users':
        return <Users className={className} />;
      case 'Receipt':
        return <Receipt className={className} />;
      case 'BookOpen':
        return <BookOpen className={className} />;
      case 'Share2':
        return <Share2 className={className} />;
      case 'MessageSquare':
        return <MessageSquare className={className} />;
      case 'Server':
        return <Server className={className} />;
      case 'Video':
        return <Video className={className} />;
      case 'FolderCheck':
        return <FolderCheck className={className} />;
      default:
        return <CheckSquare className={className} />;
    }
  };

  if (authLoading || !user || (user.role === 'admin' && !isSuperAdminEmail(user.email))) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F5F7]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#D8CFF0] border-t-[#8E0E75]" />
          <p className="text-xs font-bold uppercase tracking-wider text-[#292929]">
            Iniciando HUB Brain Up...
          </p>
        </div>
      </div>
    );
  }

  const isSuperAdmin = user.role === 'superadmin' || isSuperAdminEmail(user.email);
  const isCoordinatorOrAdmin = user.role === 'coordinator' || isSuperAdmin;

  return (
    <div className="flex-1 flex flex-col w-full font-sans bg-[#F4F5F7]">
      <main className="flex-1 w-full max-w-[1550px] mx-auto px-4 sm:px-8 lg:px-12 py-4 sm:py-6 space-y-6 sm:space-y-7">
        
        {/* Cabecera compacta del HUB con selector de layout modular */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#292929] leading-tight">
              Hola, <span className="text-[#8E0E75]">{user.full_name?.split(' ')[0] || 'equipo'}</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#4A4A4A] mt-0.5">
              Elige la herramienta con la que quieres trabajar hoy.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
            {/* Selector de Layout Modular: Todas (Preseleccionado por defecto) vs Favoritas */}
            {activeTab === 'apps' && (
              <div className="flex items-center bg-[#F8F6FC] p-1 rounded-xl border border-[#D8CFF0]">
                <button
                  type="button"
                  onClick={() => setViewFilter('all')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewFilter === 'all'
                      ? 'bg-[#8E0E75] text-white shadow-xs'
                      : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                  }`}
                  title="Ver todo el catálogo de herramientas disponibles"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Todas ({authorizedApps.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewFilter('favorites')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewFilter === 'favorites'
                      ? 'bg-[#8E0E75] text-white shadow-xs'
                      : 'text-[#4A4A4A] hover:text-[#8E0E75]'
                  }`}
                  title="Ver únicamente las herramientas marcadas como favoritas"
                >
                  <Star className={`h-3.5 w-3.5 ${viewFilter === 'favorites' ? 'fill-white text-white' : 'text-amber-500 fill-amber-400'}`} />
                  <span>Favoritas ({favoriteAppIds.length})</span>
                </button>
              </div>
            )}

            {/* Ajustes de permisos: el coordinador los abre en Coordinación */}
            {user.role === 'coordinator' && !isSuperAdmin && (
              <Link
                href="/dashboard/coordinator"
                className="inline-flex items-center gap-2 self-start sm:self-auto px-3.5 py-2 rounded-lg border-2 border-[#D8CFF0] bg-white text-sm font-semibold text-[#8E0E75] hover:border-[#8E0E75]"
              >
                <ShieldCheck className="h-4 w-4" />
                Permisos del HUB
              </Link>
            )}
            {isSuperAdmin && (
              <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                <Link
                  href="/dashboard/executive"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white text-xs font-black uppercase tracking-wider hover:opacity-95 shadow-md transition-all"
                  title="Abrir Torre de Control y Radar en Vivo"
                >
                  <Radar className="h-4 w-4" />
                  <span>Torre de Control</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/dashboard/admin"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8E0E75] text-white text-xs font-black uppercase tracking-wider hover:bg-[#700B5C] shadow-md shadow-[#8E0E75]/25 transition-all"
                  title="Acceso directo al Panel Admin (Claves, Usuarios y Auditoría)"
                >
                  <Key className="h-4 w-4" />
                  <span>Panel Admin</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {([
                  ['apps', 'Aplicaciones', LayoutGrid],
                  ['permissions', 'Permisos', ShieldCheck],
                ] as const).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    aria-pressed={activeTab === id}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border-2 text-sm font-semibold cursor-pointer ${
                      activeTab === id ? 'bg-[#8E0E75] border-[#8E0E75] text-white' : 'bg-white border-[#D8CFF0] text-[#8E0E75] hover:border-[#8E0E75]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="tab-transition">
          {activeTab === 'apps' && (
            <div className="space-y-5 sm:space-y-6">

              {/* Banner Maestro Exclusivo para Superadmin (Admin Supremo) */}
              {isSuperAdmin && (
                <div className="w-full p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-[#191654] via-[#4A0E4E] to-[#8E0E75] text-white shadow-lg flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border border-white/10">
                  <div className="flex items-start sm:items-center gap-3.5">
                    <div className="p-3 rounded-xl bg-white/10 border border-white/20 text-white shrink-0 shadow-xs">
                      <ShieldCheck className="h-7 w-7 text-white" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 text-white px-2 py-0.5 rounded-md border border-white/30">
                          Superadmin
                        </span>
                        <span className="text-xs text-white/90 font-bold">
                          Control Total del Ecosistema
                        </span>
                      </div>
                      <h2 className="text-lg sm:text-xl font-black tracking-tight text-white mt-1">
                        Torre de Control, Coordinación y Panel de Claves
                      </h2>
                      <p className="text-xs text-white/80 max-w-2xl mt-0.5 leading-relaxed font-light">
                        Acceso simultáneo al Radar en Vivo, a toda la operativa de Coordinación y a la administración global de usuarios, contraseñas y auditoría.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      href="/dashboard/executive"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#191654] hover:bg-[#FAF8FD] text-xs font-black uppercase tracking-wider transition-all shadow-md"
                    >
                      <Radar className="h-4 w-4 text-[#8E0E75]" />
                      <span>Torre de Control</span>
                    </Link>
                    <Link
                      href="/dashboard/coordinator"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-black uppercase tracking-wider transition-all"
                    >
                      <BarChart3 className="h-4 w-4" />
                      <span>Coordinación</span>
                    </Link>
                    <Link
                      href="/dashboard/admin"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-black uppercase tracking-wider transition-all"
                    >
                      <Key className="h-4 w-4" />
                      <span>Panel Admin</span>
                    </Link>
                  </div>
                </div>
              )}

              {/* Guía informativa dinámica */}
              {viewFilter === 'all' && (
                <div className="flex items-center justify-between gap-3 px-4 py-2 rounded-xl bg-[#F8F6FC] border border-[#D8CFF0] text-xs text-[#4A4A4A]">
                  <div className="flex items-center gap-2">
                    <Star className="h-4 w-4 text-amber-500 fill-amber-400 shrink-0" />
                    <span>Pulsa en la <strong>estrella</strong> de cualquier aplicación para fijarla como <strong>favorita</strong> y verla en la barra superior.</span>
                  </div>
                  <span className="text-[11px] font-bold text-[#8E0E75] shrink-0">
                    {favoriteAppIds.length === 0 ? 'Sin favoritas aún' : `${favoriteAppIds.length} en barra superior`}
                  </span>
                </div>
              )}

              {/* Si estamos en vista 'favorites' y no hay ninguna marcada */}
              {viewFilter === 'favorites' && displayedApps.length === 0 ? (
                <div className="w-full p-10 sm:p-14 text-center rounded-2xl bg-[#F8F6FC] border-2 border-dashed border-[#D8CFF0] space-y-4 animate-in fade-in zoom-in-95 duration-200">
                  <div className="mx-auto h-14 w-14 rounded-2xl bg-white border border-[#D8CFF0] flex items-center justify-center text-amber-400 shadow-xs">
                    <Star className="h-7 w-7 text-amber-400" strokeWidth={1.5} />
                  </div>
                  <div className="max-w-md mx-auto space-y-1">
                    <h3 className="text-base font-extrabold text-[#292929] uppercase tracking-tight">
                      No tienes herramientas favoritas todavía
                    </h3>
                    <p className="text-xs text-[#4A4A4A] leading-relaxed">
                      Haz clic en la estrella de cualquier aplicación para fijarla aquí y tener acceso directo inmediato en la barra superior.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewFilter('all')}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-extrabold uppercase tracking-wider transition-all shadow-md shadow-[#8E0E75]/25 cursor-pointer hover:scale-105 active:scale-95"
                  >
                    <LayoutGrid className="h-4 w-4" />
                    <span>Explorar todas las aplicaciones</span>
                  </button>
                </div>
              ) : (
                /* Grid de Aplicaciones del HUB (Modular) */
                <div className={`grid gap-6 sm:gap-7 lg:gap-8 transition-all duration-300 ${
                  displayedApps.length <= 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                }`}>
                  {displayedApps.map((app) => {
                    const isFav = favoriteAppIds.includes(app.id);

                    // Destino principal de la herramienta
                    let targetHref = app.route;
                    if (app.id === 'clockify') {
                      targetHref = '/dashboard/employee';
                    }

                    const isClockifyDual = app.id === 'clockify' && isCoordinatorOrAdmin;

                    return (
                      <div
                        key={app.id}
                        role="link"
                        tabIndex={0}
                        onClick={() => navigateWithTransition(targetHref)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigateWithTransition(targetHref);
                          }
                        }}
                        className="group relative rounded-3xl border-2 border-[#D8CFF0] bg-white p-7 sm:p-8 lg:p-9 shadow-xs hover:shadow-2xl hover:border-[#8E0E75] transition-all duration-300 flex items-start gap-5 sm:gap-6 min-h-[220px] sm:min-h-[250px] cursor-pointer select-none"
                      >
                        {/* Cajón Independiente para la Estrella Favorita */}
                        <div className="absolute top-5 right-5 z-20">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              toggleFavorite(app.id);
                            }}
                            className={`relative h-12 w-12 rounded-2xl border-2 flex items-center justify-center cursor-pointer transition-all ${
                              isFav
                                ? 'border-amber-400 bg-amber-50 text-amber-500 shadow-xs hover:bg-amber-100'
                                : 'border-slate-200 bg-slate-50 text-slate-300 hover:border-slate-300 hover:text-slate-400 hover:bg-slate-100'
                            }`}
                            title={isFav ? 'Quitar de mis favoritas (eliminar de la barra superior)' : 'Fijar como favorita (añadir a la barra superior)'}
                            aria-label={isFav ? 'Quitar de favoritas' : 'Marcar como favorita'}
                          >
                            <Star
                              className={`h-6 w-6 transition-colors ${
                                isFav
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'fill-transparent text-slate-300'
                              }`}
                              strokeWidth={isFav ? 2.2 : 1.75}
                            />
                          </button>
                        </div>

                        {/* Icono de la Herramienta con Visual Grounding Zen (Líquido real con doble ola fluida y llenado limpio) */}
                        <div className="card-icon-container relative p-5 sm:p-6 rounded-2xl sm:rounded-3xl bg-[#F8F6FC] text-[#8E0E75] ring-2 ring-inset ring-[#D8CFF0] group-hover:ring-[#8E0E75] transition-all duration-1000 overflow-hidden shrink-0">
                          {/* Estado base: icono lila centrado sobre fondo claro */}
                          <div className="relative z-0">
                            {renderAppIcon(app.iconName, 'h-11 w-11 sm:h-12 sm:w-12')}
                          </div>

                          {/* Tanque de líquido real con doble ola en movimiento continuo */}
                          <div aria-hidden="true" className="card-liquid-tank">
                            <div className="card-liquid-level">
                              {/* Onda 2 (Fondo): Índigo nocturno con movimiento continuo */}
                              <svg
                                viewBox="0 0 800 400"
                                preserveAspectRatio="none"
                                className="absolute top-0 left-0 w-[200%] h-full animate-liquid-flow-2 opacity-50"
                              >
                                <path
                                  d="M 0,30 Q 100,46 200,30 T 400,30 T 600,30 T 800,30 L 800,400 L 0,400 Z"
                                  fill="#191654"
                                />
                              </svg>

                              {/* Onda 1 (Frontal): Gradiente térmico de despertar índigo a ciruela */}
                              <svg
                                viewBox="0 0 800 400"
                                preserveAspectRatio="none"
                                className="absolute top-0 left-0 w-[200%] h-full animate-liquid-flow-1 opacity-95"
                              >
                                <defs>
                                  <linearGradient id={`liquidGrad-${app.id}`} x1="0" y1="1" x2="0" y2="0">
                                    <stop offset="0%" stopColor="#191654" />
                                    <stop offset="45%" stopColor="#540F57" />
                                    <stop offset="100%" stopColor="#8E0E75" />
                                  </linearGradient>
                                </defs>
                                <path
                                  d="M 0,30 Q 100,10 200,30 T 400,30 T 600,30 T 800,30 L 800,400 L 0,400 Z"
                                  fill={`url(#liquidGrad-${app.id})`}
                                />
                                <path
                                  d="M 0,30 Q 100,10 200,30 T 400,30 T 600,30 T 800,30"
                                  fill="none"
                                  stroke="rgba(255, 255, 255, 0.4)"
                                  strokeWidth="2"
                                />
                              </svg>
                            </div>
                          </div>

                          {/* Capa de icono blanco que emerge del líquido limpio */}
                          <div aria-hidden="true" className="card-icon-white">
                            {renderAppIcon(app.iconName, 'h-11 w-11 sm:h-12 sm:w-12')}
                          </div>
                        </div>

                        {/* Contenido Principal de la Herramienta */}
                        <div className="min-w-0 flex-1 pr-10">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h2 className="font-black text-2xl sm:text-3xl text-[#292929] group-hover:text-[#8E0E75] transition-colors tracking-tight">
                              {app.name}
                            </h2>
                            {app.id === 'clockify' && isTimerRunning ? (
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300 flex items-center gap-1.5 shrink-0 animate-pulse shadow-xs">
                                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                                Contando ({formatSecondsToTimer(timerSeconds)})
                              </span>
                            ) : (
                              app.badge && (
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider border shrink-0 ${
                                    app.badge === 'Mantenimiento'
                                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                                      : 'bg-[#F8F6FC] text-[#8E0E75] border-[#D8CFF0]'
                                  }`}
                                >
                                  {app.badge}
                                </span>
                              )
                            )}
                          </div>
                          <p className="text-sm sm:text-base font-extrabold text-[#8E0E75] mt-1.5">{app.tagline}</p>
                          <p className="text-sm sm:text-base text-[#4A4A4A] leading-relaxed mt-2.5 line-clamp-3">{app.description}</p>
                          
                          {isClockifyDual ? (
                            <div className="flex flex-wrap items-center gap-3 mt-5">
                              {/* Botón 1: Registro de horas clientes (resaltado interactivo independiente) */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigateWithTransition('/dashboard/employee');
                                }}
                                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black uppercase tracking-wider transition-all shadow-md hover:shadow-xl hover:scale-105 active:scale-95 cursor-pointer ring-2 focus:outline-none group/btn1 ${
                                  isTimerRunning
                                    ? 'bg-emerald-600 hover:bg-emerald-700 ring-emerald-400 shadow-emerald-600/25'
                                    : 'bg-[#8E0E75] hover:bg-[#700B5C] active:bg-[#520743] ring-transparent hover:ring-[#8E0E75]/30 focus:ring-[#8E0E75]'
                                }`}
                                title={isTimerRunning ? 'Temporizador activo • Ver registro horario' : 'Acceder a Brain Time: Registro horario diario de clientes'}
                              >
                                <Clock className={`h-4 w-4 shrink-0 ${isTimerRunning ? 'animate-spin' : ''}`} style={isTimerRunning ? { animationDuration: '4s' } : undefined} />
                                <span>{isTimerRunning ? `Contando (${formatSecondsToTimer(timerSeconds)}) • Ver registro` : 'Registro de horas clientes'}</span>
                                <ArrowRight className="h-3.5 w-3.5 group-hover/btn1:translate-x-1 transition-transform" />
                              </button>

                              {/* Botón 2: Panel Coordinación (retroalimentación visual y resaltado nítido) */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigateWithTransition('/dashboard/coordinator');
                                }}
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3BB54A] hover:bg-[#329B3F] active:bg-[#287D32] text-white border-2 border-[#3BB54A] hover:border-[#329B3F] text-xs sm:text-sm font-black uppercase tracking-wider transition-all shadow-md shadow-[#3BB54A]/25 hover:shadow-xl hover:scale-105 active:scale-95 cursor-pointer ring-2 ring-transparent hover:ring-[#3BB54A]/30 focus:outline-none focus:ring-2 focus:ring-[#3BB54A] group/btn2"
                                title="Acceder al panel de informes, cuotas y coordinación de equipo"
                              >
                                <BarChart3 className="h-4 w-4 text-white shrink-0" />
                                <span>Panel Coordinación</span>
                                <ArrowRight className="h-3.5 w-3.5 text-white group-hover/btn2:translate-x-1 transition-transform" />
                              </button>
                            </div>
                          ) : (
                            <div className="mt-5">
                              <span className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black uppercase tracking-wider transition-all shadow-2xs group-hover:shadow-md ${
                                app.id === 'clockify' && isTimerRunning
                                  ? 'bg-emerald-600 text-white shadow-emerald-600/20'
                                  : 'bg-[#F8F6FC] group-hover:bg-[#8E0E75] text-[#8E0E75] group-hover:text-white'
                              }`}>
                                {app.id === 'clockify' && isTimerRunning && (
                                  <Clock className="h-4 w-4 shrink-0 animate-spin" style={{ animationDuration: '4s' }} />
                                )}
                                <span>
                                  {app.badge === 'Mantenimiento' 
                                    ? 'Ver estado' 
                                    : app.id === 'clockify' 
                                      ? (isTimerRunning ? `Contando (${formatSecondsToTimer(timerSeconds)}) • Ver registro` : 'Registro de horas clientes') 
                                      : 'Abrir Herramienta'}
                                </span>
                                <ArrowRight className="h-4 w-4 group-hover:translate-x-1.5 transition-transform" />
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}


            </div>
          )}

          {/* VISTA 2: MATRIZ DE PERMISOS PARA COORDINADORES */}
          {activeTab === 'permissions' && isCoordinatorOrAdmin && (
            <HubPermissionsMatrix employees={allProfiles} />
          )}

        </div>

      </main>
    </div>
  );
}
