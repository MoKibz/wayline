import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { getNetworkStatusAndDisruptions } from '@/server/journey-service';
import { DisruptionsQuerySchema } from '@/server/validation';

export async function GET(request: Request) {
  const rateLimited = await enforceApiRateLimitAsync(request);
  if (rateLimited) return rateLimited;

  try {
    const { searchParams } = new URL(request.url);
    const { mode } = DisruptionsQuerySchema.parse({
      mode: searchParams.get('mode') || undefined,
    });
    const result = await getNetworkStatusAndDisruptions(mode);
    return apiSuccess(result, 200, { sMaxAge: 35, staleWhileRevalidate: 60 });
  } catch (error) {
    return handleApiError(error);
  }
}
