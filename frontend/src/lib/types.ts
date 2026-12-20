export interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
  code?: string;
  violations?: string[];
  details?: Record<string, unknown>;
}

export interface HealthData {
  status: string;
  service: string;
  timestamp: string;
  dependencies: {
    postgresql: string;
    redis: string;
  };
}

export interface TemperatureZone {
  id: string;
  code: string;
  name: string;
  minTempC: number;
  maxTempC: number;
  description?: string | null;
}

export interface Hub {
  id: string;
  code: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
}

export interface RouteSegment {
  id: string;
  routeId: string;
  fromHubId: string;
  toHubId: string;
  sequence: number;
  distanceKm: number;
  estimatedMin: number;
  fromHub?: Hub;
  toHub?: Hub;
}

export interface Route {
  id: string;
  code: string;
  name: string;
  originHubId: string;
  destinationHubId: string;
  totalDistanceKm: number;
  originHub?: Hub;
  destinationHub?: Hub;
  segments: RouteSegment[];
}

export interface Compartment {
  id: string;
  truckId: string;
  zoneId: string;
  label: string;
  minTempC: number;
  maxTempC: number;
  palletCapacity: number;
  zone?: TemperatureZone;
}

export interface CapacityBucketRaw {
  id: string;
  journeyId: string;
  routeSegmentId: string;
  compartmentId: string;
  totalPallets: number;
  reservedPallets: number;
  version: number;
  routeSegment?: RouteSegment;
  compartment?: Compartment;
}

export interface TruckJourney {
  id: string;
  truckId: string;
  routeId: string;
  status: string;
  currentSeq: number;
  departureAt: string;
  arrivalAt: string;
  route?: Route;
  truck?: Truck;
  capacityBuckets?: CapacityBucketRaw[];
}

export interface Truck {
  id: string;
  registrationNumber: string;
  code: string;
  carrierName: string;
  status: 'ACTIVE' | 'DISRUPTED' | 'MAINTENANCE' | 'INACTIVE';
  currentLat: number | null;
  currentLng: number | null;
  avgSpeedKmh: number;
  compartments: Compartment[];
  journeys?: TruckJourney[];
  disruptions?: Disruption[];
  temperatureReadings?: TemperatureReading[];
}

export interface TemperatureReading {
  id: string;
  truckId: string;
  compartment: string | null;
  temperatureC: number;
  latitude: number | null;
  longitude: number | null;
  isAnomaly: boolean;
  recordedAt: string;
}

export interface CapacityMatrixRow {
  bucketId: string;
  truckId: string;
  truckCode: string;
  truckStatus: string;
  journeyId: string;
  journeyStatus: string;
  routeCode: string;
  segmentSeq: number;
  fromHub: string;
  toHub: string;
  compartmentId: string;
  compartmentLabel: string;
  zoneCode: string;
  minTempC: number;
  maxTempC: number;
  totalPallets: number;
  reservedPallets: number;
  availablePallets: number;
  utilizationPct: number;
  version: number;
}

export interface AllocationSegment {
  id: string;
  routeSegmentId: string;
  capacityBucketId: string;
  palletQuantity: number;
  routeSegment?: RouteSegment;
}

export interface BookingAllocation {
  id: string;
  shipmentId: string;
  journeyId: string;
  compartmentId: string;
  palletQuantity: number;
  status: string;
  isRescue: boolean;
  compartment?: Compartment;
  journey?: TruckJourney;
  segments?: AllocationSegment[];
}

export interface Shipment {
  id: string;
  externalShipmentId?: string | null;
  referenceCode: string;
  customerName: string;
  cargoType: string;
  originHubId: string;
  destinationHubId: string;
  tempMinC: number;
  tempMaxC: number;
  palletQuantity: number;
  allowSplit: boolean;
  spoilageDeadlineAt: string;
  status: string;
  createdAt: string;
  originHub?: Hub;
  destinationHub?: Hub;
  allocations: BookingAllocation[];
}

export interface RescueCandidate {
  id: string;
  rescuePlanId: string;
  truckId: string;
  compartmentId: string;
  journeyId: string | null;
  isEligible: boolean;
  isSelected: boolean;
  temperatureCompatible: boolean;
  routeCompatible: boolean;
  availablePallets: number;
  requiredPallets: number;
  distanceKm: number;
  estimatedArrivalMin: number;
  safeWindowMin: number;
  etaScore: number | null;
  capacityScore: number | null;
  routeScore: number | null;
  totalScore: number | null;
  rejectionReason: string | null;
  rationale: string | null;
  truck?: Truck;
  compartment?: Compartment;
}

export interface DispatchDecision {
  id: string;
  rescuePlanId: string;
  disruptionId: string;
  dispatcherRef: string;
  decision: 'APPROVE' | 'REJECT' | 'OVERRIDE';
  expectedVersion: number;
  resultingVersion: number;
  overrideReason: string | null;
  createdAt: string;
}

export interface RescuePlan {
  id: string;
  disruptionId: string;
  referenceCode: string;
  status: 'PENDING' | 'APPROVED' | 'DISPATCHED' | 'REJECTED' | 'SUPERSEDED';
  algorithmVersion: string;
  aiExplanation: string;
  recommendedScore: number | null;
  totalPallets: number;
  createdAt: string;
  disruptionVersion?: number;
  candidates: RescueCandidate[];
  decisions?: DispatchDecision[];
}

export interface Disruption {
  id: string;
  referenceCode: string;
  truckId: string;
  type: 'COOLING_FAILURE' | 'TEMPERATURE_EXCURSION' | 'BREAKDOWN' | 'TRAFFIC_DELAY';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'TRIAGING' | 'RESCUE_PROPOSED' | 'RESCUE_DISPATCHED' | 'RESOLVED' | 'CANCELLED';
  summary: string;
  currentLat: number | null;
  currentLng: number | null;
  observedTempC: number | null;
  safeWindowMinutes: number;
  version: number;
  affectedPallets: number;
  createdAt: string;
  truck?: Truck;
  rescuePlans: RescuePlan[];
}

export interface AuditLogEntry {
  id: string;
  actorRef: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface OutboxEventEntry {
  id: string;
  eventType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  publishedAt: string | null;
}

export interface LiveStreamEvent {
  id: string;
  eventType: string;
  aggregateId?: string;
  payload?: Record<string, unknown>;
  publishedAt: string;
}
