-- ==============================================================================
-- MIGRACIÓN 0020: Rol "Jefe de App" (app_chief), Watchlist y Avisos de Dirección
-- Suite Corporativa: Brain Up Grup
-- Idempotente y segura para ejecutar múltiples veces en Supabase SQL Editor.
--
-- QUÉ INCLUYE:
--  1. Amplía la restricción CHECK de `public.profiles.role` para soportar la
--     pirámide de 4 niveles: `employee`, `coordinator`, `app_chief`, `admin`.
--  2. Crea `public.executive_company_watchlist` para marcar empresas en
--     seguimiento prioritario desde la Torre de Control.
--  3. Crea `public.executive_alerts` para auditar y consultar los avisos
--     enviados desde Dirección (Jefe de App / Admin) hacia Coordinación.
--  4. Aplica blindaje Zero-Trust RLS en las nuevas tablas (acceso exclusivo
--     vía `service_role` desde Route Handlers autenticados con HMAC).
-- ==============================================================================

-- 1. Ampliar CHECK constraint de `public.profiles.role` de forma segura
do $$
declare
  v_constraint_name text;
begin
  for v_constraint_name in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
      and pg_get_constraintdef(oid) ilike '%coordinator%'
  loop
    execute format('alter table public.profiles drop constraint if exists %I', v_constraint_name);
  end loop;

  alter table public.profiles
    add constraint profiles_role_check
    check (role in ('admin', 'app_chief', 'coordinator', 'employee'));
end $$;

-- 2. Tabla de empresas marcadas en seguimiento por Dirección
create table if not exists public.executive_company_watchlist (
  company_id uuid primary key references public.companies(id) on delete cascade,
  flagged_by uuid null references public.profiles(id) on delete set null,
  flagged_by_name text not null default 'Dirección',
  priority text not null default 'alta' check (priority in ('normal', 'alta')),
  note text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_executive_watchlist_updated
  on public.executive_company_watchlist (updated_at desc);

-- 3. Historial de avisos internos enviados por Dirección hacia Coordinación
create table if not exists public.executive_alerts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid null references public.profiles(id) on delete set null,
  sender_name text not null default 'Dirección',
  sender_role text not null default 'app_chief',
  company_id uuid null references public.companies(id) on delete set null,
  company_name text null,
  title text not null,
  message text not null,
  urgency text not null default 'alta' check (urgency in ('normal', 'alta')),
  recipients_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_executive_alerts_created_at
  on public.executive_alerts (created_at desc);

-- 4. Blindaje Zero-Trust RLS (solo `service_role` en Route Handlers verificados)
do $$
declare
  target_tables text[] := array[
    'executive_company_watchlist',
    'executive_alerts'
  ];
  tbl text;
  pol record;
begin
  foreach tbl in array target_tables
  loop
    for pol in
      select policyname
      from pg_policies
      where schemaname = 'public'
        and tablename = tbl
    loop
      execute format('drop policy if exists %I on public.%I', pol.policyname, tbl);
    end loop;

    execute format('alter table public.%I enable row level security', tbl);
    execute format(
      'create policy %I on public.%I for all using (false) with check (false)',
      tbl || '_zero_trust_server_only',
      tbl
    );
    execute format('revoke all on table public.%I from anon, authenticated', tbl);
    execute format('grant all on table public.%I to service_role', tbl);
  end loop;
end $$;
