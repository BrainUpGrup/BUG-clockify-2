-- ==============================================================================
-- MIGRACIÓN 0022: Borrado de Cuentas Compatible con WORM (`audit_logs`),
-- Regla Estricta de Superadmin Único (Manu) y Nombres Oficiales del Equipo
-- Suite Corporativa: Brain Up Grup (BUG clockify)
-- Idempotente y segura para ejecutar múltiples veces en Supabase SQL Editor.
--
-- QUÉ RESUELVE:
--  1. Desacopla la clave foránea `audit_logs.user_id -> profiles.id` (que tenía
--     `ON DELETE SET NULL` y disparaba el trigger WORM `BEFORE UPDATE OR DELETE`
--     al intentar eliminar cualquier cuenta). La tabla `audit_logs` mantiene el
--     100% de su inmutabilidad WORM y conserva intactos los registros forenses
--     históricos (`user_id`, `user_email`, `user_role`) tras borrar una cuenta.
--  2. Garantiza a nivel de motor PostgreSQL que SOLO exista 1 Superadministrador
--     en todo el sistema (`desarrollo@brainupgrup.com` = Manu) mediante índice
--     único parcial y trigger de protección contra duplicados, degradación o
--     eliminación de la cuenta maestra.
--  3. Actualiza los nombres oficiales en `public.profiles` (y `auth.users`):
--     - desarrollo@brainupgrup.com -> Manu
--     - cristina@brainupgrup.com   -> Cristina
--     - albert@brainupgrup.com     -> Albert
--     - valeria@brainupgrup.com    -> Valeria
-- ==============================================================================

-- 1. Desacoplar FK de `public.audit_logs` hacia `public.profiles` SIN debilitar WORM
--    Al quitar el FK `ON DELETE SET NULL`, PostgreSQL ya no intenta ejecutar
--    `UPDATE public.audit_logs SET user_id = NULL` al borrar un perfil.
--    `tr_prevent_audit_logs_mutation` sigue activo e intacto al 100%.
do $$
declare
  v_fk_name text;
begin
  if to_regclass('public.audit_logs') is not null then
    for v_fk_name in
      select c.conname
      from pg_constraint c
      where c.conrelid = 'public.audit_logs'::regclass
        and c.contype = 'f'
        and c.confrelid = 'public.profiles'::regclass
    loop
      execute format('alter table public.audit_logs drop constraint if exists %I', v_fk_name);
    end loop;
  end if;
end $$;

-- 2. Reasegurar que ningún otro usuario tenga rol `superadmin` y actualizar nombres oficiales
do $$
begin
  -- Desactivar temporalmente el trigger de protección si ya existía en re-ejecución
  if to_regclass('public.profiles') is not null then
    drop trigger if exists tr_enforce_single_superadmin on public.profiles;

    -- Cualquier otra cuenta que tuviera `superadmin` o `app_chief` pasa a `admin` (Amo de llaves)
    update public.profiles
    set role = 'admin'
    where role in ('superadmin', 'app_chief')
      and lower(trim(email)) <> 'desarrollo@brainupgrup.com';

    -- Mantener a Manu (`desarrollo@brainupgrup.com`) como único Superadmin activo
    update public.profiles
    set full_name = 'Manu',
        role = 'superadmin',
        status = 'active'
    where lower(trim(email)) = 'desarrollo@brainupgrup.com';

    -- Actualizar nombres canónicos solicitados para el equipo
    update public.profiles
    set full_name = 'Cristina'
    where lower(trim(email)) = 'cristina@brainupgrup.com';

    update public.profiles
    set full_name = 'Albert'
    where lower(trim(email)) = 'albert@brainupgrup.com';

    update public.profiles
    set full_name = 'Valeria'
    where lower(trim(email)) = 'valeria@brainupgrup.com';
  end if;
end $$;

-- 3. Sincronizar metadatos equivalentes en `auth.users` si existen permisos
do $$
begin
  if to_regclass('auth.users') is not null then
    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'admin')
    where coalesce(raw_user_meta_data->>'role', '') in ('superadmin', 'app_chief')
      and lower(trim(email)) <> 'desarrollo@brainupgrup.com';

    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'superadmin', 'full_name', 'Manu')
    where lower(trim(email)) = 'desarrollo@brainupgrup.com';

    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', 'Cristina')
    where lower(trim(email)) = 'cristina@brainupgrup.com';

    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', 'Albert')
    where lower(trim(email)) = 'albert@brainupgrup.com';

    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', 'Valeria')
    where lower(trim(email)) = 'valeria@brainupgrup.com';
  end if;
exception
  when insufficient_privilege then
    null;
end $$;

-- 4. Índice único parcial en `public.profiles`: imposible tener más de 1 fila con role = 'superadmin'
drop index if exists public.idx_profiles_single_superadmin;
create unique index idx_profiles_single_superadmin
  on public.profiles ((true))
  where (role = 'superadmin');

-- 5. Trigger de integridad de Superadmin único (solo Manu puede ser Superadmin y no se puede borrar ni degradar)
create or replace function public.enforce_single_superadmin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP in ('INSERT', 'UPDATE') then
    if NEW.role = 'superadmin' and lower(trim(coalesce(NEW.email, ''))) <> 'desarrollo@brainupgrup.com' then
      raise exception 'Solo puede existir un único Superadministrador en el sistema (Manu - desarrollo@brainupgrup.com).';
    end if;
  end if;

  if TG_OP = 'UPDATE' then
    if lower(trim(coalesce(OLD.email, ''))) = 'desarrollo@brainupgrup.com' then
      if NEW.role <> 'superadmin'
         or NEW.status <> 'active'
         or lower(trim(coalesce(NEW.email, ''))) <> 'desarrollo@brainupgrup.com' then
        raise exception 'La cuenta única de Superadministrador (Manu) no puede degradarse, desactivarse ni cambiar su correo maestro.';
      end if;
    end if;
  end if;

  if TG_OP = 'DELETE' then
    if lower(trim(coalesce(OLD.email, ''))) = 'desarrollo@brainupgrup.com' then
      raise exception 'No se puede eliminar la cuenta única de Superadministrador (Manu).';
    end if;
    return OLD;
  end if;

  return NEW;
end;
$$;

drop trigger if exists tr_enforce_single_superadmin on public.profiles;
create trigger tr_enforce_single_superadmin
  before insert or update or delete on public.profiles
  for each row execute function public.enforce_single_superadmin();
