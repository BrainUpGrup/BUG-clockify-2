import { NextRequest, NextResponse } from 'next/server';
import { authorizeCronOrManager } from '@/lib/cron/cron-auth';
import {
  runDailyRetentionCleanup,
  runStagedHostingCron,
  runWeeklyQuotaSummaryCron,
} from '@/lib/cron/hosting-and-quota-automation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function executeHostingAndQuotaCron(req: NextRequest) {
  const authorized = await authorizeCronOrManager(req);
  if (!authorized) {
    return NextResponse.json(
      { error: 'No autorizado para ejecutar la automatización de Hosting y Cuotas.' },
      { status: 401 }
    );
  }

  try {
    let body: {
      forceWeeklyQuota?: boolean;
      markWhenSimulated?: boolean;
      forceRetention?: boolean;
    } = {};
    if (req.method === 'POST') {
      body = await req.json().catch(() => ({}));
    }

    const forceWeeklyQuota =
      Boolean(body.forceWeeklyQuota) ||
      req.nextUrl.searchParams.get('forceWeeklyQuota') === '1';

    const markWhenSimulated =
      Boolean(body.markWhenSimulated) ||
      req.nextUrl.searchParams.get('markWhenSimulated') === '1';

    const forceRetention =
      Boolean(body.forceRetention) ||
      req.nextUrl.searchParams.get('forceRetention') === '1';

    const [hostingResult, weeklyQuotaResult, retentionResult] = await Promise.all([
      runStagedHostingCron({ markWhenSimulated }),
      runWeeklyQuotaSummaryCron({ force: forceWeeklyQuota }),
      runDailyRetentionCleanup({ force: forceRetention }),
    ]);

    return NextResponse.json({
      ok: true,
      executedAt: new Date().toISOString(),
      hosting: hostingResult,
      weeklyQuotas: weeklyQuotaResult,
      retention: retentionResult,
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
