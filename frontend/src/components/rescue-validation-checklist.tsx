import React from 'react';
import { CheckCircle2 } from 'lucide-react';

interface RescueValidationChecklistProps {
  checks: readonly string[];
  hasEligible: boolean;
  explanation?: string | null;
  emptyMessage?: string;
}

/**
 * Shared pure Server Component displaying deterministic rescue validation gates.
 */
export function RescueValidationChecklist({
  checks,
  hasEligible,
  explanation,
  emptyMessage = 'No candidate passed all deterministic safety checks. Escalation required.',
}: RescueValidationChecklistProps) {
  return (
    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/35 p-4 space-y-3">
      <h3 className="text-xs font-semibold text-slate-800">Validation Results</h3>
      {hasEligible ? (
        <div className="space-y-2.5 text-xs font-medium text-emerald-800">
          {checks.map((label) => (
            <div key={label} className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              {label}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-rose-700 pt-1">{emptyMessage}</p>
      )}
      {explanation && (
        <p className="text-[11px] text-slate-600 leading-relaxed pt-2 border-t border-emerald-200/60">
          {explanation}
        </p>
      )}
    </div>
  );
}
