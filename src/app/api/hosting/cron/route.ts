import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isManagerRole, requireActiveUser } from '@/lib/api-auth';
import {
  runStagedHostingCron,
  runWeeklyQuotaSummaryCron,
} from '@/lib/cron/hosting-and-quota-automation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function authorizeHostingCronOrManager(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET?.trim() || '';
  const authHeader = req.headers.get('authorization') || '';

  if (secret && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token && timingSafeEquals(token, secret)) {
      return true;
    }
  }

  const internal = await requireActiveUser(req);
  if (!internal.errorResponse && internal.profile && isManagerRole(internal.profile.role)) {
    return true;
  }

  return false;
}

async function executeHostingAndQuotaCron(req: NextRequest) {
  const authorized = await authorizeHostingCronOrManager(req);
  if (!authorized) {
    return NextResponse.json(
      { error: 'No autorizado para ejecutar la automatización de Hosting y Cuotas.' },
      { status: 401 }
    );
  }

  try {
    let body: { forceWeeklyQuota?: boolean; markWhenSimulated?: boolean } = {};
    if (req.method === 'POST') {
      body = await req.json().catch(() => ({}));
    }

    const forceWeeklyQuota =
      Boolean(body.forceWeeklyQuota) ||
      req.nextUrl.searchParams.get('forceWeeklyQuota') === '1';

    const markWhenSimulated =
      Boolean(body.markWhenSimulated) ||
      req.nextUrl.searchParams.get('markWhenSimulated') === '1';

    const [hostingResult, weeklyQuotaResult] = await Promise.all([
      runStagedHostingCron({ markWhenSimulated }),
      runWeeklyQuotaSummaryCron({ force: forceWeeklyQuota }),
    ]);

    return NextResponse.json({
      ok: true,
      executedAt: new Date().toISOString(),
      hosting: hostingResult,
      weeklyQuotas: weeklyQuotaResult,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error ejecutando cron de hosting y cuotas';
    console.error('[hosting/cron] Error:', err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return executeHostingAndQuotaCron(req);
}

export async function POST(req: NextRequest) {
  return executeHostingAndQuotaCron(req);
}
