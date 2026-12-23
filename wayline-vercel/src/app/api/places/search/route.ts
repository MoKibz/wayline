import { apiSuccess, enforceApiRateLimit, handleApiError } from '@/server/api-response';
import { searchPlaces } from '@/server/journey-service';
import { PlaceSearchQuerySchema } from '@/server/validation';

export async function GET(request: Request) {
  const rateLimited = enforceApiRateLimit(request);
  if (rateLimited) return rateLimited;

  try {
    const { searchParams } = new URL(request.url);
    const rawQ = (searchParams.get('q') ?? '').trim();
    if (rawQ.length < 2) {
      return apiSuccess({ matches: [], fetchedAt: new Date().toISOString() });
    }
    const { q } = PlaceSearchQuerySchema.parse({ q: rawQ });
    const result = await searchPlaces(q);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
