import type {
  ApiEnvelope,
  AuditLogEntry,
  CapacityMatrixRow,
  Disruption,
  Hub,
  OutboxEventEntry,
  Route,
  Shipment,
  TemperatureZone,
  Truck,
} from '@/lib/types';

const SERVER_API_BASE_URL =
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1';

const SERVER_FETCH_TIMEOUT_MS = 2500;

async function fetchServerData<T>(path: string, fallback: T): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SERVER_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(`${SERVER_API_BASE_URL}${path}`, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) return fallback;

    const json = (await res.json()) as Partial<ApiEnvelope<T>>;
    return (json?.data ?? fallback) as T;
  } catch {

    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}

export const getServerTrucks = () => fetchServerData<Truck[]>('/fleet/trucks', []);
export const getServerZones = () => fetchServerData<TemperatureZone[]>('/fleet/zones', []);
export const getServerHubs = () => fetchServerData<Hub[]>('/routes/hubs', []);
export const getServerRoutes = () => fetchServerData<Route[]>('/routes', []);
export const getServerCapacityAvailability = () =>
  fetchServerData<CapacityMatrixRow[]>('/capacity/availability', []);
export const getServerBookings = () => fetchServerData<Shipment[]>('/bookings', []);
export const getServerDisruptions = () => fetchServerData<Disruption[]>('/disruptions', []);
export const getServerAuditLogs = (limit = 150) =>
  fetchServerData<AuditLogEntry[]>(`/audit?limit=${limit}`, []);
export const getServerOutboxEvents = (limit = 150) =>
  fetchServerData<OutboxEventEntry[]>(`/audit/outbox?limit=${limit}`, []);
