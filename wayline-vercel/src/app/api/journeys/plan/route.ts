import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { planJourneys } from '@/server/journey-service';
import { PlanJourneyBodySchema } from '@/server/validation';

export const maxDuration = 20;

export async function POST(request: Request) {
  const rateLimited = await enforceApiRateLimitAsync(request, 40);
  if (rateLimited) return rateLimited;

  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return apiSuccess({ error: 'Request body must be valid JSON.', code: 'VALIDATION_ERROR' }, 400);
    }

    const parsed = PlanJourneyBodySchema.parse(body);
    const result = await planJourneys(parsed);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
