import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { verifySessionToken, SESSION_COOKIE_NAME, SessionPayload } from '@/lib/auth/session';
import type { UserRole } from '@/types/database';
import { isSuperAdminEmail, normalizeUserRole } from '@/lib/admin-identity';
import {
  CLIENT_AREA_COOKIE_NAME,
  verifyClientAreaSessionToken,
} from '@/lib/client-area/auth';

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const hostHeader = (request.headers.get('host') || '').toLowerCase().split(':')[0];
  const configuredPortalHost = (process.env.CLIENT_PORTAL_HOSTNAME || 'clientes.brainupgrup.com').toLowerCase();
  const isClientSubdomain =
    hostHeader === configuredPortalHost || hostHeader.startsWith('clientes.');

  // 0A. Mapeo y aislamiento perimetral del subdominio dedicado clientes.brainupgrup.com
  if (isClientSubdomain) {
    if (pathname.startsWith('/api/client-area')) {
      return NextResponse.next();
    }
    // Bloquear rutas internas de IAIAHUB desde el dominio externo de clientes
    if (
      pathname.startsWith('/dashboard') ||
      pathname.startsWith('/hub') ||
      pathname.startsWith('/apps') ||
      pathname.startsWith('/api/') ||
      pathname.startsWith('/register')
    ) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    if (pathname === '/' || pathname === '/clientes') {
      const token = request.cookies.get(CLIENT_AREA_COOKIE_NAME)?.value;
      const clientSession = await verifyClientAreaSessionToken(token);
      if (!clientSession) {
        return NextResponse.redirect(new URL('/login', request.url));
      }
      const url = request.nextUrl.clone();
      url.pathname = '/clientes';
      return NextResponse.rewrite(url);
    }

    if (pathname === '/login' || pathname === '/clientes/login') {
      const url = request.nextUrl.clone();
      url.pathname = '/clientes/login';
      return NextResponse.rewrite(url);
    }
  }

  // 0B. Protección Edge de /clientes en el dominio principal (aislado de la sesión interna de IAIAHUB)
  if (pathname === '/clientes' || (pathname.startsWith('/clientes/') && !pathname.startsWith('/clientes/login'))) {
    const token = request.cookies.get(CLIENT_AREA_COOKIE_NAME)?.value;
    const clientSession = await verifyClientAreaSessionToken(token);
    if (!clientSession) {
      return NextResponse.redirect(new URL('/clientes/login', request.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith('/clientes/login')) {
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  let sessionUser: any = null;

  if (
    supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project') &&
    !supabaseUrl.includes('tu-proyecto')
  ) {
    // Refrescar cookies de sesión de Supabase si existen
    try {
      const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          get(name: string) {
            return request.cookies.get(name)?.value;
          },
          set(name: string, value: string, options: CookieOptions) {
            request.cookies.set({ name, value, ...options });
            response = NextResponse.next({
              request: {
                headers: request.headers,
              },
            });
            response.cookies.set({ name, value, ...options });
          },
          remove(name: string, options: CookieOptions) {
            request.cookies.set({ name, value: '', ...options });
            response = NextResponse.next({
              request: {
                headers: request.headers,
              },
            });
            response.cookies.set({ name, value: '', ...options });
          },
        },
      });

      const {
        data: { user },
      } = await supabase.auth.getUser();
      sessionUser = user;
    } catch {
      // Ignorar excepciones de red en Edge
    }
  }

  // Comprobar cookie de sesión criptográfica firmada (HMAC-SHA256)
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const verifiedSession: SessionPayload | null = await verifySessionToken(sessionToken);

  let userRole: UserRole | null = null;
  let userStatus: 'active' | 'pending' | 'rejected' = 'active';

  if (verifiedSession) {
    userRole = normalizeUserRole(verifiedSession.role, verifiedSession.email);
    userStatus = verifiedSession.status;
  } else if (sessionUser) {
    userRole = normalizeUserRole(sessionUser.user_metadata?.role, sessionUser.email);
    const metaStatus = sessionUser.user_metadata?.status;
    if (metaStatus === 'pending' || metaStatus === 'rejected') {
      userStatus = metaStatus;
    } else if (supabaseUrl && supabaseAnonKey) {
      try {
        const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
          cookies: {
            getAll() {
              return request.cookies.getAll();
            },
            setAll() {},
          },
        });
        const { data: prof } = await supabase
          .from('profiles')
          .select('role, status')
          .eq('id', sessionUser.id)
          .maybeSingle();
        if (prof) {
          if (prof.status === 'pending' || prof.status === 'rejected') {
            userStatus = prof.status;
          }
          if (!isSuperAdminEmail(sessionUser.email) && prof.role) {
            userRole = normalizeUserRole(prof.role, sessionUser.email);
          }
        }
      } catch {
        // fallback al metadata de sesión
      }
    }
  }

  const isAuthenticated = !!verifiedSession || !!sessionUser;

  const isProtectedRoute =
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/hub') ||
    pathname.startsWith('/apps') ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/perfil') ||
    pathname.startsWith('/floating-timer');

  const isAuthRoute = pathname === '/login' || pathname === '/register';

  // 1. Interceptación perimetral de seguridad para rutas protegidas no autenticadas
  if (isProtectedRoute && !isAuthenticated) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirectTo', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // 2. Control de estado de cuenta: Si la cuenta está pendiente o rechazada, denegar acceso al panel
  if (isProtectedRoute && isAuthenticated && userStatus !== 'active') {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('error', userStatus === 'pending' ? 'pending' : 'rejected');
    return NextResponse.redirect(loginUrl);
  }

  // 3. Control de Acceso Basado en Roles (RBAC en el Edge)
  // Pirámide: employee < coordinator < admin (Amo de llaves) < superadmin (Admin Supremo con acceso total)
  if (isProtectedRoute && isAuthenticated) {
    // Capa Admin (Amo de llaves): gestión exclusiva de cuentas, claves y auditoría (/dashboard/admin y perfil)
    if (userRole === 'admin') {
      const allowedForKeymaster =
        pathname.startsWith('/dashboard/admin') ||
        pathname.startsWith('/profile') ||
        pathname.startsWith('/perfil');
      if (!allowedForKeymaster) {
        return NextResponse.redirect(new URL('/dashboard/admin', request.url));
      }
    }

    // Protección de /dashboard/executive (Torre de Control / Radar): exclusivo de Superadmin
    if (pathname.startsWith('/dashboard/executive') && userRole !== 'superadmin') {
      const redirectTarget =
        userRole === 'admin'
          ? '/dashboard/admin'
          : userRole === 'coordinator'
          ? '/dashboard/coordinator'
          : '/dashboard/employee';
      return NextResponse.redirect(new URL(redirectTarget, request.url));
    }

    // Protección de /dashboard/admin (Panel de Claves y Cuentas): Admin (Amo de llaves) o Superadmin
    if (pathname.startsWith('/dashboard/admin') && userRole !== 'admin' && userRole !== 'superadmin') {
      const redirectTarget =
        userRole === 'coordinator' ? '/dashboard/coordinator' : '/dashboard/employee';
      return NextResponse.redirect(new URL(redirectTarget, request.url));
    }

    // Protección de /dashboard/coordinator: Coordinador o Superadmin
    if (pathname.startsWith('/dashboard/coordinator') && userRole !== 'coordinator' && userRole !== 'superadmin') {
      const redirectTarget = userRole === 'admin' ? '/dashboard/admin' : '/dashboard/employee';
      return NextResponse.redirect(new URL(redirectTarget, request.url));
    }
  }

  // 4. Redirección inteligente: si ya está autenticado y accede a /login o /register (sin force ni logout)
  if (isAuthRoute && isAuthenticated && userStatus === 'active') {
    const hasBypassParam =
      request.nextUrl.searchParams.has('force') ||
      request.nextUrl.searchParams.has('logout') ||
      request.nextUrl.searchParams.has('invite');

    if (!hasBypassParam) {
      const destination =
        userRole === 'superadmin'
          ? '/dashboard/executive'
          : userRole === 'admin'
          ? '/dashboard/admin'
          : userRole === 'coordinator'
          ? '/dashboard/coordinator'
          : '/dashboard/employee';
      return NextResponse.redirect(new URL(destination, request.url));
    }
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api/slack|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
