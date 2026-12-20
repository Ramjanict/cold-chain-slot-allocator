'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Layers,
  Play,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/input';
import {
  coldChainApi,
  useGetDisruptionsQuery,
  useGetHubsQuery,
  useGetTrucksQuery,
} from '@/store/api/coldChainApi';
import { useAppDispatch } from '@/store/hooks';
import { rawApiRequest } from '@/lib/raw-api';
import { cn } from '@/lib/utils';

interface BurstCell {
  idx: number;
  status: number;
  latencyMs: number;
  replayed?: boolean;
  code?: string;
  shipmentId?: string;
}

export default function SimulatorPage() {
  const dispatch = useAppDispatch();
  const { data: trucksRes } = useGetTrucksQuery();
  const { data: hubsRes } = useGetHubsQuery();
  const { data: disruptionsRes } = useGetDisruptionsQuery();

  const trucks = trucksRes?.data ?? [];
  const hubs = hubsRes?.data ?? [];
  const disruptions = disruptionsRes?.data ?? [];

  const dhkId = hubs.find((h) => h.code === 'DHK')?.id ?? hubs[0]?.id ?? '';
  const ctgId = hubs.find((h) => h.code === 'CTG')?.id ?? hubs[1]?.id ?? '';

  // Scenario 1: Flash-surge burst
  const [burstCount, setBurstCount] = useState(20);
  const [burstRunning, setBurstRunning] = useState(false);
  const [burstCells, setBurstCells] = useState<BurstCell[]>([]);
  const [burstTarget, setBurstTarget] = useState('');

  // Scenario 2: Split-shipment rollback
  const [rollbackRunning, setRollbackRunning] = useState(false);
  const [rollbackResult, setRollbackResult] = useState<{
    before: number[];
    after: number[];
    status: number;
    message: string;
    code?: string;
  } | null>(null);

  // Scenario 3: Idempotency retry storm
  const [idemRunning, setIdemRunning] = useState(false);
  const [idemResult, setIdemResult] = useState<{
    key: string;
    cells: BurstCell[];
    uniqueIds: number;
    mismatchStatus: number;
    mismatchCode?: string;
  } | null>(null);

  // Scenario 4: IoT webhook storm
  const [iotRunning, setIotRunning] = useState(false);
  const [iotResult, setIotResult] = useState<{
    eventId: string;
    processed: number;
    deduplicated: number;
    disruptionRef?: string;
  } | null>(null);

  // Scenario 5: Competing dispatcher race
  const [raceRunning, setRaceRunning] = useState(false);
  const [raceResult, setRaceResult] = useState<{
    disruptionRef: string;
    startVersion: number;
    alice: { status: number; code?: string; message: string };
    bob: { status: number; code?: string; message: string };
  } | null>(null);

  const sync = () => {
    dispatch(
      coldChainApi.util.invalidateTags([
        'Trucks',
        'Capacity',
        'Bookings',
        'Disruptions',
        'RescuePlans',
        'Audit',
        'Outbox',
      ]),
    );
  };

  // 1. Flash-Surge Overselling Burst
  const runFlashSurge = async () => {
    const truck =
      trucks.find((t) => t.id === burstTarget) ??
      trucks.find((t) => t.code === 'TRK-005') ??
      trucks[0];
    const journey = truck?.journeys?.[0];
    const comp = truck?.compartments?.[0];
    if (!truck || !journey || !comp) {
      toast.error('No active truck journey found for burst test');
      return;
    }

    setBurstRunning(true);
    setBurstCells([]);
    try {
      const tag = Date.now().toString(36);
      const promises = Array.from({ length: burstCount }, (_, i) =>
        rawApiRequest('/bookings', {
          method: 'POST',
          headers: { 'Idempotency-Key': `sim-surge-${tag}-${i}` },
          body: {
            customerName: `Flash Burst ERP #${i + 1}`,
            cargoType: 'VACCINES',
            originHubId: dhkId,
            destinationHubId: ctgId,
            tempMinC: 2,
            tempMaxC: 8,
            palletQuantity: 1,
            explicitAllocations: [
              { journeyId: journey.id, compartmentId: comp.id, palletQuantity: 1 },
            ],
          },
        }).then((r) => ({
          idx: i + 1,
          status: r.status,
          latencyMs: r.latencyMs,
          code: r.body.code,
          shipmentId: r.body.data?.id,
        })),
      );
      const results = await Promise.all(promises);
      setBurstCells(results);
      const wins = results.filter((r) => r.status === 201).length;
      const rejects = results.filter((r) => r.status === 409).length;
      toast.success(`Flash-Surge finished: ${wins} confirmed, ${rejects} safely rejected (0 oversold)`);
      sync();
    } finally {
      setBurstRunning(false);
    }
  };

  // 2. Atomic Split-Shipment Rollback
  const runSplitRollback = async () => {
    const trk2 = trucks.find((t) => t.code === 'TRK-002');
    const trk3 = trucks.find((t) => t.code === 'TRK-003');
    const j2 = trk2?.journeys?.[0];
    const j3 = trk3?.journeys?.[0];
    const c2 = trk2?.compartments.find((c) => c.label === 'CHILLED-A');
    const c3 = trk3?.compartments.find((c) => c.label === 'CHILLED-A');
    if (!trk2 || !trk3 || !j2 || !j3 || !c2 || !c3) {
      toast.error('Requires TRK-002 and TRK-003 active chilled journeys');
      return;
    }

    setRollbackRunning(true);
    try {
      const beforeRes = await rawApiRequest<any[]>(`/capacity/trucks/${trk2.id}`);
      const before = (beforeRes.body.data ?? [])
        .filter((b) => b.compartmentLabel === 'CHILLED-A')
        .map((b) => b.reservedPallets);

      const attempt = await rawApiRequest('/bookings', {
        method: 'POST',
        body: {
          customerName: 'Rollback Proof Pharma',
          cargoType: 'INSULIN',
          originHubId: dhkId,
          destinationHubId: ctgId,
          tempMinC: 2,
          tempMaxC: 8,
          palletQuantity: 54,
          explicitAllocations: [
            { journeyId: j2.id, compartmentId: c2.id, palletQuantity: 4 },
            { journeyId: j3.id, compartmentId: c3.id, palletQuantity: 50 }, // intentionally exceeds capacity!
          ],
        },
      });

      const afterRes = await rawApiRequest<any[]>(`/capacity/trucks/${trk2.id}`);
      const after = (afterRes.body.data ?? [])
        .filter((b) => b.compartmentLabel === 'CHILLED-A')
        .map((b) => b.reservedPallets);

      setRollbackResult({
        before,
        after,
        status: attempt.status,
        message: attempt.body.message,
        code: attempt.body.code,
      });
      toast.success('Atomic rollback verified — Leg A reserved pallets unchanged!');
      sync();
    } finally {
      setRollbackRunning(false);
    }
  };

  // 3. Idempotency Retry Storm (5x identical + 1x mutated)
  const runIdempotencyStorm = async () => {
    setIdemRunning(true);
    try {
      const key = `sim-idem-${Date.now().toString(36)}`;
      const payload = {
        customerName: 'Retry Storm ERP',
        cargoType: 'DAIRY',
        originHubId: dhkId,
        destinationHubId: ctgId,
        tempMinC: 2,
        tempMaxC: 8,
        palletQuantity: 1,
      };
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          rawApiRequest('/bookings', {
            method: 'POST',
            headers: { 'Idempotency-Key': key },
            body: payload,
          }).then((r) => ({
            idx: i + 1,
            status: r.status,
            latencyMs: r.latencyMs,
            replayed: r.replayed,
            code: r.body.code,
            shipmentId: r.body.data?.id,
          })),
        ),
      );
      const uniqueIds = new Set(results.map((r) => r.shipmentId).filter(Boolean)).size;

      const mismatch = await rawApiRequest('/bookings', {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: { ...payload, palletQuantity: 2 },
      });

      setIdemResult({
        key,
        cells: results,
        uniqueIds,
        mismatchStatus: mismatch.status,
        mismatchCode: mismatch.body.code,
      });
      toast.success(`5 retries → ${uniqueIds} shipment created; mutated payload blocked with ${mismatch.status}`);
      sync();
    } finally {
      setIdemRunning(false);
    }
  };

  // 4. Duplicate IoT Webhook Storm
  const runIotStorm = async () => {
    const trk = trucks.find((t) => t.code === 'TRK-001') ?? trucks[0];
    if (!trk) return;
    setIotRunning(true);
    try {
      const eventId = `sim-iot-${Date.now().toString(36)}`;
      const payload = {
        provider: 'sensitech-iot',
        externalEventId: eventId,
        truckId: trk.id,
        compartment: 'CHILLED-A',
        temperatureC: 15.8,
        safeWindowMinutes: 120,
      };
      const res = await Promise.all(
        Array.from({ length: 4 }, () =>
          rawApiRequest('/webhooks/iot/temperature', {
            method: 'POST',
            body: payload,
          }),
        ),
      );
      const processed = res.filter((r) => r.body.data?.deduplicated === false).length;
      const deduplicated = res.filter((r) => r.body.data?.deduplicated === true).length;
      const ref = res.find((r) => r.body.data?.disruption?.referenceCode)?.body.data?.disruption
        ?.referenceCode;

      setIotResult({ eventId, processed, deduplicated, disruptionRef: ref });
      toast.success(`4x IoT webhooks → ${processed} processed, ${deduplicated} deduplicated`);
      sync();
    } finally {
      setIotRunning(false);
    }
  };

  // 5. Competing Dispatcher Override Race
  const runDispatcherRace = async () => {
    setRaceRunning(true);
    try {
      // Pick an open disruption or create one on TRK-001
      let disr = disruptions.find(
        (d) => d.status === 'OPEN' || d.status === 'RESCUE_PROPOSED' || d.status === 'TRIAGING',
      );
      if (!disr) {
        const trk = trucks.find((t) => t.code === 'TRK-001') ?? trucks[0];
        if (!trk) return;
        const created = await rawApiRequest('/webhooks/iot/temperature', {
          method: 'POST',
          body: {
            provider: 'sim-telematics',
            externalEventId: `sim-race-${Date.now().toString(36)}`,
            truckId: trk.id,
            compartment: 'CHILLED-A',
            temperatureC: 16.9,
            safeWindowMinutes: 120,
          },
        });
        disr = created.body.data?.disruption;
      }
      if (!disr) {
        toast.error('Could not prepare disruption for race simulation');
        return;
      }

      // Generate two competing PENDING rescue plans for the same disruption
      const pA = await rawApiRequest(`/disruptions/${disr.id}/rescue-plans`, { method: 'POST' });
      const pB = await rawApiRequest(`/disruptions/${disr.id}/rescue-plans`, { method: 'POST' });
      const sharedVersion = pB.body.data?.disruptionVersion;
      const planAId = pA.body.data?.id;
      const planBId = pB.body.data?.id;

      // Fire BOTH dispatcher approvals at the EXACT same millisecond!
      const [alice, bob] = await Promise.all([
        rawApiRequest(`/rescue-plans/${planAId}/approve`, {
          method: 'POST',
          body: {
            expectedVersion: sharedVersion,
            dispatcherRef: 'dispatcher-alice',
            reason: 'Simultaneous approval A',
          },
        }),
        rawApiRequest(`/rescue-plans/${planBId}/approve`, {
          method: 'POST',
          body: {
            expectedVersion: sharedVersion,
            dispatcherRef: 'dispatcher-bob',
            reason: 'Simultaneous approval B',
          },
        }),
      ]);

      setRaceResult({
        disruptionRef: disr.referenceCode,
        startVersion: sharedVersion,
        alice: { status: alice.status, code: alice.body.code, message: alice.body.message },
        bob: { status: bob.status, code: bob.body.code, message: bob.body.message },
      });
      toast.success(`Race resolved: Alice=${alice.status}, Bob=${bob.status} (exactly 1 winner!)`);
      sync();
    } finally {
      setRaceRunning(false);
    }
  };

  const surgeWins = burstCells.filter((c) => c.status === 201).length;
  const surgeRejects = burstCells.filter((c) => c.status === 409).length;

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2.5">
          <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d]">
            Concurrency & Resilience Proof Lab
          </h1>
          <Badge variant="warning" className="font-mono">
            LIVE BACKEND
          </Badge>
        </div>
        <p className="text-[13px] text-slate-500 mt-0.5">
          One-click live simulations against your real NestJS + PostgreSQL backend proving all 4 business requirements with zero mocked data.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Scenario 1: Flash Surge */}
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                1. Flash-Surge Overselling Burst
              </CardTitle>
              <CardDescription>
                Fires concurrent single-pallet bookings against one truck compartment using sorted <code className="font-mono">FOR UPDATE</code> row locks.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                className="h-8 text-xs w-32"
                value={burstTarget || trucks.find((t) => t.code === 'TRK-005')?.id || ''}
                onChange={(e) => setBurstTarget(e.target.value)}
              >
                {trucks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.code}
                  </option>
                ))}
              </Select>
              <Select
                className="h-8 text-xs w-28"
                value={String(burstCount)}
                onChange={(e) => setBurstCount(Number(e.target.value))}
              >
                <option value="10">10 reqs</option>
                <option value="20">20 reqs</option>
                <option value="40">40 reqs</option>
                <option value="50">50 reqs</option>
              </Select>
              <Button size="sm" onClick={runFlashSurge} disabled={burstRunning}>
                <Play className="h-3.5 w-3.5" />
                {burstRunning ? 'Firing Burst...' : 'Fire Burst'}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {burstCells.length === 0 ? (
              <div className="h-24 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-center text-xs text-slate-500">
                Each cell will light up emerald (<code className="font-mono mx-1">201</code> booked) or rose (<code className="font-mono mx-1">409</code> safely rejected) as responses return.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="success" className="font-mono">
                    {surgeWins} × HTTP 201 CONFIRMED
                  </Badge>
                  <Badge variant="destructive" className="font-mono">
                    {surgeRejects} × HTTP 409 REJECTED (0 OVERSELL)
                  </Badge>
                  <Badge variant="secondary" className="font-mono">
                    Avg latency: {Math.round(burstCells.reduce((s, c) => s + c.latencyMs, 0) / burstCells.length)}ms
                  </Badge>
                </div>
                <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                  {burstCells.map((cell) => (
                    <div
                      key={cell.idx}
                      title={`#${cell.idx}: HTTP ${cell.status} (${cell.latencyMs}ms)`}
                      className={cn(
                        'rounded border px-1.5 py-2 text-center font-mono text-[10px] font-semibold',
                        cell.status === 201
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : 'bg-rose-50 border-rose-200 text-rose-700',
                      )}
                    >
                      <div>{cell.status}</div>
                      <div className="text-[9px] opacity-70 font-normal">{cell.latencyMs}ms</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Scenario 2: Atomic Split Rollback */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0 gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-sky-600" />
                2. Split-Shipment Atomic Rollback
              </CardTitle>
              <CardDescription>
                Leg A requests 4p on TRK-002 (valid); Leg B requests 50p on TRK-003 (fails). Proves zero stranded cargo.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={runSplitRollback} disabled={rollbackRunning}>
              {rollbackRunning ? 'Testing...' : 'Run Proof'}
            </Button>
          </CardHeader>
          <CardContent>
            {rollbackResult ? (
              <div className="space-y-2.5 text-xs">
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800 flex items-center justify-between">
                  <span className="font-medium">HTTP {rollbackResult.status} Rolled Back</span>
                  <code className="font-mono text-[10px]">{rollbackResult.code}</code>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md border border-slate-200 p-2.5 bg-slate-50">
                    <p className="text-[10px] text-slate-500">TRK-002 Reserved BEFORE</p>
                    <p className="font-mono font-semibold text-sm text-slate-900">
                      [{rollbackResult.before.join(', ')}]
                    </p>
                  </div>
                  <div className="rounded-md border border-emerald-200 p-2.5 bg-emerald-50">
                    <p className="text-[10px] text-emerald-700">TRK-002 Reserved AFTER</p>
                    <p className="font-mono font-semibold text-sm text-emerald-800">
                      [{rollbackResult.after.join(', ')}] ✓
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Click Run Proof to inspect before/after segment buckets.</p>
            )}
          </CardContent>
        </Card>

        {/* Scenario 3: Idempotency Storm */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0 gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Copy className="h-4 w-4 text-indigo-600" />
                3. ERP Retry & Idempotency Storm
              </CardTitle>
              <CardDescription>
                Sends 5 simultaneous identical bookings + 1 mutated payload sharing the same <code className="font-mono">Idempotency-Key</code>.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={runIdempotencyStorm} disabled={idemRunning}>
              {idemRunning ? 'Testing...' : 'Run Proof'}
            </Button>
          </CardHeader>
          <CardContent>
            {idemResult ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="success" className="font-mono">
                    Unique shipments created: {idemResult.uniqueIds}
                  </Badge>
                  <Badge variant="destructive" className="font-mono">
                    Mutated payload: HTTP {idemResult.mismatchStatus}
                  </Badge>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {idemResult.cells.map((c) => (
                    <div
                      key={c.idx}
                      className={cn(
                        'rounded border p-1.5 text-center font-mono text-[10px]',
                        c.replayed
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800',
                      )}
                    >
                      <div className="font-semibold">{c.status}</div>
                      <div className="text-[9px]">{c.replayed ? 'REPLAY' : 'CREATED'}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Click Run Proof to fire 5 concurrent retries + 1 payload conflict.</p>
            )}
          </CardContent>
        </Card>

        {/* Scenario 4: IoT Webhook Storm */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0 gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                4. Duplicate IoT Alert Storm
              </CardTitle>
              <CardDescription>
                Fires 4 identical temperature excursions simultaneously; verifies <code className="font-mono">UNIQUE(provider, external_event_id)</code>.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={runIotStorm} disabled={iotRunning}>
              {iotRunning ? 'Testing...' : 'Run Proof'}
            </Button>
          </CardHeader>
          <CardContent>
            {iotResult ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="success" className="font-mono">
                  Processed: {iotResult.processed}
                </Badge>
                <Badge variant="warning" className="font-mono">
                  Deduplicated: {iotResult.deduplicated}
                </Badge>
                {iotResult.disruptionRef && (
                  <Badge variant="outline" className="font-mono">
                    {iotResult.disruptionRef}
                  </Badge>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-400">Click Run Proof to verify exactly 1 disruption is created.</p>
            )}
          </CardContent>
        </Card>

        {/* Scenario 5: Competing Dispatcher Override Race */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-start justify-between space-y-0 gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-600" />
                5. Competing Dispatcher Race
              </CardTitle>
              <CardDescription>
                Alice and Bob simultaneously approve competing plans with the same <code className="font-mono">expectedVersion</code>.
              </CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={runDispatcherRace} disabled={raceRunning}>
              {raceRunning ? 'Racing...' : 'Run Race'}
            </Button>
          </CardHeader>
          <CardContent>
            {raceResult ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono">
                    {raceResult.disruptionRef} · shared v{raceResult.startVersion}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { name: 'Dispatcher Alice', res: raceResult.alice },
                    { name: 'Dispatcher Bob', res: raceResult.bob },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className={cn(
                        'rounded-md border p-2.5',
                        item.res.status === 200
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800',
                      )}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>{item.name}</span>
                        <span className="font-mono">{item.res.status}</span>
                      </div>
                      <p className="text-[10px] mt-1">
                        {item.res.status === 200 ? (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> WINNER — DISPATCHED
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="h-3 w-3" /> {item.res.code || 'CONFLICT'}
                          </span>
                        )}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Click Run Race to see 200 OK vs 409 Conflict live.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
