import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { getStopDetails } from '@/server/journey-service';
import { StopIdSchema } from '@/server/validation';

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const rateLimited = await enforceApiRateLimitAsync(request);
  if (rateLimited) return rateLimited;

  try {
    const { id } = await context.params;
    const validId = StopIdSchema.parse(id);
    const details = await getStopDetails(validId);
    return apiSuccess(
      {
        stopId: details.stop.id,
        status: details.stop.status,
        disruptions: details.disruptions,
        checkedAt: details.checkedAt,
      },
      200,
      { sMaxAge: 25, staleWhileRevalidate: 45 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
