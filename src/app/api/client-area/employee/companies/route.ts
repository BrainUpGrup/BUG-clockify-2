import { NextRequest, NextResponse } from 'next/server';
import { requireActiveUser } from '@/lib/api-auth';
import {
  getClientAreaDiagnostics,
  listClientAreaCompanies,
} from '@/lib/client-area/store';
import {
  ALLOWED_FORMATS_SUMMARY,
  MAX_V3_DRIVE_FILE_BYTES,
  MAX_V3_LOCAL_FILE_BYTES,
} from '@/lib/client-area/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/client-area/employee/companies
 * Endpoint estricto de solo carga para empleados (sin exponer cola, entregas, interlocutores ni historial).
 */
export async function GET(req: NextRequest) {
  const auth = await requireActiveUser(req);
  if (auth.errorResponse || !auth.profile) return auth.errorResponse!;

  const [companies, diagnostics] = await Promise.all([
    listClientAreaCompanies(),
    getClientAreaDiagnostics(),
  ]);

  const minimalCompanies = companies.map((c) => ({
    id: c.id,
    name: c.name,
    client_code: c.client_code,
    logo_url: c.logo_url || null,
  }));

  return NextResponse.json({
    ok: true,
    companies: minimalCompanies,
    uploadRules: {
      storageMode: diagnostics.storageMode,
      maxFileBytes:
        diagnostics.storageMode === 'google_drive'
          ? MAX_V3_DRIVE_FILE_BYTES
          : MAX_V3_LOCAL_FILE_BYTES,
      allowedFormatsSummary: ALLOWED_FORMATS_SUMMARY,
    },
  });
}
