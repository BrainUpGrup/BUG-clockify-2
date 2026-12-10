/**
 * Repositorio unificado del Área de Clientes V3.
 *
 * Fuente de verdad en producción: Supabase PostgreSQL (`migration_client_area_v3.sql`).
 * Fallback automático para desarrollo/pre-migración: almacén JSON local en `.local-drive-sim/client-area-v3-db.json`
 * hidratando las empresas reales desde `public.companies` cuando Supabase está conectado.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createDataSupabaseClient } from '@/lib/supabase/server';
import {
  ClientAccount,
  ClientAreaCompany,
  ClientAreaDiagnostics,
  ClientEmailLog,
  ClientFileMovement,
  ClientFolder,
  ClientFolderKind,
  ClientMovementEventType,
  ClientPublication,
  ClientPublicationSeen,
  ClientPublicationVersion,
  ClientQueueUpload,
  ClientStorageProvider,
  ExpiryPreset,
  PublicClientAccount,
} from '@/types/client-area';
import {
  ensureV3CompanyDriveRoots,
  ensureV3DriveFolder,
  getActiveStorageMode,
  getStorageDiagnostics,
} from '@/lib/storage/drive-adapter';
import { computeExpiryDate, isVersionExpired } from '@/lib/client-area/time';
import { isClientAreaEmailConfigured } from '@/lib/client-area/email';

interface LocalV3Db {
  companiesMeta: Record<string, Partial<ClientAreaCompany>>;
  accounts: ClientAccount[];
  folders: ClientFolder[];
  queueUploads: ClientQueueUpload[];
  publications: ClientPublication[];
  versions: ClientPublicationVersion[];
  seen: ClientPublicationSeen[];
  movements: ClientFileMovement[];
  emailLogs: ClientEmailLog[];
  pendingLocalUploads: Record<
    string,
    {
      uploadId: string;
      companyId: string;
      targetScope: 'queue' | 'client_material' | 'pm_direct';
      folderId?: string | null;
      fileName: string;
      relativePath?: string | null;
      mimeType: string;
      sizeBytes: number;
      localRelFolder: string;
      actorId: string;
      actorName: string;
      actorRole: string;
      createdAt: string;
    }
  >;
}

const LOCAL_DB_PATH = path.resolve(process.cwd(), '.local-drive-sim', 'client-area-v3-db.json');

let supabaseV3TablesAvailable: boolean | null = null;

function readLocalDb(): LocalV3Db {
  try {
    if (!fs.existsSync(LOCAL_DB_PATH)) {
      const empty: LocalV3Db = {
        companiesMeta: {},
        accounts: [],
        folders: [],
        queueUploads: [],
        publications: [],
        versions: [],
        seen: [],
        movements: [],
        emailLogs: [],
        pendingLocalUploads: {},
      };
      fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
      fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(empty, null, 2), 'utf-8');
      return empty;
    }
    const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LocalV3Db>;
    return {
      companiesMeta: parsed.companiesMeta || {},
      accounts: parsed.accounts || [],
      folders: parsed.folders || [],
      queueUploads: parsed.queueUploads || [],
      publications: parsed.publications || [],
      versions: parsed.versions || [],
      seen: parsed.seen || [],
      movements: parsed.movements || [],
      emailLogs: parsed.emailLogs || [],
      pendingLocalUploads: parsed.pendingLocalUploads || {},
    };
  } catch {
    return {
      companiesMeta: {},
      accounts: [],
      folders: [],
      queueUploads: [],
      publications: [],
      versions: [],
      seen: [],
      movements: [],
      emailLogs: [],
      pendingLocalUploads: {},
    };
  }
}

function writeLocalDb(db: LocalV3Db): void {
  try {
    fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('[ClientAreaV3] Error escribiendo almacén local:', err);
  }
}

export async function isSupabaseV3Ready(): Promise<boolean> {
  const supabase = createDataSupabaseClient();
  if (!supabase) return false;
  if (supabaseV3TablesAvailable === true) return true;

  try {
    const { error } = await supabase.from('client_accounts').select('id').limit(1);
    if (!error) {
      supabaseV3TablesAvailable = true;
      return true;
    }
    if (error.code === '42P01' || error.code === 'PGRST205' || error.message?.includes('does not exist')) {
      supabaseV3TablesAvailable = false;
      return false;
    }
    return false;
  } catch {
    return false;
  }
}

export async function getClientAreaDiagnostics(): Promise<ClientAreaDiagnostics> {
  const storage = getStorageDiagnostics();
  const supabaseV3Ready = await isSupabaseV3Ready();
  return {
    storageMode: storage.mode,
    sharedDriveConfigured: storage.sharedDriveConfigured,
    serviceAccountConfigured: storage.serviceAccountConfigured,
    supabaseV3Ready,
    emailConfigured: isClientAreaEmailConfigured(),
  };
}

export function sanitizePublicAccount(account: ClientAccount | null): PublicClientAccount | null {
  if (!account) return null;
  const { password_hash: _p, invite_token_hash: _i, reset_token_hash: _r, ...rest } = account;
  return rest;
}

function generateDeterministicCode(index: number): string {
  return `BU-${String(index + 1).padStart(3, '0')}`;
}

// -----------------------------------------------------------------------------
// PENDIENTES DE SUBIDA LOCAL (SOLO PARA CHUNKS EN MODO SIMULADOR)
// -----------------------------------------------------------------------------
export function savePendingLocalUpload(entry: LocalV3Db['pendingLocalUploads'][string]) {
  const db = readLocalDb();
  db.pendingLocalUploads[entry.uploadId] = entry;
  writeLocalDb(db);
}

export function getPendingLocalUpload(uploadId: string) {
  const db = readLocalDb();
  return db.pendingLocalUploads[uploadId] || null;
}

export function deletePendingLocalUpload(uploadId: string) {
  const db = readLocalDb();
  delete db.pendingLocalUploads[uploadId];
  writeLocalDb(db);
}

// -----------------------------------------------------------------------------
// EMPRESAS (CARTERA + FICHA CLIENTE V3)
// -----------------------------------------------------------------------------
export async function listClientAreaCompanies(): Promise<ClientAreaCompany[]> {
  const supabase = createDataSupabaseClient();
  const db = readLocalDb();

  if (supabase) {
    const { data, error } = await supabase
      .from('companies')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((row: Record<string, unknown>, idx: number) => {
        const id = String(row.id);
        const localOverride = db.companiesMeta[id] || {};
        const rawCode = typeof row.client_code === 'string' && row.client_code.trim()
          ? row.client_code.trim()
          : (localOverride.client_code || generateDeterministicCode(idx));

        return {
          id,
          name: String(row.name || 'Empresa'),
          client_code: rawCode,
          logo_url: (row.logo_url as string | null) ?? null,
          cif: (row.cif as string | null) ?? localOverride.cif ?? null,
          legal_name: (row.legal_name as string | null) ?? localOverride.legal_name ?? null,
          fiscal_address: (row.fiscal_address as string | null) ?? localOverride.fiscal_address ?? null,
          postal_code: (row.postal_code as string | null) ?? localOverride.postal_code ?? null,
          city: (row.city as string | null) ?? localOverride.city ?? null,
          province: (row.province as string | null) ?? localOverride.province ?? null,
          country: (row.country as string | null) ?? localOverride.country ?? 'España',
          contact_name: (row.contact_name as string | null) ?? localOverride.contact_name ?? null,
          contact_email: (row.contact_email as string | null) ?? localOverride.contact_email ?? null,
          billing_email: (row.billing_email as string | null) ?? localOverride.billing_email ?? null,
          notifications_email:
            (row.notifications_email as string | null) ??
            localOverride.notifications_email ??
            (row.contact_email as string | null) ??
            null,
          assigned_pm_id: (row.assigned_pm_id as string | null) ?? localOverride.assigned_pm_id ?? null,
          account_manager: (row.account_manager as string | null) ?? localOverride.account_manager ?? null,
          internal_inbox_email: (row.internal_inbox_email as string | null) ?? localOverride.internal_inbox_email ?? null,
          other_contacts: Array.isArray(row.other_contacts)
            ? (row.other_contacts as ClientAreaCompany['other_contacts'])
            : (localOverride.other_contacts || []),
          internal_notes: (row.internal_notes as string | null) ?? localOverride.internal_notes ?? null,
          drive_root_folder_id: (row.drive_root_folder_id as string | null) ?? localOverride.drive_root_folder_id ?? null,
          drive_queue_folder_id: (row.drive_queue_folder_id as string | null) ?? localOverride.drive_queue_folder_id ?? null,
          is_active: row.is_active !== false,
        };
      });
    }
  }

  // Fallback demo cuando no existe conexión Supabase
  const demoId = 'demo-company-brainup-001';
  const override = db.companiesMeta[demoId] || {};
  return [
    {
      id: demoId,
      name: override.name || 'Cliente Demo Brain Up',
      client_code: override.client_code || 'BU-001',
      logo_url: null,
      cif: override.cif || 'B-66123456',
      legal_name: override.legal_name || 'Cliente Demo Brain Up S.L.',
      fiscal_address: override.fiscal_address || 'Carrer de Balmes 120',
      postal_code: override.postal_code || '08008',
      city: override.city || 'Barcelona',
      province: override.province || 'Barcelona',
      country: override.country || 'España',
      contact_name: override.contact_name || 'Laura Domènech',
      contact_email: override.contact_email || 'cliente@demo.com',
      billing_email: override.billing_email || 'facturacion@demo.com',
      notifications_email: override.notifications_email || 'cliente@demo.com',
      assigned_pm_id: override.assigned_pm_id || null,
      account_manager: override.account_manager || 'Coordinación Brain Up',
      internal_inbox_email: override.internal_inbox_email || 'cuentas@brainupgrup.com',
      other_contacts: override.other_contacts || [],
      internal_notes: override.internal_notes || '',
      drive_root_folder_id: override.drive_root_folder_id || null,
      drive_queue_folder_id: override.drive_queue_folder_id || null,
      is_active: true,
    },
  ];
}

export async function getClientAreaCompany(companyId: string): Promise<ClientAreaCompany | null> {
  const all = await listClientAreaCompanies();
  return all.find((c) => c.id === companyId) || null;
}

export async function updateClientAreaCompany(
  companyId: string,
  patch: Partial<ClientAreaCompany>
): Promise<ClientAreaCompany | null> {
  const db = readLocalDb();
  db.companiesMeta[companyId] = {
    ...(db.companiesMeta[companyId] || {}),
    ...patch,
  };
  writeLocalDb(db);

  const supabase = createDataSupabaseClient();
  const v3Ready = await isSupabaseV3Ready();
  if (supabase && v3Ready) {
    const allowed: Record<string, unknown> = {};
    const keys: Array<keyof ClientAreaCompany> = [
      'client_code',
      'cif',
      'legal_name',
      'fiscal_address',
      'postal_code',
      'city',
      'province',
      'country',
      'contact_name',
      'contact_email',
      'billing_email',
      'notifications_email',
      'assigned_pm_id',
      'account_manager',
      'internal_inbox_email',
      'other_contacts',
      'internal_notes',
      'drive_root_folder_id',
      'drive_queue_folder_id',
    ];
    for (const k of keys) {
      if (k in patch) allowed[k] = patch[k];
    }
    if (Object.keys(allowed).length > 0) {
      await supabase.from('companies').update(allowed).eq('id', companyId);
    }
  } else if (supabase) {
    // Actualizar los campos clásicos de companies aunque aún no se haya corrido la migración V3
    const classic: Record<string, unknown> = {};
    if ('cif' in patch) classic.cif = patch.cif;
    if ('contact_name' in patch) classic.contact_name = patch.contact_name;
    if ('contact_email' in patch) classic.contact_email = patch.contact_email;
    if ('account_manager' in patch) classic.account_manager = patch.account_manager;
    if (Object.keys(classic).length > 0) {
      await supabase.from('companies').update(classic).eq('id', companyId);
    }
  }

  return getClientAreaCompany(companyId);
}

// -----------------------------------------------------------------------------
// CARPETAS POR EMPRESA (ÁRBOL ESTÁNDAR + SUBCARPETAS)
// -----------------------------------------------------------------------------
export async function listCompanyFolders(companyId: string): Promise<ClientFolder[]> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_folders')
      .select('*')
      .eq('company_id', companyId)
      .eq('is_archived', false)
      .order('created_at', { ascending: true });
    return (data as ClientFolder[]) || [];
  }
  const db = readLocalDb();
  return db.folders.filter((f) => f.company_id === companyId && !f.is_archived);
}

export async function createCompanyFolder(params: {
  company: ClientAreaCompany;
  parentId: string | null;
  name: string;
  folderKind: ClientFolderKind;
  createdByRole: 'system' | 'pm' | 'admin' | 'client';
  createdById?: string | null;
}): Promise<ClientFolder> {
  const existingFolders = await listCompanyFolders(params.company.id);
  const existingSame = existingFolders.find(
    (f) => f.parent_id === params.parentId && f.name.toLowerCase() === params.name.trim().toLowerCase()
  );
  if (existingSame) return existingSame;

  const roots = await ensureV3CompanyDriveRoots({
    clientCode: params.company.client_code,
    companyName: params.company.name,
    existingRootId: params.company.drive_root_folder_id,
    existingQueueId: params.company.drive_queue_folder_id,
  });

  if (
    roots.rootFolderId !== params.company.drive_root_folder_id ||
    roots.queueFolderId !== params.company.drive_queue_folder_id
  ) {
    await updateClientAreaCompany(params.company.id, {
      drive_root_folder_id: roots.rootFolderId,
      drive_queue_folder_id: roots.queueFolderId,
    });
  }

  const parentFolder = params.parentId ? existingFolders.find((f) => f.id === params.parentId) || null : null;
  const parentDriveId = parentFolder?.drive_folder_id || roots.rootFolderId;
  const parentLocalRel = parentFolder?.drive_relative_path || roots.companySlug;
  const localRelPath = `${parentLocalRel}/${params.name.trim()}`;

  const driveRes = await ensureV3DriveFolder({
    parentDriveFolderId: parentDriveId,
    folderName: params.name.trim(),
    localRelPath,
  });

  const now = new Date().toISOString();
  const folder: ClientFolder = {
    id: crypto.randomUUID(),
    company_id: params.company.id,
    parent_id: params.parentId,
    name: params.name.trim(),
    folder_kind: params.folderKind,
    drive_folder_id: driveRes.driveFolderId,
    drive_relative_path: driveRes.localRelPath,
    created_by_role: params.createdByRole,
    created_by_id: params.createdById || null,
    is_archived: false,
    created_at: now,
    updated_at: now,
  };

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data, error } = await supabase.from('client_folders').insert(folder).select('*').single();
    if (!error && data) return data as ClientFolder;
  }

  const db = readLocalDb();
  db.folders.push(folder);
  writeLocalDb(db);
  return folder;
}

export async function renameCompanyFolder(folderId: string, newName: string): Promise<ClientFolder | null> {
  const cleanName = newName.trim().slice(0, 120);
  const now = new Date().toISOString();

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_folders')
      .update({ name: cleanName, updated_at: now })
      .eq('id', folderId)
      .select('*')
      .single();
    return (data as ClientFolder) || null;
  }

  const db = readLocalDb();
  const idx = db.folders.findIndex((f) => f.id === folderId);
  if (idx < 0) return null;
  db.folders[idx] = { ...db.folders[idx], name: cleanName, updated_at: now };
  writeLocalDb(db);
  return db.folders[idx];
}

/**
 * Crea la estructura V3 estándar para una empresa si todavía no existe:
 *   - 01_DOCUMENTACION (Presupuestos, Facturas, Contratos)
 *   - 02_PROYECTOS (con carpeta base "General" -> "Entregables Brain Up" + "Material del cliente")
 *   - Material que has enviado (raíz directa para el cliente)
 */
export async function ensureDefaultCompanyFolders(company: ClientAreaCompany): Promise<ClientFolder[]> {
  const existing = await listCompanyFolders(company.id);
  if (existing.length >= 5) return existing;

  const docRoot = await createCompanyFolder({
    company,
    parentId: null,
    name: 'Documentación',
    folderKind: 'documentation',
    createdByRole: 'system',
  });
  await createCompanyFolder({
    company,
    parentId: docRoot.id,
    name: 'Presupuestos',
    folderKind: 'documentation',
    createdByRole: 'system',
  });
  await createCompanyFolder({
    company,
    parentId: docRoot.id,
    name: 'Facturas',
    folderKind: 'documentation',
    createdByRole: 'system',
  });
  await createCompanyFolder({
    company,
    parentId: docRoot.id,
    name: 'Contratos',
    folderKind: 'documentation',
    createdByRole: 'system',
  });

  const projRoot = await createCompanyFolder({
    company,
    parentId: null,
    name: 'Proyectos',
    folderKind: 'project',
    createdByRole: 'system',
  });

  await createCompanyFolder({
    company,
    parentId: projRoot.id,
    name: 'Entregables Brain Up',
    folderKind: 'brainup_deliverables',
    createdByRole: 'system',
  });

  await createCompanyFolder({
    company,
    parentId: null,
    name: 'Material que has enviado',
    folderKind: 'client_material',
    createdByRole: 'system',
  });

  return listCompanyFolders(company.id);
}

/**
 * Crea subcarpetas anidadas (al subir una carpeta completa conservando jerarquía).
 */
export async function ensureNestedSubfolders(params: {
  company: ClientAreaCompany;
  rootFolderId: string;
  relativeDirPath: string | null | undefined;
  folderKind: ClientFolderKind;
  createdByRole: 'pm' | 'admin' | 'client';
  createdById?: string | null;
}): Promise<ClientFolder> {
  const folders = await listCompanyFolders(params.company.id);
  let current = folders.find((f) => f.id === params.rootFolderId);
  if (!current) {
    const ensured = await ensureDefaultCompanyFolders(params.company);
    current = ensured.find((f) => f.id === params.rootFolderId) || ensured[0];
  }

  if (!params.relativeDirPath) return current;
  const segments = params.relativeDirPath
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..');

  for (const seg of segments) {
    current = await createCompanyFolder({
      company: params.company,
      parentId: current.id,
      name: seg,
      folderKind: params.folderKind,
      createdByRole: params.createdByRole,
      createdById: params.createdById,
    });
  }
  return current;
}

export function buildFolderPathLabel(folderId: string, folders: ClientFolder[]): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: string[] = [];
  let curr = byId.get(folderId);
  let guard = 0;
  while (curr && guard < 12) {
    chain.unshift(curr.name);
    curr = curr.parent_id ? byId.get(curr.parent_id) : undefined;
    guard++;
  }
  return chain.join(' / ') || 'Mis archivos';
}

// -----------------------------------------------------------------------------
// CUENTAS DE INTERLOCUTOR DE CLIENTE (1 ACTIVA POR EMPRESA + REVOCACIÓN INMEDIATA)
// -----------------------------------------------------------------------------
export async function getActiveClientAccountForCompany(companyId: string): Promise<ClientAccount | null> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_accounts')
      .select('*')
      .eq('company_id', companyId)
      .in('status', ['invited', 'active', 'suspended'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as ClientAccount) || null;
  }
  const db = readLocalDb();
  return (
    db.accounts.find(
      (a) => a.company_id === companyId && ['invited', 'active', 'suspended'].includes(a.status)
    ) || null
  );
}

export async function getClientAccountById(id: string): Promise<ClientAccount | null> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase.from('client_accounts').select('*').eq('id', id).maybeSingle();
    return (data as ClientAccount) || null;
  }
  const db = readLocalDb();
  return db.accounts.find((a) => a.id === id) || null;
}

export async function getClientAccountByEmail(email: string): Promise<ClientAccount | null> {
  const clean = email.trim().toLowerCase();
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_accounts')
      .select('*')
      .ilike('email', clean)
      .in('status', ['invited', 'active', 'suspended'])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as ClientAccount) || null;
  }
  const db = readLocalDb();
  return (
    db.accounts.find(
      (a) => a.email.toLowerCase() === clean && ['invited', 'active', 'suspended'].includes(a.status)
    ) || null
  );
}

export async function getClientAccountByInviteHash(hash: string): Promise<ClientAccount | null> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_accounts')
      .select('*')
      .eq('invite_token_hash', hash)
      .in('status', ['invited', 'active'])
      .maybeSingle();
    return (data as ClientAccount) || null;
  }
  const db = readLocalDb();
  return db.accounts.find((a) => a.invite_token_hash === hash && ['invited', 'active'].includes(a.status)) || null;
}

export async function getClientAccountByResetHash(hash: string): Promise<ClientAccount | null> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_accounts')
      .select('*')
      .eq('reset_token_hash', hash)
      .in('status', ['invited', 'active'])
      .maybeSingle();
    return (data as ClientAccount) || null;
  }
  const db = readLocalDb();
  return db.accounts.find((a) => a.reset_token_hash === hash && ['invited', 'active'].includes(a.status)) || null;
}

/**
 * Crea o reemplaza el interlocutor de una empresa.
 * Si cambia el email, revoca inmediatamente la cuenta anterior (incrementando session_version y status='revoked').
 */
export async function upsertClientAccountForCompany(params: {
  companyId: string;
  email: string;
  fullName: string;
  jobTitle?: string | null;
  phone?: string | null;
  inviteTokenHash?: string | null;
  inviteExpiresAt?: string | null;
  createdBy?: string | null;
  forceRevokePrevious?: boolean;
}): Promise<{ account: ClientAccount; replacedPrevious: boolean; previousEmail?: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const existing = await getActiveClientAccountForCompany(params.companyId);

  const emailChanged = existing && existing.email.toLowerCase() !== cleanEmail;
  let replacedPrevious = false;
  let previousEmail: string | undefined;

  if (existing && (emailChanged || params.forceRevokePrevious)) {
    replacedPrevious = true;
    previousEmail = existing.email;
    await updateClientAccount(existing.id, {
      status: 'revoked',
      session_version: existing.session_version + 1,
      invite_token_hash: null,
      reset_token_hash: null,
    });
  } else if (existing) {
    const updated = await updateClientAccount(existing.id, {
      full_name: params.fullName.trim(),
      job_title: params.jobTitle ?? existing.job_title,
      phone: params.phone ?? existing.phone,
      ...(params.inviteTokenHash
        ? {
            invite_token_hash: params.inviteTokenHash,
            invite_expires_at: params.inviteExpiresAt || null,
            status: existing.password_hash ? existing.status : 'invited',
          }
        : {}),
    });
    return { account: updated!, replacedPrevious: false };
  }

  const newAccount: ClientAccount = {
    id: crypto.randomUUID(),
    company_id: params.companyId,
    email: cleanEmail,
    full_name: params.fullName.trim(),
    job_title: params.jobTitle || null,
    phone: params.phone || null,
    password_hash: null,
    status: 'invited',
    invite_token_hash: params.inviteTokenHash || null,
    invite_expires_at: params.inviteExpiresAt || null,
    reset_token_hash: null,
    reset_expires_at: null,
    session_version: 1,
    last_login_at: null,
    created_by: params.createdBy || null,
    created_at: now,
    updated_at: now,
  };

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data, error } = await supabase.from('client_accounts').insert(newAccount).select('*').single();
    if (!error && data) {
      return { account: data as ClientAccount, replacedPrevious, previousEmail };
    }
  }

  const db = readLocalDb();
  db.accounts.push(newAccount);
  writeLocalDb(db);
  return { account: newAccount, replacedPrevious, previousEmail };
}

export async function updateClientAccount(
  id: string,
  patch: Partial<ClientAccount>
): Promise<ClientAccount | null> {
  const now = new Date().toISOString();
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_accounts')
      .update({ ...patch, updated_at: now })
      .eq('id', id)
      .select('*')
      .single();
    return (data as ClientAccount) || null;
  }

  const db = readLocalDb();
  const idx = db.accounts.findIndex((a) => a.id === id);
  if (idx < 0) return null;
  db.accounts[idx] = { ...db.accounts[idx], ...patch, updated_at: now };
  writeLocalDb(db);
  return db.accounts[idx];
}

// -----------------------------------------------------------------------------
// COLA PRIVADA (SOLO CARGA PARA EMPLEADOS, GESTIONADA EXCLUSIVAMENTE POR LA PM)
// -----------------------------------------------------------------------------
export async function createQueueUpload(
  input: Omit<ClientQueueUpload, 'id' | 'created_at' | 'updated_at'>
): Promise<ClientQueueUpload> {
  const now = new Date().toISOString();
  const row: ClientQueueUpload = {
    ...input,
    id: crypto.randomUUID(),
    created_at: now,
    updated_at: now,
  };

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data, error } = await supabase.from('client_queue_uploads').insert(row).select('*').single();
    if (!error && data) return data as ClientQueueUpload;
  }

  const db = readLocalDb();
  db.queueUploads.unshift(row);
  writeLocalDb(db);
  return row;
}

export async function listQueueUploads(filter?: {
  companyId?: string;
  onlyPending?: boolean;
}): Promise<ClientQueueUpload[]> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    let q = supabase.from('client_queue_uploads').select('*').order('created_at', { ascending: false });
    if (filter?.companyId) q = q.eq('company_id', filter.companyId);
    if (filter?.onlyPending) q = q.eq('upload_status', 'received');
    const { data } = await q;
    return (data as ClientQueueUpload[]) || [];
  }

  const db = readLocalDb();
  return db.queueUploads
    .filter((u) => {
      if (filter?.companyId && u.company_id !== filter.companyId) return false;
      if (filter?.onlyPending && u.upload_status !== 'received') return false;
      return true;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export async function getQueueUploadById(id: string): Promise<ClientQueueUpload | null> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase.from('client_queue_uploads').select('*').eq('id', id).maybeSingle();
    return (data as ClientQueueUpload) || null;
  }
  const db = readLocalDb();
  return db.queueUploads.find((u) => u.id === id) || null;
}

export async function updateQueueUpload(
  id: string,
  patch: Partial<ClientQueueUpload>
): Promise<ClientQueueUpload | null> {
  const now = new Date().toISOString();
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_queue_uploads')
      .update({ ...patch, updated_at: now })
      .eq('id', id)
      .select('*')
      .single();
    return (data as ClientQueueUpload) || null;
  }

  const db = readLocalDb();
  const idx = db.queueUploads.findIndex((u) => u.id === id);
  if (idx < 0) return null;
  db.queueUploads[idx] = { ...db.queueUploads[idx], ...patch, updated_at: now };
  writeLocalDb(db);
  return db.queueUploads[idx];
}

// -----------------------------------------------------------------------------
// PUBLICACIONES Y VERSIONES (CON CADUCIDAD AL SEGUNDO + IDEMPOTENCIA)
// -----------------------------------------------------------------------------
export async function createPublicationAndVersion(params: {
  companyId: string;
  folderId: string;
  sourceOrigin: 'brainup' | 'client';
  queueUploadId?: string | null;
  fileName: string;
  relativePath?: string | null;
  mimeType: string;
  sizeBytes: number;
  storageProvider: ClientStorageProvider;
  driveFileId: string;
  driveFolderPath?: string | null;
  description: string;
  expiryPreset: ExpiryPreset;
  publishedBy?: string | null;
  publishedByName: string;
  batchId?: string | null;
  idempotencyKey?: string | null;
}): Promise<{ publication: ClientPublication; version: ClientPublicationVersion; deduplicated: boolean }> {
  const now = new Date().toISOString();
  const expiresAt = computeExpiryDate(params.expiryPreset);

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;

    // Idempotencia: evitar publicaciones duplicadas en doble clic o reintento de red
    if (params.idempotencyKey) {
      const { data: existingVer } = await supabase
        .from('client_publication_versions')
        .select('*')
        .eq('idempotency_key', params.idempotencyKey)
        .maybeSingle();
      if (existingVer) {
        const { data: existingPub } = await supabase
          .from('client_publications')
          .select('*')
          .eq('id', (existingVer as ClientPublicationVersion).publication_id)
          .single();
        return {
          publication: existingPub as ClientPublication,
          version: existingVer as ClientPublicationVersion,
          deduplicated: true,
        };
      }
    }

    // Buscar si ya existe publicación con el mismo nombre en la misma carpeta para versionar (v2, v3...)
    const { data: samePub } = await supabase
      .from('client_publications')
      .select('*')
      .eq('company_id', params.companyId)
      .eq('folder_id', params.folderId)
      .eq('file_name', params.fileName)
      .maybeSingle();

    let pub: ClientPublication;
    if (samePub) {
      const nextVer = (samePub as ClientPublication).current_version_number + 1;
      const { data: updPub } = await supabase
        .from('client_publications')
        .update({ current_version_number: nextVer, updated_at: now })
        .eq('id', (samePub as ClientPublication).id)
        .select('*')
        .single();
      pub = updPub as ClientPublication;
    } else {
      const newPub: ClientPublication = {
        id: crypto.randomUUID(),
        company_id: params.companyId,
        folder_id: params.folderId,
        title: params.fileName,
        file_name: params.fileName,
        source_origin: params.sourceOrigin,
        current_version_number: 1,
        created_by: params.publishedBy || null,
        created_at: now,
        updated_at: now,
      };
      const { data: insPub } = await supabase.from('client_publications').insert(newPub).select('*').single();
      pub = insPub as ClientPublication;
    }

    const newVer: ClientPublicationVersion = {
      id: crypto.randomUUID(),
      publication_id: pub.id,
      company_id: params.companyId,
      folder_id: params.folderId,
      queue_upload_id: params.queueUploadId || null,
      version_number: pub.current_version_number,
      file_name: params.fileName,
      relative_path: params.relativePath || null,
      mime_type: params.mimeType,
      size_bytes: params.sizeBytes,
      storage_provider: params.storageProvider,
      drive_file_id: params.driveFileId,
      drive_folder_path: params.driveFolderPath || null,
      description: params.description.trim().slice(0, 300),
      expiry_preset: params.expiryPreset,
      expires_at: expiresAt,
      status: 'published',
      published_by: params.publishedBy || null,
      published_by_name: params.publishedByName,
      published_at: now,
      download_started_at: null,
      download_confirmed_at: null,
      download_confirmed_by: null,
      download_count: 0,
      last_reminder_sent_at: null,
      batch_id: params.batchId || null,
      idempotency_key: params.idempotencyKey || null,
      created_at: now,
      updated_at: now,
    };

    const { data: insVer } = await supabase
      .from('client_publication_versions')
      .insert(newVer)
      .select('*')
      .single();

    return {
      publication: pub,
      version: { ...(insVer as ClientPublicationVersion), source_origin: pub.source_origin },
      deduplicated: false,
    };
  }

  // Fallback local
  const db = readLocalDb();
  if (params.idempotencyKey) {
    const existingVer = db.versions.find((v) => v.idempotency_key === params.idempotencyKey);
    if (existingVer) {
      const existingPub = db.publications.find((p) => p.id === existingVer.publication_id)!;
      return { publication: existingPub, version: existingVer, deduplicated: true };
    }
  }

  let pub = db.publications.find(
    (p) => p.company_id === params.companyId && p.folder_id === params.folderId && p.file_name === params.fileName
  );
  if (pub) {
    pub.current_version_number += 1;
    pub.updated_at = now;
  } else {
    pub = {
      id: crypto.randomUUID(),
      company_id: params.companyId,
      folder_id: params.folderId,
      title: params.fileName,
      file_name: params.fileName,
      source_origin: params.sourceOrigin,
      current_version_number: 1,
      created_by: params.publishedBy || null,
      created_at: now,
      updated_at: now,
    };
    db.publications.unshift(pub);
  }

  const version: ClientPublicationVersion = {
    id: crypto.randomUUID(),
    publication_id: pub.id,
    company_id: params.companyId,
    folder_id: params.folderId,
    queue_upload_id: params.queueUploadId || null,
    version_number: pub.current_version_number,
    file_name: params.fileName,
    relative_path: params.relativePath || null,
    mime_type: params.mimeType,
    size_bytes: params.sizeBytes,
    storage_provider: params.storageProvider,
    drive_file_id: params.driveFileId,
    drive_folder_path: params.driveFolderPath || null,
    description: params.description.trim().slice(0, 300),
    expiry_preset: params.expiryPreset,
    expires_at: expiresAt,
    status: 'published',
    published_by: params.publishedBy || null,
    published_by_name: params.publishedByName,
    published_at: now,
    download_started_at: null,
    download_confirmed_at: null,
    download_confirmed_by: null,
    download_count: 0,
    last_reminder_sent_at: null,
    batch_id: params.batchId || null,
    idempotency_key: params.idempotencyKey || null,
    created_at: now,
    updated_at: now,
    source_origin: pub.source_origin,
  };
  db.versions.unshift(version);
  writeLocalDb(db);
  return { publication: pub, version, deduplicated: false };
}

/**
 * Marca automáticamente como 'expired' todas las versiones cuya hora exacta ya venció
 * y registra el movimiento inmutable correspondiente.
 */
export async function syncExpiredPublications(companyId?: string): Promise<ClientPublicationVersion[]> {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const newlyExpired: ClientPublicationVersion[] = [];

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    let q = supabase
      .from('client_publication_versions')
      .select('*')
      .eq('status', 'published')
      .not('expires_at', 'is', null)
      .lte('expires_at', nowIso);
    if (companyId) q = q.eq('company_id', companyId);

    const { data } = await q;
    const expiredList = (data as ClientPublicationVersion[]) || [];
    for (const ver of expiredList) {
      await supabase
        .from('client_publication_versions')
        .update({ status: 'expired', updated_at: nowIso })
        .eq('id', ver.id);
      await appendMovement({
        companyId: ver.company_id,
        eventType: 'expired',
        actorName: 'Sistema de caducidades',
        actorRole: 'system',
        party: 'system',
        fileName: ver.file_name,
        folderPath: ver.drive_folder_path || null,
        publicationVersionId: ver.id,
        details: { summary: 'Archivo caducado automáticamente a la hora exacta.' },
      });
      newlyExpired.push({ ...ver, status: 'expired' });
    }
    return newlyExpired;
  }

  const db = readLocalDb();
  let dirty = false;
  for (const ver of db.versions) {
    if (companyId && ver.company_id !== companyId) continue;
    if (ver.status === 'published' && isVersionExpired(ver.status, ver.expires_at, nowMs)) {
      ver.status = 'expired';
      ver.updated_at = nowIso;
      dirty = true;
      newlyExpired.push(ver);
      db.movements.unshift({
        id: crypto.randomUUID(),
        company_id: ver.company_id,
        event_type: 'expired',
        actor_id: null,
        actor_name: 'Sistema de caducidades',
        actor_role: 'system',
        party: 'system',
        file_name: ver.file_name,
        folder_path: ver.drive_folder_path || null,
        publication_version_id: ver.id,
        queue_upload_id: ver.queue_upload_id || null,
        batch_id: ver.batch_id || null,
        details: { summary: 'Archivo caducado automáticamente a la hora exacta.' },
        created_at: nowIso,
      });
    }
  }
  if (dirty) writeLocalDb(db);
  return newlyExpired;
}

export async function listPublicationVersions(filter?: {
  companyId?: string;
  onlyActiveForClient?: boolean;
}): Promise<ClientPublicationVersion[]> {
  await syncExpiredPublications(filter?.companyId);

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    let q = supabase
      .from('client_publication_versions')
      .select('*, client_publications(source_origin)')
      .order('published_at', { ascending: false });
    if (filter?.companyId) q = q.eq('company_id', filter.companyId);
    if (filter?.onlyActiveForClient) q = q.eq('status', 'published');
    const { data } = await q;
    return ((data as Array<Record<string, unknown>>) || []).map((row) => {
      const pubObj = row.client_publications as { source_origin?: 'brainup' | 'client' } | null;
      const { client_publications: _omit, ...clean } = row;
      return {
        ...(clean as unknown as ClientPublicationVersion),
        source_origin: pubObj?.source_origin || 'brainup',
      };
    });
  }

  const db = readLocalDb();
  const pubMap = new Map(db.publications.map((p) => [p.id, p]));
  return db.versions
    .filter((v) => {
      if (filter?.companyId && v.company_id !== filter.companyId) return false;
      if (filter?.onlyActiveForClient && v.status !== 'published') return false;
      return true;
    })
    .map((v) => ({
      ...v,
      source_origin: pubMap.get(v.publication_id)?.source_origin || v.source_origin || 'brainup',
    }))
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
}

export async function getPublicationVersionById(id: string): Promise<ClientPublicationVersion | null> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_publication_versions')
      .select('*, client_publications(source_origin)')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    const row = data as Record<string, unknown>;
    const pubObj = row.client_publications as { source_origin?: 'brainup' | 'client' } | null;
    const { client_publications: _omit, ...clean } = row;
    return {
      ...(clean as unknown as ClientPublicationVersion),
      source_origin: pubObj?.source_origin || 'brainup',
    };
  }

  const db = readLocalDb();
  const found = db.versions.find((v) => v.id === id);
  if (!found) return null;
  const pub = db.publications.find((p) => p.id === found.publication_id);
  return { ...found, source_origin: pub?.source_origin || found.source_origin || 'brainup' };
}

export async function updatePublicationVersion(
  id: string,
  patch: Partial<ClientPublicationVersion>
): Promise<ClientPublicationVersion | null> {
  const now = new Date().toISOString();
  const cleanPatch = { ...patch };
  delete cleanPatch.source_origin;
  delete cleanPatch.folder_name;
  delete cleanPatch.folder_path;
  delete cleanPatch.is_new_for_account;
  delete cleanPatch.is_pending_download;

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_publication_versions')
      .update({ ...cleanPatch, updated_at: now })
      .eq('id', id)
      .select('*')
      .single();
    return (data as ClientPublicationVersion) || null;
  }

  const db = readLocalDb();
  const idx = db.versions.findIndex((v) => v.id === id);
  if (idx < 0) return null;
  db.versions[idx] = { ...db.versions[idx], ...cleanPatch, updated_at: now };
  writeLocalDb(db);
  return db.versions[idx];
}

// -----------------------------------------------------------------------------
// ESTADO "NUEVO" POR CUENTA DE USUARIO (SEPARADO DE "PENDIENTE DE DESCARGA")
// -----------------------------------------------------------------------------
export async function listSeenVersionIds(clientAccountId: string): Promise<Set<string>> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_publication_seen')
      .select('publication_version_id')
      .eq('client_account_id', clientAccountId);
    return new Set(((data as Array<{ publication_version_id: string }>) || []).map((r) => r.publication_version_id));
  }
  const db = readLocalDb();
  return new Set(
    db.seen.filter((s) => s.client_account_id === clientAccountId).map((s) => s.publication_version_id)
  );
}

export async function markVersionSeen(clientAccountId: string, publicationVersionId: string): Promise<void> {
  const now = new Date().toISOString();
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    await supabase
      .from('client_publication_seen')
      .upsert(
        {
          client_account_id: clientAccountId,
          publication_version_id: publicationVersionId,
          seen_at: now,
        },
        { onConflict: 'client_account_id,publication_version_id' }
      );
    return;
  }

  const db = readLocalDb();
  const exists = db.seen.some(
    (s) => s.client_account_id === clientAccountId && s.publication_version_id === publicationVersionId
  );
  if (!exists) {
    db.seen.push({
      client_account_id: clientAccountId,
      publication_version_id: publicationVersionId,
      seen_at: now,
    });
    writeLocalDb(db);
  }
}

// -----------------------------------------------------------------------------
// MOVIMIENTOS INMUTABLES (APPEND-ONLY) Y LOGS DE CORREO
// -----------------------------------------------------------------------------
export async function appendMovement(params: {
  companyId: string;
  eventType: ClientMovementEventType;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  party: 'brainup' | 'client' | 'system';
  fileName?: string | null;
  folderPath?: string | null;
  publicationVersionId?: string | null;
  queueUploadId?: string | null;
  batchId?: string | null;
  details?: Record<string, unknown>;
}): Promise<ClientFileMovement> {
  const now = new Date().toISOString();
  const row: ClientFileMovement = {
    id: crypto.randomUUID(),
    company_id: params.companyId,
    event_type: params.eventType,
    actor_id: params.actorId || null,
    actor_name: params.actorName,
    actor_role: params.actorRole,
    party: params.party,
    file_name: params.fileName || null,
    folder_path: params.folderPath || null,
    publication_version_id: params.publicationVersionId || null,
    queue_upload_id: params.queueUploadId || null,
    batch_id: params.batchId || null,
    details: params.details || {},
    created_at: now,
  };

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data, error } = await supabase.from('client_file_movements').insert(row).select('*').single();
    if (!error && data) return data as ClientFileMovement;
  }

  const db = readLocalDb();
  db.movements.unshift(row);
  if (db.movements.length > 4000) db.movements = db.movements.slice(0, 4000);
  writeLocalDb(db);
  return row;
}

export async function listMovements(companyId: string, limit = 500): Promise<ClientFileMovement[]> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_file_movements')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(limit);
    return (data as ClientFileMovement[]) || [];
  }
  const db = readLocalDb();
  return db.movements
    .filter((m) => m.company_id === companyId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, limit);
}

export async function appendEmailLog(
  input: Omit<ClientEmailLog, 'id' | 'created_at'>
): Promise<ClientEmailLog> {
  const now = new Date().toISOString();
  const row: ClientEmailLog = {
    ...input,
    id: crypto.randomUUID(),
    created_at: now,
  };

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data, error } = await supabase.from('client_email_logs').insert(row).select('*').single();
    if (!error && data) return data as ClientEmailLog;
  }

  const db = readLocalDb();
  db.emailLogs.unshift(row);
  if (db.emailLogs.length > 2000) db.emailLogs = db.emailLogs.slice(0, 2000);
  writeLocalDb(db);
  return row;
}

export async function listEmailLogs(companyId: string, limit = 100): Promise<ClientEmailLog[]> {
  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data } = await supabase
      .from('client_email_logs')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: false })
      .limit(limit);
    return (data as ClientEmailLog[]) || [];
  }
  const db = readLocalDb();
  return db.emailLogs
    .filter((e) => e.company_id === companyId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, limit);
}

/**
 * Cuenta cuántos recordatorios exitosos de descarga se han enviado por cada versionId.
 * Se utiliza para aplicar cadencia semanal tras los primeros avisos y respetar el tope máximo.
 */
export async function listDownloadReminderCountsByVersion(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();

  if (await isSupabaseV3Ready()) {
    const supabase = createDataSupabaseClient()!;
    const { data, error } = await supabase
      .from('client_email_logs')
      .select('related_version_ids')
      .eq('event_type', 'download_reminder_24h')
      .eq('status', 'sent');

    if (!error && Array.isArray(data)) {
      for (const row of data as Array<{ related_version_ids?: unknown }>) {
        if (!Array.isArray(row.related_version_ids)) continue;
        for (const vid of row.related_version_ids) {
          const key = String(vid || '').trim();
          if (key) counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
      return counts;
    }
  }

  const db = readLocalDb();
  for (const log of db.emailLogs) {
    if (log.event_type !== 'download_reminder_24h' || log.status !== 'sent') continue;
    for (const vid of log.related_version_ids || []) {
      const key = String(vid || '').trim();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return counts;
}

export function getActiveV3StorageProvider(): ClientStorageProvider {
  return getActiveStorageMode();
}
