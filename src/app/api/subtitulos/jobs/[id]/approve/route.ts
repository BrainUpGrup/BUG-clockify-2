import { NextRequest, NextResponse } from 'next/server';
import { subtitulosClient, SubtitulosApiError } from '@/lib/subtitulos-client';
import { requireHubAppAccess } from '@/lib/server-hub-permissions';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

export async function POST(req: NextRequest, context: RouteContext) {
  const { errorResponse } = await requireHubAppAccess(req, 'subtitulos');
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const job = await subtitulosClient.approveJob(id);
    return NextResponse.json(job, { status: 202 });
  } catch (error: any) {
    const status = error instanceof SubtitulosApiError ? error.status : 500;
    return NextResponse.json(
      { error: error.message || 'Error al aprobar la revisión' },
      { status }
    );
  }
}
