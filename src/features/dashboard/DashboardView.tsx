import type React from 'react';
import { ArrowRight, MapPin } from 'lucide-react';
import { AirPulseLocationPanel } from './AirPulseLocationPanel';
import { useAppContext } from '../../app/AppContext';
import { DEMO_SCENARIOS } from '../../data/fixtures/shantiDemo';
import { classifyUsAqi, formatMinuteOfDay } from '../../domain/exposure/exposureProxy';
import { Pm25ForecastChart } from '../../components/charts/Pm25ForecastChart';

export const DashboardView: React.FC = () => {
  const {
    workspace,
    activeHousehold,
    airQuality,
    environment,
    lowerPollutionWindows,
    activeRoutineTraces,
    effectivePlan,
    communityProposals,
    indoorRecommendations,
    impactLedger,
    loadDemoScenario,
    setActiveView,
  } = useAppContext();

  const currentReading = environment.current;
  const usAqiMeta = classifyUsAqi(currentReading?.usAqi ?? null);

  const currentRevisions = new Set(effectivePlan.potential.activities.map(({ revision }) => revision));
  const rescheduledCount = activeRoutineTraces.filter((trace) =>
    trace.status === 'rescheduled' && trace.revision && currentRevisions.has(trace.revision)).length;
  const eligibleProposals = communityProposals.filter((p) => p.scope === 'community' && p.status === 'accepted_eligible' && p.localConfirmation !== 'declined');
  const rejectedProposals = communityProposals.filter((p) => p.status !== 'accepted_eligible');

  return (
    <div className="space-y-8">
      <AirPulseLocationPanel />

      {/* 4-Column KPI Strip (Tabular Numerals, Single Elevation) */}
      <section aria-label="Key environmental and plan indicators" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">Modelled Outdoor PM2.5</p>
          <p className="mt-2 text-3xl font-semibold text-[#103B36] font-mono tabular-nums">
            {currentReading?.pm25 !== null && currentReading?.pm25 !== undefined
              ? `${currentReading.pm25}`
              : '—'}
            <span className="text-sm font-normal text-[#52625F] ml-1.5">µg/m³</span>
          </p>
          <p className="mt-2 text-xs text-[#52625F] tabular-nums">
            PM10: {currentReading?.pm10 ?? '—'} µg/m³ · Hour{' '}
            {currentReading ? `${String(currentReading.hourOfDay).padStart(2, '0')}:00` : '—'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">US AQI (EPA Scale — Not CPCB)</p>
          <p className="mt-2 text-3xl font-semibold text-[#103B36] font-mono tabular-nums">
            {currentReading?.usAqi ?? '—'}
          </p>
          <p
            className={`mt-2 text-xs font-medium ${
              usAqiMeta.severity === 'hazardous' || usAqiMeta.severity === 'very_unhealthy'
                ? 'text-red-800'
                : usAqiMeta.severity === 'unhealthy' || usAqiMeta.severity === 'sensitive'
                  ? 'text-amber-800'
                  : 'text-[#0F766E]'
            }`}
          >
            {usAqiMeta.label}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">Potential Vehicle Distance Avoided</p>
          <p className="mt-2 text-3xl font-semibold text-[#0F766E] font-mono tabular-nums">
            {impactLedger.potential.distanceDifferenceKm}
            <span className="text-sm font-normal text-[#52625F] ml-1.5">km</span>
          </p>
          <p className="mt-2 text-xs text-[#52625F] tabular-nums">
            Confirmed locally: {impactLedger.confirmed.distanceDifferenceKm} km ·{' '}
            {impactLedger.potential.tripsAvoided} trip(s) eligible
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-[#52625F]">Potential Outdoor Exposure Delta</p>
          <p className="mt-2 text-3xl font-semibold text-[#103B36] font-mono tabular-nums">
            {impactLedger.potential.exposureDifferenceUgH !== null
              ? `${impactLedger.potential.exposureDifferenceUgH > 0 ? '+' : ''}${impactLedger.potential.exposureDifferenceUgH}`
              : 'N/A'}
            <span className="text-sm font-normal text-[#52625F] ml-1.5">µg·h/m³</span>
          </p>
          <p className="mt-2 text-xs text-[#52625F] tabular-nums">
            {impactLedger.potential.exposurePercentChange !== null
              ? `${impactLedger.potential.exposurePercentChange}% vs baseline`
              : 'Insufficient forecast coverage'}
          </p>
        </div>
      </section>

      {/* Main 24-Hour PM2.5 Forecast + Lower-Pollution Windows */}
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <Pm25ForecastChart
            hourly={environment.planning}
            lowerWindows={lowerPollutionWindows}
            locationName={airQuality.location.name}
          />
          <p className="mt-3 text-xs text-[#52625F] border-t border-slate-100 pt-3">
            {airQuality.attribution}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h3 className="text-base font-semibold text-[#103B36]">
              Relatively Lower-Pollution Windows
            </h3>
            <p className="mt-1 text-xs text-[#52625F]">
              Lowest modelled 2-hour PM2.5 windows today. Relative minima reduce exposure proxy but
              are not guaranteed safe air during severe winter smog.
            </p>

            {lowerPollutionWindows.length > 0 ? (
              <ol className="mt-4 divide-y divide-slate-100 border-t border-b border-slate-100">
                {lowerPollutionWindows.map((win, idx) => (
                  <li key={win.label} className="py-3 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <span className="font-mono font-semibold text-[#103B36] tabular-nums">
                        {idx + 1}. {win.label}
                      </span>
                      <p className="text-xs text-[#52625F]">
                        Range {win.minPm25}–{win.maxPm25} µg/m³
                      </p>
                    </div>
                    <span className="font-mono text-sm font-medium text-[#0F766E] tabular-nums">
                      {win.meanPm25} µg/m³ avg
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-xs text-amber-800">
                Insufficient contiguous forecast data to identify lower-pollution windows.
              </p>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <p className="text-xs font-semibold text-[#103B36]">
              Scenario Comparison Presets
            </p>
            <div className="space-y-1.5">
              {DEMO_SCENARIOS.map((preset) => {
                const isActive = workspace.activeScenarioId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => loadDemoScenario(preset.id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                      isActive
                        ? 'border-[#0F766E] bg-[#0F766E]/5 text-[#103B36] font-medium'
                        : 'border-slate-200 bg-white text-[#52625F] hover:border-slate-300'
                    }`}
                  >
                    <span className="block text-[#103B36] font-medium">{preset.name}</span>
                    <span className="block mt-0.5 text-[11px] text-[#52625F]">
                      {preset.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Actionable Workflow Summaries */}
      <section aria-label="Module workflow summaries" className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52625F]">RoutineShift · {activeHousehold.anonymousLabel}</p>
            <h3 className="mt-1 text-base font-semibold text-[#103B36]">
              {rescheduledCount} Feasible Routine Shift(s)
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-[#52625F]">
              {activeRoutineTraces.slice(0, 3).map((tr) => (
                <li key={tr.activityId} className="flex items-center justify-between gap-2">
                  <span className="truncate text-[#172B28]">{tr.title}</span>
                  <span className="font-mono tabular-nums shrink-0">
                    {tr.status === 'rescheduled'
                      ? `${formatMinuteOfDay(tr.baselineStartMinute)} → ${formatMinuteOfDay(tr.proposedStartMinute)}`
                      : tr.status === 'kept_fixed'
                        ? 'Fixed'
                        : 'Kept'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('routine')}
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Inspect Smart Routine
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52625F]">CommunitySync &amp; FairAir</p>
            <h3 className="mt-1 text-base font-semibold text-[#103B36]">
              {eligibleProposals.length} Eligible · {rejectedProposals.length} Rejected by FairAir
            </h3>
            <p className="mt-2 text-xs text-[#52625F] leading-relaxed">
              Evaluated {workspace.households.length} anonymous households. Every consolidation must
              satisfy voluntary consent, carrying capacity, additional time, and exposure limits.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('community')}
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Review Proposals &amp; Fairness Guard
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs text-[#52625F]">IndoorShield · {activeHousehold.budgetCategory.replace('_', ' ')}</p>
            <h3 className="mt-1 text-base font-semibold text-[#103B36]">
              {indoorRecommendations.filter((r) => r.usesExistingResources).length} Zero-Cost / Existing-Resource Actions
            </h3>
            <p className="mt-2 text-xs text-[#52625F] leading-relaxed">
              Top priority: {indoorRecommendations[0]?.title ?? 'Review indoor air controls.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveView('indoor')}
            className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Open IndoorShield Guidance
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Household Profile Completion & Quick Navigation */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <MapPin className="w-4 h-4 text-[#0F766E] shrink-0" aria-hidden="true" />
          <div className="text-xs text-[#52625F]">
            <span className="font-semibold text-[#103B36]">
              Workspace Status: {workspace.households.length} anonymous household profiles
            </span>
            {' · '}
            <span>
              {activeHousehold.activities.length} routines configured for {activeHousehold.anonymousLabel}
            </span>
            {' · '}
            <span>{workspace.savedPlans.length} saved plan snapshot(s)</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveView('household')}
            className="text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Edit Household Constraints
          </button>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => setActiveView('impact')}
            className="text-xs font-semibold text-[#0F766E] hover:underline"
          >
            Open ImpactLedger &amp; Export
          </button>
        </div>
      </section>
    </div>
  );
};
