-- ==============================================================================
-- MIGRACIÓN 0021: Reestructuración Piramidal RBAC — Rol "Superadmin" (superadmin)
-- y "Admin · Amo de llaves" (admin), eliminación de `app_chief`
-- Suite Corporativa: Brain Up Grup
-- Idempotente y segura para ejecutar múltiples veces en Supabase SQL Editor.
--
-- QUÉ INCLUYE:
--  1. Elimina el rol obsoleto `app_chief` ("Jefe de App") y promueve cualquier
--     cuenta existente con `role = 'app_chief'` al nuevo rol `superadmin`.
--  2. Promueve la cuenta maestra `desarrollo@brainupgrup.com` a `role = 'superadmin'`
--     con `status = 'active'`. El resto de cuentas con `role = 'admin'` permanecen
--     como `admin` (Amo de llaves: gestión de cuentas, contraseñas y auditoría).
--  3. Actualiza la restricción CHECK de `public.profiles.role` a la pirámide
--     definitiva de 4 niveles: `employee`, `coordinator`, `admin`, `superadmin`.
--  4. Actualiza las funciones SQL `SECURITY DEFINER` (`is_superadmin`, `is_admin`,
--     `is_coordinator`, `is_coordinator_or_admin`) para reconocer `superadmin` y
--     aislar a `admin` (Amo de llaves) de los datos operativos.
--  5. Actualiza `public.executive_alerts.sender_role` para usar `'superadmin'`.
-- ==============================================================================

-- 1. Ampliar y migrar `public.profiles.role` de forma segura e idempotente
do $$
declare
  v_constraint_name text;
begin
  -- Eliminar cualquier CHECK constraint previo sobre `profiles.role`
  for v_constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
      and (
        pg_get_constraintdef(oid) ilike '%coordinator%'
        or pg_get_constraintdef(oid) ilike '%app_chief%'
        or pg_get_constraintdef(oid) ilike '%superadmin%'
      )
  loop
    execute format('alter table public.profiles drop constraint if exists %I', v_constraint_name);
  end loop;

  -- Migrar cuentas heredadas `app_chief` -> `superadmin`
  update public.profiles
  set role = 'superadmin'
  where role = 'app_chief';

  -- Garantizar que la cuenta maestra corporativa siempre tenga rol `superadmin` activo y nombre 'Manu'
  update public.profiles
  set full_name = 'Manu',
      role = 'superadmin',
      status = 'active'
  where lower(trim(email)) = 'desarrollo@brainupgrup.com';

  -- Sellar la restricción definitiva de 4 roles (sin `app_chief`)
  alter table public.profiles
    add constraint profiles_role_check
    check (role in ('superadmin', 'admin', 'coordinator', 'employee'));
end $$;

-- 2. Actualizar metadatos en `auth.users` si la cuenta maestra o ex-app_chief existen allí
do $$
begin
  if to_regclass('auth.users') is not null then
    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'superadmin', 'full_name', 'Manu')
    where lower(trim(email)) = 'desarrollo@brainupgrup.com';

    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'superadmin')
    where coalesce(raw_user_meta_data->>'role', '') = 'app_chief';
  end if;
exception
  when insufficient_privilege then
    -- En entornos sin permiso directo sobre auth.users, continuar sin bloquear la migración
    null;
end $$;

-- 3. Actualizar funciones de ayuda RLS (SECURITY DEFINER)
create or replace function public.is_superadmin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'superadmin'
      and status = 'active'
  );
$$;

grant execute on function public.is_superadmin() to anon, authenticated;

-- Panel de administración y claves: `admin` (Amo de llaves) y `superadmin`
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'superadmin')
      and status = 'active'
  );
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- Operativa de Coordinación (empresas, horas, archivos, chat, slack): `coordinator` y `superadmin`
-- NOTA: `admin` (Amo de llaves) NO entra aquí por principio de mínimo privilegio operativo.
create or replace function public.is_coordinator()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('coordinator', 'superadmin')
      and status = 'active'
  );
$$;

grant execute on function public.is_coordinator() to anon, authenticated;

create or replace function public.is_coordinator_or_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('coordinator', 'superadmin')
      and status = 'active'
  );
$$;

grant execute on function public.is_coordinator_or_admin() to anon, authenticated;

-- 4. Actualizar historial de avisos de Torre de Control (`executive_alerts`) si la tabla existe
do $$
begin
  if to_regclass('public.executive_alerts') is not null then
    alter table public.executive_alerts
      alter column sender_role set default 'superadmin';

    update public.executive_alerts
    set sender_role = 'superadmin'
    where sender_role in ('app_chief', 'admin');
  end if;
end $$;

-- 5. Garantizar existencia de `public.active_timers` para el Radar en Vivo en tiempo real
--    (Idempotente con migración 0018 por si 0018 no se había aplicado previamente)
create table if not exists public.active_timers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  company_id text null,
  company_name text null,
  company_logo_url text null,
  company_client_type text null,
  description text not null default '',
  started_at timestamptz not null default now(),
  compute_type text not null default 'cuota' check (compute_type in ('cuota', 'puntual')),
  device_id text null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_active_timers_updated_at
  on public.active_timers (updated_at desc);

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'active_timers'
  loop
    execute format('drop policy if exists %I on public.active_timers', pol.policyname);
  end loop;

  alter table public.active_timers enable row level security;
  create policy active_timers_zero_trust_server_only
    on public.active_timers for all using (false) with check (false);
  revoke all on table public.active_timers from anon, authenticated;
  grant all on table public.active_timers to service_role;
end $$;
