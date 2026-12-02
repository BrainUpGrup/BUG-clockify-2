/**
 * Tipos del Área de Clientes V3 + Google Drive Empresa (5 TB) • IAIAHUB
 */

export type ClientAccountStatus = 'invited' | 'active' | 'suspended' | 'revoked';

export type ClientFolderKind =
  | 'documentation'
  | 'project'
  | 'brainup_deliverables'
  | 'client_material'
  | 'custom';

export type QueueUploadStatus = 'uploading' | 'received' | 'failed' | 'published' | 'discarded';

export type ExpiryPreset = '24h' | '7d' | '1m' | 'indefinite';

export type PublicationStatus = 'published' | 'withdrawn' | 'expired';

export type ClientStorageProvider = 'google_drive' | 'simulator';

export type ClientMovementEventType =
  | 'queue_upload'
  | 'pm_direct_upload'
  | 'published'
  | 'client_upload'
  | 'download_requested'
  | 'download_started'
  | 'download_completed'
  | 'download_failed'
  | 'expiry_changed'
  | 'expired'
  | 'withdrawn'
  | 'republished'
  | 'deleted'
  | 'folder_created'
  | 'folder_renamed'
  | 'email_sent'
  | 'email_failed'
  | 'account_changed';

export type ClientEmailEventType =
  | 'publication_notice'
  | 'download_reminder_24h'
  | 'download_started_pm'
  | 'download_completed_pm'
  | 'client_upload_pm'
  | 'account_invite'
  | 'password_reset'
  | 'resend_notice';

export interface CompanyOtherContact {
  name: string;
  role?: string;
  email?: string;
  phone?: string;
}

export interface ClientAreaCompany {
  id: string;
  name: string;
  client_code: string;
  logo_url?: string | null;
  cif?: string | null;
  legal_name?: string | null;
  fiscal_address?: string | null;
  postal_code?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  billing_email?: string | null;
  notifications_email?: string | null;
  assigned_pm_id?: string | null;
  account_manager?: string | null;
  internal_inbox_email?: string | null;
  other_contacts?: CompanyOtherContact[];
  internal_notes?: string | null;
  drive_root_folder_id?: string | null;
  drive_queue_folder_id?: string | null;
  is_active: boolean;
}

export interface ClientAccount {
  id: string;
  company_id: string;
  email: string;
  full_name: string;
  job_title?: string | null;
  phone?: string | null;
  password_hash?: string | null;
  status: ClientAccountStatus;
  invite_token_hash?: string | null;
  invite_expires_at?: string | null;
  reset_token_hash?: string | null;
  reset_expires_at?: string | null;
  session_version: number;
  last_login_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type PublicClientAccount = Omit<
  ClientAccount,
  'password_hash' | 'invite_token_hash' | 'reset_token_hash'
>;

export interface ClientFolder {
  id: string;
  company_id: string;
  parent_id: string | null;
  name: string;
  folder_kind: ClientFolderKind;
  drive_folder_id?: string | null;
  drive_relative_path?: string | null;
  created_by_role: 'system' | 'pm' | 'admin' | 'client';
  created_by_id?: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface ClientQueueUpload {
  id: string;
  company_id: string;
  uploaded_by?: string | null;
  uploaded_by_name: string;
  uploaded_by_role: 'employee' | 'coordinator' | 'admin';
  file_name: string;
  relative_path?: string | null;
  mime_type: string;
  size_bytes: number;
  storage_provider: ClientStorageProvider;
  drive_file_id: string;
  drive_folder_path?: string | null;
  upload_status: QueueUploadStatus;
  batch_id?: string | null;
  internal_note?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientPublication {
  id: string;
  company_id: string;
  folder_id: string;
  title: string;
  file_name: string;
  source_origin: 'brainup' | 'client';
  current_version_number: number;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientPublicationVersion {
  id: string;
  publication_id: string;
  company_id: string;
  folder_id: string;
  queue_upload_id?: string | null;
  version_number: number;
  file_name: string;
  relative_path?: string | null;
  mime_type: string;
  size_bytes: number;
  storage_provider: ClientStorageProvider;
  drive_file_id: string;
  drive_folder_path?: string | null;
  description: string;
  expiry_preset: ExpiryPreset;
  expires_at: string | null;
  status: PublicationStatus;
  published_by?: string | null;
  published_by_name: string;
  published_at: string;
  download_started_at?: string | null;
  download_confirmed_at?: string | null;
  download_confirmed_by?: string | null;
  download_count: number;
  last_reminder_sent_at?: string | null;
  batch_id?: string | null;
  idempotency_key?: string | null;
  created_at: string;
  updated_at: string;
  // Campos enriquecidos en respuestas API
  source_origin?: 'brainup' | 'client';
  folder_name?: string;
  folder_path?: string;
  is_new_for_account?: boolean;
  is_pending_download?: boolean;
}

export interface ClientPublicationSeen {
  client_account_id: string;
  publication_version_id: string;
  seen_at: string;
}

export interface ClientFileMovement {
  id: string;
  company_id: string;
  event_type: ClientMovementEventType;
  actor_id?: string | null;
  actor_name: string;
  actor_role: string;
  party: 'brainup' | 'client' | 'system';
  file_name?: string | null;
  folder_path?: string | null;
  publication_version_id?: string | null;
  queue_upload_id?: string | null;
  batch_id?: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface ClientEmailLog {
  id: string;
  company_id: string;
  recipient_email: string;
  event_type: ClientEmailEventType;
  subject: string;
  body_snapshot: string;
  status: 'queued' | 'sent' | 'failed';
  provider_message_id?: string | null;
  error_message?: string | null;
  retry_count: number;
  related_version_ids: string[];
  next_reminder_at?: string | null;
  created_at: string;
}

export interface ClientAreaSessionPayload {
  scope: 'client_area_v3';
  accountId: string;
  companyId: string;
  email: string;
  fullName: string;
  sessionVersion: number;
  exp: number;
}

export interface ClientAreaDiagnostics {
  storageMode: ClientStorageProvider;
  sharedDriveConfigured: boolean;
  serviceAccountConfigured: boolean;
  supabaseV3Ready: boolean;
  emailConfigured: boolean;
}
