-- ==============================================================================
-- MIGRACIÓN 0019: Hash Bcrypt en Bóveda de Contraseñas y Limpieza de Legado
-- Suite Corporativa: Brain Up Grup
--
-- QUÉ HACE:
--  1. Habilita `pgcrypto` (en esquema `extensions`) para usar `crypt` / `gen_salt('bf', 10)`.
--  2. Respalda y hashea en `public.profile_passwords` cualquier contraseña en claro
--     que pudiera quedar en `public.profiles` o en la tabla heredada `public.user_credentials`.
--  3. Convierte a hash `bcrypt` todas las contraseñas en claro existentes en `public.profile_passwords`.
--  4. Limpia `custom_password` y `temp_password` en `public.profiles` y actualiza el trigger
--     `vault_profile_passwords_trigger()` para hashear antes de guardar.
--  5. Actualiza `admin_set_user_password` (solo `service_role`) y `authenticate_employee`
--     para verificar exclusivamente mediante `crypt()` y elimina el bloque de claves fijas de emergencia.
--  6. Elimina la tabla/vista heredada `public.user_credentials` si existe.
-- ==============================================================================

-- 1. Habilitar pgcrypto en extensions (idempotente en Supabase)
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- 2. Si existe la tabla heredada `public.user_credentials`, respaldar sus claves no vacías
--    en `public.profile_passwords` (sin sobrescribir existentes) y eliminarla después.
do $$
declare
  v_relkind "char";
begin
  select c.relkind
  into v_relkind
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname = 'user_credentials';

  if v_relkind in ('r', 'p') then
    execute $sql$
      insert into public.profile_passwords (profile_id, custom_password, temp_password, updated_at)
      select
        uc.user_id,
        case
          when nullif(trim(uc.custom_password), '') is null then null
          when trim(uc.custom_password) like '$2%' then trim(uc.custom_password)
          else extensions.crypt(trim(uc.custom_password), extensions.gen_salt('bf', 10))
        end,
        case
          when nullif(trim(uc.temp_password), '') is null then null
          when trim(uc.temp_password) like '$2%' then trim(uc.temp_password)
          else extensions.crypt(trim(uc.temp_password), extensions.gen_salt('bf', 10))
        end,
        now()
      from public.user_credentials uc
      join public.profiles p on p.id = uc.user_id
      where nullif(trim(uc.custom_password), '') is not null
         or nullif(trim(uc.temp_password), '') is not null
      on conflict (profile_id) do update
      set custom_password = coalesce(nullif(trim(public.profile_passwords.custom_password), ''), excluded.custom_password),
          temp_password   = coalesce(nullif(trim(public.profile_passwords.temp_password), ''), excluded.temp_password),
          updated_at      = now();
    $sql$;

    drop table if exists public.user_credentials cascade;
  elsif v_relkind = 'v' then
    drop view if exists public.user_credentials cascade;
  elsif v_relkind = 'm' then
    drop materialized view if exists public.user_credentials cascade;
  end if;
end $$;

-- 3. Respaldar y hashear cualquier resto en `public.profiles` antes de limpiar columnas
insert into public.profile_passwords (profile_id, custom_password, temp_password, updated_at)
select
  id,
  case
    when nullif(trim(custom_password), '') is null then null
    when trim(custom_password) like '$2%' then trim(custom_password)
    else extensions.crypt(trim(custom_password), extensions.gen_salt('bf', 10))
  end,
  case
    when nullif(trim(temp_password), '') is null then null
    when trim(temp_password) like '$2%' then trim(temp_password)
    else extensions.crypt(trim(temp_password), extensions.gen_salt('bf', 10))
  end,
  now()
from public.profiles
where nullif(trim(custom_password), '') is not null
   or nullif(trim(temp_password), '') is not null
on conflict (profile_id) do update
set custom_password = coalesce(nullif(trim(public.profile_passwords.custom_password), ''), excluded.custom_password),
    temp_password   = coalesce(nullif(trim(public.profile_passwords.temp_password), ''), excluded.temp_password),
    updated_at      = now();

-- 4. Hashear todas las contraseñas en texto plano existentes en `public.profile_passwords`
update public.profile_passwords
set
  custom_password = case
    when nullif(trim(custom_password), '') is null then null
    when trim(custom_password) like '$2%' then trim(custom_password)
    else extensions.crypt(trim(custom_password), extensions.gen_salt('bf', 10))
  end,
  temp_password = case
    when nullif(trim(temp_password), '') is null then null
    when trim(temp_password) like '$2%' then trim(temp_password)
    else extensions.crypt(trim(temp_password), extensions.gen_salt('bf', 10))
  end,
  updated_at = now()
where (nullif(trim(custom_password), '') is not null and trim(custom_password) not like '$2%')
   or (nullif(trim(temp_password), '') is not null and trim(temp_password) not like '$2%');

-- 5. Trigger en `public.profiles` que hashea automáticamente cualquier escritura heredada
create or replace function public.vault_profile_passwords_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_custom text := nullif(trim(new.custom_password), '');
  v_temp   text := nullif(trim(new.temp_password), '');
begin
  if v_custom is not null or v_temp is not null then
    insert into public.profile_passwords (profile_id, custom_password, temp_password, updated_at)
    values (
      new.id,
      case when v_custom is null then null when v_custom like '$2%' then v_custom else crypt(v_custom, gen_salt('bf', 10)) end,
      case when v_temp is null then null when v_temp like '$2%' then v_temp else crypt(v_temp, gen_salt('bf', 10)) end,
      now()
    )
    on conflict (profile_id) do update
    set custom_password = coalesce(excluded.custom_password, public.profile_passwords.custom_password),
        temp_password   = case when excluded.temp_password is not null then excluded.temp_password else public.profile_passwords.temp_password end,
        updated_at      = now();
  end if;

  new.custom_password := null;
  new.temp_password := null;
  return new;
end;
$$;

drop trigger if exists tr_vault_profile_passwords on public.profiles;
create trigger tr_vault_profile_passwords
  before insert or update on public.profiles
  for each row execute function public.vault_profile_passwords_trigger();

-- Limpiar cualquier resto en claro de `public.profiles`
update public.profiles
set custom_password = null,
    temp_password = null
where custom_password is not null
   or temp_password is not null;

-- 6. Actualizar `admin_set_user_password` para guardar exclusivamente hashes bcrypt
--    y restringir su ejecución a `service_role`.
create or replace function public.admin_set_user_password(
  p_email text,
  p_password text,
  p_is_temp boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid;
  v_clean_pass text := trim(coalesce(p_password, ''));
  v_hashed text;
begin
  if v_clean_pass = '' then
    return jsonb_build_object('success', false, 'error', 'La contraseña no puede estar vacía.');
  end if;

  select id into v_uid
  from public.profiles
  where lower(trim(email)) = lower(trim(p_email));

  if v_uid is null then
    return jsonb_build_object('success', false, 'error', 'Usuario no encontrado en el sistema.');
  end if;

  v_hashed := crypt(v_clean_pass, gen_salt('bf', 10));

  if p_is_temp then
    insert into public.profile_passwords (profile_id, temp_password, updated_at)
    values (v_uid, v_hashed, now())
    on conflict (profile_id) do update
    set temp_password = v_hashed,
        updated_at = now();

    update public.profiles
    set password_configured = false,
        temp_password = null,
        custom_password = null
    where id = v_uid;
  else
    insert into public.profile_passwords (profile_id, custom_password, temp_password, updated_at)
    values (v_uid, v_hashed, null, now())
    on conflict (profile_id) do update
    set custom_password = v_hashed,
        temp_password = null,
        updated_at = now();

    update public.profiles
    set password_configured = true,
        custom_password = null,
        temp_password = null
    where id = v_uid;
  end if;

  return jsonb_build_object('success', true, 'message', 'Contraseña actualizada correctamente.');
end;
$$;

revoke all on function public.admin_set_user_password(text, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_user_password(text, text, boolean) to service_role;

-- 7. Actualizar `authenticate_employee` para verificar exclusivamente mediante bcrypt
--    y eliminar las contraseñas fijas en claro de emergencia.
create or replace function public.authenticate_employee(p_email text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_prof record;
  v_pass record;
  v_matched boolean := false;
  v_clean_email text;
  v_clean_pass text;
begin
  if p_email is null or p_password is null or trim(p_email) = '' or trim(p_password) = '' then
    return jsonb_build_object('success', false, 'error', 'El correo y la contraseña son obligatorios.');
  end if;

  v_clean_email := lower(trim(p_email));
  v_clean_pass := trim(p_password);

  select id, full_name, email, role, status, department, password_configured, avatar_url, created_at
  into v_prof
  from public.profiles
  where lower(trim(email)) = v_clean_email;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Credenciales incorrectas.');
  end if;

  select custom_password, temp_password
  into v_pass
  from public.profile_passwords
  where profile_id = v_prof.id;

  if found then
    if (v_pass.custom_password is not null and v_pass.custom_password like '$2%' and crypt(v_clean_pass, v_pass.custom_password) = v_pass.custom_password)
       or (v_pass.temp_password is not null and v_pass.temp_password like '$2%' and crypt(v_clean_pass, v_pass.temp_password) = v_pass.temp_password) then
      v_matched := true;
    end if;
  end if;

  if not v_matched then
    return jsonb_build_object('success', false, 'error', 'Credenciales incorrectas.');
  end if;

  if v_prof.status = 'pending' then
    return jsonb_build_object(
      'success', false,
      'error', 'Tu cuenta está registrada pero aún está PENDIENTE de validación y aceptación por la coordinadora.'
    );
  end if;

  if v_prof.status = 'rejected' then
    return jsonb_build_object(
      'success', false,
      'error', 'Tu solicitud de acceso ha sido denegada por el administrador.'
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'id', v_prof.id,
      'full_name', v_prof.full_name,
      'email', v_prof.email,
      'role', v_prof.role,
      'status', v_prof.status,
      'department', v_prof.department,
      'password_configured', coalesce(v_prof.password_configured, false),
      'avatar_url', v_prof.avatar_url,
      'created_at', v_prof.created_at
    )
  );
end;
$$;

grant execute on function public.authenticate_employee(text, text) to anon, authenticated, service_role;
