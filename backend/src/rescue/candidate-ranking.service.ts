import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EvaluatedCandidate } from './candidate-filter.service';

export interface RankedCandidate extends EvaluatedCandidate {
  etaScore: number | null;
  capacityScore: number | null;
  routeScore: number | null;
  totalScore: number | null;
  rationale: string;
}

/**
 * STAGE 2 OF RESCUE PLANNER: Local AI-Assisted Weighted Ranking Engine.
 * Zero paid API keys required. Optionally enriches narrative explanations
 * through local Ollama if OLLAMA_ENABLED=true and reachable.
 *
 * Score = 0.45 * ETA_score + 0.30 * Capacity_fit + 0.25 * Route_proximity
 */
@Injectable()
export class CandidateRankingService {
  private readonly logger = new Logger(CandidateRankingService.name);

  constructor(private readonly configService: ConfigService) {}

  rankCandidates(candidates: EvaluatedCandidate[]): RankedCandidate[] {
    const ranked = candidates.map((c) => {
      if (!c.isEligible) {
        return {
          ...c,
          etaScore: null,
          capacityScore: null,
          routeScore: null,
          totalScore: null,
          rationale: `REJECTED: ${c.rejectionReason}`,
        };
      }

      // ETA score: higher margin before spoilage deadline => higher score (0-100)
      const safeMarginRatio = Math.max(
        0,
        (c.safeWindowMin - c.estimatedArrivalMin) / Math.max(c.safeWindowMin, 1),
      );
      const etaScore = this.round2(Math.min(100, 40 + safeMarginRatio * 60));

      // Capacity fit score: snug fit avoids wasting huge blocks needed by other emergencies
      const utilizationRatio = c.requiredPallets / Math.max(c.availablePallets, 1);
      const capacityScore = this.round2(Math.min(100, 50 + utilizationRatio * 50));

      // Route proximity score: closer truck scores higher (0 km -> 100, 200+ km -> ~20)
      const routeScore = this.round2(Math.max(15, 100 - (c.distanceKm / 200) * 80));

      const totalScore = this.round2(
        0.45 * etaScore + 0.3 * capacityScore + 0.25 * routeScore,
      );

      const marginMin = c.safeWindowMin - c.estimatedArrivalMin;
      const rationale =
        `Score ${totalScore}/100 — arrives in ${c.estimatedArrivalMin} min (${marginMin} min safety margin), ` +
        `${c.distanceKm} km away, ${c.availablePallets}/${c.requiredPallets} pallet fit, ` +
        `certified [${c.minTempC}..${c.maxTempC}°C] on ${c.routeCode}.`;

      return {
        ...c,
        etaScore,
        capacityScore,
        routeScore,
        totalScore,
        rationale,
      };
    });

    // Eligible first (sorted by totalScore desc), then ineligible (sorted by distance asc)
    ranked.sort((a, b) => {
      if (a.isEligible !== b.isEligible) return a.isEligible ? -1 : 1;
      if (a.isEligible && b.isEligible) {
        return (b.totalScore ?? 0) - (a.totalScore ?? 0);
      }
      return a.distanceKm - b.distanceKm;
    });

    return ranked;
  }

  /**
   * Builds a human-readable AI summary locally, with optional Ollama enrichment.
   * Note: This text is strictly advisory; hard validation is ALWAYS deterministic.
   */
  async buildExplanation(params: {
    disruptionRef: string;
    totalPallets: number;
    ranked: RankedCandidate[];
  }): Promise<string> {
    const eligible = params.ranked.filter((c) => c.isEligible);
    const rejected = params.ranked.filter((c) => !c.isEligible);

    const deterministicSummary =
      eligible.length > 0
        ? `Recommended rescue: ${eligible[0].truckCode} (${eligible[0].compartmentLabel}) with score ${eligible[0].totalScore}/100. ` +
          `${eligible[0].rationale} ` +
          `Evaluated ${params.ranked.length} compartment(s): ${eligible.length} passed all deterministic safety checks, ${rejected.length} rejected.`
        : `ESCALATION REQUIRED: 0 of ${params.ranked.length} candidate compartments passed deterministic temperature, route, capacity, and spoilage-deadline checks for ${params.totalPallets} pallets.`;

    const ollamaEnabled = this.configService.get<boolean>('ollama.enabled');
    if (!ollamaEnabled) {
      return deterministicSummary;
    }

    try {
      const baseUrl = this.configService.get<string>('ollama.baseUrl');
      const model = this.configService.get<string>('ollama.model');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          prompt: `Summarize this cold-chain rescue decision in 2 crisp operational sentences for a dispatcher. Do not invent numbers. Facts: ${deterministicSummary}`,
          stream: false,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = (await res.json()) as { response?: string };
        if (json.response?.trim()) {
          return `${json.response.trim()} (Verified: ${deterministicSummary})`;
        }
      }
    } catch (err) {
      this.logger.debug(`Local Ollama unavailable, using deterministic summary: ${err}`);
    }

    return deterministicSummary;
  }

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
