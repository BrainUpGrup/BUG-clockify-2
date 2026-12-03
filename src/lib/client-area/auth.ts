/**
 * Seguridad y autenticación aislada del Área de Clientes V3 (invitación + contraseña + HMAC-SHA256).
 * Compatible con Edge Runtime (verifyClientAreaToken) y Node.js (PBKDF2 + tokens).
 */

import { ClientAreaSessionPayload } from '@/types/client-area';
import { sanitizeStorageName } from '@/lib/files-portal/security';

export const CLIENT_AREA_COOKIE_NAME = 'iaiahub_client_area_session';

// Límites por entorno: 2 GB con Google Drive 5 TB (resumable directo) y 250 MB en simulador local
export const MAX_V3_DRIVE_FILE_BYTES = 2 * 1024 * 1024 * 1024;
export const MAX_V3_LOCAL_FILE_BYTES = 250 * 1024 * 1024;

const BLOCKED_EXTENSIONS = new Set([
  // Ejecutables e instaladores
  'exe', 'msi', 'com', 'scr', 'pif', 'application', 'gadget',
  'dll', 'so', 'dylib', 'jar', 'war', 'dmg', 'pkg', 'apk', 'app', 'deb', 'rpm',
  // Scripts de sistema y accesos directos
  'bat', 'cmd', 'ps1', 'psm1', 'sh', 'bash', 'zsh', 'vbs', 'vbe', 'jse', 'wsf', 'wsh',
  'hta', 'reg', 'lnk', 'inf', 'scf',
  // Páginas web, código ejecutable y formatos técnicos bloqueados
  'html', 'htm', 'xhtml', 'shtml',
  'js', 'mjs', 'cjs', 'ts', 'jsx', 'tsx',
  'php', 'phtml', 'phar', 'asp', 'aspx', 'jsp', 'jspx',
  'xml', 'json',
  // Documentos de Office con macros
  'docm', 'xlsm', 'pptm', 'dotm', 'xltm', 'potm', 'xlam', 'ppam', 'sldm',
  // Imágenes de disco y contenedores de sistema
  'iso', 'img', 'vhd', 'vhdx', 'cab', 'vmdk', 'ova', 'ovf',
]);

const BLOCKED_MIME_FRAGMENTS = [
  'text/html',
  'application/xhtml',
  'javascript',
  'ecmascript',
  'x-msdownload',
  'x-dosexec',
  'x-executable',
  'x-msi',
  'x-sh',
  'x-shellscript',
  'x-bat',
  'x-csh',
  'macroenabled',
  'x-iso9660-image',
  'x-apple-diskimage',
  'vnd.android.package-archive',
  'application/xml',
  'text/xml',
  'application/json',
];

export const ALLOWED_V3_EXTENSIONS = new Set([
  // Imagenes y artes finales
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'tiff', 'tif', 'bmp', 'ico', 'svg', 'heic', 'raw', 'cr2', 'nef', 'dng',
  // Video y audio de agencia
  'mp4', 'mov', 'webm', 'm4v', 'avi', 'mkv', 'mxf', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'aiff',
  // Documentos, ofimática limpia (sin macros) y subtítulos
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'pages', 'numbers', 'key',
  'txt', 'csv', 'rtf', 'md', 'srt', 'vtt',
  // Diseño, tipografías y empaquetados
  'psd', 'psb', 'ai', 'eps', 'indd', 'idml', 'fig', 'sketch', 'xd', 'afdesign', 'afphoto', 'afpub',
  'aep', 'prproj', 'c4d', 'blend', 'otf', 'ttf', 'woff', 'woff2',
  'zip', 'rar', '7z', 'tar', 'gz',
]);

export const ALLOWED_FORMATS_SUMMARY =
  'PDF, Office (DOCX, XLSX, PPTX), imágenes (JPG, PNG, WEBP, SVG, TIFF), vídeo/audio (MP4, MOV, WAV, MP3), diseño (AI, PSD, INDD, EPS, FIG) y comprimidos (ZIP, RAR, 7Z).';

export interface V3FileValidation {
  valid: boolean;
  error?: string;
  sanitizedName: string;
  sanitizedRelativePath: string | null;
  extension: string;
}

export function sanitizeRelativeFolderPath(rawPath: string | null | undefined): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const segments = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..')
    .map((s) => sanitizeStorageName(s, 'carpeta').slice(0, 80));

  if (segments.length === 0) return null;
  return segments.slice(0, 8).join('/');
}

export function validateV3UploadedFile(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  relativePath?: string | null;
  isGoogleDriveMode: boolean;
}): V3FileValidation {
  const sanitizedName = sanitizeStorageName(params.fileName, 'archivo');
  const dotIdx = sanitizedName.lastIndexOf('.');
  const extension = dotIdx >= 0 ? sanitizedName.slice(dotIdx + 1).toLowerCase() : '';
  const sanitizedRelativePath = sanitizeRelativeFolderPath(params.relativePath);

  if (!extension || BLOCKED_EXTENSIONS.has(extension)) {
    return {
      valid: false,
      error: `Formato bloqueado por seguridad (.${extension || 'sin extensión'}).`,
      sanitizedName,
      sanitizedRelativePath,
      extension,
    };
  }

  // Bloqueo de dobles extensiones sospechosas (ej. factura.exe.pdf o logo.js.png)
  const nameParts = sanitizedName.toLowerCase().split('.');
  if (nameParts.length > 2) {
    const intermediateExts = nameParts.slice(1, -1);
    const dangerousNested = intermediateExts.find((ext) => BLOCKED_EXTENSIONS.has(ext));
    if (dangerousNested) {
      return {
        valid: false,
        error: `Nombre de archivo bloqueado por doble extensión peligrosa (.${dangerousNested}.${extension}).`,
        sanitizedName,
        sanitizedRelativePath,
        extension,
      };
    }
  }

  if (!ALLOWED_V3_EXTENSIONS.has(extension)) {
    return {
      valid: false,
      error: `El formato .${extension} no está permitido en el Área de Clientes.`,
      sanitizedName,
      sanitizedRelativePath,
      extension,
    };
  }

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      valid: false,
      error: 'El archivo está vacío (0 bytes).',
      sanitizedName,
      sanitizedRelativePath,
      extension,
    };
  }

  const maxBytes = params.isGoogleDriveMode ? MAX_V3_DRIVE_FILE_BYTES : MAX_V3_LOCAL_FILE_BYTES;
  if (params.sizeBytes > maxBytes) {
    const limitLabel = params.isGoogleDriveMode ? '2 GB' : '250 MB';
    return {
      valid: false,
      error: `El archivo supera el límite máximo permitido (${limitLabel}).`,
      sanitizedName,
      sanitizedRelativePath,
      extension,
    };
  }

  const lowerMime = (params.mimeType || '').toLowerCase();
  if (BLOCKED_MIME_FRAGMENTS.some((frag) => lowerMime.includes(frag))) {
    return {
      valid: false,
      error: 'Tipo de archivo bloqueado por política de seguridad.',
      sanitizedName,
      sanitizedRelativePath,
      extension,
    };
  }

  return {
    valid: true,
    sanitizedName,
    sanitizedRelativePath,
    extension,
  };
}

// -----------------------------------------------------------------------------
// HASHING DE CONTRASEÑAS (PBKDF2-SHA256 • 120.000 iteraciones) Y TOKENS
// -----------------------------------------------------------------------------

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(value: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export function generateSecureToken(bytesLen = 32): string {
  const bytes = new Uint8Array(bytesLen);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function validateClientPasswordStrength(password: string): { valid: boolean; error?: string } {
  const clean = password || '';
  if (clean.length < 8) {
    return { valid: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
  }
  if (clean.length > 128) {
    return { valid: false, error: 'La contraseña no puede superar 128 caracteres.' };
  }
  const hasLetter = /[a-zA-Z]/.test(clean);
  const hasDigit = /\d/.test(clean);
  if (!hasLetter || !hasDigit) {
    return { valid: false, error: 'Incluye al menos una letra y un número para proteger la cuenta.' };
  }
  return { valid: true };
}

export async function hashClientPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);
  const iterations = 120000;
  const enc = new TextEncoder();

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return `pbkdf2_sha256$${iterations}$${bytesToHex(saltBytes)}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyClientPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;

  const iterations = parseInt(parts[1], 10);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10000 || !saltHex || !expectedHex) return false;

  try {
    const enc = new TextEncoder();
    const saltBytes = hexToBytes(saltHex);
    const saltBuffer = saltBytes.buffer.slice(saltBytes.byteOffset, saltBytes.byteOffset + saltBytes.byteLength) as ArrayBuffer;
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derivedBits = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const actualHex = bytesToHex(new Uint8Array(derivedBits));
    return timingSafeEqualStr(actualHex, expectedHex);
  } catch {
    return false;
  }
}

// -----------------------------------------------------------------------------
// SESIÓN FIRMADA HMAC-SHA256 PARA ÁREA DE CLIENTES V3 (EDGE + NODE COMPATIBLE)
// -----------------------------------------------------------------------------

function uint8ToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8(base64url: string): Uint8Array {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) base64 += '=';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getClientAreaSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim() !== '') {
    return `iaiahub_client_area_v3:${process.env.SESSION_SECRET.trim()}`;
  }
  if (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim() !== '') {
    return `iaiahub_client_area_v3:${process.env.SUPABASE_SERVICE_ROLE_KEY.trim()}`;
  }
  return 'iaiahub_client_area_v3:brainup-grup-isolated-client-secret-2026';
}

async function getClientAreaHmacKey(usage: 'sign' | 'verify'): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(getClientAreaSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

export async function signClientAreaSession(
  payload: Omit<ClientAreaSessionPayload, 'scope' | 'exp'>,
  ttlSeconds = 60 * 60 * 24 * 7 // 7 días
): Promise<string> {
  const enc = new TextEncoder();
  const key = await getClientAreaHmacKey('sign');
  const fullPayload: ClientAreaSessionPayload = {
    scope: 'client_area_v3',
    ...payload,
    exp: Date.now() + ttlSeconds * 1000,
  };
  const payloadB64 = uint8ToBase64Url(enc.encode(JSON.stringify(fullPayload)));
  const sigBuf = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  const sigB64 = uint8ToBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyClientAreaSessionToken(
  token: string | undefined | null
): Promise<ClientAreaSessionPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const enc = new TextEncoder();
    const key = await getClientAreaHmacKey('verify');
    const sigBytes = base64UrlToUint8(sigB64);
    const sigBuf = sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer;
    const valid = await globalThis.crypto.subtle.verify('HMAC', key, sigBuf, enc.encode(payloadB64));
    if (!valid) return null;

    const dec = new TextDecoder();
    const parsed = JSON.parse(dec.decode(base64UrlToUint8(payloadB64))) as ClientAreaSessionPayload;
    if (
      !parsed ||
      parsed.scope !== 'client_area_v3' ||
      !parsed.accountId ||
      !parsed.companyId ||
      !parsed.email ||
      typeof parsed.sessionVersion !== 'number'
    ) {
      return null;
    }
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}
