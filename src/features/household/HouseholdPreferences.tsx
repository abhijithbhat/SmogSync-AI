import { BudgetCategorySchema, CookingFuelSchema } from '../../../shared/schemas/domain';
import { useAppContext } from '../../app/AppContext';

export function HouseholdPreferences() {
  const { activeHousehold, updateHousehold } = useAppContext();

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="text-base font-semibold text-[#103B36]">
          Household Context, Budget &amp; Indoor Equipment
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="hh-label" className="block text-xs font-medium text-[#103B36] mb-1">
              Anonymous Label
            </label>
            <input
              id="hh-label"
              type="text"
              maxLength={64}
              value={activeHousehold.anonymousLabel}
              onChange={(e) =>
                updateHousehold({ ...activeHousehold, anonymousLabel: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="hh-members" className="block text-xs font-medium text-[#103B36] mb-1">
              Household Members
            </label>
            <input
              id="hh-members"
              type="number"
              min={1}
              max={15}
              value={activeHousehold.memberCount}
              onChange={(e) =>
                updateHousehold({
                  ...activeHousehold,
                  memberCount: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="hh-budget" className="block text-xs font-medium text-[#103B36] mb-1">
              Indoor Action Budget
            </label>
            <select
              id="hh-budget"
              value={activeHousehold.budgetCategory}
              onChange={(event) => {
                const budget = BudgetCategorySchema.safeParse(event.target.value);
                if (budget.success) updateHousehold({ ...activeHousehold, budgetCategory: budget.data });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="zero_budget">Zero Upfront Budget</option>
              <option value="low_budget">Low Budget</option>
              <option value="moderate_budget">Moderate Budget</option>
              <option value="flexible_budget">Flexible Budget</option>
            </select>
          </div>

          <div>
            <label htmlFor="hh-fuel" className="block text-xs font-medium text-[#103B36] mb-1">
              Primary Cooking Fuel
            </label>
            <select
              id="hh-fuel"
              value={activeHousehold.equipment.cookingFuel}
              onChange={(event) => {
                const fuel = CookingFuelSchema.safeParse(event.target.value);
                if (fuel.success) updateHousehold({
                  ...activeHousehold, equipment: { ...activeHousehold.equipment, cookingFuel: fuel.data },
                });
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="lpg_png">LPG / Piped Natural Gas</option>
              <option value="electric_induction">Electric / Induction</option>
              <option value="unspecified">Not specified</option>
              <option value="biomass_other">Other / Mixed Fuel</option>
            </select>
          </div>
        </div>

        <fieldset className="border-t border-slate-100 pt-4">
          <legend className="text-xs font-semibold text-[#103B36] mb-3">
            Available Household Equipment &amp; Indoor Sources
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
            {(
              [
                ['hasHepaPurifier', 'Portable HEPA Air Purifier'],
                ['hasKitchenExhaust', 'Outdoor-Vented Kitchen Exhaust'],
                ['hasCrossVentilation', 'Cross-Ventilation Windows'],
                ['hasDampMop', 'Damp Mop / Wet Microfiber'],
                ['hasN95Masks', 'Fitted N95 / FFP2 Masks'],
                ['usesIncenseOrDhoop', 'Burns Incense / Dhoop Indoors'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="flex items-center gap-2.5 text-xs text-[#172B28] cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeHousehold.equipment[field]}
                  onChange={(e) =>
                    updateHousehold({
                      ...activeHousehold,
                      equipment: {
                        ...activeHousehold.equipment,
                        [field]: e.target.checked,
                      },
                    })
                  }
                  className="w-4 h-4 accent-[#0F766E] rounded"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {/* FairAir Hard-Constraint Personal Limits */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-[#103B36]">
            Community Participation &amp; FairAir Personal Limits
          </h3>
          <p className="mt-1 text-xs text-[#52625F]">
            FairAir enforces these limits strictly. Emission savings can never override any limit
            set below.
          </p>
        </div>

        <div className="space-y-3">
          <label className="flex items-start gap-2.5 text-xs text-[#172B28] cursor-pointer">
            <input
              type="checkbox"
              checked={activeHousehold.communityPrefs.voluntaryParticipation}
              onChange={(e) =>
                updateHousehold({
                  ...activeHousehold,
                  communityPrefs: {
                    ...activeHousehold.communityPrefs,
                    voluntaryParticipation: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 mt-0.5 accent-[#0F766E] rounded"
            />
            <span>
              <strong className="font-semibold">Opt into voluntary community errand sharing</strong>{' '}
              (if unchecked, FairAir rejects assigning or combining errands with this household)
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-xs text-[#172B28] cursor-pointer">
            <input
              type="checkbox"
              checked={activeHousehold.communityPrefs.adultManagedConfirmed}
              onChange={(e) =>
                updateHousehold({
                  ...activeHousehold,
                  communityPrefs: {
                    ...activeHousehold.communityPrefs,
                    adultManagedConfirmed: e.target.checked,
                  },
                })
              }
              className="w-4 h-4 mt-0.5 accent-[#0F766E] rounded"
            />
            <span>
              <strong className="font-semibold">Adult-managed coordination confirmed</strong>{' '}
              (no unaccompanied minor travel or public stranger matching)
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 pt-4">
          <div>
            <label htmlFor="limit-time" className="block text-xs font-medium text-[#103B36] mb-1">
              Max Extra Time (min)
            </label>
            <input
              id="limit-time"
              type="number"
              min={0}
              max={120}
              value={activeHousehold.communityPrefs.maxAdditionalTimeMinutes}
              onChange={(e) =>
                updateHousehold({
                  ...activeHousehold,
                  communityPrefs: {
                    ...activeHousehold.communityPrefs,
                    maxAdditionalTimeMinutes: Math.max(0, Math.min(120, Number(e.target.value) || 0)),
                  },
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="limit-exposure" className="block text-xs font-medium text-[#103B36] mb-1">
              Max Extra Exposure (µg·h/m³)
            </label>
            <input
              id="limit-exposure"
              type="number"
              min={0}
              max={500}
              value={activeHousehold.communityPrefs.maxAdditionalExposureUgH}
              onChange={(e) =>
                updateHousehold({
                  ...activeHousehold,
                  communityPrefs: {
                    ...activeHousehold.communityPrefs,
                    maxAdditionalExposureUgH: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                  },
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="limit-capacity" className="block text-xs font-medium text-[#103B36] mb-1">
              Carrying Capacity (units)
            </label>
            <input
              id="limit-capacity"
              type="number"
              min={1}
              max={15}
              value={activeHousehold.communityPrefs.carryingCapacityUnits}
              onChange={(e) =>
                updateHousehold({
                  ...activeHousehold,
                  communityPrefs: {
                    ...activeHousehold.communityPrefs,
                    carryingCapacityUnits: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                  },
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
