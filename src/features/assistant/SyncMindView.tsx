import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { SYNCMIND_LIMITS, type ExplainPlanResponse } from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';
import { INDOOR_RECOMMENDATION_CATALOGUE } from '../../data/evidence/indoorCatalogue';
import { explainPlanDeterministically } from '../../../shared/syncMindFallback';
import { buildEdgeFacts } from './edge/grounding';
import { SyncMindEdge } from './edge/SyncMindEdge';

const SUGGESTED_PROMPTS = [
  'Why were some community errand proposals rejected by FairAir?',
  'Which daily routines shifted today, and why was my office commute kept fixed?',
  'What zero-budget indoor air quality actions best fit my current household equipment?',
  'What assumptions limit the exposure and CO2 estimates in ImpactLedger?',
];

export const SyncMindView: React.FC = () => {
  const {
    workspace,
    airQuality,
    environment,
    activeHousehold,
    activeRoutineTraces,
    effectivePlan,
    indoorRecommendations,
    impactLedger,
  } = useAppContext();

  const [question, setQuestion] = useState(SUGGESTED_PROMPTS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<ExplainPlanResponse | null>(null);

  const appliedChanges = new Map(effectivePlan.potential.activities.map(({ original, revision }) => [original.id, revision]));
  const routines = activeRoutineTraces.filter((trace) => trace.status !== 'rescheduled' ||
    (trace.userDecision !== 'rejected' && !trace.confirmationBlocked && appliedChanges.get(trace.activityId) === trace.revision));
  const proposals = effectivePlan.proposals.filter((proposal) => proposal.localConfirmation !== 'declined');
  const approved = [...new Set(indoorRecommendations.map((rec) => rec.id))];

  const householdRejections = proposals.filter(p => p.scope === 'community' && p.status === 'rejected_fairness' &&
    (p.carrierHouseholdId === workspace.activeHouseholdId || p.includedErrands.some(e => e.householdId === workspace.activeHouseholdId)));
  const equipment = activeHousehold.equipment;
  const edgeIndoorIds = approved.filter(id => (id !== 'IAQ-003' || equipment.hasDampMop) &&
    (id !== 'IAQ-001' || equipment.usesIncenseOrDhoop));
  const edgeFacts = buildEdgeFacts(routines, householdRejections.flatMap(p => p.fairness.violations.map(v => v.code)), edgeIndoorIds, impactLedger);

  const handleAsk = async (promptText?: string) => {
    if (loading) return;
    const q = (promptText ?? question).trim();
    if (q.length < 3) {
      setError('Please enter a question (minimum 3 characters).');
      return;
    }

    setQuestion(q);
    setLoading(true);
    setError(null);
    try {
      const currentPoint = environment.current;
      const selectedProposals = proposals.slice(0, SYNCMIND_LIMITS.communities);
      const omittedCount = Math.max(0, routines.length - SYNCMIND_LIMITS.routines) +
        (proposals.length - selectedProposals.length) + Math.max(0, approved.length - SYNCMIND_LIMITS.approvedIndoorIds) +
        selectedProposals.reduce((count, proposal) => count +
          Math.max(0, new Set(proposal.fairness.violations.map(({ code }) => code)).size - SYNCMIND_LIMITS.violationCodes), 0);
      const result = await Promise.resolve().then(() => explainPlanDeterministically({
        question: q,
        language: workspace.language,
        planContext: {
          city: airQuality.location.name.slice(0, 80),
          dataState: airQuality.dataState,
          currentPm25: currentPoint?.pm25 ?? null,
          currentUsAqi: currentPoint?.usAqi ?? null,
          routineSummaries: routines.slice(0, SYNCMIND_LIMITS.routines).map((trace) => ({
            title: trace.title, status: trace.status, baselineStartMinute: trace.baselineStartMinute,
            proposedStartMinute: trace.proposedStartMinute, exposureDeltaUgH: trace.exposureDeltaUgH,
            reason: trace.reason.slice(0, 280),
          })),
          communitySummaries: selectedProposals.map((proposal) => ({
            destinationLabel: proposal.destinationLabel, status: proposal.status,
            kmSaved: proposal.status === 'accepted_eligible' ? proposal.kmSaved : null,
            tripsAvoided: proposal.tripsAvoided,
            violationCodes: [...new Set(proposal.fairness.violations.map(({ code }) => code))].slice(0, SYNCMIND_LIMITS.violationCodes),
            rationale: proposal.rationale.slice(0, 300),
          })),
          approvedIndoorIds: approved.slice(0, SYNCMIND_LIMITS.approvedIndoorIds),
          potentialKmSaved: impactLedger.potential.distanceDifferenceKm,
          confirmedKmSaved: impactLedger.confirmed.distanceDifferenceKm,
          omittedCount,
        },
      }, 'Processed in your browser with deterministic rules.'));
      setResponse(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate explanation.');
    } finally {
      setLoading(false);
    }
  };

  const referencedCards = (response?.referencedIndoorIds ?? [])
    .map((id) => INDOOR_RECOMMENDATION_CATALOGUE.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div className="space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="mt-1 text-xl font-semibold text-[#103B36]">
            SyncMind Contextual Assistant
          </h2>
          <p className="mt-1.5 text-xs text-[#52625F] leading-relaxed">
            Ask why a routine moved, why FairAir rejected a community proposal, or which approved
            IndoorShield actions fit your budget. Explain Plan uses local rules. For on-device generation, load SyncMind Edge below.
          </p>
        </div>

        {/* Suggested Prompts */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#103B36]">Suggested Questions</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => void handleAsk(prompt)}
                disabled={loading}
                className="text-left px-3.5 py-2.5 text-xs border border-slate-200 rounded-lg bg-slate-50/70 hover:bg-slate-100 text-[#172B28] transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Question Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAsk();
          }}
          className="space-y-3 border-t border-slate-100 pt-4"
        >
          <label htmlFor="syncmind-question" className="block text-xs font-medium text-[#103B36]">
            Ask SyncMind about your active plan
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="syncmind-question"
              type="text"
              maxLength={SYNCMIND_LIMITS.question}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask why an errand was consolidated or rejected..."
              className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-[#172B28]"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {loading ? 'Explaining...' : 'Explain Plan'}
            </button>
          </div>
        </form>

        <p className="sr-only" role="status">{loading ? 'Preparing the plan explanation.' : response ? 'Plan explanation ready.' : ''}</p>
        {error && (
          <p role="alert" className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
      </section>

      <SyncMindEdge question={question} facts={edgeFacts} language={workspace.language} dataState={airQuality.dataState}
        onFallback={() => void handleAsk()} />
      {/* Response Panel */}
      {response && (
        <section
          aria-live="polite"
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs">
            <span className="font-semibold text-[#103B36]">
              Response Mode:{' '}
              {response.mode === 'gemini'
                ? `Live Gemini (${response.modelUsed})`
                : 'Deterministic Rule-Based Fallback'}
            </span>
            {response.fallbackReason && (
              <span className="text-amber-900">{response.fallbackReason}</span>
            )}
          </div>

          <div className="text-sm text-[#172B28] leading-relaxed whitespace-pre-line">
            {response.answer}
          </div>

          {referencedCards.length > 0 && (
            <div className="border-t border-slate-100 pt-4 space-y-2">
              <p className="text-xs font-semibold text-[#103B36]">
                Referenced Evidence-Backed IndoorShield Actions
              </p>
              <ul className="space-y-2 text-xs">
                {referencedCards.map((rec) => (
                  <li key={rec.id} className="border border-slate-200 rounded-lg p-3">
                    <span className="font-mono font-semibold text-[#0F766E] mr-2">{rec.id}</span>
                    <span className="font-medium text-[#172B28]">{rec.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {response.assumptionsAndLimits.length > 0 && (
            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-[#103B36] mb-1.5">
                Key Assumptions &amp; Limitations
              </p>
              <ul className="list-disc list-inside space-y-1 text-xs text-[#52625F]">
                {response.assumptionsAndLimits.map((limit, idx) => (
                  <li key={idx}>{limit}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
