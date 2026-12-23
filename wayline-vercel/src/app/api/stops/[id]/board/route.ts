import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { getStopDepartureBoard } from '@/server/journey-service';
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
    const board = await getStopDepartureBoard(validId);
    return apiSuccess(board, 200, { sMaxAge: 12, staleWhileRevalidate: 15 });
  } catch (error) {
    return handleApiError(error);
  }
}
