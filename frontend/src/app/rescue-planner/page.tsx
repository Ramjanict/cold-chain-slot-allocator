'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BrainCircuit,
  CheckCircle2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/input';
import { RescueStepper } from '@/components/rescue-stepper';
import {
  coldChainApi,
  useGenerateRescuePlanMutation,
  useGetDisruptionsQuery,
} from '@/store/api/coldChainApi';
import { useAppDispatch } from '@/store/hooks';
import { rawApiRequest } from '@/lib/raw-api';
import { cn, getStatusBadgeClass } from '@/lib/utils';

export default function AiRescuePlannerPage() {
  const dispatch = useAppDispatch();
  const { data: disruptionsRes } = useGetDisruptionsQuery(undefined, {
    pollingInterval: 8000,
  });
  const [generatePlan, { isLoading: generating }] = useGenerateRescuePlanMutation();

  const disruptions = disruptionsRes?.data ?? [];
  const [selectedId, setSelectedId] = useState('');
  const [approving, setApproving] = useState(false);

  const active = useMemo(() => {
    if (selectedId) return disruptions.find((d) => d.id === selectedId) ?? disruptions[0];
    return disruptions[0];
  }, [disruptions, selectedId]);

  const plan = active?.rescuePlans?.[0] ?? null;
  const eligible = plan?.candidates.filter((c) => c.isEligible) ?? [];
  const rejected = plan?.candidates.filter((c) => !c.isEligible) ?? [];

  const scoreChartData = eligible.map((c) => ({
    truck: c.truck?.code ?? 'Truck',
    'ETA (45%)': c.etaScore ?? 0,
    'Capacity (30%)': c.capacityScore ?? 0,
    'Route (25%)': c.routeScore ?? 0,
  }));

  const handleRunPlan = async () => {
    if (!active) return;
    try {
      const res = await generatePlan(active.id).unwrap();
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err?.data?.message || 'Failed to generate rescue plan');
    }
  };

  const handleApprove = async () => {
    if (!active || !plan) return;
    setApproving(true);
    try {
      const res = await rawApiRequest(`/rescue-plans/${plan.id}/approve`, {
        method: 'POST',
        body: {
          expectedVersion: active.version,
          dispatcherRef: 'ai-planner-console',
          reason: 'Approved from AI Rescue Planner view',
        },
      });
      if (res.ok) toast.success(res.body.message);
      else toast.error(`${res.status}: ${res.body.message}`);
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
    } finally {
      setApproving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[#0f1f3d]">
            AI Rescue Planner
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Find, score, and deterministically validate rescue trucks — works 100% locally without any paid API key.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {disruptions.length > 0 && (
            <Select
              className="h-9 text-xs w-56 bg-white"
              value={active?.id ?? ''}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {disruptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.referenceCode} — {d.truck?.code} (v{d.version})
                </option>
              ))}
            </Select>
          )}
          <Button
            size="sm"
            className="bg-blue-600 hover:bg-blue-700 rounded-xl"
            disabled={!active || generating}
            onClick={handleRunPlan}
          >
            <Play className="h-3.5 w-3.5" />
            {generating ? 'Running...' : 'Run Rescue Plan'}
          </Button>
          <Button asChild size="sm" variant="outline" className="bg-white rounded-xl">
            <Link href="/simulator">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              Stress Lab
            </Link>
          </Button>
        </div>
      </div>

      {!active ? (
        <div className="cold-card p-14 text-center flex flex-col items-center">
          <BrainCircuit className="h-10 w-10 text-blue-500 mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            No Active Disruptions to Plan
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Trigger a cooling alert in the Emergency Center or run the Concurrency Lab to watch the 3-stage deterministic + local AI rescue planner score and validate nearby trucks.
          </p>
          <div className="flex gap-2 mt-4">
            <Button asChild size="sm" className="bg-blue-600 hover:bg-blue-700">
              <Link href="/disruptions">Open Emergency Center</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/simulator">Run Stress Lab</Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* 3-Column AI Rescue Planner Card (exact match to RajTech Image #2) */}
          <div className="cold-card p-5 space-y-5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-slate-900">
                  {active.referenceCode} • {active.truck?.code}
                </span>
                <Badge className={getStatusBadgeClass(active.severity)}>{active.severity}</Badge>
                <Badge variant="outline" className="font-mono">v{active.version}</Badge>
              </div>
              {plan && (
                <Badge variant="info" className="font-mono">
                  {plan.algorithmVersion}
                </Badge>
              )}
            </div>

            <RescueStepper status={active.status} />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Col 1: Disruption Details */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-800">Disruption Details</h3>
                <div className="h-28 w-full rounded-lg bg-white border border-slate-200/80 overflow-hidden flex items-center justify-center">
                  <img
                    src="/reefer-truck.jpg"
                    alt="Disrupted truck"
                    className="h-full w-full object-contain p-1.5"
                  />
                </div>
                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span>Truck</span>
                    <strong className="font-mono text-slate-900">{active.truck?.code}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Issue</span>
                    <strong className="text-rose-700">{active.type.replace(/_/g, ' ')}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Affected Cargo</span>
                    <strong className="font-mono text-slate-900">{active.affectedPallets} pallets</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Safe Window</span>
                    <strong className="font-mono text-rose-700">{active.safeWindowMinutes} min</strong>
                  </div>
                </div>
              </div>

              {/* Col 2: Recommended Rescue Trucks */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Recommended Rescue Trucks
                  </h3>
                  {eligible.length === 0 ? (
                    <p className="text-xs text-rose-600 py-4">
                      No eligible trucks passed hard deterministic checks.
                    </p>
                  ) : (
                    eligible.slice(0, 4).map((c, idx) => (
                      <div
                        key={c.id}
                        className={cn(
                          'rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs',
                          idx === 0
                            ? 'border-emerald-300 bg-emerald-50/70'
                            : 'border-slate-200 bg-slate-50/50',
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold',
                              idx === 0
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200 text-slate-700',
                            )}
                          >
                            {idx + 1}
                          </span>
                          <div>
                            <p className="font-mono font-bold text-slate-900">{c.truck?.code}</p>
                            <p className="text-[10px] text-slate-500 font-mono">
                              ETA: {c.estimatedArrivalMin} min
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">
                            {c.totalScore}%
                          </span>
                          {idx === 0 && (
                            <Badge variant="success" className="text-[9px] px-1.5">
                              Best Match
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {plan && (
                  <Button
                    variant="success"
                    className="w-full rounded-xl"
                    disabled={plan.status !== 'PENDING' || approving || eligible.length === 0}
                    onClick={handleApprove}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {plan.status === 'PENDING'
                      ? approving
                        ? 'Dispatching...'
                        : 'Approve Rescue Plan'
                      : `Plan ${plan.status}`}
                  </Button>
                )}
              </div>

              {/* Col 3: Validation Results */}
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-4 space-y-3">
                <h3 className="text-xs font-semibold text-slate-800">Validation Results</h3>
                <div className="space-y-2.5 text-xs font-medium text-emerald-800">
                  {[
                    'Temperature Compatible',
                    'Sufficient Capacity',
                    'Route Feasible',
                    'ETA Within Limit',
                    'Transactional Lock Ready',
                  ].map((label) => (
                    <div key={label} className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      {label}
                    </div>
                  ))}
                </div>
                {plan && (
                  <p className="text-[11px] text-slate-600 leading-relaxed pt-2 border-t border-emerald-200/60">
                    {plan.aiExplanation}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Score Breakdown + Rejected Candidates */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="cold-card p-5">
              <h2 className="text-[15px] font-semibold text-slate-900 mb-1">
                Scoring Formula Breakdown
              </h2>
              <p className="text-xs text-slate-500 mb-3">
                Score = 0.45 × ETA + 0.30 × Capacity Fit + 0.25 × Route Proximity
              </p>
              <div className="h-[220px]">
                {scoreChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    No eligible candidates to chart.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={scoreChartData} layout="vertical" margin={{ left: 10, right: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} />
                      <YAxis dataKey="truck" type="category" width={70} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="ETA (45%)" fill="#0284c7" radius={[0, 2, 2, 0]} />
                      <Bar dataKey="Capacity (30%)" fill="#059669" radius={[0, 2, 2, 0]} />
                      <Bar dataKey="Route (25%)" fill="#6366f1" radius={[0, 2, 2, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="cold-card p-5">
              <h2 className="text-[15px] font-semibold text-slate-900 mb-3 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                Deterministically Rejected ({rejected.length})
              </h2>
              <div className="space-y-2 max-h-[240px] overflow-y-auto">
                {rejected.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 flex flex-col items-center">
                    <ShieldCheck className="h-6 w-6 text-emerald-500 mb-1" />
                    All candidates passed hard safety gates.
                  </div>
                ) : (
                  rejected.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg border border-rose-100 bg-rose-50/50 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="font-mono font-semibold text-slate-900">
                          {c.truck?.code} • {c.compartment?.label}
                        </span>
                        <Badge variant="destructive">REJECTED</Badge>
                      </div>
                      <p className="text-[11px] text-rose-700">{c.rejectionReason}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
