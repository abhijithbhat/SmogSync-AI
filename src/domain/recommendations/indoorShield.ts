import type {
  BudgetCategory,
  EligibleIndoorRecommendation,
  HouseholdProfile,
} from '../../../shared/schemas/domain';
import { INDOOR_RECOMMENDATION_CATALOGUE } from '../../data/evidence/indoorCatalogue';

const BUDGET_ORDER: Record<BudgetCategory, number> = {
  zero_budget: 0,
  low_budget: 1,
  moderate_budget: 2,
  flexible_budget: 3,
};

export interface IndoorShieldFilter {
  budget?: BudgetCategory | 'all';
  existingResourcesOnly?: boolean;
  category?: EligibleIndoorRecommendation['category'] | 'all';
}

/**
 * Evidence-based IndoorShield Recommendation Engine (Module 6).
 *
 * Prioritises source control and existing household resources before recommending purchases.
 * Never fabricates numerical indoor PM2.5 reduction percentages or infers indoor PM2.5 from outdoor data.
 */
export function selectIndoorRecommendations(
  household: HouseholdProfile,
  currentOutdoorPm25: number | null,
  filter: IndoorShieldFilter = {},
): EligibleIndoorRecommendation[] {
  const highOutdoorPm25 = currentOutdoorPm25 !== null && currentOutdoorPm25 >= 55;
  const householdBudgetRank = BUDGET_ORDER[household.budgetCategory];
  const results: EligibleIndoorRecommendation[] = [];

  for (const item of INDOOR_RECOMMENDATION_CATALOGUE) {
    const itemBudgetRank = BUDGET_ORDER[item.budgetCategory];
    let score = 0;
    let usesExistingResources = item.budgetCategory === 'zero_budget';
    let matchReason = 'General evidence-backed indoor air quality practice.';
    let tradeoffNote: string | null = null;
    let eligible = true;

    switch (item.id) {
      case 'IAQ-001': // Pause incense/dhoop
        if (household.equipment.usesIncenseOrDhoop) {
          score = 100;
          matchReason = 'Matches your profile: indoor incense/dhoop use is currently enabled.';
        } else {
          score = 45;
          matchReason = 'Preventive source control: keep indoor spaces free of avoidable smoke sources.';
        }
        break;
      case 'IAQ-002': // Kitchen exhaust
        if (household.equipment.hasKitchenExhaust) {
          score = household.equipment.cookingFuel === 'electric_induction' ? 75 : 95;
          usesExistingResources = true;
          matchReason = 'Uses your existing kitchen exhaust to capture cooking particles and gases at source.';
          tradeoffNote =
            'Maintain safe make-up airflow while operating gas burners; never seal the kitchen tightly.';
        } else {
          eligible = false;
        }
        break;
      case 'IAQ-003': // Damp mopping
        score = household.equipment.hasDampMop ? 88 : 70;
        usesExistingResources = household.equipment.hasDampMop;
        matchReason = household.equipment.hasDampMop
          ? 'Uses your existing damp mop to avoid dust resuspension during cleaning.'
          : 'Zero/minimal-cost alternative to dry sweeping during dusty winter haze.';
        break;
      case 'IAQ-004': // Timed cross-ventilation
        if (household.equipment.hasCrossVentilation) {
          score = highOutdoorPm25 ? 92 : 76;
          usesExistingResources = true;
          matchReason = highOutdoorPm25
            ? 'Outdoor modelled PM2.5 is elevated — schedule brief ventilation strictly during the lowest forecast window.'
            : 'Use existing cross-ventilation during lower outdoor PM2.5 hours to flush indoor CO2 and cooking fumes.';
          tradeoffNote =
            'Indoor vs. outdoor trade-off: indefinite room sealing traps CO2 and moisture; brief timed airing reduces stagnation while moderating outdoor PM2.5 infiltration.';
        } else {
          eligible = false;
        }
        break;
      case 'IAQ-005': // Existing HEPA purifier
        if (household.equipment.hasHepaPurifier) {
          score = highOutdoorPm25 ? 96 : 80;
          usesExistingResources = true;
          matchReason = 'Uses your existing HEPA purifier more effectively by concentrating airflow in the occupied room.';
        } else {
          eligible = false;
        }
        break;
      case 'IAQ-006': // Covered / lower-aerosol cooking
        score = highOutdoorPm25 ? 85 : 65;
        usesExistingResources = true;
        matchReason = 'Zero-cost cooking adjustment that cuts indoor cooking aerosol spikes when windows stay mostly closed.';
        break;
      case 'IAQ-007': // Entryway footwear control
        score = 72;
        usesExistingResources = true;
        matchReason = 'Reduces road dust and winter soot tracked indoors at zero cost.';
        break;
      case 'IAQ-008': // Avoid aerosol sprays
        score = 74;
        usesExistingResources = true;
        matchReason = 'Zero-cost source control limiting indoor VOCs and spray droplets during low-ventilation winter days.';
        break;
      case 'IAQ-009': // Weatherstripping
        usesExistingResources = false;
        if (itemBudgetRank <= householdBudgetRank || filter.budget === 'all') {
          score = highOutdoorPm25 ? 58 : 40;
          matchReason = 'Low-cost envelope buffering for drafty exterior doors (after zero-budget source controls).';
          tradeoffNote = 'Apply only to non-combustion rooms and preserve intentional ventilation.';
        } else {
          eligible = false;
        }
        break;
      case 'IAQ-010': // Purchase HEPA purifier
        usesExistingResources = false;
        if (!household.equipment.hasHepaPurifier && (itemBudgetRank <= householdBudgetRank || filter.budget === 'all')) {
          score = highOutdoorPm25 && itemBudgetRank <= householdBudgetRank ? 52 : 30;
          matchReason =
            itemBudgetRank <= householdBudgetRank
              ? 'Optional moderate-budget filtration upgrade for bedroom use once source controls are established.'
              : 'Shown for reference only — exceeds your household’s current selected budget category.';
        } else {
          eligible = false;
        }
        break;
      default:
        score = 50;
    }

    if (!eligible) continue;

    if (filter.existingResourcesOnly && !usesExistingResources) continue;
    if (filter.budget && filter.budget !== 'all' && item.budgetCategory !== filter.budget) {
      continue;
    }
    if (filter.category && filter.category !== 'all' && item.category !== filter.category) {
      continue;
    }

    results.push({
      ...item,
      priorityRank: score,
      matchReason,
      usesExistingResources,
      tradeoffNote,
    });
  }

  return results.sort(
    (a, b) =>
      b.priorityRank - a.priorityRank ||
      BUDGET_ORDER[a.budgetCategory] - BUDGET_ORDER[b.budgetCategory] ||
      a.id.localeCompare(b.id),
  );
}
