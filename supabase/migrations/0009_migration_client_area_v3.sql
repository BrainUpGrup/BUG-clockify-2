-- =============================================================================
-- MIGRACIÓN ÁREA DE CLIENTES V3 + GOOGLE DRIVE EMPRESA (5 TB) • IAIAHUB
-- Suite Corporativa: Brain Up Grup
-- Fecha: 2026-12-02
-- =============================================================================
-- Ejecutar en Supabase SQL Editor. Idempotente (IF NOT EXISTS / DO $$).
-- Cumple DM-04 (modelo exclusivo por empresa), DM-08 (RLS estricto) y
-- Zero-Trust (acceso de cliente gobernado vía Route Handlers autenticados).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. AMPLIACIÓN DE public.companies (Ficha Cliente V3 + Vínculo Google Drive)
-- -----------------------------------------------------------------------------
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS client_code TEXT,
  ADD COLUMN IF NOT EXISTS legal_name TEXT,
  ADD COLUMN IF NOT EXISTS fiscal_address TEXT,
  ADD COLUMN IF NOT EXISTS postal_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS province TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'España',
  ADD COLUMN IF NOT EXISTS billing_email TEXT,
  ADD COLUMN IF NOT EXISTS notifications_email TEXT,
  ADD COLUMN IF NOT EXISTS assigned_pm_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS internal_inbox_email TEXT,
  ADD COLUMN IF NOT EXISTS other_contacts JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS internal_notes TEXT,
  ADD COLUMN IF NOT EXISTS drive_root_folder_id TEXT,
  ADD COLUMN IF NOT EXISTS drive_queue_folder_id TEXT;

-- Índice único parcial para código de cliente (ej. BU-001, BU-024)
CREATE UNIQUE INDEX IF NOT EXISTS idx_companies_client_code_unique
  ON public.companies (client_code)
  WHERE client_code IS NOT NULL AND length(trim(client_code)) > 0;

-- Asignar códigos BU-XXX automáticos a empresas existentes que no lo tengan todavía
DO $$
DECLARE
  rec RECORD;
  next_num INTEGER := 1;
  candidate TEXT;
BEGIN
  SELECT COALESCE(MAX(
    CASE
      WHEN client_code ~ '^BU-[0-9]+$' THEN substring(client_code FROM 4)::INTEGER
      ELSE 0
    END
  ), 0) + 1 INTO next_num
  FROM public.companies;

  FOR rec IN
    SELECT id FROM public.companies
    WHERE client_code IS NULL OR trim(client_code) = ''
    ORDER BY created_at ASC, name ASC
  LOOP
    candidate := 'BU-' || lpad(next_num::TEXT, 3, '0');
    UPDATE public.companies SET client_code = candidate WHERE id = rec.id;
    next_num := next_num + 1;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 2. client_accounts: Interlocutor activo por empresa (invitación + contraseña)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  job_title TEXT,
  phone TEXT,
  password_hash TEXT,
  status TEXT NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  invite_token_hash TEXT,
  invite_expires_at TIMESTAMPTZ,
  reset_token_hash TEXT,
  reset_expires_at TIMESTAMPTZ,
  session_version INTEGER NOT NULL DEFAULT 1,
  last_login_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_accounts_company ON public.client_accounts(company_id);
CREATE INDEX IF NOT EXISTS idx_client_accounts_email_lower ON public.client_accounts(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_client_accounts_one_active_per_company
  ON public.client_accounts(company_id)
  WHERE status IN ('invited', 'active');

-- -----------------------------------------------------------------------------
-- 3. client_folders: Árbol de carpetas compartidas y proyectos por empresa
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.client_folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  folder_kind TEXT NOT NULL DEFAULT 'custom'
    CHECK (folder_kind IN ('documentation', 'project', 'brainup_deliverables', 'client_material', 'custom')),
  drive_folder_id TEXT,
  drive_relative_path TEXT,
  created_by_role TEXT NOT NULL DEFAULT 'pm' CHECK (created_by_role IN ('system', 'pm', 'admin', 'client')),
  created_by_id TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_folders_company ON public.client_folders(company_id);
CREATE INDEX IF NOT EXISTS idx_client_folders_parent ON public.client_folders(parent_id);

-- -----------------------------------------------------------------------------
-- 4. client_queue_uploads: Cola privada (solo carga para empleados; nunca visible al cliente)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_queue_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploaded_by_name TEXT NOT NULL,
  uploaded_by_role TEXT NOT NULL DEFAULT 'employee'
    CHECK (uploaded_by_role IN ('employee', 'coordinator', 'admin')),
  file_name TEXT NOT NULL,
  relative_path TEXT,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  storage_provider TEXT NOT NULL DEFAULT 'simulator'
    CHECK (storage_provider IN ('google_drive', 'simulator')),
  drive_file_id TEXT NOT NULL,
  drive_folder_path TEXT,
  upload_status TEXT NOT NULL DEFAULT 'received'
    CHECK (upload_status IN ('uploading', 'received', 'failed', 'published', 'discarded')),
  batch_id TEXT,
  internal_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_queue_company_status
  ON public.client_queue_uploads(company_id, upload_status);
CREATE INDEX IF NOT EXISTS idx_client_queue_created_at
  ON public.client_queue_uploads(created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. client_publications & client_publication_versions (Entregas publicadas por PM)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  folder_id UUID NOT NULL REFERENCES public.client_folders(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  source_origin TEXT NOT NULL DEFAULT 'brainup' CHECK (source_origin IN ('brainup', 'client')),
  current_version_number INTEGER NOT NULL DEFAULT 1,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_publications_company ON public.client_publications(company_id);
CREATE INDEX IF NOT EXISTS idx_client_publications_folder ON public.client_publications(folder_id);

CREATE TABLE IF NOT EXISTS public.client_publication_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID NOT NULL REFERENCES public.client_publications(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  folder_id UUID NOT NULL REFERENCES public.client_folders(id) ON DELETE RESTRICT,
  queue_upload_id UUID REFERENCES public.client_queue_uploads(id) ON DELETE SET NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  file_name TEXT NOT NULL,
  relative_path TEXT,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
  storage_provider TEXT NOT NULL DEFAULT 'simulator'
    CHECK (storage_provider IN ('google_drive', 'simulator')),
  drive_file_id TEXT NOT NULL,
  drive_folder_path TEXT,
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 300),
  expiry_preset TEXT NOT NULL CHECK (expiry_preset IN ('24h', '7d', '1m', 'indefinite')),
  expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'published'
    CHECK (status IN ('published', 'withdrawn', 'expired')),
  published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  published_by_name TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  download_started_at TIMESTAMPTZ,
  download_confirmed_at TIMESTAMPTZ,
  download_confirmed_by UUID REFERENCES public.client_accounts(id) ON DELETE SET NULL,
  download_count INTEGER NOT NULL DEFAULT 0,
  last_reminder_sent_at TIMESTAMPTZ,
  batch_id TEXT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_pub_versions_idempotency
  ON public.client_publication_versions(idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_client_pub_versions_company_status
  ON public.client_publication_versions(company_id, status);
CREATE INDEX IF NOT EXISTS idx_client_pub_versions_expires
  ON public.client_publication_versions(expires_at)
  WHERE status = 'published' AND expires_at IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 6. client_publication_seen: Estado "Nuevo" por cuenta de usuario (independiente de descarga)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_publication_seen (
  client_account_id UUID NOT NULL REFERENCES public.client_accounts(id) ON DELETE CASCADE,
  publication_version_id UUID NOT NULL REFERENCES public.client_publication_versions(id) ON DELETE CASCADE,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (client_account_id, publication_version_id)
);

-- -----------------------------------------------------------------------------
-- 7. client_file_movements: Registro inmutable append-only en UTC
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_file_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'queue_upload',
    'pm_direct_upload',
    'published',
    'client_upload',
    'download_requested',
    'download_started',
    'download_completed',
    'download_failed',
    'expiry_changed',
    'expired',
    'withdrawn',
    'republished',
    'deleted',
    'folder_created',
    'folder_renamed',
    'email_sent',
    'email_failed',
    'account_changed'
  )),
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  party TEXT NOT NULL CHECK (party IN ('brainup', 'client', 'system')),
  file_name TEXT,
  folder_path TEXT,
  publication_version_id UUID REFERENCES public.client_publication_versions(id) ON DELETE SET NULL,
  queue_upload_id UUID REFERENCES public.client_queue_uploads(id) ON DELETE SET NULL,
  batch_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_movements_company_created
  ON public.client_file_movements(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_movements_event_type
  ON public.client_file_movements(event_type);

-- Impedir UPDATE y DELETE sobre client_file_movements (append-only)
CREATE OR REPLACE FUNCTION public.prevent_client_movements_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'client_file_movements es un registro de auditoría inmutable (append-only).';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_client_movements_no_update ON public.client_file_movements;
CREATE TRIGGER trg_client_movements_no_update
  BEFORE UPDATE OR DELETE ON public.client_file_movements
  FOR EACH ROW EXECUTE FUNCTION public.prevent_client_movements_mutation();

-- -----------------------------------------------------------------------------
-- 8. client_email_logs: Auditoría de envíos y recordatorios cada 24h
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'publication_notice',
    'download_reminder_24h',
    'download_started_pm',
    'download_completed_pm',
    'client_upload_pm',
    'account_invite',
    'password_reset',
    'resend_notice'
  )),
  subject TEXT NOT NULL,
  body_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  provider_message_id TEXT,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  related_version_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  next_reminder_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_email_logs_company_created
  ON public.client_email_logs(company_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS ZERO-TRUST • DM-08)
-- -----------------------------------------------------------------------------
-- Todo el acceso aplicativo pasa por Route Handlers del servidor (service_role)
-- tras validar sesión HMAC/Supabase + RBAC. Habilitamos RLS estricto para que
-- ninguna consulta anónima o de empleado con clave anon pueda leer/escribir
-- información de cola, clientes, cuentas, publicaciones ni auditoría.

ALTER TABLE public.client_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_queue_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_publication_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_publication_seen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_file_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.client_email_logs ENABLE ROW LEVEL SECURITY;

-- Solo coordinadores/admin autenticados en Supabase Auth (si consultaran directamente)
-- Empleados: 0 acceso directo por anon/authenticated a estas tablas (solo suben vía API)
DROP POLICY IF EXISTS "Coordinators manage client_accounts" ON public.client_accounts;
CREATE POLICY "Coordinators manage client_accounts"
  ON public.client_accounts FOR ALL
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators manage client_folders" ON public.client_folders;
CREATE POLICY "Coordinators manage client_folders"
  ON public.client_folders FOR ALL
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators manage client_queue_uploads" ON public.client_queue_uploads;
CREATE POLICY "Coordinators manage client_queue_uploads"
  ON public.client_queue_uploads FOR ALL
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators manage client_publications" ON public.client_publications;
CREATE POLICY "Coordinators manage client_publications"
  ON public.client_publications FOR ALL
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators manage client_publication_versions" ON public.client_publication_versions;
CREATE POLICY "Coordinators manage client_publication_versions"
  ON public.client_publication_versions FOR ALL
  USING (public.is_coordinator())
  WITH CHECK (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators read client_publication_seen" ON public.client_publication_seen;
CREATE POLICY "Coordinators read client_publication_seen"
  ON public.client_publication_seen FOR SELECT
  USING (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators read client_file_movements" ON public.client_file_movements;
CREATE POLICY "Coordinators read client_file_movements"
  ON public.client_file_movements FOR SELECT
  USING (public.is_coordinator());

DROP POLICY IF EXISTS "Coordinators read client_email_logs" ON public.client_email_logs;
CREATE POLICY "Coordinators read client_email_logs"
  ON public.client_email_logs FOR SELECT
  USING (public.is_coordinator());
