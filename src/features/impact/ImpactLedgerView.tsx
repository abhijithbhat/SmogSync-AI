import React, { useMemo } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useAppContext } from '../../app/AppContext';
import { DEMO_SCENARIOS } from '../../data/fixtures/shantiDemo';
import { EMISSION_FACTORS } from '../../data/evidence/emissionFactors';
import { buildEffectivePlan } from '../../domain/plan/effectivePlan';
import { buildImpactLedger } from '../../domain/impact/impactLedger';
import {
  generateImpactCsvReport,
  serializeWorkspaceJson,
} from '../../domain/export/reportExport';

export const ImpactLedgerView: React.FC = () => {
  const {
    workspace,
    airQuality,
    allRoutineTraces,
    communityProposals,
    impactLedger,
    effectivePlan,
    loadDemoScenario,
  } = useAppContext();

  // Compute live comparison across all 3 built-in scenario presets using the exact same deterministic engines
  const scenarioComparison = useMemo(() => {
    return DEMO_SCENARIOS.map((preset) => {
      const ledger = buildImpactLedger(buildEffectivePlan(preset.households, preset.forecast.hourly));
      return {
        id: preset.id,
        name: preset.name,
        subtitle: preset.subtitle,
        potentialKmSaved: ledger.potential.distanceDifferenceKm,
        tripsAvoided: ledger.potential.tripsAvoided,
        exposureDelta: ledger.potential.exposureDifferenceUgH,
        exposurePct: ledger.potential.exposurePercentChange,
        eligibleCount: ledger.potential.eligibleProposalsCount,
        co2SavedKg: ledger.potential.illustrativeCo2SavedKg,
      };
    });
  }, []);

  const handleDownloadCsv = () => {
    const csv = generateImpactCsvReport(
      airQuality,
      allRoutineTraces,
      communityProposals,
      impactLedger,
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smogsync-impact-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    if (!window.confirm('This report can include locations and household schedules. Export it to your device?')) return;
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        airQualityMeta: {
          location: airQuality.location,
          dataState: airQuality.dataState,
          source: airQuality.source,
          forecastTimestamp: airQuality.forecastTimestamp,
          retrievedAt: airQuality.retrievedAt,
        },
        impactLedger,
        forecast: airQuality,
        forecastRevision: effectivePlan.forecastRevision,
        workspace: JSON.parse(serializeWorkspaceJson(workspace)),
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smogsync-impact-report-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const { potential, confirmed } = impactLedger;

  return (
    <div className="space-y-8">
      {/* Header & Exports */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs text-[#52625F]">
              Single-Source-of-Truth Counterfactual Comparison · Potential vs User-Confirmed vs
              Unmeasured Actual
            </p>
            <h2 className="mt-1 text-xl font-semibold text-[#103B36]">
              ImpactLedger — Transparent Before-and-After Accounting
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D5E58] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV Report
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-[#172B28] rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export JSON Report
            </button>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-[#52625F] leading-relaxed">
          <strong className="text-[#103B36]">Unmeasured Actual Outcome Disclosure:</strong>{' '}
          {impactLedger.unmeasuredActualNote}
        </div>
      </section>

      {/* Side-by-Side Potential vs User-Confirmed Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#103B36]">
          Counterfactual Metrics Reconciliation
        </h3>
        <div tabIndex={0} role="region" aria-label="Planned impact totals" className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2.5 px-3 font-medium">Metric</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Baseline</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">
                  Potential Planned (All Eligible)
                </th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">
                  User-Confirmed Planned
                </th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Actual Measured</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-2.5 px-3 font-medium text-[#172B28]">Motorized Vehicle Trips</td>
                <td className="py-2.5 px-3 text-right font-mono">{potential.baselineVehicleTrips}</td>
                <td className="py-2.5 px-3 text-right font-mono text-[#0F766E]">
                  {potential.proposedVehicleTrips} (-{potential.tripsAvoided} avoided)
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#103B36]">
                  {confirmed.proposedVehicleTrips} (-{confirmed.tripsAvoided} avoided)
                </td>
                <td className="py-2.5 px-3 text-right text-[#52625F]">Unmeasured</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-[#172B28]">Motorized Vehicle Distance (km)</td>
                <td className="py-2.5 px-3 text-right font-mono">{potential.baselineVehicleKm} km</td>
                <td className="py-2.5 px-3 text-right font-mono text-[#0F766E]">
                  {potential.proposedVehicleKm} km (-{potential.distanceDifferenceKm} km)
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#103B36]">
                  {confirmed.proposedVehicleKm} km (-{confirmed.distanceDifferenceKm} km)
                </td>
                <td className="py-2.5 px-3 text-right text-[#52625F]">Unmeasured</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-[#172B28]">
                  Outdoor PM2.5 Exposure Proxy (µg·h/m³)
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {potential.baselineExposureUgH !== null
                    ? `${potential.baselineExposureUgH} µg·h/m³`
                    : 'N/A'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#0F766E]">
                  {potential.proposedExposureUgH !== null
                    ? `${potential.proposedExposureUgH} (${potential.exposureDifferenceUgH !== null && potential.exposureDifferenceUgH > 0 ? '+' : ''}${potential.exposureDifferenceUgH ?? 0}${potential.exposurePercentChange !== null ? ` / ${potential.exposurePercentChange}%` : ''})`
                    : 'N/A'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#103B36]">
                  {confirmed.proposedExposureUgH !== null
                    ? `${confirmed.proposedExposureUgH} (${confirmed.exposureDifferenceUgH !== null && confirmed.exposureDifferenceUgH > 0 ? '+' : ''}${confirmed.exposureDifferenceUgH ?? 0}${confirmed.exposurePercentChange !== null ? ` / ${confirmed.exposurePercentChange}%` : ''})`
                    : 'N/A'}
                </td>
                <td className="py-2.5 px-3 text-right text-[#52625F]">Unmeasured</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-[#172B28]">
                  Illustrative Tailpipe CO2 Avoided (Distinct from PM2.5 / AQI)
                </td>
                <td className="py-2.5 px-3 text-right font-mono">—</td>
                <td className="py-2.5 px-3 text-right font-mono text-[#0F766E]">
                  {potential.illustrativeCo2SavedKg !== null
                    ? `${potential.illustrativeCo2SavedKg} kg CO2`
                    : 'Omitted (No factor)'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#103B36]">
                  {confirmed.illustrativeCo2SavedKg !== null
                    ? `${confirmed.illustrativeCo2SavedKg} kg CO2`
                    : 'Omitted (No factor)'}
                </td>
                <td className="py-2.5 px-3 text-right text-[#52625F]">Unmeasured</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-medium text-[#172B28]">Community Proposals</td>
                <td className="py-2.5 px-3 text-right font-mono">0</td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {potential.eligibleProposalsCount} FairAir-eligible
                </td>
                <td className="py-2.5 px-3 text-right font-mono">
                  {confirmed.confirmedProposalsCount} locally confirmed
                </td>
                <td className="py-2.5 px-3 text-right text-[#52625F]">Unmeasured</td>
              </tr>
            </tbody>
          </table>
        </div>

        <p className="text-xs text-[#52625F] leading-relaxed">
          {potential.co2CalculationCoverageNote}
          {impactLedger.missingDistanceErrandsCount > 0
            ? ` Note: ${impactLedger.missingDistanceErrandsCount} motorized errand(s) lack declared road distance and are excluded from km totals rather than invented.`
            : ''}
          {impactLedger.missingForecastActivitiesCount > 0
            ? ` ${impactLedger.missingForecastActivitiesCount} activity overlaps a missing forecast hour and is excluded from exposure totals.`
            : ''}
        </p>
      </section>

      {/* Per-Participant Burden Distribution */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#103B36]">
          Community Workload &amp; Exposure Burden Distribution
        </h3>
        <div tabIndex={0} role="region" aria-label="Participant burdens" className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2 px-3 font-medium">Household</th>
                <th scope="col" className="py-2 px-3 font-medium">Role in Eligible Plans</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">Additional Time</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">Additional Exposure</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">Extra Errands</th>
                <th scope="col" className="py-2 px-3 font-medium text-right">FairAir Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {impactLedger.participantBurdens.map((b) => (
                <tr key={b.householdId}>
                  <td className="py-2 px-3 font-medium text-[#172B28]">{b.householdLabel}</td>
                  <td className="py-2 px-3 capitalize text-[#52625F]">{b.role}</td>
                  <td className="py-2 px-3 text-right font-mono">+{b.additionalTimeMinutes} min</td>
                  <td className="py-2 px-3 text-right font-mono">
                    {b.additionalExposureUgH !== null ? `+${b.additionalExposureUgH} µg·h/m³` : 'N/A'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{b.extraErrandsCount}</td>
                  <td className="py-2 px-3 text-right font-medium text-[#0F766E]">
                    {b.withinLimits ? 'Within Limits' : 'Violation'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Multi-Scenario Comparison Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-[#103B36]">
            Multi-Scenario Comparison (Derived Deterministically from Fixtures)
          </h3>
          <p className="text-xs text-[#52625F]">
            Compare how pollution severity and voluntary household participation limits affect
            potential savings across three reproducible community scenarios.
          </p>
        </div>

        <div tabIndex={0} role="region" aria-label="Synthetic scenario comparisons" className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse tabular-nums">
            <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
              <tr>
                <th scope="col" className="py-2.5 px-3 font-medium">Scenario</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Eligible Pools</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Trips Avoided</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Distance Saved</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Exposure Delta</th>
                <th scope="col" className="py-2.5 px-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scenarioComparison.map((row) => (
                <tr
                  key={row.id}
                  className={workspace.activeScenarioId === row.id ? 'bg-[#0F766E]/5' : ''}
                >
                  <td className="py-2.5 px-3">
                    <span className="font-medium text-[#172B28]">{row.name}</span>
                    <span className="block text-[11px] text-[#52625F]">{row.subtitle}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{row.eligibleCount}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{row.tripsAvoided}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#0F766E]">
                    {row.potentialKmSaved} km
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    {row.exposureDelta !== null
                      ? `${row.exposureDelta} µg·h/m³ (${row.exposurePct ?? 0}%)`
                      : 'N/A'}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => loadDemoScenario(row.id)}
                      className="text-[#0F766E] font-semibold hover:underline"
                    >
                      {workspace.activeScenarioId === row.id ? 'Active' : 'Load'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Expandable Calculation Methodology & Emission Factor Provenance */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <details>
          <summary className="text-sm font-semibold text-[#103B36] cursor-pointer">
            Expand Calculation Methodology &amp; Emission Factor Provenance
          </summary>
          <div className="mt-4 space-y-4 text-xs text-[#52625F] leading-relaxed">
            <p>
              <strong className="text-[#103B36]">1. Outdoor Exposure Proxy:</strong> E = Σ (PM2.5_h
              × overlap_hours_h), computed identically for baseline and proposed intervals in
              µg·h/m³. Partial hours and midnight crossings are integrated per hour. Missing
              forecast hours yield null rather than 0.
            </p>
            <p>
              <strong className="text-[#103B36]">2. Vehicle Distance Avoided:</strong> Sum of
              user-declared round-trip kilometres for independent motorized trips minus remaining
              and consolidated motorized trips. Every physical vehicle journey is counted strictly
              once. Straight-line distances are never substituted for road distances.
            </p>
            <p>
              <strong className="text-[#103B36]">3. Illustrative Tailpipe CO2:</strong> Estimated
              CO2 = Σ (avoided motorized km × vehicle-specific g CO2/km) ÷ 1000. CO2 is strictly
              separated from PM2.5, PM10, and local AQI.
            </p>
            <div tabIndex={0} role="region" aria-label="Methodology assumptions" className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-[#103B36] border-b border-slate-200">
                  <tr>
                    <th scope="col" className="py-2 px-3 font-medium">Mode</th>
                    <th scope="col" className="py-2 px-3 font-medium text-right">g CO2 / km</th>
                    <th scope="col" className="py-2 px-3 font-medium">Provenance &amp; Limitations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.values(EMISSION_FACTORS).map((spec) => (
                    <tr key={spec.mode}>
                      <td className="py-2 px-3 font-medium text-[#172B28]">{spec.label}</td>
                      <td className="py-2 px-3 text-right font-mono">
                        {spec.tailpipeCo2GPerKm !== null ? spec.tailpipeCo2GPerKm : 'Omitted'}
                      </td>
                      <td className="py-2 px-3">
                        {spec.provenance} {spec.limitations}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
};
