-- ==============================================================================
-- MIGRACIÓN v4.7.0: CRONÓMETRO MULTI-DISPOSITIVO & AUTOMATIZACIÓN CRON
-- Suite Corporativa: Brain Up Grup
-- Idempotente y segura para ejecutar múltiples veces en Supabase SQL Editor.
--
-- QUÉ INCLUYE:
--   1. `public.active_timers`: persiste la sesión activa del cronómetro por
--      usuario para continuar o parar desde cualquier ordenador o móvil.
--   2. `public.automation_job_state`: registra la última ejecución semanal/diaria
--      de automatizaciones (resumen semanal de cuotas críticas) evitando duplicados.
--   3. Blindaje Zero-Trust RLS en ambas tablas (acceso exclusivo vía `service_role`
--      en Route Handlers autenticados con HMAC).
-- ==============================================================================

-- 1. TABLA: active_timers (Cronómetro activo sincronizado entre dispositivos)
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

-- 2. TABLA: automation_job_state (Estado e idempotencia de tareas cron)
create table if not exists public.automation_job_state (
  job_key text primary key,
  last_period_key text null,
  last_run_at timestamptz not null default now(),
  last_summary jsonb null,
  updated_at timestamptz not null default now()
);

-- 3. ASEGURAR COLUMNAS DE SEGUIMIENTO EN hosting_services (Compatibilidad previa)
do $$
begin
  if to_regclass('public.hosting_services') is not null then
    alter table public.hosting_services
      add column if not exists last_notified_at timestamptz null;
    alter table public.hosting_services
      add column if not exists notification_stages jsonb null default '{"7": false, "15": false, "30": false, "60": false, "90": false}';
  end if;
end $$;

-- 4. BLINDAJE ZERO-TRUST RLS PARA LAS TABLAS NUEVAS
do $$
declare
  target_tables text[] := array[
    'active_timers',
    'automation_job_state'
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
