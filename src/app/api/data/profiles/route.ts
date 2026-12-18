import { NextRequest, NextResponse } from 'next/server';
import {
  requireActiveUser,
  requireRole,
  isManagerRole,
  isAdminPanelRole,
  isSuperAdminRole,
} from '@/lib/api-auth';
import { createAdminSupabaseClient, createDataSupabaseClient } from '@/lib/supabase/server';
import { isSuperAdminEmail, normalizeUserRole, resolveProfileDisplayName } from '@/lib/admin-identity';
import type { UserRole } from '@/types/database';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAFE_PROFILE_COLUMNS =
  'id, full_name, email, role, status, department, avatar_url, password_configured, created_at';

function sanitizeProfileRow<T extends { role?: string | null; email?: string | null; full_name?: string | null }>(
  row: T
): T {
  return {
    ...row,
    ...(row.full_name !== undefined
      ? { full_name: resolveProfileDisplayName(row.full_name, row.email) }
      : {}),
    role: normalizeUserRole(row.role, row.email),
  };
}

/**
 * GET /api/data/profiles
 * Coordinación, Admin (Amo de llaves) y Superadmin reciben el directorio completo (sin columnas de contraseñas);
 * Empleados reciben solo compañeros activos con campos no sensibles.
 */
export async function GET(req: NextRequest) {
  const { profile, errorResponse } = await requireActiveUser(req);
  if (errorResponse || !profile) return errorResponse!;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  const isSelfOnly = req.nextUrl.searchParams.get('self') === '1';
  if (isSelfOnly) {
    const { data, error } = await supabase
      .from('profiles')
      .select(SAFE_PROFILE_COLUMNS)
      .eq('id', profile.id)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true, profile: data ? sanitizeProfileRow(data) : null });
  }

  if (isManagerRole(profile.role) || isAdminPanelRole(profile.role)) {
    const { data, error } = await supabase
      .from('profiles')
      .select(SAFE_PROFILE_COLUMNS)
      .order('full_name');
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      success: true,
      profiles: (data || []).map((row) => sanitizeProfileRow(row)),
    });
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, status, department, avatar_url')
    .eq('status', 'active')
    .order('full_name');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    success: true,
    profiles: (data || []).map((row) => {
      const sanitized = sanitizeProfileRow(row);
      const { email: _hiddenEmail, ...publicRow } = sanitized;
      void _hiddenEmail;
      return publicRow;
    }),
  });
}

/**
 * POST /api/data/profiles
 * Alta directa de cuentas desde el Panel de Administración:
 * - Superadmin: puede crear cualquier rol (`employee`, `coordinator`, `admin`, `superadmin`).
 * - Admin (Amo de llaves): puede crear únicamente `employee` y `coordinator`.
 */
export async function POST(req: NextRequest) {
  const { profile: caller, errorResponse } = await requireRole(
    req,
    ['admin', 'superadmin'],
    'Solo Admin (Amo de llaves) o Superadmin pueden crear cuentas directamente.'
  );
  if (errorResponse || !caller) return errorResponse!;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const fullName = String(body?.full_name || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '').trim();
    const rawRole = String(body?.role || 'employee').trim().toLowerCase();
    const requestedRole: UserRole =
      rawRole === 'superadmin' || rawRole === 'admin' || rawRole === 'coordinator' || rawRole === 'employee'
        ? rawRole
        : 'employee';
    const department = String(body?.department || 'Creatividad & Operaciones').trim();

    if (!fullName || !email || password.length < 6) {
      return NextResponse.json(
        { error: 'Nombre, correo válido y contraseña (mínimo 6 caracteres) son obligatorios.' },
        { status: 400 }
      );
    }

    const callerIsSuperAdmin = isSuperAdminRole(caller.role);

    if (requestedRole === 'superadmin') {
      return NextResponse.json(
        { error: 'Solo puede existir un único Superadministrador en el sistema (Manu).' },
        { status: 403 }
      );
    }

    if (isSuperAdminEmail(email)) {
      return NextResponse.json(
        { error: 'La cuenta única de Superadministrador (Manu) no puede duplicarse ni sobrescribirse.' },
        { status: 403 }
      );
    }

    if (!callerIsSuperAdmin && requestedRole === 'admin') {
      return NextResponse.json(
        { error: 'El rol Admin (Amo de llaves) solo puede crear cuentas de Empleado o Coordinador.' },
        { status: 403 }
      );
    }

    const finalRole: UserRole = requestedRole;
    const normalizedName = resolveProfileDisplayName(fullName, email);

    const { data: inserted, error: insErr } = await supabase
      .from('profiles')
      .upsert(
        {
          full_name: normalizedName,
          email,
          role: finalRole,
          status: 'active',
          department,
          password_configured: true,
        },
        { onConflict: 'email' }
      )
      .select(SAFE_PROFILE_COLUMNS)
      .single();

    if (insErr || !inserted) {
      return NextResponse.json({ error: insErr?.message || 'Error creando cuenta' }, { status: 500 });
    }

    await supabase.rpc('admin_set_user_password', {
      p_email: email,
      p_password: password,
      p_is_temp: false,
    });

    return NextResponse.json({ success: true, profile: sanitizeProfileRow(inserted) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error creando usuario' }, { status: 500 });
  }
}

/**
 * PATCH /api/data/profiles
 * Jerarquía estricta: `superadmin` > `admin` (Amo de llaves) > `coordinator` > `employee`
 * - Propio usuario: solo avatar_url, full_name o department (nunca role/status).
 * - Coordinador: aprobar/rechazar pendientes o editar empleados (nunca cambiar roles ni tocar admin/superadmin).
 * - Admin (Amo de llaves): gestión de empleados y coordinadores (claves, estado, rol employee/coordinator).
 *   Nunca puede modificar cuentas `admin` ni `superadmin` ni ascender a `admin`/`superadmin`.
 * - Superadmin: edición completa (sin degradar ni desactivar la cuenta maestra).
 */
export async function PATCH(req: NextRequest) {
  const { profile: caller, errorResponse } = await requireActiveUser(req);
  if (errorResponse || !caller) return errorResponse!;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  try {
    const body = await req.json();
    const targetId = String(body?.id || '').trim();
    const updates = body?.updates || {};
    if (!targetId) {
      return NextResponse.json({ error: 'ID de perfil obligatorio.' }, { status: 400 });
    }

    const { data: target, error: findErr } = await supabase
      .from('profiles')
      .select('id, email, role, status')
      .eq('id', targetId)
      .maybeSingle();

    if (findErr || !target) {
      return NextResponse.json({ error: 'Perfil no encontrado.' }, { status: 404 });
    }

    const isSelf = caller.id === targetId;
    const isCallerSuperAdmin = isSuperAdminRole(caller.role);
    const isCallerAdmin = caller.role === 'admin';
    const isCallerCoordinator = caller.role === 'coordinator';
    const targetRole = normalizeUserRole(target.role, target.email);
    const targetIsMaster = isSuperAdminEmail(target.email);

    if (!isSelf && !isCallerSuperAdmin && !isCallerAdmin && !isCallerCoordinator) {
      return NextResponse.json({ error: 'No autorizado para editar perfiles.' }, { status: 403 });
    }

    if (!isSelf && targetIsMaster) {
      return NextResponse.json(
        { error: 'La cuenta maestra Superadmin está protegida contra modificaciones externas.' },
        { status: 403 }
      );
    }

    if (!isSelf && isCallerAdmin && (targetRole === 'superadmin' || targetRole === 'admin')) {
      return NextResponse.json(
        { error: 'El rol Admin (Amo de llaves) solo puede gestionar cuentas de Empleado y Coordinador.' },
        { status: 403 }
      );
    }

    if (!isSelf && isCallerCoordinator && targetRole !== 'employee') {
      return NextResponse.json(
        { error: 'Coordinación solo puede modificar cuentas de empleados.' },
        { status: 403 }
      );
    }

    const safePayload: Record<string, any> = {};

    if (updates.avatar_url !== undefined) {
      if (updates.avatar_url === null || updates.avatar_url === '') {
        safePayload.avatar_url = null;
      } else if (typeof updates.avatar_url === 'string') {
        const cleanAvatar = updates.avatar_url.trim();
        const isSafeDataImage = /^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/i.test(cleanAvatar);
        const isSafeHttpUrl = /^https?:\/\//i.test(cleanAvatar);
        const isSafeLocalPath = cleanAvatar.startsWith('/') && !cleanAvatar.startsWith('//');

        if (!isSafeDataImage && !isSafeHttpUrl && !isSafeLocalPath) {
          return NextResponse.json(
            { error: 'Formato de fotografía de perfil no válido. Usa JPG, PNG o WebP.' },
            { status: 400 }
          );
        }
        if (cleanAvatar.length > 400_000) {
          return NextResponse.json(
            { error: 'La imagen comprimida supera el límite máximo permitido.' },
            { status: 400 }
          );
        }
        safePayload.avatar_url = cleanAvatar;
      } else {
        return NextResponse.json(
          { error: 'Valor de fotografía de perfil inválido.' },
          { status: 400 }
        );
      }
    }

    if (updates.full_name !== undefined) {
      const cleanName = typeof updates.full_name === 'string'
        ? updates.full_name.trim().replace(/\s+/g, ' ')
        : '';
      if (cleanName.length < 2 || cleanName.length > 80) {
        return NextResponse.json(
          { error: 'El nombre de usuario debe tener entre 2 y 80 caracteres.' },
          { status: 400 }
        );
      }
      safePayload.full_name = cleanName;
    }

    if (typeof updates.department === 'string' && updates.department.trim()) {
      safePayload.department = updates.department.trim().slice(0, 80);
    }

    if (isCallerSuperAdmin || isCallerAdmin || isCallerCoordinator) {
      if (updates.status === 'active' || updates.status === 'pending' || updates.status === 'rejected') {
        if (!targetIsMaster && !isSelf) {
          safePayload.status = updates.status;
        }
      }

      if (updates.role !== undefined) {
        const requestedRole = String(updates.role).trim().toLowerCase();
        const isValidRole =
          requestedRole === 'superadmin' ||
          requestedRole === 'admin' ||
          requestedRole === 'coordinator' ||
          requestedRole === 'employee';

        if (isValidRole) {
          if (requestedRole === 'superadmin' && !targetIsMaster) {
            return NextResponse.json(
              { error: 'Solo puede existir un único Superadministrador en el sistema (Manu).' },
              { status: 403 }
            );
          }
          if (isCallerCoordinator) {
            return NextResponse.json(
              { error: 'Solo Admin (Amo de llaves) o Superadmin pueden modificar roles.' },
              { status: 403 }
            );
          }
          if (isCallerAdmin && requestedRole === 'admin') {
            return NextResponse.json(
              { error: 'El rol Admin (Amo de llaves) solo puede asignar los roles Empleado o Coordinador.' },
              { status: 403 }
            );
          }
          if (isCallerAdmin && isSelf) {
            return NextResponse.json(
              { error: 'No puedes modificar tu propio rol desde una cuenta Admin (Amo de llaves).' },
              { status: 403 }
            );
          }
          if (!targetIsMaster) {
            safePayload.role = requestedRole;
          }
        }
      }

      if (
        typeof updates.email === 'string' &&
        updates.email.trim() &&
        (isCallerSuperAdmin || isCallerAdmin) &&
        !targetIsMaster
      ) {
        const nextEmail = updates.email.trim().toLowerCase();
        if (isSuperAdminEmail(nextEmail) && !isCallerSuperAdmin) {
          return NextResponse.json(
            { error: 'No puedes asignar el correo maestro de Superadmin.' },
            { status: 403 }
          );
        }
        safePayload.email = nextEmail;
      }
    }

    if (typeof updates.password === 'string' && updates.password.trim().length >= 6) {
      const canSetPassword =
        isSelf ||
        isCallerSuperAdmin ||
        (isCallerAdmin && targetRole !== 'admin' && targetRole !== 'superadmin') ||
        (isCallerCoordinator && targetRole === 'employee');

      if (!canSetPassword) {
        return NextResponse.json({ error: 'Sin permisos para fijar contraseña ajena.' }, { status: 403 });
      }

      await supabase.rpc('admin_set_user_password', {
        p_email: safePayload.email || target.email,
        p_password: updates.password.trim(),
        p_is_temp: false,
      });
      safePayload.password_configured = true;
    }

    if (Object.keys(safePayload).length > 0) {
      const { data: updated, error: updErr } = await supabase
        .from('profiles')
        .update(safePayload)
        .eq('id', targetId)
        .select(SAFE_PROFILE_COLUMNS)
        .single();

      if (updErr) {
        return NextResponse.json({ error: updErr.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, profile: sanitizeProfileRow(updated) });
    }

    return NextResponse.json({ success: true, profile: sanitizeProfileRow(target) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Error actualizando perfil' }, { status: 500 });
  }
}

/**
 * DELETE /api/data/profiles?id=...
 * - Coordinación: solo puede rechazar/borrar empleados.
 * - Admin (Amo de llaves): puede eliminar empleados y coordinadores (nunca admin ni superadmin).
 * - Superadmin: puede eliminar cualquier cuenta salvo la cuenta maestra Superadmin y la suya propia.
 */
export async function DELETE(req: NextRequest) {
  const { user: callerUser, profile: caller, errorResponse } = await requireRole(
    req,
    ['coordinator', 'admin', 'superadmin'],
    'Solo coordinación, administración o Superadmin pueden eliminar perfiles.'
  );
  if (errorResponse || !caller) return errorResponse!;

  const supabase = createDataSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Base de datos no configurada' }, { status: 503 });
  }

  const targetId = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!targetId) {
    return NextResponse.json({ error: 'ID de perfil obligatorio.' }, { status: 400 });
  }

  if (caller.id === targetId) {
    return NextResponse.json(
      { error: 'No puedes eliminar tu propia cuenta activa.' },
      { status: 403 }
    );
  }

  const { data: target, error: findErr } = await supabase
    .from('profiles')
    .select('id, email, role')
    .eq('id', targetId)
    .maybeSingle();

  if (findErr || !target) {
    return NextResponse.json({ error: 'Perfil no encontrado.' }, { status: 404 });
  }

  if (isSuperAdminEmail(target.email)) {
    return NextResponse.json(
      { error: 'No se puede eliminar la cuenta maestra Superadmin.' },
      { status: 403 }
    );
  }

  const targetRole = normalizeUserRole(target.role, target.email);

  if (caller.role === 'coordinator' && targetRole !== 'employee') {
    return NextResponse.json(
      { error: 'Coordinación solo puede eliminar cuentas de empleados.' },
      { status: 403 }
    );
  }

  if (caller.role === 'admin' && (targetRole === 'admin' || targetRole === 'superadmin')) {
    return NextResponse.json(
      { error: 'El rol Admin (Amo de llaves) no puede eliminar cuentas de Admin ni Superadmin.' },
      { status: 403 }
    );
  }

  const { error } = await supabase.from('profiles').delete().eq('id', targetId);
  if (error) {
    if (/WORM|audit_logs/i.test(error.message || '')) {
      return NextResponse.json(
        {
          error:
            'No se pudo eliminar la cuenta porque public.audit_logs aún conserva la clave foránea antigua contra profiles que dispara el bloqueo WORM. Ejecuta supabase/migrations/0022_migration_worm_delete_single_superadmin.sql en Supabase SQL Editor para solucionarlo manteniendo audit_logs 100% inmutable.',
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Limpieza best-effort en Supabase Auth (si el usuario también existía en auth.users)
  try {
    const adminSupabase = createAdminSupabaseClient();
    if (adminSupabase?.auth?.admin?.deleteUser) {
      await adminSupabase.auth.admin.deleteUser(targetId);
    }
  } catch {
    // Ignorar si el perfil solo residía en public.profiles + profile_passwords
  }

  // Trazabilidad forense WORM del autor que ejecutó la eliminación
  try {
    const actorEmail = callerUser?.email || caller.full_name || 'superadmin@brainupgrup.com';
    await supabase.from('audit_logs').insert([
      {
        user_id: caller.id,
        user_email: actorEmail,
        user_role: caller.role,
        action: 'USER_DELETED_BY_ADMIN',
        entity_type: 'profiles',
        entity_id: targetId,
        details: {
          deleted_email: target.email,
          deleted_role: targetRole,
          deleted_by_email: actorEmail,
          deleted_by_role: caller.role,
        },
        severity: 'critical',
      },
    ]);
  } catch {
    // El trigger tr_audit_profiles ya registró USER_DELETED de forma atómica
  }

  return NextResponse.json({ success: true });
}
