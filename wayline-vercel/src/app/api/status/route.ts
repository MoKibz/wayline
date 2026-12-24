import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { getNetworkStatusAndDisruptions } from '@/server/journey-service';

export async function GET(request: Request) {
  const rateLimited = await enforceApiRateLimitAsync(request);
  if (rateLimited) return rateLimited;

  try {
    const result = await getNetworkStatusAndDisruptions();
    return apiSuccess(
      {
        ok: true,
        service: 'wayline-tfl-gateway',
        lines: result.lines,
        activeDisruptionsCount: result.disruptions.length,
        checkedAt: result.checkedAt,
        timezone: result.timezone,
      },
      200,
      { sMaxAge: 35, staleWhileRevalidate: 60 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
