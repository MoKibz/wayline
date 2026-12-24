import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { replanActiveJourney } from '@/server/journey-service';
import { ReplanJourneyBodySchema } from '@/server/validation';

export const maxDuration = 20;

export async function POST(request: Request) {
  const rateLimited = await enforceApiRateLimitAsync(request, 45);
  if (rateLimited) return rateLimited;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiSuccess({ error: 'Request body must be valid JSON.', code: 'VALIDATION_ERROR' }, 400);
    }

    const parsed = ReplanJourneyBodySchema.parse(body);
    const result = await replanActiveJourney(parsed);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
