import { apiSuccess, enforceApiRateLimitAsync, handleApiError } from '@/server/api-response';
import { getNearbyStops } from '@/server/journey-service';
import { NearbyStopsQuerySchema } from '@/server/validation';

export async function GET(request: Request) {
  const rateLimited = await enforceApiRateLimitAsync(request);
  if (rateLimited) return rateLimited;

  try {
    const { searchParams } = new URL(request.url);
    const { lat, lon, radius } = NearbyStopsQuerySchema.parse({
      lat: searchParams.get('lat'),
      lon: searchParams.get('lon'),
      radius: searchParams.get('radius') || undefined,
    });
    const result = await getNearbyStops(lat, lon, radius);
    return apiSuccess(result, 200, { sMaxAge: 60, staleWhileRevalidate: 120 });
  } catch (error) {
    return handleApiError(error);
  }
}
