import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { API_BASE_URL } from '@/lib/raw-api';
import type {
  ApiEnvelope,
  AuditLogEntry,
  CapacityMatrixRow,
  Disruption,
  HealthData,
  Hub,
  OutboxEventEntry,
  RescuePlan,
  Route,
  Shipment,
  TemperatureZone,
  Truck,
  TruckJourney,
} from '@/lib/types';

export const coldChainApi = createApi({
  reducerPath: 'coldChainApi',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
    prepareHeaders: (headers) => {
      headers.set('Content-Type', 'application/json');
      return headers;
    },
  }),
  tagTypes: [
    'Health',
    'Zones',
    'Trucks',
    'Hubs',
    'Routes',
    'Journeys',
    'Capacity',
    'Bookings',
    'Disruptions',
    'RescuePlans',
    'Audit',
    'Outbox',
  ],
  endpoints: (builder) => ({
    // Health
    getHealth: builder.query<ApiEnvelope<HealthData>, void>({
      query: () => '/health',
      providesTags: ['Health'],
    }),

    // Fleet & Temperature Zones
    getZones: builder.query<ApiEnvelope<TemperatureZone[]>, void>({
      query: () => '/fleet/zones',
      providesTags: ['Zones'],
    }),
    createZone: builder.mutation<
      ApiEnvelope<TemperatureZone>,
      { code: string; name: string; minTempC: number; maxTempC: number; description?: string }
    >({
      query: (body) => ({ url: '/fleet/zones', method: 'POST', body }),
      invalidatesTags: ['Zones', 'Audit'],
    }),
    getTrucks: builder.query<ApiEnvelope<Truck[]>, void>({
      query: () => '/fleet/trucks',
      providesTags: ['Trucks'],
    }),
    getTruckById: builder.query<ApiEnvelope<Truck>, string>({
      query: (id) => `/fleet/trucks/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Trucks', id }],
    }),
    createTruck: builder.mutation<
      ApiEnvelope<Truck>,
      {
        registrationNumber: string;
        code: string;
        carrierName: string;
        currentLat?: number;
        currentLng?: number;
        avgSpeedKmh?: number;
        compartments: Array<{
          zoneId: string;
          label: string;
          minTempC: number;
          maxTempC: number;
          palletCapacity: number;
        }>;
      }
    >({
      query: (body) => ({ url: '/fleet/trucks', method: 'POST', body }),
      invalidatesTags: ['Trucks', 'Capacity', 'Audit'],
    }),
    updateTruckStatus: builder.mutation<
      ApiEnvelope<Truck>,
      { id: string; status: Truck['status']; reason?: string; currentLat?: number; currentLng?: number }
    >({
      query: ({ id, ...body }) => ({ url: `/fleet/trucks/${id}/status`, method: 'PATCH', body }),
      invalidatesTags: ['Trucks', 'Capacity', 'Audit', 'Outbox'],
    }),
    deleteTruck: builder.mutation<
      ApiEnvelope<{ id: string; code: string; deleted: boolean }>,
      string
    >({
      query: (id) => ({ url: `/fleet/trucks/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Trucks', 'Journeys', 'Capacity', 'Audit', 'Outbox'],
    }),

    // Hubs, Routes & Journeys
    getHubs: builder.query<ApiEnvelope<Hub[]>, void>({
      query: () => '/routes/hubs',
      providesTags: ['Hubs'],
    }),
    createHub: builder.mutation<
      ApiEnvelope<Hub>,
      { code: string; name: string; city: string; latitude: number; longitude: number }
    >({
      query: (body) => ({ url: '/routes/hubs', method: 'POST', body }),
      invalidatesTags: ['Hubs', 'Routes'],
    }),
    getRoutes: builder.query<ApiEnvelope<Route[]>, void>({
      query: () => '/routes',
      providesTags: ['Routes'],
    }),
    createRoute: builder.mutation<
      ApiEnvelope<Route>,
      {
        code: string;
        name: string;
        originHubId: string;
        destinationHubId: string;
        segments: Array<{
          fromHubId: string;
          toHubId: string;
          sequence: number;
          distanceKm: number;
          estimatedMin: number;
        }>;
      }
    >({
      query: (body) => ({ url: '/routes', method: 'POST', body }),
      invalidatesTags: ['Routes'],
    }),
    deleteRoute: builder.mutation<
      ApiEnvelope<{ id: string; code: string; deleted: boolean }>,
      string
    >({
      query: (id) => ({ url: `/routes/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Routes', 'Journeys', 'Capacity', 'Audit', 'Outbox'],
    }),
    getJourneys: builder.query<ApiEnvelope<TruckJourney[]>, void>({
      query: () => '/routes/journeys',
      providesTags: ['Journeys'],
    }),
    createJourney: builder.mutation<
      ApiEnvelope<TruckJourney>,
      {
        truckId: string;
        routeId: string;
        departureAt: string;
        arrivalAt: string;
        status?: string;
      }
    >({
      query: (body) => ({ url: '/routes/journeys', method: 'POST', body }),
      invalidatesTags: ['Journeys', 'Trucks', 'Capacity', 'Audit'],
    }),

    // Capacity Engine
    getCapacityAvailability: builder.query<
      ApiEnvelope<CapacityMatrixRow[]>,
      void
    >({
      query: () => '/capacity/availability',
      providesTags: ['Capacity'],
    }),
    getTruckCapacity: builder.query<
      ApiEnvelope<
        Array<{
          bucketId: string;
          journeyId: string;
          routeCode: string;
          segment: string;
          sequence: number;
          compartmentLabel: string;
          zoneCode: string;
          tempRangeC: string;
          totalPallets: number;
          reservedPallets: number;
          availablePallets: number;
          version: number;
        }>
      >,
      string
    >({
      query: (id) => `/capacity/trucks/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Capacity', id }],
    }),

    // Bookings
    getBookings: builder.query<ApiEnvelope<Shipment[]>, void>({
      query: () => '/bookings',
      providesTags: ['Bookings'],
    }),
    getBookingById: builder.query<ApiEnvelope<Shipment>, string>({
      query: (id) => `/bookings/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Bookings', id }],
    }),
    cancelBooking: builder.mutation<
      ApiEnvelope<Shipment>,
      { id: string; reason?: string }
    >({
      query: ({ id, reason }) => ({
        url: `/bookings/${id}/cancel`,
        method: 'POST',
        body: { reason: reason || 'Cancelled from Operations Console' },
      }),
      invalidatesTags: ['Bookings', 'Capacity', 'Trucks', 'Audit', 'Outbox'],
    }),

    // Disruptions & Webhooks
    getDisruptions: builder.query<ApiEnvelope<Disruption[]>, void>({
      query: () => '/disruptions',
      providesTags: ['Disruptions'],
    }),
    getDisruptionById: builder.query<ApiEnvelope<Disruption>, string>({
      query: (id) => `/disruptions/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'Disruptions', id }],
    }),
    generateRescuePlan: builder.mutation<ApiEnvelope<RescuePlan>, string>({
      query: (disruptionId) => ({
        url: `/disruptions/${disruptionId}/rescue-plans`,
        method: 'POST',
      }),
      invalidatesTags: ['Disruptions', 'RescuePlans', 'Audit', 'Outbox'],
    }),
    getRescuePlanById: builder.query<ApiEnvelope<RescuePlan>, string>({
      query: (id) => `/rescue-plans/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'RescuePlans', id }],
    }),

    // Audit & Outbox
    getAuditLogs: builder.query<
      ApiEnvelope<AuditLogEntry[]>,
      { entityType?: string; action?: string; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params && params.entityType) sp.set('entityType', params.entityType);
        if (params && params.action) sp.set('action', params.action);
        sp.set('limit', String((params && params.limit) || 100));
        return `/audit?${sp.toString()}`;
      },
      providesTags: ['Audit'],
    }),
    getOutboxEvents: builder.query<
      ApiEnvelope<OutboxEventEntry[]>,
      { pendingOnly?: boolean; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams();
        if (params && params.pendingOnly) sp.set('pendingOnly', 'true');
        sp.set('limit', String((params && params.limit) || 100));
        return `/audit/outbox?${sp.toString()}`;
      },
      providesTags: ['Outbox'],
    }),
  }),
});

export const {
  useGetHealthQuery,
  useGetZonesQuery,
  useCreateZoneMutation,
  useGetTrucksQuery,
  useGetTruckByIdQuery,
  useCreateTruckMutation,
  useUpdateTruckStatusMutation,
  useDeleteTruckMutation,
  useGetHubsQuery,
  useCreateHubMutation,
  useGetRoutesQuery,
  useCreateRouteMutation,
  useDeleteRouteMutation,
  useGetJourneysQuery,
  useCreateJourneyMutation,
  useGetCapacityAvailabilityQuery,
  useGetTruckCapacityQuery,
  useGetBookingsQuery,
  useGetBookingByIdQuery,
  useCancelBookingMutation,
  useGetDisruptionsQuery,
  useGetDisruptionByIdQuery,
  useGenerateRescuePlanMutation,
  useGetRescuePlanByIdQuery,
  useGetAuditLogsQuery,
  useGetOutboxEventsQuery,
} = coldChainApi;
