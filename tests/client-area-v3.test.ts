import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import {
  CLIENT_AREA_COOKIE_NAME,
  MAX_V3_DRIVE_FILE_BYTES,
  MAX_V3_LOCAL_FILE_BYTES,
  hashClientPassword,
  sanitizeRelativeFolderPath,
  signClientAreaSession,
  validateClientPasswordStrength,
  validateV3UploadedFile,
  verifyClientPassword,
} from '@/lib/client-area/auth';
import * as clientSessionRoute from '@/app/api/client-area/auth/session/route';
import * as clientPortalRoute from '@/app/api/client-area/portal/route';
import * as clientZipRoute from '@/app/api/client-area/download/zip/route';

const TEST_ENV_BACKUP = { ...process.env };
const ORIG_FETCH = globalThis.fetch;

describe('Área de Clientes V3 (validación de archivos, PBKDF2, ZIP y sesión aislada)', () => {
  beforeEach(() => {
    Object.assign(process.env, {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SUPABASE_URL: 'https://test-project.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret-value',
      SESSION_SECRET: 'test-session-secret-for-unit-tests-2026',
    });
  });

  afterEach(() => {
    globalThis.fetch = ORIG_FETCH;
    process.env = { ...TEST_ENV_BACKUP };
  });

  it('bloquea ejecutables, scripts, macros y tamaños excesivos en validateV3UploadedFile', () => {
    for (const fileName of ['virus.exe', 'index.html', 'payload.js', 'shell.php', 'macro.docm']) {
      const res = validateV3UploadedFile({
        fileName,
        mimeType: 'application/octet-stream',
        sizeBytes: 1024,
        isGoogleDriveMode: true,
      });
      assert.equal(res.valid, false, `Debía bloquear ${fileName}`);
    }

    const tooBigLocal = validateV3UploadedFile({
      fileName: 'video-master.mp4',
      mimeType: 'video/mp4',
      sizeBytes: MAX_V3_LOCAL_FILE_BYTES + 1,
      isGoogleDriveMode: false,
    });
    assert.equal(tooBigLocal.valid, false);

    const validDrive = validateV3UploadedFile({
      fileName: 'arte final campaña.pdf',
      mimeType: 'application/pdf',
      sizeBytes: MAX_V3_DRIVE_FILE_BYTES - 1024,
      relativePath: '../Entregables\\Diciembre/2026',
      isGoogleDriveMode: true,
    });
    assert.equal(validDrive.valid, true);
    assert.equal(validDrive.sanitizedRelativePath, 'Entregables/Diciembre/2026');
  });

  it('limpia secuencias path-traversal en sanitizeRelativeFolderPath', () => {
    assert.equal(sanitizeRelativeFolderPath('../../etc/passwd'), 'etc/passwd');
    assert.equal(sanitizeRelativeFolderPath('  '), null);
    assert.equal(sanitizeRelativeFolderPath('a/b/c/d/e/f/g/h/i/j'), 'a/b/c/d/e/f/g/h');
  });

  it('valida fortaleza de contraseña y verifica hashes PBKDF2-SHA256', async () => {
    assert.equal(validateClientPasswordStrength('abc123').valid, false);
    assert.equal(validateClientPasswordStrength('sololetras').valid, false);
    assert.equal(validateClientPasswordStrength('BrainUp2026').valid, true);

    const hash = await hashClientPassword('BrainUp2026!');
    assert.ok(hash.startsWith('pbkdf2_sha256$120000$'));
    assert.equal(await verifyClientPassword('BrainUp2026!', hash), true);
    assert.equal(await verifyClientPassword('Incorrecta1', hash), false);
  });

  it('exige sesión válida en /api/client-area/auth/session, portal y download/zip', async () => {
    const noSession = await clientSessionRoute.GET(new NextRequest('http://localhost/api/client-area/auth/session'));
    assert.equal(noSession.status, 200);
    assert.equal((await noSession.json()).authenticated, false);

    const noPortal = await clientPortalRoute.GET(new NextRequest('http://localhost/api/client-area/portal'));
    assert.equal(noPortal.status, 401);

    const noZip = await clientZipRoute.POST(
      new NextRequest('http://localhost/api/client-area/download/zip', { method: 'POST', body: '{}' })
    );
    assert.equal(noZip.status, 401);

    // Con cookie firmada y cuenta activa simulada en Supabase, ZIP sin selección responde 400
    const accountId = '44444444-4444-4444-8444-444444444444';
    const companyId = '55555555-5555-4555-8555-555555555555';
    const token = await signClientAreaSession({
      accountId,
      companyId,
      email: 'cliente@alpha.es',
      fullName: 'Cliente Alpha',
      sessionVersion: 1,
    });

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (urlStr.includes('/rest/v1/client_accounts')) {
        return new Response(
          JSON.stringify({
            id: accountId,
            company_id: companyId,
            email: 'cliente@alpha.es',
            full_name: 'Cliente Alpha',
            status: 'active',
            session_version: 1,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (urlStr.includes('/rest/v1/companies')) {
        return new Response(
          JSON.stringify([
            {
              id: companyId,
              name: 'Cliente Alpha',
              client_code: 'BU-001',
              is_active: true,
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;

    const emptyZipRes = await clientZipRoute.POST(
      new NextRequest('http://localhost/api/client-area/download/zip', {
        method: 'POST',
        headers: {
          cookie: `${CLIENT_AREA_COOKIE_NAME}=${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      })
    );
    assert.equal(emptyZipRes.status, 400);
  });
});
