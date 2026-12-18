import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createDataSupabaseClient, createServerSupabaseClient } from '@/lib/supabase/server';
import { verifySessionToken, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { isSuperAdminEmail, normalizeUserRole } from '@/lib/admin-identity';
import { isAdminPanelRole, isSuperAdminRole } from '@/lib/api-auth';
import type { UserRole } from '@/types/database';
import {
  checkRateLimit,
  getClientIp,
  recordFailedAttempt,
  resetFailedAttempts,
} from '@/lib/security/rate-limit';
import {
  getTempPasswordForEmail,
  setTempPasswordForUser,
  markPasswordConfigured,
  verifyTempPassword,
  isLocalTempPasswordFallbackAllowed
} from '@/lib/auth-passwords';

function getSupabaseClient() {
  return createDataSupabaseClient();
}

/**
 * Resuelve la identidad y rol del usuario que realiza la petición,
 * contrastando la sesión o cookie contra la base de datos Supabase en tiempo real.
 */
async function resolveCaller(req: NextRequest): Promise<{ id: string; email: string; role: UserRole; status: string } | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  // 1. Prioridad: Sesión criptográfica de Supabase Auth
  try {
    const serverSupabase = await createServerSupabaseClient();
    const { data: { user } } = await serverSupabase.auth.getUser();
    if (user && user.id) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('id, email, role, status')
        .eq('id', user.id)
        .maybeSingle();
      if (prof && prof.status === 'active') {
        return {
          ...prof,
          role: normalizeUserRole(prof.role, prof.email),
        };
      }
    }
  } catch {
    // Continuar con verificación de cookie
  }

  // 2. Cookie de sesión criptográfica firmada con HMAC-SHA256
  const sessionCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (sessionCookie) {
    const verified = await verifySessionToken(sessionCookie);
    if (verified && verified.status === 'active') {
      return {
        id: verified.id,
        email: verified.email,
        role: normalizeUserRole(verified.role, verified.email),
        status: verified.status,
      };
    }
  }

  return null;
}

function generateReadableOTP(): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return `BU-${code}-2026`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const email = searchParams.get('email');

  if (!email) {
    return NextResponse.json({ error: 'Falta el parámetro email' }, { status: 400 });
  }

  const cleanEmail = email.trim().toLowerCase();
  const caller = await resolveCaller(req);

  // Control de privacidad: solo el propio usuario o coordinación/administración pueden consultar el estado de reinicio
  const isAuthorized = caller && (
    caller.email.toLowerCase() === cleanEmail ||
    isAdminPanelRole(caller.role) ||
    caller.role === 'coordinator'
  );

  if (!isAuthorized) {
    return NextResponse.json({
      email: cleanEmail,
      password_configured: true,
      has_temp_password: false,
    });
  }

  const supabase = getSupabaseClient();

  // 1. Prioridad: Consultar directamente en Supabase profiles
  if (supabase) {
    try {
      const { data: dbProf } = await supabase
        .from('profiles')
        .select('password_configured, temp_password')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (dbProf) {
        if (dbProf.password_configured === false) {
          return NextResponse.json({
            email: cleanEmail,
            password_configured: false,
            has_temp_password: !!dbProf.temp_password,
          });
        }
        if (dbProf.password_configured === true) {
          return NextResponse.json({
            email: cleanEmail,
            password_configured: true,
            has_temp_password: false,
          });
        }
      }
    } catch {
      // fallback
    }
  }

  // 2. Fallback: Almacenamiento local temporal en desarrollo
  const entry = getTempPasswordForEmail(cleanEmail);
  const passwordConfigured = entry ? entry.password_configured : true;

  return NextResponse.json({
    email: cleanEmail,
    password_configured: passwordConfigured,
    has_temp_password: !!entry?.tempPassword,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, email, userId, newPassword } = body;

    if (!email) {
      return NextResponse.json({ error: 'El correo electrónico es obligatorio' }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const supabase = getSupabaseClient();

    // 1. ACCIÓN: RESET CON CLAVE TEMPORAL OTP (Requiere rol superadmin, admin o coordinator con control jerárquico)
    if (action === 'admin_reset') {
      const caller = await resolveCaller(req);
      if (!caller || (!isAdminPanelRole(caller.role) && caller.role !== 'coordinator')) {
        return NextResponse.json(
          { error: 'No autorizado. Se requieren permisos de Superadmin, Admin (Amo de llaves) o Coordinador para generar claves temporales.' },
          { status: 403 }
        );
      }

      if (isSuperAdminEmail(cleanEmail)) {
        return NextResponse.json(
          { error: 'No se puede resetear la cuenta maestra Superadmin con contraseña temporal.' },
          { status: 403 }
        );
      }

      if (supabase) {
        const { data: targetProf } = await supabase
          .from('profiles')
          .select('id, email, role')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (targetProf) {
          const targetRole = normalizeUserRole(targetProf.role, targetProf.email);
          if (caller.role === 'admin' && (targetRole === 'superadmin' || targetRole === 'admin')) {
            return NextResponse.json(
              { error: 'El rol Admin (Amo de llaves) solo puede generar claves temporales para empleados y coordinadores.' },
              { status: 403 }
            );
          }
          if (caller.role === 'coordinator' && targetRole !== 'employee') {
            return NextResponse.json(
              { error: 'Coordinación solo puede generar claves temporales para cuentas de empleados.' },
              { status: 403 }
            );
          }
        }
      }

      const tempPass = generateReadableOTP();
      const targetUserId = userId || '';

      // Solo usar disco local en desarrollo sin Supabase configurado
      if (isLocalTempPasswordFallbackAllowed()) {
        setTempPasswordForUser(targetUserId, cleanEmail, tempPass);
      }

      if (!supabase && !isLocalTempPasswordFallbackAllowed()) {
        return NextResponse.json(
          { error: 'Base de datos Supabase no configurada para generar claves temporales en producción.' },
          { status: 503 }
        );
      }

      // Actualizar en la base de datos Supabase de forma garantizada (100% Supabase en producción)
      if (supabase) {
        let savedInSupabase = false;
        try {
          const { error: rpcErr } = await supabase.rpc('admin_set_user_password', {
            p_email: cleanEmail,
            p_password: tempPass,
            p_is_temp: true,
          });
          if (!rpcErr) savedInSupabase = true;
          await supabase.rpc('log_audit_event', {
            p_user_id: caller.id,
            p_user_email: caller.email,
            p_user_role: caller.role,
            p_action: 'PASSWORD_TEMP_RESET_GENERATED',
            p_entity_type: 'auth',
            p_entity_id: cleanEmail,
            p_details: { target_email: cleanEmail, generated_by: caller.email },
            p_severity: 'warning',
          });
        } catch (dbErr) {
          console.warn('Aviso: RPC admin_set_user_password en Supabase:', dbErr);
        }

        try {
          const { error: profErr } = await supabase
            .from('profiles')
            .update({
              password_configured: false,
              temp_password: tempPass,
            })
            .eq('email', cleanEmail);
          if (!profErr) savedInSupabase = true;
        } catch { }

        if (!savedInSupabase) {
          return NextResponse.json(
            { error: 'No se pudo persistir la contraseña temporal en Supabase. Verifica SUPABASE_SERVICE_ROLE_KEY y la bóveda.' },
            { status: 500 }
          );
        }
      }

      return NextResponse.json({
        success: true,
        email: cleanEmail,
        tempPassword: tempPass,
        password_configured: false,
        message: 'Contraseña de un solo uso generada correctamente.',
      });
    }

    // 2. ACCIÓN: VERIFICAR CONTRASEÑA TEMPORAL AL INICIAR SESIÓN (Durante login)
    if (action === 'verify_temp_password') {
      const candidatePass = (body.password || '').trim();

      if (!candidatePass) {
        return NextResponse.json({ valid: false, error: 'La contraseña es requerida.' }, { status: 400 });
      }

      const clientIp = getClientIp(req);
      const otpRateKey = `otp_verify:${cleanEmail}|${clientIp}`;
      const otpRate = await checkRateLimit(otpRateKey, { maxAttempts: 5, windowMs: 5 * 60 * 1000 });
      if (otpRate.blocked) {
        return NextResponse.json(
          { valid: false, error: `Demasiados intentos fallidos. Espera ${otpRate.remainingSeconds} segundos.` },
          { status: 429 }
        );
      }

      // Primero contrastar de forma segura con la RPC authenticate_employee (SECURITY DEFINER)
      if (supabase) {
        try {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('authenticate_employee', {
            p_email: cleanEmail,
            p_password: candidatePass,
          });

          if (!rpcErr && rpcRes && rpcRes.success === true && rpcRes.user) {
            await resetFailedAttempts(otpRateKey);
            return NextResponse.json({
              valid: true,
              email: cleanEmail,
              password_configured: rpcRes.user.password_configured ?? false,
              profile: rpcRes.user,
            });
          }
        } catch {
          // fallback a comprobación local
        }
      }

      // Fallback local solo permitido en desarrollo sin Supabase
      const isValid = isLocalTempPasswordFallbackAllowed()
        ? verifyTempPassword(cleanEmail, candidatePass)
        : false;

      if (isValid) {
        await resetFailedAttempts(otpRateKey);
        let fetchedProfile = null;
        if (supabase) {
          try {
            const { data } = await supabase
              .from('profiles')
              .select('id, full_name, email, role, status, department, avatar_url, password_configured, created_at')
              .eq('email', cleanEmail)
              .maybeSingle();
            if (data) fetchedProfile = data;
          } catch {
            // fallback
          }
        }
        return NextResponse.json({
          valid: true,
          email: cleanEmail,
          password_configured: false,
          profile: fetchedProfile,
        });
      }

      await recordFailedAttempt(otpRateKey, { windowMs: 5 * 60 * 1000 });
      return NextResponse.json({
        valid: false,
        error: 'Contraseña temporal no válida o ya utilizada.',
      }, { status: 401 });
    }

    // 3. ACCIÓN: CONFIGURAR CONTRASEÑA DEFINITIVA
    // Control estricto: Solo el propio usuario autenticado o un administrador/coordinador
    if (action === 'update_password') {
      if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
        return NextResponse.json(
          { error: 'La nueva contraseña debe tener al menos 6 caracteres' },
          { status: 400 }
        );
      }

      const caller = await resolveCaller(req);
      const isSelf = caller && caller.email.toLowerCase() === cleanEmail;
      const canResetOthers = caller && (isAdminPanelRole(caller.role) || caller.role === 'coordinator');

      if (!caller || (!isSelf && !canResetOthers)) {
        return NextResponse.json(
          { error: 'No autorizado. Solo puedes actualizar tu propia contraseña o requerir autorización de administración.' },
          { status: 403 }
        );
      }

      if (!isSelf) {
        if (isSuperAdminEmail(cleanEmail)) {
          return NextResponse.json(
            { error: 'No se puede sobrescribir la contraseña de la cuenta maestra Superadmin desde otra cuenta.' },
            { status: 403 }
          );
        }
        if (supabase && !isSuperAdminRole(caller.role)) {
          const { data: targetProf } = await supabase
            .from('profiles')
            .select('id, email, role')
            .eq('email', cleanEmail)
            .maybeSingle();
          if (targetProf) {
            const targetRole = normalizeUserRole(targetProf.role, targetProf.email);
            if (caller.role === 'admin' && (targetRole === 'superadmin' || targetRole === 'admin')) {
              return NextResponse.json(
                { error: 'El rol Admin (Amo de llaves) no puede modificar la contraseña de un Admin ni de un Superadmin.' },
                { status: 403 }
              );
            }
            if (caller.role === 'coordinator' && targetRole !== 'employee') {
              return NextResponse.json(
                { error: 'Coordinación solo puede modificar contraseñas de empleados.' },
                { status: 403 }
              );
            }
          }
        }
      }

      const cleanNewPassword = newPassword.trim();

      if (isLocalTempPasswordFallbackAllowed()) {
        markPasswordConfigured(cleanEmail);
      }

      // Actualizar en Supabase de forma segura mediante la RPC admin_set_user_password (SECURITY DEFINER)
      if (supabase) {
        try {
          await supabase.rpc('admin_set_user_password', {
            p_email: cleanEmail,
            p_password: cleanNewPassword,
            p_is_temp: false,
          });
          await supabase.rpc('log_audit_event', {
            p_user_id: caller.id,
            p_user_email: caller.email,
            p_user_role: caller.role,
            p_action: isSelf ? 'PASSWORD_SELF_UPDATED' : 'PASSWORD_ADMIN_UPDATED',
            p_entity_type: 'auth',
            p_entity_id: cleanEmail,
            p_details: { target_email: cleanEmail, updated_by: caller.email },
            p_severity: 'info',
          });
        } catch (dbErr) {
          console.warn('Aviso: RPC admin_set_user_password en Supabase:', dbErr);
          try {
            await supabase
              .from('profiles')
              .update({
                password_configured: true,
                temp_password: null,
                custom_password: cleanNewPassword,
              })
              .eq('email', cleanEmail);
          } catch { }
        }
      }

      return NextResponse.json({
        success: true,
        email: cleanEmail,
        password_configured: true,
        message: 'Contraseña actualizada correctamente.',
      });
    }

    return NextResponse.json({ error: 'Acción no válida' }, { status: 400 });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Error interno del servidor';
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
