/**
 * Adaptador Desacoplado de Almacenamiento para Google Workspace Shared Drive.
 *
 * Modos soportados:
 *  1. 'simulator' (por defecto mientras no existan credenciales de Google Cloud):
 *     Simula fielmente una Unidad Compartida de Google Drive en disco privado del servidor
 *     (`/.local-drive-sim/`) respetando la jerarquía exacta por empresa y aislamiento estricto
 *     entre `01_AREA_INTERNA` y `02_PORTAL_CLIENTE`.
 *  2. 'google_drive' (Fase de producción al añadir GOOGLE_SERVICE_ACCOUNT_JSON + GOOGLE_DRIVE_SHARED_DRIVE_ID):
 *     Conecta directamente con Google Drive API v3 sobre Unidad Compartida (Shared Drive).
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable } from 'stream';
import {
  DriveFolderZone,
  SimulatedDriveEntry,
  StorageProviderMode,
} from '@/types/files-portal';
import { buildCompanyDriveSlug, sanitizeStorageName } from '@/lib/files-portal/security';

const SIMULATOR_ROOT = path.resolve(process.cwd(), '.local-drive-sim');

const ZONE_TO_SUBPATH: Record<DriveFolderZone, string> = {
  internal_pending: path.join('01_AREA_INTERNA', '01_Pendientes'),
  internal_changes: path.join('01_AREA_INTERNA', '02_Cambios'),
  internal_validated: path.join('01_AREA_INTERNA', '03_Validados'),
  client_deliverables: path.join('02_PORTAL_CLIENTE', '01_Entregables_Publicados'),
  client_briefings: path.join('02_PORTAL_CLIENTE', '02_Briefings_Cliente'),
};

export interface DriveUploadResult {
  storageProvider: StorageProviderMode;
  driveFileId: string;
  driveFolderPath: string;
}

/**
 * Determina si las credenciales reales de Google Workspace Shared Drive están configuradas.
 */
export function getActiveStorageMode(): StorageProviderMode {
  const hasServiceAccount = !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  const hasSharedDrive = !!process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim();
  const forceSim = process.env.FILES_STORAGE_MODE === 'simulator';

  if (!forceSim && hasServiceAccount && hasSharedDrive) {
    return 'google_drive';
  }
  return 'simulator';
}

export function getStorageDiagnostics() {
  const mode = getActiveStorageMode();
  return {
    mode,
    isSimulated: mode === 'simulator',
    sharedDriveConfigured: !!process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim(),
    serviceAccountConfigured: !!process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim(),
    simulatorRootName: '.local-drive-sim',
  };
}

/**
 * Resuelve de forma segura una ruta relativa dentro de SIMULATOR_ROOT bloqueando path traversal.
 */
function resolveSafeSimPath(relativePath: string): string {
  const normalized = path.normalize(relativePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.resolve(SIMULATOR_ROOT, normalized);
  if (!fullPath.startsWith(SIMULATOR_ROOT + path.sep) && fullPath !== SIMULATOR_ROOT) {
    throw new Error('Acceso denegado: ruta fuera del perímetro seguro de almacenamiento.');
  }
  return fullPath;
}

/**
 * Asegura la existencia física de toda la estructura de carpetas de una empresa en el Simulador.
 */
export function ensureCompanyFolderHierarchy(companyId: string, companyName?: string): string {
  const companySlug = buildCompanyDriveSlug(companyId, companyName);
  Object.values(ZONE_TO_SUBPATH).forEach((sub) => {
    const dir = resolveSafeSimPath(path.join(companySlug, sub));
    fs.mkdirSync(dir, { recursive: true });
  });
  return companySlug;
}

/**
 * Construye la ruta relativa legible (estilo Google Drive) para una zona y empresa concretas.
 */
export function buildFolderRelativePath(
  companyId: string,
  companyName: string | undefined,
  zone: DriveFolderZone
): string {
  const slug = buildCompanyDriveSlug(companyId, companyName);
  return `${slug}/${ZONE_TO_SUBPATH[zone].replace(/\\/g, '/')}`;
}

/**
 * Genera el nombre físico único en almacenamiento preservando extensión y versión.
 */
function buildStoredFileName(driveFileId: string, originalFileName: string, versionNumber?: number): string {
  const safeName = sanitizeStorageName(originalFileName, 'archivo');
  const vPrefix = versionNumber ? `v${versionNumber}_` : '';
  return `${driveFileId}__${vPrefix}${safeName}`;
}

/**
 * Busca la ruta física de un archivo dentro de una carpeta del simulador por su driveFileId.
 */
function findSimFileInFolder(folderRelPath: string, driveFileId: string): string | null {
  const folderAbs = resolveSafeSimPath(folderRelPath);
  if (!fs.existsSync(folderAbs)) return null;
  const entries = fs.readdirSync(folderAbs);
  const match = entries.find((e) => e.startsWith(`${driveFileId}__`));
  return match ? path.join(folderAbs, match) : null;
}

/**
 * Sube un archivo a la carpeta correspondiente de Google Drive (o Simulador Local).
 */
export async function uploadFileToDrive(params: {
  companyId: string;
  companyName?: string;
  zone: DriveFolderZone;
  fileName: string;
  buffer: Buffer;
  mimeType: string;
  versionNumber?: number;
}): Promise<DriveUploadResult> {
  const mode = getActiveStorageMode();

  if (mode === 'google_drive') {
    throw new Error(
      'Modo Google Workspace Shared Drive detectado pero pendiente de activar credenciales en Fase de Producción.'
    );
  }

  ensureCompanyFolderHierarchy(params.companyId, params.companyName);
  const relFolder = buildFolderRelativePath(params.companyId, params.companyName, params.zone);
  const driveFileId = `simdrv_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const storedName = buildStoredFileName(driveFileId, params.fileName, params.versionNumber);

  const absTarget = resolveSafeSimPath(path.join(relFolder, storedName));
  fs.mkdirSync(path.dirname(absTarget), { recursive: true });
  fs.writeFileSync(absTarget, params.buffer);

  return {
    storageProvider: 'simulator',
    driveFileId,
    driveFolderPath: relFolder,
  };
}

/**
 * Mueve un archivo existente en Drive de una carpeta de estado a otra
 * (ej. de 01_Pendientes a 02_Cambios o 03_Validados).
 */
export async function moveFileToDriveZone(params: {
  driveFileId: string;
  currentFolderPath: string;
  companyId: string;
  companyName?: string;
  targetZone: DriveFolderZone;
}): Promise<{ driveFolderPath: string }> {
  const mode = getActiveStorageMode();
  if (mode === 'google_drive') {
    throw new Error('Operación moveFile en Google Drive real pendiente de credenciales.');
  }

  ensureCompanyFolderHierarchy(params.companyId, params.companyName);
  const targetRelFolder = buildFolderRelativePath(params.companyId, params.companyName, params.targetZone);

  if (params.currentFolderPath === targetRelFolder) {
    return { driveFolderPath: targetRelFolder };
  }

  const currentAbsFile = findSimFileInFolder(params.currentFolderPath, params.driveFileId);
  if (currentAbsFile && fs.existsSync(/*turbopackIgnore: true*/ currentAbsFile)) {
    const fileNameOnDisk = path.basename(currentAbsFile);
    const targetAbsFile = resolveSafeSimPath(path.join(targetRelFolder, fileNameOnDisk));
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(targetAbsFile), { recursive: true });
    fs.renameSync(/*turbopackIgnore: true*/ currentAbsFile, targetAbsFile);
  }

  return { driveFolderPath: targetRelFolder };
}

/**
 * Crea una copia aislada en la zona de Entregables Publicados del Portal Cliente.
 * Garantiza separación física total respecto a futuras versiones internas.
 */
export async function copyFileToClientDeliverablesZone(params: {
  sourceDriveFileId: string;
  sourceFolderPath: string;
  companyId: string;
  companyName?: string;
  fileName: string;
  versionNumber?: number;
}): Promise<DriveUploadResult> {
  const mode = getActiveStorageMode();
  if (mode === 'google_drive') {
    throw new Error('Operación copyFile en Google Drive real pendiente de credenciales.');
  }

  ensureCompanyFolderHierarchy(params.companyId, params.companyName);
  const targetRelFolder = buildFolderRelativePath(
    params.companyId,
    params.companyName,
    'client_deliverables'
  );
  const newDriveFileId = `simpub_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const storedName = buildStoredFileName(newDriveFileId, params.fileName, params.versionNumber);

  const sourceAbsFile = findSimFileInFolder(params.sourceFolderPath, params.sourceDriveFileId);
  const targetAbsFile = resolveSafeSimPath(path.join(targetRelFolder, storedName));
  fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(targetAbsFile), { recursive: true });

  if (sourceAbsFile && fs.existsSync(/*turbopackIgnore: true*/ sourceAbsFile)) {
    fs.copyFileSync(/*turbopackIgnore: true*/ sourceAbsFile, targetAbsFile);
  } else {
    // Fallback de seguridad si se creó como registro demo sin binario previo
    fs.writeFileSync(
      targetAbsFile,
      Buffer.from(`Archivo demo publicado en Portal Cliente: ${params.fileName}`, 'utf-8')
    );
  }

  return {
    storageProvider: 'simulator',
    driveFileId: newDriveFileId,
    driveFolderPath: targetRelFolder,
  };
}

/**
 * Lee los bytes de un archivo almacenado para servirlo vía proxy autenticado.
 */
export async function readFileFromDrive(params: {
  driveFileId: string;
  driveFolderPath: string;
}): Promise<Buffer | null> {
  const mode = getActiveStorageMode();
  if (mode === 'google_drive') {
    throw new Error('Lectura Google Drive real pendiente de credenciales.');
  }

  const absFile = findSimFileInFolder(params.driveFolderPath, params.driveFileId);
  if (!absFile || !fs.existsSync(/*turbopackIgnore: true*/ absFile)) {
    return null;
  }
  return fs.readFileSync(/*turbopackIgnore: true*/ absFile);
}

/**
 * Elimina un archivo físico del almacenamiento.
 */
export async function deleteFileFromDrive(params: {
  driveFileId: string;
  driveFolderPath: string;
}): Promise<void> {
  const mode = getActiveStorageMode();
  if (mode === 'google_drive') {
    return;
  }

  const absFile = findSimFileInFolder(params.driveFolderPath, params.driveFileId);
  if (absFile && fs.existsSync(/*turbopackIgnore: true*/ absFile)) {
    fs.unlinkSync(/*turbopackIgnore: true*/ absFile);
  }
}

/**
 * Crea un archivo binario demo real (SVG/PNG/TXT) dentro del simulador para demostraciones al jefe.
 */
export async function writeSimulatedDemoBinary(params: {
  companyId: string;
  companyName?: string;
  zone: DriveFolderZone;
  driveFileId: string;
  fileName: string;
  content: Buffer;
  versionNumber?: number;
}): Promise<string> {
  ensureCompanyFolderHierarchy(params.companyId, params.companyName);
  const relFolder = buildFolderRelativePath(params.companyId, params.companyName, params.zone);
  const storedName = buildStoredFileName(params.driveFileId, params.fileName, params.versionNumber);
  const absTarget = resolveSafeSimPath(path.join(relFolder, storedName));
  fs.mkdirSync(path.dirname(absTarget), { recursive: true });
  fs.writeFileSync(absTarget, params.content);
  return relFolder;
}

/**
 * Construye el árbol visual de carpetas del Simulador de Google Drive para auditoría y vista de Dirección.
 */
export function getSimulatedDriveTree(filterCompanySlug?: string): SimulatedDriveEntry[] {
  if (!fs.existsSync(SIMULATOR_ROOT)) {
    return [];
  }

  const walk = (absDir: string, relBase: string): SimulatedDriveEntry[] => {
    const items = fs.readdirSync(absDir, { withFileTypes: true });
    const sorted = items.sort((a, b) => {
      if (a.isDirectory() && !b.isDirectory()) return -1;
      if (!a.isDirectory() && b.isDirectory()) return 1;
      return a.name.localeCompare(b.name);
    });

    const result: SimulatedDriveEntry[] = [];
    for (const item of sorted) {
      // No listar metadatos internos de BD del simulador dentro del árbol visual de Drive
      if (item.name === 'portal-db.json') continue;

      const itemAbs = path.join(absDir, item.name);
      const itemRel = relBase ? `${relBase}/${item.name}` : item.name;
      const stats = fs.statSync(itemAbs);

      if (item.isDirectory()) {
        result.push({
          name: item.name,
          kind: 'folder',
          relativePath: itemRel,
          modifiedAt: stats.mtime.toISOString(),
          children: walk(itemAbs, itemRel),
        });
      } else {
        // Limpiar prefijo simdrv_xxxx__ del nombre visible en el árbol
        const cleanDisplayName = item.name.includes('__')
          ? item.name.split('__').slice(1).join('__')
          : item.name;
        result.push({
          name: cleanDisplayName,
          kind: 'file',
          relativePath: itemRel,
          sizeBytes: stats.size,
          modifiedAt: stats.mtime.toISOString(),
        });
      }
    }
    return result;
  };

  const rootItems = walk(SIMULATOR_ROOT, '');
  if (filterCompanySlug) {
    return rootItems.filter((node) => node.kind === 'folder' && node.name === filterCompanySlug);
  }
  return rootItems;
}

// =============================================================================
// MOTOR ÁREA DE CLIENTES V3 • GOOGLE DRIVE API v3 (UNIDAD COMPARTIDA 5 TB)
// =============================================================================

interface GoogleServiceAccountCreds {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedGoogleToken: { token: string; expiresAtMs: number } | null = null;

function parseGoogleServiceAccount(): GoogleServiceAccountCreds | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const jsonStr = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf-8');
    const parsed = JSON.parse(jsonStr) as GoogleServiceAccountCreds;
    if (!parsed.client_email || !parsed.private_key) return null;
    return {
      client_email: parsed.client_email,
      private_key: parsed.private_key.replace(/\\n/g, '\n'),
      token_uri: parsed.token_uri || 'https://oauth2.googleapis.com/token',
    };
  } catch (err) {
    console.error('[GoogleDrive] Error parseando GOOGLE_SERVICE_ACCOUNT_JSON:', err);
    return null;
  }
}

export function getSharedDriveId(): string | null {
  return process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim() || null;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Obtiene un Access Token OAuth2 válido para Google Drive API v3 usando JWT RS256.
 * Soporta Shared Drive (Service Account) y opcionalmente Delegación en todo el dominio (sub).
 */
export async function getGoogleDriveAccessToken(): Promise<string> {
  if (cachedGoogleToken && Date.now() < cachedGoogleToken.expiresAtMs - 5 * 60 * 1000) {
    return cachedGoogleToken.token;
  }

  const creds = parseGoogleServiceAccount();
  if (!creds) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON no configurada o con formato inválido.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const tokenUri = creds.token_uri || 'https://oauth2.googleapis.com/token';
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimObj: Record<string, unknown> = {
    iss: creds.client_email,
    scope: 'https://www.googleapis.com/auth/drive',
    aud: tokenUri,
    iat: nowSec,
    exp: nowSec + 3600,
  };
  const impersonate = process.env.GOOGLE_DRIVE_IMPERSONATE_EMAIL?.trim();
  if (impersonate) {
    claimObj.sub = impersonate;
  }
  const payload = base64UrlEncode(JSON.stringify(claimObj));
  const unsignedJwt = `${header}.${payload}`;

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google OAuth2 error (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cachedGoogleToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return data.access_token;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Busca o crea una carpeta en la Unidad Compartida de Google Drive (o en disco en modo local).
 */
export async function ensureV3DriveFolder(params: {
  parentDriveFolderId: string | null;
  folderName: string;
  localRelPath: string;
}): Promise<{ driveFolderId: string; localRelPath: string }> {
  const safeName = sanitizeStorageName(params.folderName, 'carpeta').slice(0, 100);
  const mode = getActiveStorageMode();

  if (mode === 'simulator') {
    const absDir = resolveSafeSimPath(path.join('v3', params.localRelPath));
    fs.mkdirSync(absDir, { recursive: true });
    const simId = `simfld_${crypto.createHash('sha1').update(params.localRelPath).digest('hex').slice(0, 14)}`;
    return { driveFolderId: simId, localRelPath: params.localRelPath };
  }

  const sharedDriveId = getSharedDriveId();
  const parentId = params.parentDriveFolderId || sharedDriveId;
  if (!parentId || !sharedDriveId) {
    throw new Error('Falta GOOGLE_DRIVE_SHARED_DRIVE_ID para crear carpetas en Drive.');
  }

  const token = await getGoogleDriveAccessToken();
  const q = `name = '${escapeDriveQuery(safeName)}' and '${escapeDriveQuery(parentId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
  const searchUrl = new URL('https://www.googleapis.com/drive/v3/files');
  searchUrl.searchParams.set('q', q);
  searchUrl.searchParams.set('fields', 'files(id,name)');
  searchUrl.searchParams.set('supportsAllDrives', 'true');
  searchUrl.searchParams.set('includeItemsFromAllDrives', 'true');
  searchUrl.searchParams.set('corpora', 'drive');
  searchUrl.searchParams.set('driveId', sharedDriveId);

  const searchRes = await fetch(searchUrl.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (searchRes.ok) {
    const found = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (found.files && found.files.length > 0) {
      return { driveFolderId: found.files[0].id, localRelPath: params.localRelPath };
    }
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: safeName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    }
  );

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Google Drive create folder error (${createRes.status}): ${errText.slice(0, 260)}`);
  }

  const created = (await createRes.json()) as { id: string };
  return { driveFolderId: created.id, localRelPath: params.localRelPath };
}

export async function renameV3DriveFolder(params: {
  driveFolderId: string | null | undefined;
  newName: string;
}): Promise<void> {
  if (!params.driveFolderId || getActiveStorageMode() !== 'google_drive') return;
  const token = await getGoogleDriveAccessToken();
  const safeName = sanitizeStorageName(params.newName, 'carpeta').slice(0, 100);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFolderId)}?supportsAllDrives=true`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: safeName }),
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    console.warn('[GoogleDrive] rename folder warning:', res.status, txt.slice(0, 200));
  }
}

/**
 * Asegura la raíz y cola privada de una empresa en Google Drive 5 TB (o local):
 *   BU-XXX_Empresa / 00_COLA_PRIVADA_IAIAHUB
 */
export async function ensureV3CompanyDriveRoots(params: {
  clientCode: string;
  companyName: string;
  existingRootId?: string | null;
  existingQueueId?: string | null;
}): Promise<{
  rootFolderId: string;
  queueFolderId: string;
  companySlug: string;
}> {
  const safeName = sanitizeStorageName(params.companyName, 'Empresa')
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 42);
  const safeCode = sanitizeStorageName(params.clientCode || 'BU-000', 'BU-000')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 16);
  const companySlug = `${safeCode}_${safeName || 'Empresa'}`;

  let rootFolderId = params.existingRootId || '';
  if (!rootFolderId) {
    const root = await ensureV3DriveFolder({
      parentDriveFolderId: getSharedDriveId(),
      folderName: companySlug,
      localRelPath: companySlug,
    });
    rootFolderId = root.driveFolderId;
  }

  let queueFolderId = params.existingQueueId || '';
  if (!queueFolderId) {
    const queue = await ensureV3DriveFolder({
      parentDriveFolderId: rootFolderId,
      folderName: '00_COLA_PRIVADA_IAIAHUB',
      localRelPath: `${companySlug}/00_COLA_PRIVADA_IAIAHUB`,
    });
    queueFolderId = queue.driveFolderId;
  }

  return { rootFolderId, queueFolderId, companySlug };
}

export interface V3ResumableSessionResult {
  provider: StorageProviderMode;
  uploadUrl: string;
  uploadId: string;
  localRelFolder: string;
  chunkSizeBytes: number;
}

/**
 * Inicia una sesión de subida reanudable:
 *  - En producción (Google Drive 5 TB): devuelve uploadSessionUri oficial de Google Drive API v3
 *    con cabecera Origin para chunks directos navegador -> Google Drive (sin límite 4.5 MB Vercel).
 *  - En desarrollo local: devuelve endpoint local chunked `/api/client-area/upload/local/[uploadId]`.
 */
export async function createV3ResumableUploadSession(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  parentDriveFolderId: string | null;
  localRelFolder: string;
  origin?: string | null;
}): Promise<V3ResumableSessionResult> {
  const mode = getActiveStorageMode();
  const uploadId = `upv3_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
  const safeName = sanitizeStorageName(params.fileName, 'archivo');
  const chunkSizeBytes = 8 * 1024 * 1024; // 8 MB (múltiplo exacto de 256 KB requerido por Google Drive)

  if (mode === 'simulator') {
    const absDir = resolveSafeSimPath(path.join('v3', params.localRelFolder));
    fs.mkdirSync(absDir, { recursive: true });
    return {
      provider: 'simulator',
      uploadUrl: `/api/client-area/upload/local/${uploadId}`,
      uploadId,
      localRelFolder: params.localRelFolder,
      chunkSizeBytes: 2 * 1024 * 1024, // 2 MB en local para mantener fluidez en Vercel/dev
    };
  }

  const parentId = params.parentDriveFolderId || getSharedDriveId();
  if (!parentId) {
    throw new Error('No se encontró carpeta destino en la Unidad Compartida de Google Drive.');
  }

  const token = await getGoogleDriveAccessToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': params.mimeType || 'application/octet-stream',
    'X-Upload-Content-Length': String(params.sizeBytes),
  };
  if (params.origin) {
    headers['Origin'] = params.origin;
  }

  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: safeName,
        parents: [parentId],
      }),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '');
    throw new Error(`No se pudo iniciar sesión resumable en Google Drive (${initRes.status}): ${errText.slice(0, 260)}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('Google Drive no devolvió cabecera Location para la subida reanudable.');
  }

  return {
    provider: 'google_drive',
    uploadUrl,
    uploadId,
    localRelFolder: params.localRelFolder,
    chunkSizeBytes,
  };
}

/**
 * Escribe un chunk en disco local en modo simulador (subida reanudable segura).
 */
export function writeLocalV3UploadChunk(params: {
  uploadId: string;
  fileName: string;
  localRelFolder: string;
  chunk: Buffer;
  offset: number;
}): { driveFileId: string; totalWrittenBytes: number } {
  const safeName = sanitizeStorageName(params.fileName, 'archivo');
  const storedName = `${params.uploadId}__${safeName}`;
  const absPath = resolveSafeSimPath(path.join('v3', params.localRelFolder, storedName));
  fs.mkdirSync(path.dirname(absPath), { recursive: true });

  const flags = params.offset === 0 ? 'w' : 'r+';
  const fd = fs.existsSync(absPath) && params.offset > 0 ? fs.openSync(absPath, flags) : fs.openSync(absPath, 'w');
  try {
    fs.writeSync(fd, params.chunk, 0, params.chunk.length, params.offset);
  } finally {
    fs.closeSync(fd);
  }

  const stat = fs.statSync(absPath);
  return {
    driveFileId: params.uploadId,
    totalWrittenBytes: stat.size,
  };
}

function findLocalV3File(localRelFolder: string | null | undefined, driveFileId: string): string | null {
  const candidates: string[] = [];
  if (localRelFolder) {
    candidates.push(resolveSafeSimPath(path.join('v3', localRelFolder)));
  }
  candidates.push(resolveSafeSimPath('v3'));

  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    const direct = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of direct) {
      if (!item.isDirectory() && item.name.startsWith(`${driveFileId}__`)) {
        return path.join(dir, item.name);
      }
    }
  }

  // Búsqueda recursiva segura dentro de v3/ si el archivo se movió de subcarpeta
  const v3Root = resolveSafeSimPath('v3');
  if (!fs.existsSync(v3Root)) return null;
  const stack = [v3Root];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    const items = fs.readdirSync(curr, { withFileTypes: true });
    for (const item of items) {
      const full = path.join(curr, item.name);
      if (item.isDirectory()) {
        stack.push(full);
      } else if (item.name.startsWith(`${driveFileId}__`)) {
        return full;
      }
    }
  }
  return null;
}

/**
 * Verifica que un archivo realmente existe en Google Drive (o disco local) antes de registrarlo en Supabase.
 */
export async function verifyV3DriveFile(params: {
  provider: StorageProviderMode;
  driveFileId: string;
  localRelFolder?: string | null;
}): Promise<{ exists: boolean; sizeBytes: number; name?: string; mimeType?: string }> {
  if (params.provider === 'simulator') {
    const abs = findLocalV3File(params.localRelFolder, params.driveFileId);
    if (!abs || !fs.existsSync(/*turbopackIgnore: true*/ abs)) {
      return { exists: false, sizeBytes: 0 };
    }
    const stat = fs.statSync(/*turbopackIgnore: true*/ abs);
    return {
      exists: stat.size > 0,
      sizeBytes: stat.size,
      name: path.basename(abs).split('__').slice(1).join('__'),
    };
  }

  const token = await getGoogleDriveAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}?fields=id,name,size,mimeType,trashed&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    return { exists: false, sizeBytes: 0 };
  }
  const meta = (await res.json()) as { id?: string; name?: string; size?: string; mimeType?: string; trashed?: boolean };
  if (!meta.id || meta.trashed) {
    return { exists: false, sizeBytes: 0 };
  }
  return {
    exists: true,
    sizeBytes: parseInt(meta.size || '0', 10) || 0,
    name: meta.name,
    mimeType: meta.mimeType,
  };
}

/**
 * Mueve un archivo de la cola privada a su carpeta publicada en Google Drive (o disco local).
 */
export async function moveV3DriveFile(params: {
  provider: StorageProviderMode;
  driveFileId: string;
  targetDriveFolderId: string | null;
  currentLocalFolder?: string | null;
  targetLocalFolder: string;
}): Promise<{ driveFolderPath: string }> {
  if (params.provider === 'simulator') {
    const src = findLocalV3File(params.currentLocalFolder, params.driveFileId);
    const dstDir = resolveSafeSimPath(path.join('v3', params.targetLocalFolder));
    fs.mkdirSync(/*turbopackIgnore: true*/ dstDir, { recursive: true });
    if (src && fs.existsSync(/*turbopackIgnore: true*/ src)) {
      const dst = path.join(dstDir, path.basename(src));
      if (path.resolve(/*turbopackIgnore: true*/ src) !== path.resolve(/*turbopackIgnore: true*/ dst)) {
        fs.renameSync(/*turbopackIgnore: true*/ src, dst);
      }
    }
    return { driveFolderPath: params.targetLocalFolder };
  }

  if (!params.targetDriveFolderId) {
    return { driveFolderPath: params.targetLocalFolder };
  }

  const token = await getGoogleDriveAccessToken();
  // Consultar padres actuales
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}?fields=parents&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  let previousParents = '';
  if (metaRes.ok) {
    const meta = (await metaRes.json()) as { parents?: string[] };
    previousParents = (meta.parents || []).filter((p) => p !== params.targetDriveFolderId).join(',');
  }

  const moveUrl = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}`);
  moveUrl.searchParams.set('supportsAllDrives', 'true');
  moveUrl.searchParams.set('addParents', params.targetDriveFolderId);
  if (previousParents) {
    moveUrl.searchParams.set('removeParents', previousParents);
  }

  const moveRes = await fetch(moveUrl.toString(), {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!moveRes.ok) {
    const errText = await moveRes.text().catch(() => '');
    console.warn('[GoogleDrive] move file warning:', moveRes.status, errText.slice(0, 220));
  }

  return { driveFolderPath: params.targetLocalFolder };
}

/**
 * Abre un stream privado autenticado (sin enlaces públicos) del archivo para descarga/vista previa.
 */
export async function streamV3DriveFile(params: {
  provider: StorageProviderMode;
  driveFileId: string;
  localRelFolder?: string | null;
}): Promise<{ stream: ReadableStream<Uint8Array>; contentLength?: number } | null> {
  if (params.provider === 'simulator') {
    const abs = findLocalV3File(params.localRelFolder, params.driveFileId);
    if (!abs || !fs.existsSync(/*turbopackIgnore: true*/ abs)) return null;
    const stat = fs.statSync(/*turbopackIgnore: true*/ abs);
    const nodeStream = fs.createReadStream(/*turbopackIgnore: true*/ abs);
    const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream<Uint8Array>;
    return { stream: webStream, contentLength: stat.size };
  }

  const token = await getGoogleDriveAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok || !res.body) return null;

  const lenHeader = res.headers.get('content-length');
  const contentLength = lenHeader ? parseInt(lenHeader, 10) : undefined;
  return {
    stream: res.body as ReadableStream<Uint8Array>,
    contentLength: Number.isFinite(contentLength) ? contentLength : undefined,
  };
}

/**
 * Lee el archivo completo como Buffer (para empaquetado ZIP multiarchivo / carpeta).
 */
export async function readV3DriveFileBuffer(params: {
  provider: StorageProviderMode;
  driveFileId: string;
  localRelFolder?: string | null;
}): Promise<Buffer | null> {
  if (params.provider === 'simulator') {
    const abs = findLocalV3File(params.localRelFolder, params.driveFileId);
    if (!abs || !fs.existsSync(/*turbopackIgnore: true*/ abs)) return null;
    return fs.readFileSync(/*turbopackIgnore: true*/ abs);
  }

  const token = await getGoogleDriveAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) return null;
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

/**
 * Elimina un archivo de la cola privada en Drive o disco local.
 */
export async function deleteV3DriveFile(params: {
  provider: StorageProviderMode;
  driveFileId: string;
  localRelFolder?: string | null;
}): Promise<void> {
  if (params.provider === 'simulator') {
    const abs = findLocalV3File(params.localRelFolder, params.driveFileId);
    if (abs && fs.existsSync(/*turbopackIgnore: true*/ abs)) {
      fs.unlinkSync(/*turbopackIgnore: true*/ abs);
    }
    return;
  }

  const token = await getGoogleDriveAccessToken();
  await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(params.driveFileId)}?supportsAllDrives=true`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  ).catch(() => {});
}


