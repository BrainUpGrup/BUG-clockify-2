import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createDataSupabaseClient } from '@/lib/supabase/server';
import { signSessionToken, verifySessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { UserRole, ProfileStatus, Profile } from '@/types/database';
import {
  SUPER_ADMIN_DEFAULT_NAME,
  SUPER_ADMIN_EMAIL,
  isSuperAdminEmail,
  normalizeUserRole,
  resolveProfileDisplayName,
} from '@/lib/admin-identity';
import {
  checkRateLimit,
  getClientIp,
  recordFailedAttempt,
  resetFailedAttempts,
} from '@/lib/security/rate-limit';

export async function GET(req: NextRequest) {
  const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!sessionToken) {
    return NextResponse.json({ authenticated: false });
  }

  const verified = await verifySessionToken(sessionToken);
  if (!verified || verified.status !== 'active') {
    return NextResponse.json({ authenticated: false });
  }

  const normalizedRole = normalizeUserRole(verified.role, verified.email);

  return NextResponse.json({
    authenticated: true,
    user: {
      id: verified.id,
      email: verified.email,
      role: normalizedRole,
      status: verified.status,
      department: verified.department,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password, user } = body;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const isSupabaseConfigured =
      supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('your-project') &&
      !supabaseUrl.includes('tu-proyecto');

    // 1. CASO A: RE-SINCRONIZACIÓN DE SESIÓN EXISTENTE (Solo si ya posee cookie válida firmada)
    if (user && user.email && !password) {
      const existingCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
      if (!existingCookie) {
        return NextResponse.json(
          { error: 'No autorizado. Se requiere contraseña para iniciar sesión.' },
          { status: 401 }
        );
      }

      const verifiedSession = await verifySessionToken(existingCookie);
      const cleanEmail = String(user.email).trim().toLowerCase();

      // Verificar que la cookie corresponda exactamente al mismo usuario autenticado
      if (!verifiedSession || verifiedSession.email.toLowerCase() !== cleanEmail) {
        return NextResponse.json(
          { error: 'Violación de sesión. No puedes re-firmar la sesión de otro usuario.' },
          { status: 403 }
        );
      }

      // Re-firmar preservando el rol ya validado (prevención estricta de escalada de privilegios)
      const safeVerifiedRole = normalizeUserRole(verifiedSession.role, verifiedSession.email);
      const token = await signSessionToken({
        id: verifiedSession.id,
        email: verifiedSession.email,
        role: safeVerifiedRole, // Mantiene el rol legítimo verificado
        status: verifiedSession.status,
        department: user.department || verifiedSession.department,
      });

      const res = NextResponse.json({
        success: true,
        user: {
          id: verifiedSession.id,
          email: verifiedSession.email,
          role: safeVerifiedRole,
          status: verifiedSession.status,
        },
      });

      res.cookies.set({
        name: SESSION_COOKIE_NAME,
        value: token,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });

      return res;
    }

    // 2. CASO B: AUTENTICACIÓN INICIAL CON CONTRASEÑA
    if (!email || !password) {
      return NextResponse.json(
        { error: 'El correo electrónico y la contraseña son obligatorios.' },
        { status: 400 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPass = String(password).trim();
    const clientIp = getClientIp(req);
    const rateLimitKey = `${cleanEmail}|${clientIp}`;

    // Comprobación de Rate Limiting persistente (por correo+IP y global por correo)
    const [rateStatus, emailRateStatus] = await Promise.all([
      checkRateLimit(rateLimitKey),
      checkRateLimit(`email:${cleanEmail}`),
    ]);
    const activeBlock = rateStatus.blocked ? rateStatus : emailRateStatus;
    if (activeBlock.blocked) {
      return NextResponse.json(
        { error: `Demasiados intentos fallidos. Por seguridad, espera ${activeBlock.remainingSeconds} segundos.` },
        { status: 429 }
      );
    }

    let authenticatedProfile: Profile | null = null;

    if (isSupabaseConfigured) {
      const supabase = createClient(supabaseUrl!, supabaseAnonKey!);

      // A) Autenticación segura mediante RPC (SECURITY DEFINER)
      try {
        const { data: rpcRes, error: rpcErr } = await supabase.rpc('authenticate_employee', {
          p_email: cleanEmail,
          p_password: cleanPass,
        });

        const rpcProfile = rpcRes?.user || rpcRes?.profile;
        if (!rpcErr && rpcRes && rpcRes.success === true && rpcProfile) {
          authenticatedProfile = rpcProfile as Profile;
        } else if (rpcRes && rpcRes.error) {
          if (rpcRes.error.includes('PENDIENTE')) {
            return NextResponse.json({ error: rpcRes.error }, { status: 403 });
          }
          if (rpcRes.error.includes('rechazada')) {
            return NextResponse.json({ error: rpcRes.error }, { status: 403 });
          }
        }
      } catch (rpcE) {
        console.warn('Aviso RPC authenticate_employee:', rpcE);
      }

      // B) Fallback: Supabase Auth nativo
      if (!authenticatedProfile) {
        try {
          const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password: cleanPass,
          });

          if (!authErr && authData?.user) {
            const dataSupabase = createDataSupabaseClient() || supabase;
            const { data: dbProf } = await dataSupabase
              .from('profiles')
              .select('id, full_name, email, role, status, department, avatar_url, password_configured, created_at')
              .eq('id', authData.user.id)
              .maybeSingle();

            if (dbProf) {
              authenticatedProfile = dbProf as Profile;
            }
          }
        } catch (authE) {
          console.warn('Aviso Supabase Auth signInWithPassword:', authE);
        }
      }
    }

    // C) Fallback local demo/dev si Supabase no está disponible
    if (!authenticatedProfile && !isSupabaseConfigured && process.env.NODE_ENV !== 'production') {
      if (isSuperAdminEmail(cleanEmail) && cleanPass === '123456') {
        authenticatedProfile = {
          id: '8b2a428b-9fb2-4a26-b298-696f8510d770',
          full_name: SUPER_ADMIN_DEFAULT_NAME,
          email: SUPER_ADMIN_EMAIL,
          role: 'superadmin',
          status: 'active',
          department: 'Sistemas & Dirección',
          created_at: '2026-01-01T00:00:00Z',
        };
      } else if (cleanEmail === 'montse@brainupgrup.com' && cleanPass === 'cordinadora2026') {
        authenticatedProfile = {
          id: '755e8812-8e22-43f1-ac6f-f41ce5451fcf',
          full_name: 'Montse',
          email: 'montse@brainupgrup.com',
          role: 'coordinator',
          status: 'active',
          department: 'Coordinación & Dirección',
          created_at: '2026-10-14T10:35:57Z',
        };
      }
    }

    // Si fallaron todas las validaciones de credenciales
    if (!authenticatedProfile) {
      await Promise.all([
        recordFailedAttempt(rateLimitKey),
        recordFailedAttempt(`email:${cleanEmail}`),
      ]);

      // Registrar auditoría forense de intento fallido
      try {
        if (isSupabaseConfigured) {
          const supabase = createClient(supabaseUrl!, supabaseAnonKey!);
          await supabase.rpc('log_audit_event', {
            p_user_email: cleanEmail,
            p_user_role: 'unauthenticated',
            p_action: 'AUTH_LOGIN_FAILED',
            p_entity_type: 'auth',
            p_details: { reason: 'Credenciales inválidas', ip: req.headers.get('x-forwarded-for') || 'local' },
            p_severity: 'warning',
          });
        }
      } catch { }

      return NextResponse.json(
        { error: 'Correo o contraseña incorrectos. Verifica tus credenciales.' },
        { status: 401 }
      );
    }

    // Comprobación de estado de cuenta
    if (authenticatedProfile.status === 'pending') {
      return NextResponse.json(
        { error: 'Tu cuenta está registrada pero aún está pendiente de validación por coordinación.' },
        { status: 403 }
      );
    }

    if (authenticatedProfile.status === 'rejected') {
      return NextResponse.json(
        { error: 'Tu solicitud de acceso ha sido rechazada.' },
        { status: 403 }
      );
    }

    // Éxito: Limpiar intentos fallidos
    await Promise.all([
      resetFailedAttempts(rateLimitKey),
      resetFailedAttempts(`email:${cleanEmail}`),
    ]);

    // Hidratar siempre los campos reales más recientes desde public.profiles (incluyendo avatar_url y full_name)
    if (isSupabaseConfigured && authenticatedProfile.id) {
      try {
        const dataSupabase = createDataSupabaseClient();
        if (dataSupabase) {
          const { data: freshProfile } = await dataSupabase
            .from('profiles')
            .select('id, full_name, email, role, status, department, avatar_url, password_configured, created_at')
            .eq('id', authenticatedProfile.id)
            .maybeSingle();

          if (freshProfile) {
            authenticatedProfile = {
              ...authenticatedProfile,
              ...(freshProfile as Profile),
            };
          }
        }
      } catch {
        // Mantener el perfil autenticado ya obtenido si la hidratación auxiliar falla
      }
    }

    const safeRole: UserRole = normalizeUserRole(authenticatedProfile.role, cleanEmail);
    const safeFullName = resolveProfileDisplayName(authenticatedProfile.full_name, cleanEmail);

    // Firmar criptográficamente el token de sesión
    const token = await signSessionToken({
      id: authenticatedProfile.id,
      email: cleanEmail,
      role: safeRole,
      status: authenticatedProfile.status || 'active',
      department: authenticatedProfile.department,
    });

    const res = NextResponse.json({
      success: true,
      user: {
        id: authenticatedProfile.id,
        email: cleanEmail,
        role: safeRole,
        status: authenticatedProfile.status,
        full_name: safeFullName,
        department: authenticatedProfile.department || undefined,
        avatar_url: authenticatedProfile.avatar_url || undefined,
        password_configured: authenticatedProfile.password_configured ?? true,
        created_at: authenticatedProfile.created_at,
      },
    });

    // Inyectar cookie HttpOnly firmada e inviolable
    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 días
    });

    // Registrar auditoría forense de inicio de sesión exitoso
    try {
      if (isSupabaseConfigured) {
        const supabase = createClient(supabaseUrl!, supabaseAnonKey!);
        await supabase.rpc('log_audit_event', {
          p_user_id: authenticatedProfile.id,
          p_user_email: cleanEmail,
          p_user_role: safeRole,
          p_action: 'AUTH_LOGIN_SUCCESS',
          p_entity_type: 'auth',
          p_entity_id: authenticatedProfile.id,
          p_details: { full_name: authenticatedProfile.full_name, role: safeRole },
          p_severity: 'info',
        });
      }
    } catch { }

    return res;
  } catch (err) {
    console.error('Error en POST /api/auth/session:', err);
    return NextResponse.json(
      { error: 'Error interno del servidor al procesar la autenticación.' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true, message: 'Sesión finalizada correctamente.' });

  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });

  return res;
}
