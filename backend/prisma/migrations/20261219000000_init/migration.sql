-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TruckStatus" AS ENUM ('ACTIVE', 'DISRUPTED', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "JourneyStatus" AS ENUM ('SCHEDULED', 'IN_TRANSIT', 'DISRUPTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('CONFIRMED', 'IN_TRANSIT', 'AFFECTED', 'RESCUED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('RESERVED', 'IN_TRANSIT', 'AFFECTED', 'RESCUED', 'RELEASED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "IdempotencyStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "WebhookStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "DisruptionType" AS ENUM ('COOLING_FAILURE', 'TEMPERATURE_EXCURSION', 'BREAKDOWN', 'TRAFFIC_DELAY');

-- CreateEnum
CREATE TYPE "DisruptionSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "DisruptionStatus" AS ENUM ('OPEN', 'TRIAGING', 'RESCUE_PROPOSED', 'RESCUE_DISPATCHED', 'RESOLVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RescuePlanStatus" AS ENUM ('PENDING', 'APPROVED', 'DISPATCHED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DispatchDecisionType" AS ENUM ('APPROVE', 'REJECT', 'OVERRIDE');

-- CreateTable
CREATE TABLE "temperature_zones" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "min_temp_c" DOUBLE PRECISION NOT NULL,
    "max_temp_c" DOUBLE PRECISION NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "temperature_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trucks" (
    "id" UUID NOT NULL,
    "registration_number" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "carrier_name" TEXT NOT NULL,
    "status" "TruckStatus" NOT NULL DEFAULT 'ACTIVE',
    "current_lat" DOUBLE PRECISION,
    "current_lng" DOUBLE PRECISION,
    "avg_speed_kmh" DOUBLE PRECISION NOT NULL DEFAULT 55,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "trucks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "truck_compartments" (
    "id" UUID NOT NULL,
    "truck_id" UUID NOT NULL,
    "zone_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "min_temp_c" DOUBLE PRECISION NOT NULL,
    "max_temp_c" DOUBLE PRECISION NOT NULL,
    "pallet_capacity" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "truck_compartments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hubs" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hubs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routes" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "origin_hub_id" UUID NOT NULL,
    "destination_hub_id" UUID NOT NULL,
    "total_distance_km" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_segments" (
    "id" UUID NOT NULL,
    "route_id" UUID NOT NULL,
    "from_hub_id" UUID NOT NULL,
    "to_hub_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "distance_km" DOUBLE PRECISION NOT NULL,
    "estimated_min" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "truck_journeys" (
    "id" UUID NOT NULL,
    "truck_id" UUID NOT NULL,
    "route_id" UUID NOT NULL,
    "status" "JourneyStatus" NOT NULL DEFAULT 'IN_TRANSIT',
    "current_seq" INTEGER NOT NULL DEFAULT 1,
    "departure_at" TIMESTAMP(3) NOT NULL,
    "arrival_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "truck_journeys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capacity_buckets" (
    "id" UUID NOT NULL,
    "journey_id" UUID NOT NULL,
    "route_segment_id" UUID NOT NULL,
    "compartment_id" UUID NOT NULL,
    "total_pallets" INTEGER NOT NULL,
    "reserved_pallets" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "capacity_buckets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "external_shipment_id" TEXT,
    "reference_code" TEXT NOT NULL,
    "customer_name" TEXT NOT NULL,
    "cargo_type" TEXT NOT NULL,
    "origin_hub_id" UUID NOT NULL,
    "destination_hub_id" UUID NOT NULL,
    "temp_min_c" DOUBLE PRECISION NOT NULL,
    "temp_max_c" DOUBLE PRECISION NOT NULL,
    "pallet_quantity" INTEGER NOT NULL,
    "allow_split" BOOLEAN NOT NULL DEFAULT true,
    "spoilage_deadline_at" TIMESTAMP(3) NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'CONFIRMED',
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_allocations" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "journey_id" UUID NOT NULL,
    "compartment_id" UUID NOT NULL,
    "pallet_quantity" INTEGER NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'RESERVED',
    "is_rescue" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_allocation_segments" (
    "id" UUID NOT NULL,
    "allocation_id" UUID NOT NULL,
    "route_segment_id" UUID NOT NULL,
    "capacity_bucket_id" UUID NOT NULL,
    "pallet_quantity" INTEGER NOT NULL,

    CONSTRAINT "booking_allocation_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'PROCESSING',
    "response_status" INTEGER,
    "response_body" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_events" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "external_event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WebhookStatus" NOT NULL DEFAULT 'RECEIVED',
    "result_ref_id" TEXT,
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "temperature_readings" (
    "id" UUID NOT NULL,
    "truck_id" UUID NOT NULL,
    "compartment" TEXT,
    "temperature_c" DOUBLE PRECISION NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "is_anomaly" BOOLEAN NOT NULL DEFAULT false,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "temperature_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disruptions" (
    "id" UUID NOT NULL,
    "reference_code" TEXT NOT NULL,
    "truck_id" UUID NOT NULL,
    "type" "DisruptionType" NOT NULL,
    "severity" "DisruptionSeverity" NOT NULL,
    "status" "DisruptionStatus" NOT NULL DEFAULT 'OPEN',
    "summary" TEXT NOT NULL,
    "current_lat" DOUBLE PRECISION,
    "current_lng" DOUBLE PRECISION,
    "observed_temp_c" DOUBLE PRECISION,
    "safe_window_minutes" INTEGER NOT NULL DEFAULT 120,
    "version" INTEGER NOT NULL DEFAULT 1,
    "affected_pallets" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "disruptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rescue_plans" (
    "id" UUID NOT NULL,
    "disruption_id" UUID NOT NULL,
    "reference_code" TEXT NOT NULL,
    "status" "RescuePlanStatus" NOT NULL DEFAULT 'PENDING',
    "algorithm_version" TEXT NOT NULL DEFAULT 'local-deterministic-v1',
    "ai_explanation" TEXT NOT NULL,
    "recommended_score" DOUBLE PRECISION,
    "total_pallets" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rescue_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rescue_candidates" (
    "id" UUID NOT NULL,
    "rescue_plan_id" UUID NOT NULL,
    "truck_id" UUID NOT NULL,
    "compartment_id" UUID NOT NULL,
    "journey_id" UUID,
    "is_eligible" BOOLEAN NOT NULL,
    "is_selected" BOOLEAN NOT NULL DEFAULT false,
    "temperature_compatible" BOOLEAN NOT NULL,
    "route_compatible" BOOLEAN NOT NULL,
    "available_pallets" INTEGER NOT NULL,
    "required_pallets" INTEGER NOT NULL,
    "distance_km" DOUBLE PRECISION NOT NULL,
    "estimated_arrival_min" INTEGER NOT NULL,
    "safe_window_min" INTEGER NOT NULL,
    "eta_score" DOUBLE PRECISION,
    "capacity_score" DOUBLE PRECISION,
    "route_score" DOUBLE PRECISION,
    "total_score" DOUBLE PRECISION,
    "rejection_reason" TEXT,
    "rationale" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rescue_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rescue_allocations" (
    "id" UUID NOT NULL,
    "rescue_plan_id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "truck_id" UUID NOT NULL,
    "journey_id" UUID NOT NULL,
    "compartment_id" UUID NOT NULL,
    "pallet_quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rescue_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispatch_decisions" (
    "id" UUID NOT NULL,
    "rescue_plan_id" UUID NOT NULL,
    "disruption_id" UUID NOT NULL,
    "dispatcher_ref" TEXT NOT NULL,
    "decision" "DispatchDecisionType" NOT NULL,
    "expected_version" INTEGER NOT NULL,
    "resulting_version" INTEGER NOT NULL,
    "override_reason" TEXT,
    "previous_candidate_id" UUID,
    "selected_candidate_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispatch_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_ref" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMP(3),

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "temperature_zones_code_key" ON "temperature_zones"("code");

-- CreateIndex
CREATE UNIQUE INDEX "trucks_registration_number_key" ON "trucks"("registration_number");

-- CreateIndex
CREATE UNIQUE INDEX "trucks_code_key" ON "trucks"("code");

-- CreateIndex
CREATE INDEX "truck_compartments_truck_id_idx" ON "truck_compartments"("truck_id");

-- CreateIndex
CREATE INDEX "truck_compartments_zone_id_idx" ON "truck_compartments"("zone_id");

-- CreateIndex
CREATE UNIQUE INDEX "truck_compartments_truck_id_label_key" ON "truck_compartments"("truck_id", "label");

-- CreateIndex
CREATE UNIQUE INDEX "hubs_code_key" ON "hubs"("code");

-- CreateIndex
CREATE UNIQUE INDEX "routes_code_key" ON "routes"("code");

-- CreateIndex
CREATE INDEX "route_segments_from_hub_id_to_hub_id_idx" ON "route_segments"("from_hub_id", "to_hub_id");

-- CreateIndex
CREATE UNIQUE INDEX "route_segments_route_id_sequence_key" ON "route_segments"("route_id", "sequence");

-- CreateIndex
CREATE INDEX "truck_journeys_truck_id_status_idx" ON "truck_journeys"("truck_id", "status");

-- CreateIndex
CREATE INDEX "truck_journeys_route_id_status_idx" ON "truck_journeys"("route_id", "status");

-- CreateIndex
CREATE INDEX "capacity_buckets_route_segment_id_compartment_id_idx" ON "capacity_buckets"("route_segment_id", "compartment_id");

-- CreateIndex
CREATE INDEX "capacity_buckets_journey_id_idx" ON "capacity_buckets"("journey_id");

-- CreateIndex
CREATE UNIQUE INDEX "capacity_buckets_journey_id_route_segment_id_compartment_id_key" ON "capacity_buckets"("journey_id", "route_segment_id", "compartment_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_external_shipment_id_key" ON "shipments"("external_shipment_id");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_reference_code_key" ON "shipments"("reference_code");

-- CreateIndex
CREATE INDEX "shipments_status_idx" ON "shipments"("status");

-- CreateIndex
CREATE INDEX "shipments_origin_hub_id_destination_hub_id_idx" ON "shipments"("origin_hub_id", "destination_hub_id");

-- CreateIndex
CREATE INDEX "booking_allocations_shipment_id_idx" ON "booking_allocations"("shipment_id");

-- CreateIndex
CREATE INDEX "booking_allocations_journey_id_status_idx" ON "booking_allocations"("journey_id", "status");

-- CreateIndex
CREATE INDEX "booking_allocation_segments_capacity_bucket_id_idx" ON "booking_allocation_segments"("capacity_bucket_id");

-- CreateIndex
CREATE UNIQUE INDEX "booking_allocation_segments_allocation_id_capacity_bucket_i_key" ON "booking_allocation_segments"("allocation_id", "capacity_bucket_id");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_scope_key_key" ON "idempotency_keys"("scope", "key");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_events_provider_external_event_id_key" ON "webhook_events"("provider", "external_event_id");

-- CreateIndex
CREATE INDEX "temperature_readings_truck_id_recorded_at_idx" ON "temperature_readings"("truck_id", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "disruptions_reference_code_key" ON "disruptions"("reference_code");

-- CreateIndex
CREATE INDEX "disruptions_truck_id_status_idx" ON "disruptions"("truck_id", "status");

-- CreateIndex
CREATE INDEX "disruptions_status_idx" ON "disruptions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "rescue_plans_reference_code_key" ON "rescue_plans"("reference_code");

-- CreateIndex
CREATE INDEX "rescue_plans_disruption_id_status_idx" ON "rescue_plans"("disruption_id", "status");

-- CreateIndex
CREATE INDEX "rescue_candidates_rescue_plan_id_is_eligible_idx" ON "rescue_candidates"("rescue_plan_id", "is_eligible");

-- CreateIndex
CREATE INDEX "rescue_allocations_rescue_plan_id_idx" ON "rescue_allocations"("rescue_plan_id");

-- CreateIndex
CREATE INDEX "dispatch_decisions_disruption_id_created_at_idx" ON "dispatch_decisions"("disruption_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE INDEX "outbox_events_published_at_created_at_idx" ON "outbox_events"("published_at", "created_at");

-- AddForeignKey
ALTER TABLE "truck_compartments" ADD CONSTRAINT "truck_compartments_truck_id_fkey" FOREIGN KEY ("truck_id") REFERENCES "trucks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "truck_compartments" ADD CONSTRAINT "truck_compartments_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "temperature_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_origin_hub_id_fkey" FOREIGN KEY ("origin_hub_id") REFERENCES "hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_destination_hub_id_fkey" FOREIGN KEY ("destination_hub_id") REFERENCES "hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segments" ADD CONSTRAINT "route_segments_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segments" ADD CONSTRAINT "route_segments_from_hub_id_fkey" FOREIGN KEY ("from_hub_id") REFERENCES "hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_segments" ADD CONSTRAINT "route_segments_to_hub_id_fkey" FOREIGN KEY ("to_hub_id") REFERENCES "hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "truck_journeys" ADD CONSTRAINT "truck_journeys_truck_id_fkey" FOREIGN KEY ("truck_id") REFERENCES "trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "truck_journeys" ADD CONSTRAINT "truck_journeys_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_buckets" ADD CONSTRAINT "capacity_buckets_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "truck_journeys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_buckets" ADD CONSTRAINT "capacity_buckets_route_segment_id_fkey" FOREIGN KEY ("route_segment_id") REFERENCES "route_segments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capacity_buckets" ADD CONSTRAINT "capacity_buckets_compartment_id_fkey" FOREIGN KEY ("compartment_id") REFERENCES "truck_compartments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_origin_hub_id_fkey" FOREIGN KEY ("origin_hub_id") REFERENCES "hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_destination_hub_id_fkey" FOREIGN KEY ("destination_hub_id") REFERENCES "hubs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_allocations" ADD CONSTRAINT "booking_allocations_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_allocations" ADD CONSTRAINT "booking_allocations_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "truck_journeys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_allocations" ADD CONSTRAINT "booking_allocations_compartment_id_fkey" FOREIGN KEY ("compartment_id") REFERENCES "truck_compartments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_allocation_segments" ADD CONSTRAINT "booking_allocation_segments_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "booking_allocations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_allocation_segments" ADD CONSTRAINT "booking_allocation_segments_route_segment_id_fkey" FOREIGN KEY ("route_segment_id") REFERENCES "route_segments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_allocation_segments" ADD CONSTRAINT "booking_allocation_segments_capacity_bucket_id_fkey" FOREIGN KEY ("capacity_bucket_id") REFERENCES "capacity_buckets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "temperature_readings" ADD CONSTRAINT "temperature_readings_truck_id_fkey" FOREIGN KEY ("truck_id") REFERENCES "trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disruptions" ADD CONSTRAINT "disruptions_truck_id_fkey" FOREIGN KEY ("truck_id") REFERENCES "trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_plans" ADD CONSTRAINT "rescue_plans_disruption_id_fkey" FOREIGN KEY ("disruption_id") REFERENCES "disruptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_candidates" ADD CONSTRAINT "rescue_candidates_rescue_plan_id_fkey" FOREIGN KEY ("rescue_plan_id") REFERENCES "rescue_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_candidates" ADD CONSTRAINT "rescue_candidates_truck_id_fkey" FOREIGN KEY ("truck_id") REFERENCES "trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_candidates" ADD CONSTRAINT "rescue_candidates_compartment_id_fkey" FOREIGN KEY ("compartment_id") REFERENCES "truck_compartments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_allocations" ADD CONSTRAINT "rescue_allocations_rescue_plan_id_fkey" FOREIGN KEY ("rescue_plan_id") REFERENCES "rescue_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_allocations" ADD CONSTRAINT "rescue_allocations_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_allocations" ADD CONSTRAINT "rescue_allocations_truck_id_fkey" FOREIGN KEY ("truck_id") REFERENCES "trucks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_allocations" ADD CONSTRAINT "rescue_allocations_journey_id_fkey" FOREIGN KEY ("journey_id") REFERENCES "truck_journeys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rescue_allocations" ADD CONSTRAINT "rescue_allocations_compartment_id_fkey" FOREIGN KEY ("compartment_id") REFERENCES "truck_compartments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispatch_decisions" ADD CONSTRAINT "dispatch_decisions_rescue_plan_id_fkey" FOREIGN KEY ("rescue_plan_id") REFERENCES "rescue_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================================
-- CUSTOM POSTGRESQL CONCURRENCY & SAFETY INVARIANTS
-- ============================================================================

-- Ensure capacity buckets can never oversell or go negative
ALTER TABLE "capacity_buckets"
  ADD CONSTRAINT "chk_capacity_buckets_bounds"
  CHECK ("reserved_pallets" >= 0 AND "reserved_pallets" <= "total_pallets");

-- Ensure valid temperature intervals everywhere
ALTER TABLE "temperature_zones"
  ADD CONSTRAINT "chk_temperature_zones_range"
  CHECK ("min_temp_c" <= "max_temp_c");

ALTER TABLE "truck_compartments"
  ADD CONSTRAINT "chk_truck_compartments_range"
  CHECK ("min_temp_c" <= "max_temp_c");

ALTER TABLE "shipments"
  ADD CONSTRAINT "chk_shipments_temp_range"
  CHECK ("temp_min_c" <= "temp_max_c");

-- Ensure positive pallet quantities
ALTER TABLE "truck_compartments"
  ADD CONSTRAINT "chk_truck_compartments_positive_capacity"
  CHECK ("pallet_capacity" > 0);

ALTER TABLE "shipments"
  ADD CONSTRAINT "chk_shipments_positive_pallets"
  CHECK ("pallet_quantity" > 0);

-- Guarantee at MOST ONE approved/dispatched rescue plan per disruption
CREATE UNIQUE INDEX "one_active_rescue_per_disruption"
  ON "rescue_plans" ("disruption_id")
  WHERE "status" IN ('APPROVED', 'DISPATCHED');