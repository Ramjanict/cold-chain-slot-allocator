'use client';

import React, { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label } from '@/components/ui/input';
import { FieldError } from '@/components/ui/field-error';
import { PageHeader } from '@/components/page-header';
import { InlineSyncBadge } from '@/components/page-skeletons';
import { RescueStepper } from '@/components/rescue-stepper';
import { RescueValidationChecklist } from '@/components/rescue-validation-checklist';
import { RescueScoreChart } from '@/components/charts/rescue-score-chart';
import { IotAlertDialog } from '@/components/features/disruptions/iot-alert-dialog';
import {
  coldChainApi,
  useGenerateRescuePlanMutation,
  useGetDisruptionsQuery,
  useGetTrucksQuery,
} from '@/store/api/coldChainApi';
import { useAppDispatch } from '@/store/hooks';
import { rawApiRequest } from '@/lib/raw-api';
import {
  dispatcherDecisionSchema,
  type DispatcherDecisionValues,
} from '@/lib/validation-schemas';
import { cn, formatDateTime, getStatusBadgeClass } from '@/lib/utils';
import type { Disruption, Truck } from '@/lib/types';

const DISRUPTION_VALIDATION_CHECKS = [
  'Temperature Compatible',
  'Sufficient Capacity',
  'Route Feasible',
  'ETA Within Limit',
  'DB Revalidation Armed',
] as const;

interface DisruptionsClientProps {
  initialTrucks: Truck[];
  initialDisruptions: Disruption[];
}

export function DisruptionsClient({
  initialTrucks,
  initialDisruptions,
}: DisruptionsClientProps) {
  const dispatch = useAppDispatch();
  const { data: trucksRes } = useGetTrucksQuery();
  const { data: disruptionsRes, isFetching: fetchingDisruptions } =
    useGetDisruptionsQuery(undefined, {
      pollingInterval: 8000,
    });
  const [generatePlan, { isLoading: generating }] =
    useGenerateRescuePlanMutation();

  const trucks = trucksRes?.data ?? initialTrucks;
  const disruptions = disruptionsRes?.data ?? initialDisruptions;

  const [selectedDisruptionId, setSelectedDisruptionId] = useState<string>('');
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);

  const {
    register: registerDecision,
    trigger: triggerDecision,
    getValues: getDecisionValues,
    formState: { errors: decisionErrors },
  } = useForm<DispatcherDecisionValues>({
    resolver: zodResolver(dispatcherDecisionSchema),
    mode: 'onTouched',
    defaultValues: {
      dispatcherRef: 'ops-manager-alice',
      dispatchReason: 'Approved after cold-chain safety check',
    },
  });

  const activeDisruption = useMemo(() => {
    if (selectedDisruptionId) {
      return (
        disruptions.find((d) => d.id === selectedDisruptionId) ?? disruptions[0]
      );
    }
    return disruptions[0];
  }, [disruptions, selectedDisruptionId]);

  const activePlan = activeDisruption?.rescuePlans?.[0] ?? null;

  const scoreChartData = useMemo(() => {
    if (!activePlan) return [];
    return activePlan.candidates
      .filter((c) => c.isEligible)
      .map((c) => ({
        truck: c.truck?.code ?? 'Truck',
        'ETA (45%)': c.etaScore ?? 0,
        'Capacity (30%)': c.capacityScore ?? 0,
        'Route (25%)': c.routeScore ?? 0,
        Total: c.totalScore ?? 0,
      }));
  }, [activePlan]);

  const invalidateAll = () => {
    dispatch(
      coldChainApi.util.invalidateTags([
        'Disruptions',
        'RescuePlans',
        'Trucks',
        'Capacity',
        'Bookings',
        'Audit',
        'Outbox',
      ]),
    );
  };

  const handlePlanAction = async (
    planId: string,
    action: 'approve' | 'reject' | 'override',
    overrideCandidateId?: string,
  ) => {
    if (!activeDisruption) return;
    const isValid = await triggerDecision();
    if (!isValid) {
      toast.error('Please fix the dispatcher decision fields before continuing.');
      return;
    }
    const { dispatcherRef, dispatchReason } = getDecisionValues();
    setBusyPlanId(planId);
    try {
      const body: Record<string, unknown> = {
        expectedVersion: activeDisruption.version,
        dispatcherRef,
        reason: dispatchReason,
      };
      if (action === 'override' && overrideCandidateId) {
        body.overrideCandidateId = overrideCandidateId;
      }

      const res = await rawApiRequest(`/rescue-plans/${planId}/${action}`, {
        method: 'POST',
        body,
      });

      if (res.ok) {
        toast.success(`${res.status} — ${res.body.message}`);
      } else {
        toast.error(`${res.status} — ${res.body.code || 'Conflict'}`, {
          description: res.body.message,
        });
      }
      invalidateAll();
    } finally {
      setBusyPlanId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Disruptions & Local AI Rescue Planner"
        description="Deterministic safety filter → local weighted ranking (no paid API key) → conflict-free dispatcher approval."
        titleClassName="text-2xl font-semibold text-slate-900"
        descriptionClassName="text-sm"
        actions={
          <>
            {fetchingDisruptions && <InlineSyncBadge label="Syncing" />}
            <IotAlertDialog
              trucks={trucks}
              onDisruptionCreated={setSelectedDisruptionId}
              onSync={invalidateAll}
            />
          </>
        }
      />

      {disruptions.length === 0 ? (
        <Card>
          <CardContent className="py-16 flex flex-col items-center justify-center text-center">
            <ShieldCheck className="h-10 w-10 text-emerald-500 mb-3" />
            <p className="text-sm font-semibold text-slate-800">
              All Cold-Chain Units Operating Normally
            </p>
            <p className="text-xs text-slate-500 max-w-md mt-1">
              Click <strong>Simulate Cooling Alert</strong> above (e.g. on{' '}
              <code className="font-mono">TRK-001</code> carrying 10 chilled vaccine pallets) to watch the 3-stage local AI rescue planner filter, score, and rank nearby trucks in real time.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <Card className="xl:col-span-4 h-fit">
            <CardHeader className="pb-3">
              <CardTitle>Disruptions ({disruptions.length})</CardTitle>
              <CardDescription>
                Select a disruption to inspect its rescue plans
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 max-h-[600px] overflow-y-auto">
              {disruptions.map((d) => {
                const selected = activeDisruption?.id === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setSelectedDisruptionId(d.id)}
                    className={cn(
                      'w-full text-left rounded-lg border p-3 transition-all',
                      selected
                        ? 'border-sky-500 bg-sky-50/50 ring-1 ring-sky-200'
                        : 'border-slate-200 bg-white hover:border-slate-300',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {d.truck?.code} · {d.referenceCode}
                      </span>
                      <Badge className="font-mono text-[10px]" variant="secondary">
                        v{d.version}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                      {d.summary}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <div className="flex gap-1.5">
                        <Badge className={getStatusBadgeClass(d.severity)}>
                          {d.severity}
                        </Badge>
                        <Badge className={getStatusBadgeClass(d.status)}>
                          {d.status}
                        </Badge>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">
                        {d.affectedPallets}p
                      </span>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          {activeDisruption && (
            <div className="xl:col-span-8 space-y-5">
              <Card>
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                      <span className="font-mono font-semibold text-slate-900">
                        {activeDisruption.truck?.code} — {activeDisruption.type}
                      </span>
                      <Badge className={getStatusBadgeClass(activeDisruption.status)}>
                        {activeDisruption.status}
                      </Badge>
                      <Badge variant="outline" className="font-mono">
                        Optimistic Version: v{activeDisruption.version}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      {activeDisruption.summary}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Detected {formatDateTime(activeDisruption.createdAt)} · Safe Window:{' '}
                      <span className="font-mono">
                        {activeDisruption.safeWindowMinutes} min
                      </span>{' '}
                      · Affected Cargo:{' '}
                      <span className="font-mono">
                        {activeDisruption.affectedPallets} pallets
                      </span>
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={generating}
                    onClick={async () => {
                      try {
                        const res = await generatePlan(activeDisruption.id).unwrap();
                        toast.success(res.message);
                      } catch (err: any) {
                        toast.error(err?.data?.message || 'Plan generation failed');
                      }
                    }}
                  >
                    <BrainCircuit className="h-3.5 w-3.5" />
                    {generating ? 'Running AI...' : 'Generate New Plan'}
                  </Button>
                </CardContent>
              </Card>

              {activePlan && (
                <>
                  <div className="cold-card p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <BrainCircuit className="h-5 w-5 text-blue-600" />
                        <h2 className="text-[16px] font-bold text-slate-900">
                          AI Rescue Planner
                        </h2>
                        <Badge variant="info" className="font-mono text-[10px]">
                          {activePlan.algorithmVersion}
                        </Badge>
                      </div>
                      <Badge className={getStatusBadgeClass(activePlan.status)}>
                        {activePlan.status}
                      </Badge>
                    </div>

                    <RescueStepper status={activeDisruption.status} />

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                        <p className="text-xs font-semibold text-slate-800">
                          Disruption Details
                        </p>
                        <div className="h-24 w-full rounded-lg bg-white border border-slate-200/80 overflow-hidden flex items-center justify-center">
                          <img
                            src="/reefer-truck.jpg"
                            alt="Disrupted refrigerated truck"
                            className="h-full w-full object-contain p-1"
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {activeDisruption.referenceCode}
                          </span>
                          <Badge
                            className={getStatusBadgeClass(activeDisruption.severity)}
                          >
                            {activeDisruption.severity}
                          </Badge>
                        </div>
                        <div className="space-y-1 text-[11px] text-slate-600">
                          <div>
                            Truck:{' '}
                            <strong className="font-mono text-slate-900">
                              {activeDisruption.truck?.code}
                            </strong>
                          </div>
                          <div>
                            Affected Cargo:{' '}
                            <strong className="font-mono text-slate-900">
                              {activeDisruption.affectedPallets} pallets
                            </strong>
                          </div>
                          <div>
                            Safe Window:{' '}
                            <strong className="font-mono text-rose-700">
                              {activeDisruption.safeWindowMinutes} min
                            </strong>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 flex flex-col">
                        <p className="text-xs font-semibold text-slate-800">
                          Recommended Rescue Trucks
                        </p>
                        <div className="space-y-2 flex-1">
                          {activePlan.candidates
                            .filter((c) => c.isEligible)
                            .slice(0, 3)
                            .map((c, idx) => (
                              <div
                                key={c.id}
                                className={cn(
                                  'rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 text-xs',
                                  idx === 0
                                    ? 'border-emerald-300 bg-emerald-50/70'
                                    : 'border-slate-200 bg-slate-50/40',
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={cn(
                                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                                      idx === 0
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-slate-200 text-slate-700',
                                    )}
                                  >
                                    {idx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="font-mono font-semibold text-slate-900 truncate">
                                      {c.truck?.code}
                                    </p>
                                    <p className="text-[10px] text-slate-500 font-mono">
                                      ETA: {c.estimatedArrivalMin} min
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono font-bold text-slate-900">
                                    {c.totalScore}%
                                  </span>
                                  {idx === 0 && (
                                    <Badge
                                      variant="success"
                                      className="text-[9px] px-1.5"
                                    >
                                      Best Match
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            ))}
                        </div>
                        <Button
                          variant="success"
                          size="sm"
                          className="w-full"
                          disabled={
                            activePlan.status !== 'PENDING' ||
                            busyPlanId === activePlan.id
                          }
                          onClick={() => handlePlanAction(activePlan.id, 'approve')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve Rescue Plan
                        </Button>
                      </div>

                      <RescueValidationChecklist
                        checks={DISRUPTION_VALIDATION_CHECKS}
                        hasEligible={activePlan.candidates.some((c) => c.isEligible)}
                        explanation={activePlan.aiExplanation}
                      />
                    </div>
                  </div>

                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle>
                        Dispatcher Approval & Optimistic Lock Controls
                      </CardTitle>
                      <CardDescription>
                        Sends{' '}
                        <code className="font-mono">
                          expectedVersion: {activeDisruption.version}
                        </code>{' '}
                        — losing concurrent dispatchers receive HTTP 409.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="disp-ref">Dispatcher Reference</Label>
                          <Input
                            id="disp-ref"
                            className={cn(
                              'font-mono text-xs',
                              decisionErrors.dispatcherRef && 'border-rose-400',
                            )}
                            {...registerDecision('dispatcherRef')}
                          />
                          <FieldError message={decisionErrors.dispatcherRef?.message} />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="disp-reason">Decision Reason / Audit Note</Label>
                          <Input
                            id="disp-reason"
                            className={cn(
                              decisionErrors.dispatchReason && 'border-rose-400',
                            )}
                            {...registerDecision('dispatchReason')}
                          />
                          <FieldError message={decisionErrors.dispatchReason?.message} />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="success"
                          size="sm"
                          disabled={
                            activePlan.status !== 'PENDING' ||
                            busyPlanId === activePlan.id
                          }
                          onClick={() => handlePlanAction(activePlan.id, 'approve')}
                        >
                          {busyPlanId === activePlan.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Approve &amp; Dispatch Recommended
                        </Button>
                        <Button
                          variant="destructive-outline"
                          size="sm"
                          disabled={
                            activePlan.status !== 'PENDING' ||
                            busyPlanId === activePlan.id
                          }
                          onClick={() => handlePlanAction(activePlan.id, 'reject')}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject Plan
                        </Button>
                      </div>
                    </CardContent>
                  </Card>

                  {scoreChartData.length > 0 && (
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle>Deterministic Candidate Score Breakdown</CardTitle>
                        <CardDescription>
                          Weighted formula: Score = 0.45 × ETA + 0.30 × Capacity Fit + 0.25 × Route Proximity
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="h-[220px] w-full">
                          <RescueScoreChart data={scoreChartData} />
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-1.5 text-emerald-700">
                          <ShieldCheck className="h-4 w-4" />
                          Eligible Candidates (
                          {activePlan.candidates.filter((c) => c.isEligible).length})
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2.5">
                        {activePlan.candidates
                          .filter((c) => c.isEligible)
                          .map((c) => (
                            <div
                              key={c.id}
                              className={cn(
                                'rounded-lg border p-3 text-xs space-y-1.5',
                                c.isSelected
                                  ? 'border-emerald-300 bg-emerald-50/50'
                                  : 'border-slate-200 bg-white',
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-slate-900">
                                  {c.truck?.code} · {c.compartment?.label}
                                </span>
                                <Badge
                                  variant={c.isSelected ? 'success' : 'secondary'}
                                  className="font-mono"
                                >
                                  {c.totalScore}/100
                                </Badge>
                              </div>
                              <p className="text-[11px] text-slate-600">
                                {c.rationale}
                              </p>
                              {!c.isSelected && activePlan.status === 'PENDING' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-[11px] mt-1"
                                  disabled={busyPlanId === activePlan.id}
                                  onClick={() =>
                                    handlePlanAction(activePlan.id, 'override', c.id)
                                  }
                                >
                                  Override With This Truck
                                </Button>
                              )}
                            </div>
                          ))}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-1.5 text-rose-700">
                          <ShieldAlert className="h-4 w-4" />
                          Deterministically Rejected (
                          {activePlan.candidates.filter((c) => !c.isEligible).length})
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2.5 max-h-[360px] overflow-y-auto">
                        {activePlan.candidates
                          .filter((c) => !c.isEligible)
                          .map((c) => (
                            <div
                              key={c.id}
                              className="rounded-lg border border-rose-100 bg-rose-50/40 p-3 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-semibold text-slate-800">
                                  {c.truck?.code} · {c.compartment?.label}
                                </span>
                                <Badge variant="destructive">REJECTED</Badge>
                              </div>
                              <p className="text-[11px] text-rose-700 leading-snug">
                                {c.rejectionReason}
                              </p>
                            </div>
                          ))}
                      </CardContent>
                    </Card>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
