import { apiSuccess, enforceApiRateLimit, handleApiError } from '@/server/api-response';
import { getNetworkStatusAndDisruptions } from '@/server/journey-service';

export async function GET(request: Request) {
  const rateLimited = enforceApiRateLimit(request);
  if (rateLimited) return rateLimited;

  try {
    const result = await getNetworkStatusAndDisruptions();
    return apiSuccess({
      ok: true,
      service: 'wayline-tfl-gateway',
      authenticatedTier: Boolean(
        (process.env.TFL_API_KEY || process.env.TFL_APP_KEY || '').trim()
      ),
      lines: result.lines,
      activeDisruptionsCount: result.disruptions.length,
      checkedAt: result.checkedAt,
      timezone: result.timezone,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
