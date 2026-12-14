import { NextRequest, NextResponse } from 'next/server';
import { subtitulosClient, SubtitulosApiError } from '@/lib/subtitulos-client';
import { requireHubAppAccess } from '@/lib/server-hub-permissions';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{
    id: string;
  }>;
}

export async function GET(req: NextRequest, context: RouteContext) {
  const { errorResponse } = await requireHubAppAccess(req, 'subtitulos');
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const job = await subtitulosClient.getJob(id);
    return NextResponse.json(job);
  } catch (error: any) {
    const status = error instanceof SubtitulosApiError ? error.status : 500;
    return NextResponse.json(
      { error: error.message || 'Error al obtener estado del trabajo' },
      { status }
    );
  }
}

export async function DELETE(req: NextRequest, context: RouteContext) {
  const { errorResponse } = await requireHubAppAccess(req, 'subtitulos');
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    await subtitulosClient.deleteJob(id);
    return new NextResponse(null, { status: 204 });
  } catch (error: any) {
    const status = error instanceof SubtitulosApiError ? error.status : 500;
    return NextResponse.json(
      { error: error.message || 'Error al eliminar el trabajo' },
      { status }
    );
  }
}
