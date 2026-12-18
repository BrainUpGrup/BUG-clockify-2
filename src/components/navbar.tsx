'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { isSuperAdminEmail } from '@/lib/admin-identity';
import { useRealtimeSignal } from '@/hooks/use-realtime-signal';
import { 
  Clock, 
  BarChart3, 
  ShieldCheck, 
  User, 
  LogOut,
  LayoutGrid,
  CheckSquare,
  Building2,
  MessageSquare,
  Video,
  Server,
  Play,
  Square,
  ExternalLink,
  Pin,
  ChevronDown,
  HelpCircle,
  Keyboard,
  Image,
  Users,
  Receipt,
  BookOpen,
  Share2,
  Camera,
  ChevronRight,
  FolderCheck,
  Bell,
  AlertCircle,
  CheckCheck,
  Radar,
  Key
} from 'lucide-react';
import { FileNotification } from '@/types/files-portal';
import { useTimer, useTimerSeconds } from '@/context/timer-context';
import { formatSecondsToTimer } from '@/lib/utils';
import {
  canUserAccessHubApp,
  BRAIN_UP_HUB_APPS,
  HubApp,
  getStoredFavoriteApps,
  syncHubPreferencesFromServer,
} from '@/lib/hub-apps';
import { UserAvatar } from '@/components/ui/user-avatar';
import { notify } from '@/lib/feedback';
import { useLogoTheme } from '@/lib/logo-color';
import { AnimatedBellIcon } from '@/components/ui/animated-bell-icon';
import {
  animateWindowCloseToOrigin,
  animateWindowOpenFromOrigin,
  dispatchOriginWindowEvent,
} from '@/lib/origin-window-motion';

function NavbarTimerDisplay({ isTimerRunning }: { isTimerRunning: boolean }) {
  const seconds = useTimerSeconds();
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {isTimerRunning ? (
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
        </span>
      ) : (
        <Clock className="h-4 w-4 text-[#8E0E75]" />
      )}
      <span className={`font-mono tabular-nums text-sm sm:text-base font-black ${isTimerRunning ? 'text-red-600' : 'text-[#292929]'}`}>
        {formatSecondsToTimer(seconds)}
      </span>
    </div>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { activeCompany, activeCompanyId, isTimerRunning, startTimer, stopTimer, stopAndSaveTimer } = useTimer();
  const activeCompanyTheme = useLogoTheme(activeCompany?.logo_url);

  // Escuchar cambios de permisos en tiempo real
  const [permVersion, setPermVersion] = React.useState(0);
  React.useEffect(() => {
    const handlePermUpdate = () => setPermVersion((v) => v + 1);
    window.addEventListener('bug_permissions_updated', handlePermUpdate);
    window.addEventListener('storage', handlePermUpdate);
    return () => {
      window.removeEventListener('bug_permissions_updated', handlePermUpdate);
      window.removeEventListener('storage', handlePermUpdate);
    };
  }, []);

  const isHubActive = pathname === '/hub';
  const isEmployeeActive = pathname.includes('/employee');
  const isCoordinatorActive = pathname.includes('/coordinator');
  const isClockifyActive = isEmployeeActive || isCoordinatorActive;
  const isTaskFlowActive = pathname.includes('/taskflow');
  const isChatActive = pathname.includes('/chat');
  const isHostingActive = pathname.includes('/hosting');
  const isArchivosActive = pathname.includes('/archivos');
  const isSubtitulosActive = pathname.includes('/subtitulos');
  const isExecutiveActive = pathname.includes('/dashboard/executive');
  const isAdminActive = pathname.includes('/admin');
  const isSuperAdmin = user?.role === 'superadmin' || isSuperAdminEmail(user?.email);
  const isAdminKeymaster = user?.role === 'admin' && !isSuperAdmin;
  const isCoordinator = user?.role === 'coordinator' || isSuperAdmin;

  // Permisos efectivos de acceso por rol y matriz de coordinación
  const canAccessClockify = !isAdminKeymaster && (isSuperAdmin || isCoordinator || canUserAccessHubApp(user, 'clockify'));
  const canAccessTaskflow = !isAdminKeymaster && (isSuperAdmin || isCoordinator || canUserAccessHubApp(user, 'taskflow'));
  const canAccessChat = !isAdminKeymaster && (isSuperAdmin || isCoordinator || canUserAccessHubApp(user, 'chat'));
  const canAccessHosting = !isAdminKeymaster && (isSuperAdmin || isCoordinator || canUserAccessHubApp(user, 'hosting'));
  const canAccessSubtitulos = !isAdminKeymaster && (isSuperAdmin || isCoordinator || canUserAccessHubApp(user, 'subtitulos'));

  const handleLogoutClick = async () => {
    await logout();
    router.push('/login');
  };

  // Iniciales del usuario actual
  const userInitials = user?.full_name
    ? user.full_name
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'BU';

  // Destino del logo: Panel de Claves para Admin (Amo de llaves), HUB Central para el resto (incluyendo Superadmin)
  const logoHref = isAdminKeymaster ? '/dashboard/admin' : '/hub';


  // Gestión de Favoritas y permisos sincronizados desde Supabase para toda la suite
  const [favoriteAppIds, setFavoriteAppIds] = React.useState<string[]>([]);
  const [, setPermissionsVersion] = React.useState(0);

  React.useEffect(() => {
    const updateFavorites = () => {
      setFavoriteAppIds(getStoredFavoriteApps());
    };
    const updatePermissions = () => {
      setPermissionsVersion((v) => v + 1);
    };

    updateFavorites();
    window.addEventListener('bug_hub_favorites_updated', updateFavorites);
    window.addEventListener('bug_permissions_updated', updatePermissions);
    window.addEventListener('storage', updateFavorites);
    window.addEventListener('storage', updatePermissions);
    return () => {
      window.removeEventListener('bug_hub_favorites_updated', updateFavorites);
      window.removeEventListener('bug_permissions_updated', updatePermissions);
      window.removeEventListener('storage', updateFavorites);
      window.removeEventListener('storage', updatePermissions);
    };
  }, []);

  React.useEffect(() => {
    if (!user?.id) return;
    void syncHubPreferencesFromServer(user.id);
  }, [user?.id]);

  const getAppNavIcon = (iconName: HubApp['iconName']) => {
    switch (iconName) {
      case 'Clock': return Clock;
      case 'CheckSquare': return CheckSquare;
      case 'MessageSquare': return MessageSquare;
      case 'Server': return Server;
      case 'Video': return Video;
      case 'Image': return Image;
      case 'Users': return Users;
      case 'Receipt': return Receipt;
      case 'BookOpen': return BookOpen;
      case 'Share2': return Share2;
      case 'FolderCheck': return FolderCheck;
      default: return CheckSquare;
    }
  };

  const getAppNavLabel = (app: HubApp) => {
    if (app.id === 'clockify') return 'Brain Time';
    if (app.id === 'taskflow') return 'Brain Schedule';
    if (app.id === 'hosting') return 'Hosting Control';
    if (app.id === 'subtitulos') return 'Brain Subtitles';
    if (app.id === 'chat') return 'Brain Chat';
    if (app.id === 'archivos') return 'Brain Storage';
    return app.name;
  };

  // Lista modular y dinámica de enlaces de navegación según las favoritas del usuario y rol
  const navLinks = React.useMemo(() => {
    // Capa Admin (Amo de llaves): barra minimalista exclusiva de claves, cuentas y auditoría
    if (isAdminKeymaster) {
      return [
        {
          href: '/dashboard/admin',
          label: 'Claves y Cuentas',
          icon: Key,
          isActive: isAdminActive,
          visible: true,
        },
      ];
    }

    const links = [
      { href: '/hub', label: 'HUB Apps', icon: LayoutGrid, isActive: isHubActive, visible: true },
    ];

    let hasClockifyInNav = false;

    favoriteAppIds.forEach((appId) => {
      const app = BRAIN_UP_HUB_APPS.find((a) => a.id === appId);
      if (!app) return;

      const hasAccess = isSuperAdmin || isCoordinator || canUserAccessHubApp(user, app.id);
      if (!hasAccess) return;

      let href = app.route;
      let isActive = false;

      if (app.id === 'clockify') {
        hasClockifyInNav = true;
        if (isSuperAdmin) {
          // Superadmin no lleva recogida de horas en la barra superior; accede a /dashboard/employee desde el HUB o perfil si lo necesita
          if (isEmployeeActive) {
            links.push({
              href: '/dashboard/employee',
              label: 'Mi Tiempo',
              icon: Clock,
              isActive: true,
              visible: true,
            });
          }
          links.push({
            href: '/dashboard/coordinator',
            label: 'Coordinación',
            icon: BarChart3,
            isActive: isCoordinatorActive,
            visible: true,
          });
          return;
        }
        if (isCoordinator) {
          // Rol Dual Perpetuo (DM-05): Coordinación tiene acceso simultáneo a Mi Tiempo y Coordinación
          links.push({
            href: '/dashboard/employee',
            label: 'Mi Tiempo',
            icon: Clock,
            isActive: isEmployeeActive,
            visible: true,
          });
          links.push({
            href: '/dashboard/coordinator',
            label: 'Coordinación',
            icon: BarChart3,
            isActive: isCoordinatorActive,
            visible: true,
          });
          return;
        } else {
          href = '/dashboard/employee';
          isActive = isEmployeeActive;
        }
      } else if (app.id === 'taskflow') {
        isActive = isTaskFlowActive;
      } else if (app.id === 'chat') {
        isActive = isChatActive;
      } else if (app.id === 'hosting') {
        isActive = isHostingActive;
      } else if (app.id === 'archivos') {
        isActive = isArchivosActive;
      } else if (app.id === 'subtitulos') {
        isActive = isSubtitulosActive;
      } else {
        const cleanRoute = app.route.split('?')[0];
        isActive = pathname === cleanRoute || pathname.startsWith(cleanRoute);
      }

      links.push({
        href,
        label: getAppNavLabel(app),
        icon: getAppNavIcon(app.iconName),
        isActive,
        visible: true,
      });
    });

    // Si el usuario está navegando dentro del módulo de tiempo y no estaba entre sus favoritas,
    // añadir contextualmente para que la pastilla y la navegación sigan activas
    if (!hasClockifyInNav && isClockifyActive) {
      if (isSuperAdmin) {
        if (isEmployeeActive) {
          links.push({
            href: '/dashboard/employee',
            label: 'Mi Tiempo',
            icon: Clock,
            isActive: true,
            visible: true,
          });
        }
      } else if (isCoordinator) {
        links.push({
          href: '/dashboard/employee',
          label: 'Mi Tiempo',
          icon: Clock,
          isActive: isEmployeeActive,
          visible: true,
        });
        links.push({
          href: '/dashboard/coordinator',
          label: 'Coordinación',
          icon: BarChart3,
          isActive: isCoordinatorActive,
          visible: true,
        });
      } else {
        links.push({
          href: '/dashboard/employee',
          label: 'Tiempo',
          icon: Clock,
          isActive: isEmployeeActive,
          visible: true,
        });
      }
    }

    // Superadmin (Admin Supremo): acceso directo permanente a Coordinación, Torre de Control y Admin (Claves)
    if (isSuperAdmin) {
      if (!links.some((l) => l.href === '/dashboard/coordinator')) {
        links.push({
          href: '/dashboard/coordinator',
          label: 'Coordinación',
          icon: BarChart3,
          isActive: isCoordinatorActive,
          visible: true,
        });
      }
      links.push({
        href: '/dashboard/executive',
        label: 'Torre de Control',
        icon: Radar,
        isActive: isExecutiveActive,
        visible: true,
      });
      links.push({
        href: '/dashboard/admin',
        label: 'Admin',
        icon: Key,
        isActive: isAdminActive,
        visible: true,
      });
    }

    return links;
  }, [
    favoriteAppIds,
    user,
    isSuperAdmin,
    isAdminKeymaster,
    isCoordinator,
    isHubActive,
    isEmployeeActive,
    isCoordinatorActive,
    isClockifyActive,
    isTaskFlowActive,
    isChatActive,
    isHostingActive,
    isArchivosActive,
    isSubtitulosActive,
    isExecutiveActive,
    isAdminActive,
    pathname,
  ]);

  // Campana de notificaciones de archivos (validaciones, correcciones y briefings)
  const [fileNotifications, setFileNotifications] = React.useState<FileNotification[]>([]);
  const [unreadFileAlerts, setUnreadFileAlerts] = React.useState(0);
  const [bellRinging, setBellRinging] = React.useState(false);
  const prevUnreadAlertsRef = React.useRef(0);
  const [showFileBell, setShowFileBell] = React.useState(false);
  const [isFileBellClosing, setIsFileBellClosing] = React.useState(false);
  const fileBellRef = React.useRef<HTMLDivElement>(null);
  const fileBellTriggerRef = React.useRef<HTMLButtonElement>(null);
  const fileBellPanelRef = React.useRef<HTMLDivElement>(null);
  const fileBellAnimRef = React.useRef<{ cancel: () => void } | null>(null);
  const isFileBellClosingRef = React.useRef(false);

  React.useEffect(() => {
    if (unreadFileAlerts > prevUnreadAlertsRef.current) {
      setBellRinging(true);
      const t = setTimeout(() => setBellRinging(false), 620);
      prevUnreadAlertsRef.current = unreadFileAlerts;
      return () => clearTimeout(t);
    }
    prevUnreadAlertsRef.current = unreadFileAlerts;
  }, [unreadFileAlerts]);

  const loadFileNotifications = React.useCallback(async () => {
    if (!user || isAdminKeymaster) return;
    try {
      const res = await fetch('/api/files-hub/notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.ok) {
        setFileNotifications(data.notifications || []);
        setUnreadFileAlerts(data.unreadCount || 0);
      }
    } catch {
      // Silencioso en navegación rápida
    }
  }, [user, isAdminKeymaster]);

  const storageSocketStatus = useRealtimeSignal({
    userId: user?.id,
    channelKey: 'storage',
    enabled: Boolean(user?.id && !isAdminKeymaster),
    onSignal: () => {
      loadFileNotifications();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bug_storage_realtime_sync'));
      }
    },
    onReconnect: () => {
      loadFileNotifications();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bug_storage_realtime_sync'));
      }
    },
  });

  React.useEffect(() => {
    loadFileNotifications();
    const onHubUpdate = () => loadFileNotifications();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadFileNotifications();
      }
    };
    window.addEventListener('bug_files_hub_updated', onHubUpdate);
    document.addEventListener('visibilitychange', onVisibility);

    // Respaldo conservador únicamente cuando el WebSocket no está suscrito
    const timer =
      storageSocketStatus === 'fallback'
        ? setInterval(() => {
            if (document.visibilityState === 'visible') {
              loadFileNotifications();
            }
          }, 60000)
        : null;

    return () => {
      if (timer) clearInterval(timer);
      window.removeEventListener('bug_files_hub_updated', onHubUpdate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadFileNotifications, pathname, storageSocketStatus]);

  const markAllFileNotificationsRead = async () => {
    try {
      await fetch('/api/files-hub/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      setFileNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadFileAlerts(0);
    } catch {
      // Ignorar
    }
  };

  const desktopNavRef = React.useRef<HTMLElement>(null);
  const mobileNavRef = React.useRef<HTMLDivElement>(null);

  const [desktopPill, setDesktopPill] = React.useState<{ left: number; width: number; opacity: number }>({ left: 0, width: 0, opacity: 0 });
  const [mobilePill, setMobilePill] = React.useState<{ left: number; width: number; opacity: number }>({ left: 0, width: 0, opacity: 0 });
  const [hasPositionedDesktop, setHasPositionedDesktop] = React.useState(false);
  const [hasPositionedMobile, setHasPositionedMobile] = React.useState(false);
  const [hoveredHref, setHoveredHref] = React.useState<string | null>(null);

  // Menú desplegable para perfil de usuario compacto
  const [showProfileMenu, setShowProfileMenu] = React.useState(false);
  const [isProfileMenuClosing, setIsProfileMenuClosing] = React.useState(false);
  const profileMenuRef = React.useRef<HTMLDivElement>(null);
  const profileTriggerRef = React.useRef<HTMLButtonElement>(null);
  const profilePanelRef = React.useRef<HTMLDivElement>(null);
  const profileAnimRef = React.useRef<{ cancel: () => void } | null>(null);
  const isProfileClosingRef = React.useRef(false);

  const closeFileBell = React.useCallback(() => {
    if (!showFileBell || isFileBellClosingRef.current) return;
    if (!fileBellPanelRef.current) {
      setShowFileBell(false);
      return;
    }
    isFileBellClosingRef.current = true;
    setIsFileBellClosing(true);
    fileBellAnimRef.current?.cancel();
    fileBellAnimRef.current = animateWindowCloseToOrigin(
      fileBellPanelRef.current,
      { originEl: fileBellTriggerRef.current, duration: 210 },
      () => {
        fileBellAnimRef.current = null;
        isFileBellClosingRef.current = false;
        setIsFileBellClosing(false);
        setShowFileBell(false);
      }
    );
  }, [showFileBell]);

  const toggleFileBell = React.useCallback(() => {
    if (showFileBell && !isFileBellClosingRef.current) {
      closeFileBell();
    } else {
      fileBellAnimRef.current?.cancel();
      isFileBellClosingRef.current = false;
      setIsFileBellClosing(false);
      setShowFileBell(true);
    }
  }, [showFileBell, closeFileBell]);

  const closeProfileMenu = React.useCallback(() => {
    if (!showProfileMenu || isProfileClosingRef.current) return;
    if (!profilePanelRef.current) {
      setShowProfileMenu(false);
      return;
    }
    isProfileClosingRef.current = true;
    setIsProfileMenuClosing(true);
    profileAnimRef.current?.cancel();
    profileAnimRef.current = animateWindowCloseToOrigin(
      profilePanelRef.current,
      { originEl: profileTriggerRef.current, duration: 210 },
      () => {
        profileAnimRef.current = null;
        isProfileClosingRef.current = false;
        setIsProfileMenuClosing(false);
        setShowProfileMenu(false);
      }
    );
  }, [showProfileMenu]);

  const toggleProfileMenu = React.useCallback(() => {
    if (showProfileMenu && !isProfileClosingRef.current) {
      closeProfileMenu();
    } else {
      profileAnimRef.current?.cancel();
      isProfileClosingRef.current = false;
      setIsProfileMenuClosing(false);
      setShowProfileMenu(true);
    }
  }, [showProfileMenu, closeProfileMenu]);

  React.useLayoutEffect(() => {
    if (!showFileBell || !fileBellPanelRef.current) return;
    fileBellAnimRef.current?.cancel();
    fileBellAnimRef.current = animateWindowOpenFromOrigin(fileBellPanelRef.current, {
      originEl: fileBellTriggerRef.current,
      duration: 260,
    });
    return () => {
      fileBellAnimRef.current?.cancel();
      fileBellAnimRef.current = null;
    };
  }, [showFileBell]);

  React.useLayoutEffect(() => {
    if (!showProfileMenu || !profilePanelRef.current) return;
    profileAnimRef.current?.cancel();
    profileAnimRef.current = animateWindowOpenFromOrigin(profilePanelRef.current, {
      originEl: profileTriggerRef.current,
      duration: 260,
    });
    return () => {
      profileAnimRef.current?.cancel();
      profileAnimRef.current = null;
    };
  }, [showProfileMenu]);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        closeProfileMenu();
      }
      if (fileBellRef.current && !fileBellRef.current.contains(e.target as Node)) {
        closeFileBell();
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeProfileMenu();
        closeFileBell();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [closeFileBell, closeProfileMenu]);

  const activeLink = navLinks.find((l) => l.isActive);
  const targetHref = hoveredHref || activeLink?.href;

  // Actualizar posición de la pastilla morada en escritorio
  React.useEffect(() => {
    const updateDesktopPill = () => {
      if (!desktopNavRef.current) return;
      const targetEl = targetHref ? (desktopNavRef.current.querySelector(`[data-nav-href="${targetHref}"]`) as HTMLElement) : null;
      if (targetEl) {
        setDesktopPill({
          left: targetEl.offsetLeft,
          width: targetEl.offsetWidth,
          opacity: 1,
        });
        requestAnimationFrame(() => {
          setHasPositionedDesktop(true);
        });
      } else {
        setDesktopPill((prev) => ({ ...prev, opacity: 0 }));
      }
    };

    updateDesktopPill();
    window.addEventListener('resize', updateDesktopPill);
    return () => window.removeEventListener('resize', updateDesktopPill);
  }, [targetHref, activeLink?.href, pathname, permVersion, navLinks.length, favoriteAppIds]);

  // Actualizar posición de la pastilla morada en móvil
  React.useEffect(() => {
    const updateMobilePill = () => {
      if (!mobileNavRef.current) return;
      const activeEl = mobileNavRef.current.querySelector(`[data-nav-href="${activeLink?.href}"]`) as HTMLElement;
      if (activeEl) {
        setMobilePill({
          left: activeEl.offsetLeft,
          width: activeEl.offsetWidth,
          opacity: 1,
        });
        requestAnimationFrame(() => {
          setHasPositionedMobile(true);
        });
      }
    };

    updateMobilePill();
    window.addEventListener('resize', updateMobilePill);
    return () => window.removeEventListener('resize', updateMobilePill);
  }, [activeLink?.href, pathname, permVersion, navLinks.length]);

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#EAE4F5] bg-white shadow-xs transition-colors duration-200">
      <div className="w-full flex h-16 xl:h-20 items-center justify-between px-2.5 sm:px-4 xl:px-6 gap-2 xl:gap-3 min-w-0">
        
        {/* Logo Corporativo de Brain Up Grup ("La Abuela") - Solo Logo para Maximizar Espacio */}
        <Link
          href={logoHref}
          data-transition-source="logo-hub"
          className="flex items-center shrink-0 group select-none relative"
          title={isTimerRunning ? 'Temporizador en curso • Ir al HUB' : 'Ir al HUB de Aplicaciones Brain Up'}
          aria-label="Ir al HUB de Aplicaciones Brain Up"
        >
          <div className={`relative h-10 w-10 xl:h-12 xl:w-12 shrink-0 rounded-full transition-all bg-[#F8F6FC] shadow-2xs flex items-center justify-center p-1.5 xl:p-2 ${
            isTimerRunning
              ? 'ring-2 ring-emerald-500 shadow-md shadow-emerald-500/25 bg-emerald-50/40'
              : 'ring-2 ring-[#8E0E75]/25 group-hover:ring-[#8E0E75]'
          }`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/isotipo.svg"
              alt="Brain Up Grup"
              className={`h-full w-full object-contain transition-transform ${
                isTimerRunning ? 'scale-105' : 'group-hover:scale-105'
              }`}
            />
            {/* Indicador de temporizador activo estilo Clockify */}
            {isTimerRunning && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4" title="Temporizador activo">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 border-2 border-white items-center justify-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" />
                </span>
              </span>
            )}
          </div>
        </Link>

        {/* Widget Izquierdo: Empresa Fijada y Temporizador (oculto para Coordinador, Superadmin, Admin Amo de llaves y vistas de gobierno) */}
        {user?.role !== 'coordinator' && !isSuperAdmin && !isAdminKeymaster && !isCoordinatorActive && !isExecutiveActive && !isAdminActive && (
        <div
          style={
            activeCompanyTheme
              ? {
                  background: activeCompanyTheme.bannerGradient,
                  borderColor: activeCompanyTheme.borderColor,
                }
              : undefined
          }
          className={`hidden lg:flex items-center gap-2 px-2.5 py-1 xl:py-1.5 rounded-lg border-2 shadow-xs transition-all shrink-0 ${
            activeCompanyTheme ? '' : 'bg-[#FAF8FD] border-[#D8CFF0]'
          }`}
        >
          {/* Logo / Hueco de la empresa con salto a Clockify */}
          <Link
            href="/dashboard/employee"
            className="flex items-center gap-2 shrink-0 group cursor-pointer"
            title={`Empresa en curso: ${activeCompany?.name || 'Sin empresa'} · Ir al registro horario`}
          >
            <div
              style={activeCompanyTheme ? { borderColor: activeCompanyTheme.borderColor } : undefined}
              className={`h-7 w-7 rounded-md bg-white border flex items-center justify-center shrink-0 text-[#8E0E75] overflow-hidden group-hover:border-[#8E0E75] transition-colors shadow-2xs ${
                activeCompanyTheme ? '' : 'border-[#D8CFF0]'
              }`}
            >
              {activeCompany?.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={activeCompany.logo_url} alt="" className="h-full w-full object-contain p-0.5" />
              ) : (
                <Building2 className="h-4 w-4 text-[#8E0E75]" />
              )}
            </div>
            <div className="flex flex-col shrink-0">
              <span
                style={activeCompanyTheme ? { color: activeCompanyTheme.labelColor } : undefined}
                className={`hidden 2xl:block text-[11px] font-semibold leading-none whitespace-nowrap ${
                  activeCompanyTheme ? '' : 'text-[#8E0E75]'
                }`}
              >
                Cliente en curso
              </span>
              <span
                style={activeCompanyTheme ? { color: activeCompanyTheme.titleColor } : undefined}
                className={`text-xs xl:text-sm font-bold truncate max-w-[88px] xl:max-w-[120px] 2xl:max-w-[180px] leading-tight group-hover:text-[#8E0E75] transition-colors ${
                  activeCompanyTheme ? '' : 'text-[#191654]'
                }`}
                title={activeCompany?.name || 'Sin empresa'}
              >
                {activeCompany?.name || 'Sin empresa'}
              </span>
            </div>
          </Link>

          {/* Divisor vertical */}
          <div className="h-5 xl:h-6 w-px bg-[#D8CFF0] shrink-0" />

          {/* Temporizador Aislado: solo este bloque se actualiza cada segundo */}
          <NavbarTimerDisplay isTimerRunning={isTimerRunning} />

          {/* Divisor vertical */}
          <div className="h-5 xl:h-6 w-px bg-[#D8CFF0] shrink-0" />

          {/* Botones de Control Compactos en portátil y uniformes en desktop */}
          <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
            {isTimerRunning ? (
              <button
                type="button"
                onClick={async () => {
                  const res = await stopAndSaveTimer();
                  if (res.success) {
                    notify(`Registro guardado (${res.durationMinutes}m)`, { type: 'success' });
                  }
                }}
                className="h-8 xl:h-9 inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 rounded-lg border-2 border-transparent bg-[#DC2626] hover:bg-[#B91C1C] text-white shadow-xs transition-colors duration-200 cursor-pointer font-bold text-xs xl:text-sm whitespace-nowrap"
                title="Detener temporizador y guardar registro en base de datos"
              >
                <Square className="h-3.5 w-3.5 fill-white shrink-0" />
                <span>Parar</span>
              </button>
            ) : activeCompanyId && activeCompany ? (
              <button
                type="button"
                onClick={() => startTimer(activeCompanyId)}
                className="h-8 xl:h-9 inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 rounded-lg border-2 border-transparent bg-[#10B981] hover:bg-[#059669] text-white shadow-xs transition-colors duration-200 cursor-pointer font-bold text-xs xl:text-sm whitespace-nowrap"
                title="Iniciar temporizador en esta empresa"
              >
                <Play className="h-3.5 w-3.5 fill-white shrink-0" />
                <span>Iniciar</span>
              </button>
            ) : (
              <Link
                href="/dashboard/employee"
                className="h-8 xl:h-9 inline-flex items-center justify-center gap-1.5 px-2.5 xl:px-3 rounded-lg bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] shadow-xs transition-colors duration-200 cursor-pointer font-bold text-xs xl:text-sm whitespace-nowrap"
                title="Elige un cliente para poder iniciar el temporizador"
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span className="2xl:hidden">Elegir</span>
                <span className="hidden 2xl:inline">Elegir cliente</span>
              </Link>
            )}

            {/* Abrir Ventana Flotante Always-on-Top */}
            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('bug_open_pip_window'));
                }
              }}
              className="h-8 w-8 xl:h-9 xl:w-9 2xl:w-auto 2xl:px-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] shadow-xs transition-colors duration-200 cursor-pointer font-bold text-sm whitespace-nowrap"
              title="Abrir ventana flotante siempre visible"
              aria-label="Abrir ventana flotante"
            >
              <ExternalLink className="h-4 w-4 shrink-0" />
              <span className="hidden 2xl:inline">Flotante</span>
            </button>

            {/* Activar/Fijar Widget Arrastrable dentro del Hub */}
            <button
              type="button"
              data-floating-widget-origin="navbar"
              onClick={(e) => {
                dispatchOriginWindowEvent('bug_open_floating_widget', e.currentTarget);
              }}
              className="hidden 2xl:inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white hover:bg-[#8E0E75] text-[#8E0E75] hover:text-white border-2 border-[#D8CFF0] hover:border-[#8E0E75] shadow-xs transition-colors duration-200 cursor-pointer"
              title="Fijar widget arrastrable en pantalla"
              aria-label="Fijar widget del temporizador"
            >
              <Pin className="h-4 w-4 shrink-0" />
            </button>
          </div>
        </div>
        )}

        {/* Navigation Links con Pastilla Morada Deslizante y Contención Responsive (no desborda a la derecha) */}
        <nav 
          ref={desktopNavRef}
          onMouseLeave={() => setHoveredHref(null)}
          aria-label="Aplicaciones"
          className="hidden md:flex items-center gap-1 bg-[#F8F6FC] p-1 xl:p-1.5 rounded-xl border-2 border-[#D8CFF0] min-w-0 overflow-x-auto no-scrollbar mx-auto shadow-xs relative select-none transition-all duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]"
        >
          {/* Pastilla morada que se desliza suavemente */}
          <div
            className={`absolute rounded-lg bg-[#8E0E75] shadow-md shadow-[#8E0E75]/35 pointer-events-none ${
              hasPositionedDesktop ? 'transition-all duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]' : 'transition-none'
            }`}
            style={{
              left: `${desktopPill.left}px`,
              width: `${desktopPill.width}px`,
              top: '6px',
              bottom: '6px',
              opacity: desktopPill.opacity,
            }}
          />

          {navLinks.map((link) => {
            const isTargeted = targetHref === link.href;
            const Icon = link.icon;
            const isHub = link.href === '/hub';
            const showFullLabel = isHub || link.isActive;

            // En portátiles (>=1280px xl): mostrar texto completo si caben (<= 6 pestañas) para aprovechar
            // el espacio horizontal; si hay muchas favoritas (>=7), mantener iconos en inactivas hasta 2xl.
            // En pantallas medianas (<1280px), HUB Apps y la pantalla activa conservan texto completo.
            const showInactiveAtXl = navLinks.length <= 6;
            const buttonSpacingClass = showFullLabel
              ? 'gap-1.5 px-2.5 xl:px-3'
              : showInactiveAtXl
                ? 'w-9 xl:w-auto xl:gap-1.5 xl:px-2.5 2xl:px-3'
                : 'w-9 2xl:w-auto 2xl:gap-1.5 2xl:px-3';

            const labelVisibilityClass = showFullLabel
              ? 'inline'
              : showInactiveAtXl
                ? 'hidden xl:inline'
                : 'hidden 2xl:inline';

            return (
              <Link
                key={link.href}
                href={link.href}
                data-nav-href={link.href}
                onClick={() => setHoveredHref(null)}
                onMouseEnter={() => setHoveredHref(link.href)}
                aria-current={link.isActive ? 'page' : undefined}
                title={link.label}
                aria-label={link.label}
                className={`animate-nav-item relative z-10 h-8 xl:h-9 whitespace-nowrap shrink-0 flex items-center justify-center transition-colors duration-200 cursor-pointer rounded-lg text-xs xl:text-[13px] ${buttonSpacingClass} ${
                  isTargeted
                    ? 'text-white font-bold'
                    : 'text-[#4A4A4A] font-semibold hover:text-[#8E0E75]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 xl:h-4.5 xl:w-4.5 shrink-0 transition-transform duration-200 ${
                    isTargeted ? 'text-white' : 'text-[#8E0E75]'
                  }`}
                />
                <span className={labelVisibilityClass}>
                  {link.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Bloque Derecho Fijo (Campana + Atajos + Perfil) siempre visible dentro del viewport */}
        <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
        {/* Campana de Notificaciones de Brain Storage (oculta para Admin Amo de llaves) */}
        {!isAdminKeymaster && (
        <div ref={fileBellRef} className="relative shrink-0">
          <button
            ref={fileBellTriggerRef}
            type="button"
            data-transition-source="notifications"
            onClick={toggleFileBell}
            className={`group/bell relative flex items-center justify-center h-9 w-9 xl:h-10 xl:w-10 rounded-full border-2 shadow-2xs hover:shadow-sm transition-all cursor-pointer ${
              unreadFileAlerts > 0
                ? 'bg-red-50 border-red-300 text-red-600 hover:border-red-500'
                : 'bg-[#FAF8FD] hover:bg-white text-[#8E0E75] border-[#D8CFF0] hover:border-[#8E0E75]'
            }`}
            title="Notificaciones de archivos y validaciones (Brain Storage)"
            aria-label="Notificaciones de Brain Storage"
          >
            <AnimatedBellIcon
              className="h-5 w-5"
              hasAlerts={unreadFileAlerts > 0}
              triggerRing={bellRinging}
            />
            {unreadFileAlerts > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center border-2 border-white tabular-nums">
                {unreadFileAlerts > 9 ? '9+' : unreadFileAlerts}
              </span>
            )}
          </button>

          {showFileBell && (
            <div
              ref={fileBellPanelRef}
              data-transition-menu="notifications"
              className={`absolute right-0 top-full mt-2 w-80 sm:w-96 bg-white rounded-2xl border-2 border-[#D8CFF0] shadow-2xl z-50 overflow-hidden ${
                isFileBellClosing ? 'pointer-events-none' : ''
              }`}
            >
              <div className="px-4 py-3 bg-[#F8F6FC] border-b border-[#EAE4F5] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-[#8E0E75]" />
                  <span className="text-xs font-black uppercase tracking-wider text-[#191654]">
                    Avisos de Archivos
                  </span>
                </div>
                {unreadFileAlerts > 0 && (
                  <button
                    type="button"
                    onClick={markAllFileNotificationsRead}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#8E0E75] hover:underline cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Marcar leídas</span>
                  </button>
                )}
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-[#EAE4F5]">
                {fileNotifications.length === 0 ? (
                  <p className="p-5 text-center text-xs text-slate-400 font-medium">
                    Sin avisos pendientes en este momento.
                  </p>
                ) : (
                  fileNotifications.slice(0, 8).map((n) => {
                    const isChangeAlert = n.type === 'file_changes_requested';
                    return (
                      <Link
                        key={n.id}
                        href="/apps/archivos"
                        onClick={closeFileBell}
                        className={`block px-4 py-3 hover:bg-[#F8F6FC] transition-colors ${
                          !n.is_read ? (isChangeAlert ? 'bg-red-50/70' : 'bg-[#FAF8FD]') : ''
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertCircle
                            className={`h-4 w-4 shrink-0 mt-0.5 ${
                              isChangeAlert
                                ? 'text-red-600'
                                : n.type === 'file_published' || n.type === 'file_validated'
                                ? 'text-[#3BB54A]'
                                : 'text-[#8E0E75]'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#292929] leading-snug">
                              {n.title}
                            </p>
                            <p className="text-[11px] text-[#4A4A4A] mt-0.5 line-clamp-2">
                              {n.message}
                            </p>
                          </div>
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>

              <div className="p-2.5 bg-[#F8F6FC] border-t border-[#EAE4F5]">
                <Link
                  href="/apps/archivos"
                  onClick={closeFileBell}
                  className="block w-full text-center py-2 rounded-xl bg-[#8E0E75] hover:bg-[#700B5C] text-white text-xs font-black uppercase tracking-wider transition-colors"
                >
                  Abrir Brain Storage & Entregables
                </Link>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Botón Circular Minimalista de Atajos de Teclado (oculto para Admin Amo de llaves) */}
        {!isAdminKeymaster && (
        <button
          type="button"
          data-shortcuts-origin="navbar"
          onClick={(e) => {
            dispatchOriginWindowEvent('bug_open_shortcuts', e.currentTarget);
          }}
          className="hidden xl:flex items-center justify-center h-9 w-9 xl:h-10 xl:w-10 rounded-full bg-[#FAF8FD] hover:bg-white text-[#8E0E75] hover:text-[#191654] border-2 border-[#D8CFF0] hover:border-[#8E0E75] shadow-2xs hover:shadow-sm transition-all cursor-pointer group hover:scale-105 active:scale-95 shrink-0"
          title="Atajos de teclado y trucos de velocidad (Pulsa ?)"
          aria-label="Atajos de teclado y ayuda"
        >
          <Keyboard className="h-5 w-5 text-[#8E0E75] group-hover:text-[#191654] transition-colors" />
        </button>
        )}

        {/* Perfil del Usuario: Clic directo en la foto o inicial navega a la subpágina /profile */}
        <div ref={profileMenuRef} className="relative flex items-center gap-1 shrink-0">
          <Link
            href="/profile"
            data-transition-source="profile"
            className="flex items-center rounded-full ring-2 ring-transparent hover:ring-[#8E0E75] hover:scale-105 active:scale-95 transition-all cursor-pointer"
            title={`${user?.full_name || 'Usuario'} · Clic para abrir mi perfil y cambiar foto`}
            aria-label="Ir a mi perfil y cambiar foto"
          >
            <UserAvatar
              src={user?.avatar_url}
              name={user?.full_name}
              size="md"
              showOnline={true}
              isOnline={true}
              className="group-hover:scale-105 transition-transform"
            />
          </Link>

          {/* Flecha discreta para abrir menú desplegable con opciones rápidas */}
          <button
            ref={profileTriggerRef}
            type="button"
            onClick={toggleProfileMenu}
            aria-haspopup="menu"
            aria-expanded={showProfileMenu}
            aria-label="Opciones de perfil y sesión"
            className="p-1 rounded-full hover:bg-[#F8F6FC] text-[#4A4A4A] hover:text-[#8E0E75] transition-colors cursor-pointer"
            title="Opciones de usuario"
          >
            <ChevronDown className={`h-4 w-4 transition-transform ${showProfileMenu ? 'rotate-180' : ''}`} />
          </button>

          {/* Menú Desplegable Compacto del Perfil */}
          {showProfileMenu && (
            <div
              ref={profilePanelRef}
              data-transition-menu="profile"
              className={`absolute right-0 top-full mt-2 w-72 bg-white rounded-xl border-2 border-[#D8CFF0] shadow-xl p-4 z-50 ${
                isProfileMenuClosing ? 'pointer-events-none' : ''
              }`}
            >
              <Link
                href="/profile"
                onClick={closeProfileMenu}
                className="flex items-center gap-3 pb-3 border-b border-[#EAE4F5] hover:bg-[#FAF8FD] p-2 rounded-xl transition-all cursor-pointer group/prof"
                title="Abrir página de perfil y cambiar fotografía"
              >
                <UserAvatar
                  src={user?.avatar_url}
                  name={user?.full_name}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-black text-[#292929] truncate group-hover/prof:text-[#8E0E75] transition-colors">
                    {user?.full_name || 'Usuario'}
                  </h4>
                  <p className="text-xs text-[#4A4A4A] truncate font-medium">
                    {user?.email || 'usuario@brainupgrup.com'}
                  </p>
                  <span className="inline-block mt-1 text-[11px] font-black uppercase tracking-wider text-[#8E0E75] bg-[#F8F6FC] px-2 py-0.5 rounded-md border border-[#D8CFF0]">
                    {isSuperAdmin
                      ? 'Superadmin'
                      : isAdminKeymaster
                      ? 'Admin · Amo de llaves'
                      : isCoordinator
                      ? 'Coordinador/a'
                      : 'Empleado / Trabajador'}
                  </span>
                </div>
              </Link>

              <div className="pt-3 space-y-2">
                {isSuperAdmin && (
                  <Link
                    href="/dashboard/executive"
                    onClick={closeProfileMenu}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-gradient-to-r from-[#191654] to-[#8E0E75] text-white hover:opacity-95 text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-xs"
                    title="Abrir Torre de Control y Radar en Vivo"
                  >
                    <div className="flex items-center gap-2">
                      <Radar className="h-4 w-4" />
                      <span>Torre de Control</span>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                )}

                {(isSuperAdmin || isAdminKeymaster) && (
                  <Link
                    href="/dashboard/admin"
                    onClick={closeProfileMenu}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#8E0E75] text-white hover:bg-[#700B5C] text-xs font-black uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
                    title="Acceso al Panel de Administración, Claves, Usuarios y Auditoría"
                  >
                    <div className="flex items-center gap-2">
                      <Key className="h-4 w-4" />
                      <span>Panel Admin · Claves</span>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                )}

                {isCoordinator && (
                  <>
                    <Link
                      href="/dashboard/employee"
                      onClick={closeProfileMenu}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[#FAF8FD] text-[#191654] hover:text-[#8E0E75] text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-[#D8CFF0]"
                      title="Ir al registro de horas de clientes"
                    >
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-[#8E0E75]" />
                        <span>Registro de Horas Clientes</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8E0E75]" />
                    </Link>

                    <Link
                      href="/dashboard/coordinator"
                      onClick={closeProfileMenu}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[#FAF8FD] text-[#191654] hover:text-[#8E0E75] text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-[#D8CFF0]"
                      title="Ir al panel de coordinación de equipo e informes"
                    >
                      <div className="flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-[#8E0E75]" />
                        <span>Panel de Coordinación</span>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-[#8E0E75]" />
                    </Link>
                  </>
                )}

                <Link
                  href="/profile"
                  onClick={closeProfileMenu}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[#FAF8FD] text-[#191654] hover:text-[#8E0E75] text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-[#D8CFF0]"
                >
                  <div className="flex items-center gap-2">
                    <Camera className="h-4 w-4 text-[#8E0E75]" />
                    <span>Mi Perfil y Cambiar Foto</span>
                  </div>
                  <ChevronRight className="h-3.5 w-3.5 text-[#8E0E75]" />
                </Link>

                {!isAdminKeymaster && (
                <button
                  type="button"
                  onClick={(e) => {
                    const source = e.currentTarget;
                    closeProfileMenu();
                    dispatchOriginWindowEvent('bug_open_shortcuts', source);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[#FAF8FD] text-[#191654] hover:text-[#8E0E75] text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-[#D8CFF0]"
                >
                  <div className="flex items-center gap-2">
                    <Keyboard className="h-4 w-4 text-[#8E0E75]" />
                    <span>Guía de Atajos</span>
                  </div>
                  <kbd className="text-[10px] font-mono font-bold bg-[#F8F6FC] px-1.5 py-0.5 rounded border border-[#D8CFF0] text-[#191654]">?</kbd>
                </button>
                )}

                <button
                  type="button"
                  onClick={handleLogoutClick}
                  className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs uppercase tracking-wider border border-red-200 transition-all cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Cerrar Sesión</span>
                </button>
              </div>
            </div>
          )}
        </div>
        </div>

      </div>

      {/* Navegación móvil para pantallas estrechas con soporte de scroll horizontal sin rotura */}
      <div 
        ref={mobileNavRef}
        className="flex md:hidden items-center justify-start sm:justify-around bg-[#F8F6FC] border-t border-[#D8CFF0] p-2 relative select-none overflow-x-auto no-scrollbar gap-1"
      >
        {/* Pastilla morada deslizante móvil */}
        <div
          className={`absolute rounded-md bg-[#8E0E75] shadow-sm pointer-events-none ${
            hasPositionedMobile ? 'transition-all duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]' : 'transition-none'
          }`}
          style={{
            left: `${mobilePill.left}px`,
            width: `${mobilePill.width}px`,
            top: '6px',
            bottom: '6px',
            opacity: mobilePill.opacity,
          }}
        />

        {navLinks.map((link) => {
          const isCurrentActive = link.isActive;
          const Icon = link.icon;

          return (
            <Link
              key={link.href}
              href={link.href}
              data-nav-href={link.href}
              aria-label={link.label}
              title={link.label}
              aria-current={isCurrentActive ? 'page' : undefined}
              className={`relative z-10 whitespace-nowrap flex items-center gap-1.5 px-3 py-2 rounded-md text-sm font-semibold transition-colors duration-200 shrink-0 ${
                isCurrentActive
                  ? 'text-white'
                  : 'text-[#4A4A4A]'
              }`}
            >
              <Icon className={`h-4 w-4 ${isCurrentActive ? 'text-white' : 'text-[#8E0E75]'}`} />
              <span className="hidden sm:inline">{link.label}</span>
            </Link>
          );
        })}
      </div>
    </header>
  );
}
