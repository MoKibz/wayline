import { apiSuccess, enforceApiRateLimit, handleApiError } from '@/server/api-response';
import { getNetworkStatusAndDisruptions } from '@/server/journey-service';
import { DisruptionsQuerySchema } from '@/server/validation';

export async function GET(request: Request) {
  const rateLimited = enforceApiRateLimit(request);
  if (rateLimited) return rateLimited;

  try {
    const { searchParams } = new URL(request.url);
    const { mode } = DisruptionsQuerySchema.parse({
      mode: searchParams.get('mode') || undefined,
    });
    const result = await getNetworkStatusAndDisruptions(mode);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
