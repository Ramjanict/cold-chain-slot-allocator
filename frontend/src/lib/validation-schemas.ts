import { z } from 'zod';

const numericField = (label: string, opts?: { min?: number; max?: number; integer?: boolean }) => {
  let schema = z.number({
    required_error: `${label} is required`,
    invalid_type_error: `${label} is required and must be a valid number`,
  });
  if (opts?.integer) {
    schema = schema.int(`${label} must be a whole number`);
  }
  if (opts?.min !== undefined) {
    schema = schema.min(opts.min, `${label} must be at least ${opts.min}`);
  }
  if (opts?.max !== undefined) {
    schema = schema.max(opts.max, `${label} must be at most ${opts.max}`);
  }
  return schema;
};

// ---------------------------------------------------------------------------
// 1. Bookings Form
// ---------------------------------------------------------------------------
export const bookingZoneAllocationSchema = z
  .object({
    code: z.string().min(1, 'Zone code is required'),
    name: z.string(),
    tempMinC: numericField('Temp Min (°C)', { min: -60, max: 40 }),
    tempMaxC: numericField('Temp Max (°C)', { min: -60, max: 40 }),
    palletQuantity: numericField('Pallets', { min: 1, max: 500, integer: true }),
  })
  .refine((data) => data.tempMinC <= data.tempMaxC, {
    message: 'Temp Min (°C) must be less than or equal to Temp Max (°C)',
    path: ['tempMinC'],
  });

export const bookingFormSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(2, 'Customer name must be at least 2 characters')
      .max(120, 'Customer name must be 120 characters or fewer'),
    cargoType: z.string().min(1, 'Please select a cargo type'),
    originHubId: z.string().min(1, 'Please select an origin hub'),
    destinationHubId: z.string().min(1, 'Please select a destination hub'),
    zoneAllocations: z
      .array(bookingZoneAllocationSchema)
      .min(1, 'Select at least one temperature zone'),
    allowSplit: z.boolean(),
    idempotencyKey: z
      .string()
      .trim()
      .max(128, 'Idempotency key must be 128 characters or fewer')
      .optional(),
  })
  .refine((data) => data.originHubId !== data.destinationHubId, {
    message: 'Origin and destination hubs must be different',
    path: ['destinationHubId'],
  });

export type BookingFormValues = z.infer<typeof bookingFormSchema>;

// ---------------------------------------------------------------------------
// 2. Register Truck Form
// ---------------------------------------------------------------------------
export const compartmentSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(2, 'Compartment label must be at least 2 characters')
      .max(40, 'Compartment label must be 40 characters or fewer'),
    zoneId: z.string().min(1, 'Select a temperature zone'),
    minTempC: numericField('Min °C', { min: -60, max: 40 }),
    maxTempC: numericField('Max °C', { min: -60, max: 40 }),
    palletCapacity: numericField('Pallets', { min: 1, max: 500, integer: true }),
  })
  .refine((data) => data.minTempC <= data.maxTempC, {
    message: 'Min °C must be less than or equal to Max °C',
    path: ['minTempC'],
  });

export const registerTruckSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, 'Truck code must be at least 3 characters')
      .max(24, 'Truck code must be 24 characters or fewer')
      .regex(/^[A-Za-z0-9-]+$/, 'Use only letters, numbers, and hyphens'),
    registrationNumber: z
      .string()
      .trim()
      .min(4, 'Registration number must be at least 4 characters')
      .max(32, 'Registration number must be 32 characters or fewer'),
    carrierName: z
      .string()
      .trim()
      .min(3, 'Truck / carrier name must be at least 3 characters')
      .max(80, 'Truck / carrier name must be 80 characters or fewer'),
    compartments: z
      .array(compartmentSchema)
      .min(1, 'Add at least one compartment'),
  })
  .superRefine((data, ctx) => {
    const seen = new Map<string, number>();
    data.compartments.forEach((comp, idx) => {
      const normalized = comp.label.trim().toUpperCase();
      if (!normalized) return;
      if (seen.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate label "${comp.label}" (each compartment must be unique)`,
          path: ['compartments', idx, 'label'],
        });
      } else {
        seen.set(normalized, idx);
      }
    });
  });

export type RegisterTruckValues = z.infer<typeof registerTruckSchema>;

// ---------------------------------------------------------------------------
// 3. Assign Journey Form
// ---------------------------------------------------------------------------
export const assignJourneySchema = z.object({
  truckId: z.string().min(1, 'Please select a truck'),
  routeId: z.string().min(1, 'Please select a route corridor'),
});

export type AssignJourneyValues = z.infer<typeof assignJourneySchema>;

// ---------------------------------------------------------------------------
// 4. Create Route Corridor Form
// ---------------------------------------------------------------------------
export const routeSegmentSchema = z
  .object({
    fromHubId: z.string().min(1, 'Select origin hub'),
    toHubId: z.string().min(1, 'Select destination hub'),
    distanceKm: numericField('Distance (km)', { min: 1, max: 10000 }),
    estimatedMin: numericField('Est. Time (min)', { min: 1, max: 20000 }),
  })
  .refine((data) => data.fromHubId !== data.toHubId, {
    message: 'Origin and destination hubs must differ',
    path: ['toHubId'],
  });

export const createRouteSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3, 'Route code must be at least 3 characters')
      .max(24, 'Route code must be 24 characters or fewer')
      .regex(/^[A-Za-z0-9-]+$/, 'Use only letters, numbers, and hyphens'),
    name: z
      .string()
      .trim()
      .min(3, 'Corridor name must be at least 3 characters')
      .max(120, 'Corridor name must be 120 characters or fewer'),
    segments: z.array(routeSegmentSchema).min(1, 'Add at least one route segment'),
  })
  .superRefine((data, ctx) => {
    for (let i = 1; i < data.segments.length; i++) {
      if (
        data.segments[i].fromHubId &&
        data.segments[i - 1].toHubId &&
        data.segments[i].fromHubId !== data.segments[i - 1].toHubId
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Segment #${i + 1} must start where segment #${i} ends`,
          path: ['segments', i, 'fromHubId'],
        });
      }
    }
  });

export type CreateRouteValues = z.infer<typeof createRouteSchema>;

// ---------------------------------------------------------------------------
// 5. Create Hub Form
// ---------------------------------------------------------------------------
export const createHubSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Hub code must be 2–8 characters')
    .max(8, 'Hub code must be 2–8 characters')
    .regex(/^[A-Za-z0-9]+$/, 'Use only letters and numbers'),
  city: z
    .string()
    .trim()
    .min(2, 'City name must be at least 2 characters')
    .max(60, 'City name must be 60 characters or fewer'),
  name: z
    .string()
    .trim()
    .min(3, 'Hub name must be at least 3 characters')
    .max(100, 'Hub name must be 100 characters or fewer'),
  latitude: numericField('Latitude', { min: -90, max: 90 }),
  longitude: numericField('Longitude', { min: -180, max: 180 }),
});

export type CreateHubValues = z.infer<typeof createHubSchema>;

// ---------------------------------------------------------------------------
// 6. IoT Cooling Alert Webhook Form
// ---------------------------------------------------------------------------
export const iotAlertSchema = z.object({
  truckId: z.string().min(1, 'Please select a target truck'),
  temperatureC: numericField('Observed Temp (°C)', { min: -60, max: 80 }),
  safeWindowMinutes: numericField('Safe Window (min)', {
    min: 1,
    max: 1440,
    integer: true,
  }),
  provider: z
    .string()
    .trim()
    .min(2, 'IoT provider must be at least 2 characters')
    .max(60, 'IoT provider must be 60 characters or fewer'),
  externalEventId: z
    .string()
    .trim()
    .min(3, 'External event ID must be at least 3 characters')
    .max(120, 'External event ID must be 120 characters or fewer'),
});

export type IotAlertValues = z.infer<typeof iotAlertSchema>;

// ---------------------------------------------------------------------------
// 7. Dispatcher Decision Controls Form
// ---------------------------------------------------------------------------
export const dispatcherDecisionSchema = z.object({
  dispatcherRef: z
    .string()
    .trim()
    .min(2, 'Dispatcher reference must be at least 2 characters')
    .max(80, 'Dispatcher reference must be 80 characters or fewer'),
  dispatchReason: z
    .string()
    .trim()
    .min(5, 'Provide a brief decision note (at least 5 characters)')
    .max(300, 'Decision note must be 300 characters or fewer'),
});

export type DispatcherDecisionValues = z.infer<typeof dispatcherDecisionSchema>;
