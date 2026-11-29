import React, { useState } from 'react';
import { AlertTriangle, Check, Lock, RotateCcw, X } from 'lucide-react';
import { useAppContext } from '../../app/AppContext';
import { formatMinuteOfDay } from '../../domain/exposure/exposureProxy';

function statusText(status: string): string {
  switch (status) {
    case 'rescheduled':
      return 'Feasible Shift Proposed';
    case 'kept_fixed':
      return 'Fixed Commitment Locked';
    case 'kept_optimal':
      return 'Already Optimal in Window';
    case 'kept_indoor':
      return 'Indoor Activity Retained';
    case 'kept_insufficient_data':
      return 'Missing Forecast Data';
    case 'kept_no_better_slot':
      return 'No Better Feasible Slot';
    default:
      return status;
  }
}

export const SmartRoutineView: React.FC = () => {
  const {
    workspace,
    activeHousehold,
    setActiveHouseholdId,
    activeRoutineTraces,
    allRoutineTraces,
    setRoutineDecision,
    setProposalConfirmation,
    effectivePlan,
    setActiveView,
  } = useAppContext();

  const [scope, setScope] = useState<'active' | 'all'>('active');
  const traces = scope === 'active' ? activeRoutineTraces : allRoutineTraces;

  const rescheduledCount = traces.filter((t) => t.status === 'rescheduled' && !t.confirmationBlocked && t.userDecision !== 'rejected').length;
  const fixedCount = traces.filter((t) => t.status === 'kept_fixed').length;
  const projectedByActivity = new Map(effectivePlan.potential.activities.map((activity) => [activity.original.id, activity]));
  const householdAlternatives = effectivePlan.proposals.filter((proposal) =>
    proposal.scope === 'household' && proposal.status === 'accepted_eligible' &&
      (scope === 'all' || proposal.carrierHouseholdId === activeHousehold.id));
  const missingCount = traces.filter((t) => t.status === 'kept_insufficient_data').length;

  return (
    <div className="space-y-8">
      {/* Scope & Summary Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs text-[#52625F]">
              Deterministic Exposure Formula: E = Σ (Hourly PM2.5 × Overlap Hours) in µg·h/m³
            </p>
            <h2 className="mt-1 text-xl font-semibold text-[#103B36]">
              {scope === 'active'
                ? `${activeHousehold.anonymousLabel} — Baseline vs Proposed Routine`
                : `All ${workspace.households.length} Community Households — Routine Traces`}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScope('active')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === 'active'
                    ? 'bg-white text-[#103B36] shadow-xs'
                    : 'text-[#52625F] hover:text-[#172B28]'
                }`}
              >
                Active Household
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-white text-[#103B36] shadow-xs'
                    : 'text-[#52625F] hover:text-[#172B28]'
                }`}
              >
                All Households ({allRoutineTraces.length})
              </button>
            </div>

            {scope === 'active' && (
              <select
                aria-label="Select household to inspect routine"
                value={activeHousehold.id}
                onChange={(e) => setActiveHouseholdId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-[#172B28]"
              >
                {workspace.households.map((hh) => (
                  <option key={hh.id} value={hh.id}>
                    {hh.anonymousLabel}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-xs">
          <div>
            <span className="text-[#52625F]">Feasible Shifts Identified</span>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#0F766E]">
              {rescheduledCount}
            </p>
          </div>
          <div>
            <span className="text-[#52625F]">Fixed Commitments Preserved Exactly</span>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#103B36]">
              {fixedCount}
            </p>
          </div>
          <div>
            <span className="text-[#52625F]">Missing Forecast Hours Flagged Honestly</span>
            <p className="mt-1 text-xl font-semibold font-mono tabular-nums text-amber-800">
              {missingCount}
            </p>
          </div>
        </div>
      </section>

      <section aria-labelledby="household-journeys-title" className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="font-semibold text-[#103B36]" id="household-journeys-title">Combine a household vehicle errand</h3>
        <p className="text-sm text-[#52625F]">Add a flexible optional errand and an existing vehicle trip to the same venue. Declare both road distances, verify the hand-off, and set daily time and exposure limits in FamilyTwin.</p>
        {householdAlternatives.length === 0 && <p className="text-sm">No eligible household combination for this plan.</p>}
        {householdAlternatives.map((proposal) => {
          const carrier = effectivePlan.originalActivities.find(({ id }) => id === proposal.carrierActivityId);
          const confirmed = proposal.localConfirmation === 'confirmed_locally';
          const declined = proposal.localConfirmation === 'declined';
          return (
            <article key={proposal.revision} className="space-y-2 rounded-lg border border-slate-200 p-4 text-sm">
              <h4 className="font-semibold">{proposal.destinationLabel}</h4>
              <ul className="list-disc pl-5">
                {proposal.includedErrands.map((errand) => {
                  const original = effectivePlan.originalActivities.find(({ id }) => id === errand.activityId);
                  return <li key={errand.activityId}>{errand.title} · {original ? formatMinuteOfDay(original.startMinute) : 'Time unavailable'} · {errand.originalRoundTripKm ?? 'Unknown'} km</li>;
                })}
              </ul>
              <p>Use {carrier?.title ?? 'the existing trip'} from {formatMinuteOfDay(proposal.scheduledStartMinute)} to {formatMinuteOfDay(proposal.scheduledEndMinute)}. Allow time and capacity for the verified pickup.</p>
              {declined ? <p>Declined for this plan revision.</p> : (
                <p>{proposal.tripsAvoided} trip(s) and {proposal.kmSaved} vehicle km estimated avoided.
                  {proposal.tailpipeCo2SavedKg !== null ? ` Illustrative tailpipe CO₂ avoided: ${proposal.tailpipeCo2SavedKg} kg.` : ''}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={confirmed} className="rounded-md bg-[#103B36] px-3 py-2 text-white"
                  onClick={() => setProposalConfirmation(proposal.revision, declined || confirmed ? 'unconfirmed' : 'confirmed_locally')}>
                  {declined ? 'Reconsider household option' : confirmed ? 'Undo household confirmation' : 'Confirm household alternative'}
                </button>
                {!declined && <button type="button" className="rounded-md border border-slate-300 px-3 py-2"
                  onClick={() => setProposalConfirmation(proposal.revision, 'declined')}>Decline household option</button>}
              </div>
            </article>
          );
        })}
      </section>
      {effectivePlan.staleDecisionCount > 0 && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {effectivePlan.staleDecisionCount} previous acceptance(s) no longer match the current plan. Review the current changes before confirming again.
        </p>
      )}
      {/* Decision Trace Cards */}
      {(effectivePlan.blocked || effectivePlan.baselineViolations.length > 0) && (
        <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {effectivePlan.blocked ? 'Schedule validation withheld changes. Review the household commitments.' :
            `${effectivePlan.baselineViolations.length} conflicts already exist in the original schedule. Review the activities and their travel buffers.`}
        </p>
      )}
      <section aria-label="Routine optimisation decision traces" className="space-y-4">
        {traces.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm text-[#52625F]">
              No activities configured for this household yet.
            </p>
            <button
              type="button"
              onClick={() => setActiveView('household')}
              className="mt-4 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58]"
            >
              Add Activities in FamilyTwin
            </button>
          </div>
        ) : (
          traces.map((trace) => {
            const isRescheduled = trace.status === 'rescheduled';
            const isMissing = trace.status === 'kept_insufficient_data';

            return (
              <article
                key={trace.activityId}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52625F]">
                      <span className="font-mono font-medium text-[#103B36]">{trace.householdId}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          isRescheduled
                            ? 'text-[#0F766E]'
                            : isMissing
                              ? 'text-amber-800'
                              : 'text-[#103B36]'
                        }`}
                      >
                        {statusText(trace.status)}
                      </span>
                      {trace.isEssential && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Essential Commitment</span>
                        </>
                      )}
                      {trace.isFixed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Locked Fixed Timing
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-[#103B36]">
                      {trace.title}
                    </h3>
                  </div>

                  {/* User acceptance controls for rescheduled activities */}
                  {isRescheduled && !trace.confirmationBlocked && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setRoutineDecision(trace.revision ?? '', 'accepted')}
                        aria-pressed={trace.userDecision === 'accepted'}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          trace.userDecision === 'accepted'
                            ? 'bg-[#0F766E] text-white border-[#0F766E]'
                            : 'bg-white text-[#103B36] border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        {trace.userDecision === 'accepted' ? 'Accepted' : 'Accept Shift'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoutineDecision(trace.revision ?? '', 'rejected')}
                        aria-pressed={trace.userDecision === 'rejected'}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          trace.userDecision === 'rejected'
                            ? 'bg-red-800 text-white border-red-800'
                            : 'bg-white text-[#52625F] border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        {trace.userDecision === 'rejected' ? 'Rejected' : 'Keep Original'}
                      </button>
                      {trace.userDecision !== 'pending' && (
                        <button
                          type="button"
                          onClick={() => setRoutineDecision(trace.revision ?? '', 'pending')}
                          aria-label={`Reset decision for ${trace.title}`}
                          className="p-1.5 text-[#52625F] hover:text-[#172B28] rounded"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Before vs After Schedule & Exposure Comparison */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-b border-slate-100 py-3.5 text-xs tabular-nums">
                  <div>
                    <span className="text-[#52625F]">Original Baseline</span>
                    <p className="mt-1 font-mono text-sm font-medium text-[#172B28]">
                      {formatMinuteOfDay(trace.baselineStartMinute)} ({trace.durationMinutes} min)
                    </p>
                    <p className="mt-0.5 text-[#52625F] font-mono">
                      Exposure:{' '}
                      {trace.baselineExposureUgH !== null
                        ? `${trace.baselineExposureUgH} µg·h/m³`
                        : 'Unavailable'}
                    </p>
                  </div>

                  <div>
                    <span className="text-[#52625F]">Proposed Schedule</span>
                    <p className="mt-1 font-mono text-sm font-medium text-[#0F766E]">
                      {formatMinuteOfDay(trace.proposedStartMinute)} ({trace.durationMinutes} min)
                    </p>
                    <p className="mt-0.5 text-[#52625F] font-mono">
                      Exposure:{' '}
                      {trace.proposedExposureUgH !== null
                        ? `${trace.proposedExposureUgH} µg·h/m³`
                        : 'Unavailable'}
                    </p>
                  </div>

                  <div>
                    <span className="text-[#52625F]">Signed Exposure Proxy Delta</span>
                    <p
                      className={`mt-1 font-mono text-sm font-semibold ${
                        trace.exposureDeltaUgH !== null && trace.exposureDeltaUgH < 0
                          ? 'text-[#0F766E]'
                          : 'text-[#172B28]'
                      }`}
                    >
                      {trace.exposureDeltaUgH !== null
                        ? `${trace.exposureDeltaUgH > 0 ? '+' : ''}${trace.exposureDeltaUgH} µg·h/m³`
                        : 'Not Computed (Missing Data)'}
                    </p>
                    <p className="mt-0.5 text-[#52625F]">
                      {trace.scheduleShiftMinutes !== 0
                        ? `Shift: ${trace.scheduleShiftMinutes > 0 ? '+' : ''}${trace.scheduleShiftMinutes} min`
                        : 'No time shift'}
                      {trace.rejectedAlternativesCount > 0
                        ? ` · ${trace.rejectedAlternativesCount} candidate slots evaluated`
                        : ''}
                    </p>
                  </div>
                </div>

                {/* Explanation & Constraints Checked */}
                <div className="space-y-2 text-xs">
                  <p className="text-[#172B28] leading-relaxed">{trace.reason}</p>
                  {isRescheduled && trace.userDecision !== 'rejected' &&
                    projectedByActivity.get(trace.activityId)?.revision !== trace.revision && (
                      <p className="mt-2 text-xs text-amber-900">This standalone shift is outside the current effective plan.</p>
                    )}
                  <p className="text-[#52625F]">
                    Constraints verified: {trace.constraintsChecked.join(' · ')}
                  </p>
                  {trace.exertionAdvisory && (
                    <div
                      role="note"
                      className="mt-2 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-amber-950"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-800 mt-0.5" aria-hidden="true" />
                      <span>{trace.exertionAdvisory}</span>
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};
