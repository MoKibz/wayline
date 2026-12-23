import { z } from 'zod';

export const TransportModeSchema = z.enum([
  'tube',
  'public-bus',
  'elizabeth-line',
  'overground',
  'dlr',
  'tram',
  'train',
  'walking',
  'cycle',
]);

export const PreferenceProfileSchema = z.enum([
  'fastest',
  'bus-only',
  'rail-only',
  'fewest-changes',
  'least-walking',
  'step-free',
]);

export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

export const LocationInputSchema = z.object({
  id: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(140),
  area: z.string().trim().max(140).optional(),
  type: z
    .enum(['station', 'hub', 'bus_stop', 'postcode', 'address', 'poi', 'gps', 'saved'])
    .default('station'),
  coordinates: CoordinatesSchema.optional(),
  modes: z.array(TransportModeSchema).optional(),
  zone: z.string().max(24).optional(),
  stopLetter: z.string().max(12).optional(),
  icsId: z.string().max(24).optional(),
});

export const JourneyPreferencesSchema = z.object({
  profile: PreferenceProfileSchema.default('fastest'),
  allowedModes: z.array(TransportModeSchema).max(9).default([]),
  stepFree: z.boolean().default(false),
  departureMode: z.enum(['now', 'depart-at', 'arrive-by']).default('now'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
    .optional(),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:mm')
    .optional(),
});

export const PlaceSearchQuerySchema = z.object({
  q: z.string().trim().min(2, 'Enter at least 2 characters').max(90),
});

export const PlanJourneyBodySchema = z
  .object({
    origin: LocationInputSchema,
    destination: LocationInputSchema,
    preferences: JourneyPreferencesSchema.default({
      profile: 'fastest',
      allowedModes: [],
      stepFree: false,
      departureMode: 'now',
    }),
  })
  .refine(
    (val) =>
      val.origin.id.trim().toLowerCase() !== val.destination.id.trim().toLowerCase() ||
      val.origin.name.trim().toLowerCase() !== val.destination.name.trim().toLowerCase(),
    { message: 'Choose a different starting location and destination.' }
  );

export const ReplanJourneyBodySchema = z.object({
  currentJourneyId: z.string().min(1).max(400),
  destination: LocationInputSchema,
  preferences: JourneyPreferencesSchema,
  currentLegIndex: z.number().int().min(0).max(30).default(0),
  phase: z
    .enum(['walk_to_stop', 'wait_to_board', 'in_transit', 'walking_leg', 'completed'])
    .default('wait_to_board'),
  replanOrigin: LocationInputSchema,
  explicitReason: z
    .enum([
      'stop_closed',
      'station_inaccessible',
      'service_suspended',
      'major_delay',
      'missed_stop',
      'deviation_detected',
      'manual_request',
    ])
    .optional(),
  lastReroutedAt: z.string().nullable().optional(),
});

export const StopIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{3,40}$/, 'Invalid stop identifier');

export const NearbyStopsQuerySchema = z.object({
  lat: z.coerce
    .number()
    .min(51.2, 'Location outside Greater London')
    .max(51.78, 'Location outside Greater London'),
  lon: z.coerce
    .number()
    .min(-1.05, 'Location outside Greater London')
    .max(0.45, 'Location outside Greater London'),
  radius: z.coerce.number().int().min(100).max(900).default(420),
});

export const ArrivalsQuerySchema = z.object({
  lineId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{1,40}$/)
    .optional(),
  direction: z.enum(['inbound', 'outbound']).optional(),
});

export const DisruptionsQuerySchema = z.object({
  mode: TransportModeSchema.optional(),
});
