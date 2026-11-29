import React from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useAppContext } from '../../app/AppContext';
import { formatMinuteOfDay } from '../../domain/exposure/exposureProxy';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { CompatibilityGraph } from '../../components/charts/CompatibilityGraph';

export const CommunitySyncView: React.FC = () => {
  const { workspace, communityProposals: allProposals, effectivePlan, setProposalConfirmation, setActiveView } =
    useAppContext();

  const communityProposals = allProposals.filter((proposal) => proposal.scope === 'community');
  const declined = communityProposals.filter((proposal) => proposal.localConfirmation === 'declined');
  const eligible = communityProposals.filter((p) => p.status === 'accepted_eligible' && p.localConfirmation !== 'declined');
  const rejected = communityProposals.filter((p) => p.status !== 'accepted_eligible');

  return (
    <div className="space-y-8">
      {/* Local-First Scope & Safety Banner */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs text-[#52625F]">
              Local-First Community Planning Workspace · Voluntary Adult-Managed Errands Only
            </p>
            <h2 className="mt-1 text-xl font-semibold text-[#103B36]">
              CommunitySync Errand Consolidation &amp; FairAir Guard
            </h2>
          </div>
          <div className="text-xs text-[#52625F] font-mono tabular-nums">
            <span>{eligible.length} Eligible</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{rejected.length} Rejected by FairAir</span>
          </div>
        </div>
        <p className="text-xs text-[#52625F] leading-relaxed">
          Proposals are hypothetical. A local attestation records that the coordinator checked the agreement with participating adults. The app has no remote consent or transport coordination.
        </p>
      </section>

      {effectivePlan.staleDecisionCount > 0 && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Some previously accepted plans changed. Verify the current revision before recording a new attestation.</p>}
      {effectivePlan.matchingTruncated && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Matching evaluated the first 100 eligible errands. Additional errands remain in the original schedule.</p>}
      {declined.length > 0 && (
        <section aria-label="Declined journey options" className="rounded-lg border border-slate-200 bg-white p-4 space-y-2 text-sm">
          {declined.map((proposal) => <p key={proposal.revision}>{proposal.destinationLabel} was declined.{' '}
            <button type="button" onClick={() => setProposalConfirmation(proposal.revision, 'unconfirmed')} className="underline text-[#0F766E]">Reconsider</button>
          </p>)}
        </section>
      )}
      {/* Compatibility Graph Visualization + Accessible Textual Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <CompatibilityGraph
          households={workspace.households}
          proposals={communityProposals}
        />
      </section>

      {/* Eligible FairAir-Approved Consolidation Proposals */}
      <section aria-label="FairAir-approved consolidation proposals" className="space-y-4">
        <h3 className="text-base font-semibold text-[#103B36]">
          FairAir-Approved Consolidation Proposals ({eligible.length})
        </h3>

        {eligible.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-[#52625F]">
            No multi-household consolidations currently satisfy all FairAir constraints. Adjust
            participation limits or declared distances in{' '}
            <button
              type="button"
              onClick={() => setActiveView('household')}
              className="text-[#0F766E] font-semibold underline"
            >
              My Household
            </button>
            .
          </div>
        ) : (
          eligible.map((prop) => {
            const isConfirmed = prop.localConfirmation === 'confirmed_locally';
            const isDeclined = prop.localConfirmation === 'declined';

            return (
              <article
                key={prop.id}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0F766E]">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        FairAir Passed
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-[#52625F]">
                        Carrier: {prop.carrierHouseholdLabel} ({prop.carrierTransportMode.replace('_', ' ')})
                      </span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-mono text-[#103B36]">
                        Scheduled {formatMinuteOfDay(prop.scheduledStartMinute)}
                      </span>
                    </div>
                    <h4 className="mt-1.5 text-lg font-semibold text-[#103B36]">
                      {prop.destinationLabel}
                    </h4>
                  </div>

                  {/* Explicit Local Confirmation Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setProposalConfirmation(
                          prop.revision,
                          isConfirmed ? 'unconfirmed' : 'confirmed_locally',
                        )
                      }
                      aria-pressed={isConfirmed}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        isConfirmed
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white text-[#103B36] border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {isConfirmed ? 'Confirmed Locally' : 'Record Local Attestation'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setProposalConfirmation(prop.revision, isDeclined ? 'unconfirmed' : 'declined')
                      }
                      aria-pressed={isDeclined}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        isDeclined
                          ? 'bg-red-800 text-white border-red-800'
                          : 'bg-white text-[#52625F] border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {isDeclined ? 'Declined' : 'Decline'}
                    </button>
                  </div>
                </div>

                {/* Distance & Trips Reconciliation */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-b border-slate-100 py-4 text-xs tabular-nums">
                  <div>
                    <span className="text-[#52625F]">Baseline Distance</span>
                    <p className="mt-1 font-mono text-base font-semibold text-[#172B28]">
                      {prop.baselineTotalKm ?? 'N/A'} km
                    </p>
                  </div>
                  <div>
                    <span className="text-[#52625F]">Consolidated Distance</span>
                    <p className="mt-1 font-mono text-base font-semibold text-[#172B28]">
                      {prop.proposedTotalKm ?? 'N/A'} km
                    </p>
                  </div>
                  <div>
                    <span className="text-[#52625F]">Vehicle Distance Saved</span>
                    <p className="mt-1 font-mono text-base font-semibold text-[#0F766E]">
                      {prop.kmSaved !== null ? `${prop.kmSaved} km` : 'N/A'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[#52625F]">Vehicle Trips Avoided</span>
                    <p className="mt-1 font-mono text-base font-semibold text-[#0F766E]">
                      {prop.tripsAvoided} trip(s)
                    </p>
                  </div>
                </div>

                {/* Included Errands & Per-Participant FairAir Burden Table */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                  <div>
                    <p className="font-semibold text-[#103B36] mb-2">
                      Fulfilled Errands ({prop.includedErrands.length})
                    </p>
                    <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {prop.includedErrands.map((err) => (
                        <li
                          key={err.activityId}
                          className="px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-medium text-[#172B28]">{err.title}</span>
                            <span className="block text-[11px] text-[#52625F]">
                              {err.householdLabel} · {err.originalTransportMode.replace('_', ' ')} ·
                              Load {err.loadUnits}
                            </span>
                          </div>
                          <span className="font-mono text-[#52625F] shrink-0">
                            {err.activityId === prop.carrierActivityId
                              ? 'Carrier Trip'
                              : EMISSION_FACTORS[err.originalTransportMode].countsAsMotorizedVehicleTrip
                                ? `Declared ${err.originalRoundTripKm ?? 'unknown'} km`
                                : 'No private vehicle trip'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <p className="font-semibold text-[#103B36] mb-2">
                      Per-Participant FairAir Burden Verification
                    </p>
                    <div tabIndex={0} role="region" aria-label="Participant burden table" className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse tabular-nums">
                        <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
                          <tr>
                            <th scope="col" className="py-1.5 px-2.5 font-medium">Household</th>
                            <th scope="col" className="py-1.5 px-2.5 font-medium">Role</th>
                            <th scope="col" className="py-1.5 px-2.5 font-medium text-right">+Time</th>
                            <th scope="col" className="py-1.5 px-2.5 font-medium text-right">+Exposure</th>
                            <th scope="col" className="py-1.5 px-2.5 font-medium text-right">Load</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {prop.fairness.participantBurdens.map((b) => (
                            <tr key={b.householdId}>
                              <td className="py-1.5 px-2.5 font-medium">{b.householdId}</td>
                              <td className="py-1.5 px-2.5 capitalize text-[#52625F]">{b.role}</td>
                              <td className="py-1.5 px-2.5 text-right font-mono">
                                +{b.additionalTimeMinutes} min
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono">
                                {b.additionalExposureUgH !== null
                                  ? `+${b.additionalExposureUgH} µg·h/m³`
                                  : 'N/A'}
                              </td>
                              <td className="py-1.5 px-2.5 text-right font-mono">
                                {b.totalLoadUnits}/{b.carryingCapacityUnits}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#52625F] leading-relaxed">
                  {prop.rationale}{' '}
                  <span className="font-medium text-[#103B36]">
                    Confirmation status:{' '}
                    {isConfirmed
                      ? 'Locally confirmed in this workspace (still requires real-world adult agreement).'
                      : isDeclined
                        ? 'Declined by coordinator; excluded from confirmed impact.'
                        : 'Hypothetical / Unconfirmed.'}
                  </span>
                </p>
              </article>
            );
          })
        )}
      </section>

      {/* Rejected Proposals with Machine-Readable FairAir Reason Codes */}
      <section aria-label="Rejected community proposals" className="space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#103B36]">
            Proposals Rejected by FairAir Hard-Constraint Guard ({rejected.length})
          </h3>
          <p className="text-xs text-[#52625F]">
            Baseline independent routines remain intact whenever a shared trip violates consent,
            time, exposure, capacity, positive-saving, or data-completeness rules.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {rejected.map((prop) => (
            <article
              key={prop.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                    <ShieldAlert className="w-4 h-4 shrink-0 text-amber-800" aria-hidden="true" />
                    <span>
                      {prop.status === 'rejected_insufficient_data'
                        ? 'Rejected — Insufficient Data'
                        : prop.status === 'rejected_no_savings'
                          ? 'Rejected — No Distance Saving'
                          : 'Rejected — Fairness Limit Violated'}
                    </span>
                  </div>
                  <h4 className="mt-1 text-base font-semibold text-[#103B36]">
                    {prop.destinationLabel}
                  </h4>
                  <p className="text-xs text-[#52625F]">
                    Households evaluated: {prop.includedErrands.map((e) => e.householdId).join(' + ')}
                  </p>
                </div>
              </div>

              <ul className="space-y-2 border-t border-slate-100 pt-3">
                {prop.fairness.violations.map((v, idx) => (
                  <li
                    key={`${prop.id}-${v.code}-${idx}`}
                    className="text-xs bg-amber-50/70 border border-amber-200/80 rounded-lg p-2.5 text-amber-950"
                  >
                    <div className="flex items-center gap-1.5 font-mono font-semibold text-[11px]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{v.code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{v.householdId}</span>
                    </div>
                    <p className="mt-1 leading-relaxed">{v.message}</p>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
