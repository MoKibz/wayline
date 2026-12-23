import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { getStopArrivals } from '@/server/journey-service';
import { ArrivalsQuerySchema, StopIdSchema } from '@/server/validation';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const rateLimited = await enforceApiRateLimitAsync(request);
  if (rateLimited) return rateLimited;

  try {
    const { id } = await context.params;
    const validId = StopIdSchema.parse(id);
    const { searchParams } = new URL(request.url);
    const rawDir = searchParams.get('direction')?.toLowerCase();
    const filter = ArrivalsQuerySchema.parse({
      lineId: searchParams.get('lineId') || undefined,
      direction: rawDir === 'inbound' || rawDir === 'outbound' ? rawDir : undefined,
    });
    const result = await getStopArrivals(validId, filter);
    return apiSuccess(result, 200, { sMaxAge: 12, staleWhileRevalidate: 15 });
  } catch (error) {
    return handleApiError(error);
  }
}
