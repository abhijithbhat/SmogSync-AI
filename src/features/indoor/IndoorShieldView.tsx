import React, { useMemo, useState } from 'react';
import { ExternalLink, ShieldAlert } from 'lucide-react';
import type { BudgetCategory, EligibleIndoorRecommendation } from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';
import { selectIndoorRecommendations } from '../../domain/recommendations/indoorShield';

const BUDGET_LABELS: Record<BudgetCategory, string> = {
  zero_budget: 'Zero Budget',
  low_budget: 'Low Budget',
  moderate_budget: 'Moderate Budget',
  flexible_budget: 'Flexible Budget',
};

export const IndoorShieldView: React.FC = () => {
  const { activeHousehold, environment } = useAppContext();
  const [budgetFilter, setBudgetFilter] = useState<BudgetCategory | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<
    EligibleIndoorRecommendation['category'] | 'all'
  >('all');
  const [existingOnly, setExistingOnly] = useState(false);

  const currentPm25 = environment.current?.pm25 ?? null;

  const recommendations = useMemo(
    () =>
      selectIndoorRecommendations(activeHousehold, currentPm25, {
        budget: budgetFilter,
        category: categoryFilter,
        existingResourcesOnly: existingOnly,
        forecastWindows: environment.windows,
      }),
    [activeHousehold, currentPm25, budgetFilter, categoryFilter, existingOnly, environment.windows],
  );

  return (
    <div className="space-y-8">
      {/* Scope, Filters & Evidence Guardrails */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-xs text-[#52625F]">
              Curated Evidence Catalogue · {activeHousehold.anonymousLabel} · Budget:{' '}
              {BUDGET_LABELS[activeHousehold.budgetCategory]}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-[#103B36]">
              IndoorShield — Source Control &amp; Resource-Aware Indoor Air Guidance
            </h2>
            <p className="mt-2 text-xs text-[#52625F] leading-relaxed">
              Recommendations prioritise eliminating indoor smoke sources and using existing
              equipment before suggesting purchases. Educational guidance only — not medical
              treatment. SmogSync never infers indoor PM2.5 from outdoor readings or invents
              unverified percentage reduction claims.
            </p>
          </div>
        </div>

        {/* Interactive Filters */}
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-4 text-xs">
          <div className="flex items-center gap-2">
            <label htmlFor="indoor-budget-filter" className="font-medium text-[#103B36]">
              Budget:
            </label>
            <select
              id="indoor-budget-filter"
              value={budgetFilter}
              onChange={(e) => setBudgetFilter(e.target.value as BudgetCategory | 'all')}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-[#172B28]"
            >
              <option value="all">All Eligible</option>
              <option value="zero_budget">Zero Budget Only</option>
              <option value="low_budget">Low Budget</option>
              <option value="moderate_budget">Moderate Budget</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="indoor-cat-filter" className="font-medium text-[#103B36]">
              Intervention Type:
            </label>
            <select
              id="indoor-cat-filter"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value as EligibleIndoorRecommendation['category'] | 'all',
                )
              }
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-[#172B28]"
            >
              <option value="all">All Categories</option>
              <option value="source_control">Source Control</option>
              <option value="ventilation">Ventilation</option>
              <option value="filtration">Filtration</option>
              <option value="cleaning">Dust &amp; Cleaning</option>
              <option value="behavioral">Envelope &amp; Habits</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-2 cursor-pointer text-[#172B28]">
            <input
              type="checkbox"
              checked={existingOnly}
              onChange={(e) => setExistingOnly(e.target.checked)}
              className="w-4 h-4 accent-[#0F766E]"
            />
            <span>Existing resources only</span>
          </label>
        </div>
      </section>

      {/* Recommendation Cards */}
      <section aria-label="Filtered indoor air recommendations" className="space-y-4">
        {recommendations.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-[#52625F]">
            No recommendations match the current filter combination. Clear filters to view all
            zero-cost and resource-aware interventions for {activeHousehold.anonymousLabel}.
          </div>
        ) : (
          recommendations.map((rec) => (
            <article
              key={rec.id}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#52625F]">
                    <span className="font-mono font-semibold text-[#103B36]">{rec.id}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{rec.category.replace('_', ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#0F766E]">
                      {BUDGET_LABELS[rec.budgetCategory]}
                    </span>
                    {rec.usesExistingResources && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Uses Existing Household Resources</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[#103B36]">{rec.title}</h3>
                </div>
              </div>

              <p className="text-sm text-[#172B28] leading-relaxed">{rec.description}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs">
                <div className="space-y-2">
                  <p>
                    <strong className="text-[#103B36]">Why matched:</strong>{' '}
                    <span className="text-[#52625F]">{rec.matchReason}</span>
                  </p>
                  <p>
                    <strong className="text-[#103B36]">Qualitative mechanism:</strong>{' '}
                    <span className="text-[#52625F]">{rec.qualitativeMechanism}</span>
                  </p>
                  <p>
                    <strong className="text-[#103B36]">Required resources:</strong>{' '}
                    <span className="text-[#52625F]">
                      {rec.requiredResources.length > 0
                        ? rec.requiredResources.join(', ')
                        : 'None (behavioral / source elimination)'}
                    </span>
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-start gap-2 bg-amber-50/70 border border-amber-200/80 rounded-lg p-3 text-amber-950">
                    <ShieldAlert className="w-4 h-4 shrink-0 text-amber-800 mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="block font-semibold">Safety &amp; Contraindications</strong>
                      <p className="mt-0.5 leading-relaxed">{rec.contraindications.join(' ')}</p>
                    </div>
                  </div>
                  {rec.tradeoffNote && (
                    <p className="text-[#52625F]">
                      <strong className="text-[#103B36]">Indoor/Outdoor Trade-off:</strong>{' '}
                      {rec.tradeoffNote}
                    </p>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#52625F]">
                <span>
                  <strong className="text-[#103B36]">Evidence limitation:</strong>{' '}
                  {rec.evidenceLimitations}
                </span>
                <a
                  href={rec.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#0F766E] font-medium hover:underline whitespace-nowrap shrink-0"
                >
                  {rec.sourceTitle}
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
};
