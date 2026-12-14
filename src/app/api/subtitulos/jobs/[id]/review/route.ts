import { NextRequest, NextResponse } from 'next/server';
import { subtitulosClient, SubtitulosApiError } from '@/lib/subtitulos-client';
import { SubtitulosCorrection } from '@/types/subtitulos';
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
    const reviewData = await subtitulosClient.getReview(id);
    return NextResponse.json(reviewData);
  } catch (error: any) {
    const status = error instanceof SubtitulosApiError ? error.status : 500;
    return NextResponse.json(
      { error: error.message || 'Error al obtener la revisión del trabajo' },
      { status }
    );
  }
}

export async function PUT(req: NextRequest, context: RouteContext) {
  const { errorResponse } = await requireHubAppAccess(req, 'subtitulos');
  if (errorResponse) return errorResponse;

  try {
    const { id } = await context.params;
    const corrections = (await req.json()) as SubtitulosCorrection[];
    const updatedJob = await subtitulosClient.updateReview(id, corrections);
    return NextResponse.json(updatedJob);
  } catch (error: any) {
    const status = error instanceof SubtitulosApiError ? error.status : 500;
    return NextResponse.json(
      { error: error.message || 'Error al guardar la revisión' },
      { status }
    );
  }
}
