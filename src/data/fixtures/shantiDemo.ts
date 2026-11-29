import type {
  AirQualitySnapshot,
  GeoLocation,
  HouseholdProfile,
  HourlyForecastPoint,
} from '../../../shared/schemas/domain';

export const DELHI_LOCATION: GeoLocation = {
  id: 'delhi-in-demo',
  name: 'New Delhi',
  admin1: 'Delhi',
  country: 'India',
  latitude: 28.6139,
  longitude: 77.209,
  timezone: 'Asia/Kolkata',
};

export interface DemoScenarioPreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  forecast: AirQualitySnapshot;
  households: HouseholdProfile[];
}

/**
 * Synthetic 48-hour Delhi winter thermal-inversion profile.
 * Clearly marked as synthetic demo fixture (never represented as live sensor data).
 * Intentionally includes one missing-data hour (hour 23 on day 0 -> pm25: null) to verify honest missing-data handling.
 */
function buildSyntheticForecast(
  basePm25Curve: readonly (number | null)[],
  scenarioLabel: string,
): AirQualitySnapshot {
  const baseDate = '2026-11-29';
  const nextDate = '2026-11-30';
  const hourly: HourlyForecastPoint[] = [];

  for (let dayOffset = 0; dayOffset < 2; dayOffset++) {
    const dateStr = dayOffset === 0 ? baseDate : nextDate;
    for (let h = 0; h < 24; h++) {
      const pm25 = basePm25Curve[h] ?? null;
      const pm10 = pm25 === null ? null : Math.round(pm25 * 1.48);
      const usAqi = pm25 === null ? null : approximateUsAqiFromPm25(pm25);
      hourly.push({
        timestamp: `${dateStr}T${String(h).padStart(2, '0')}:00`,
        hourOfDay: h,
        dayOffset,
        pm25,
        pm10,
        usAqi,
      });
    }
  }

  return {
    location: DELHI_LOCATION,
    dataState: 'demo',
    source: `Synthetic Demo Fixture — ${scenarioLabel}`,
    attribution: 'Synthetic winter-inversion fixture for reproducible demonstration (live mode uses Open-Meteo / CAMS Air Quality API).',
    forecastTimestamp: `${baseDate}T00:00+05:30`,
    referenceTimestamp: `${baseDate}T08:00`,
    retrievedAt: '2026-11-29T06:00:00.000Z',
    isStale: false,
    notice:
      'Synthetic demonstration forecast active. Values illustrate a typical Delhi winter diurnal inversion pattern (high early morning/late evening PM2.5, relatively lower afternoon mixing window) and are not live sensor readings.',
    hourly,
  };
}

function approximateUsAqiFromPm25(pm25: number): number {
  if (pm25 <= 12) return Math.round((50 / 12) * pm25);
  if (pm25 <= 35.4) return Math.round(51 + ((100 - 51) / (35.4 - 12.1)) * (pm25 - 12.1));
  if (pm25 <= 55.4) return Math.round(101 + ((150 - 101) / (55.4 - 35.5)) * (pm25 - 35.5));
  if (pm25 <= 150.4) return Math.round(151 + ((200 - 151) / (150.4 - 55.5)) * (pm25 - 55.5));
  if (pm25 <= 250.4) return Math.round(201 + ((300 - 201) / (250.4 - 150.5)) * (pm25 - 150.5));
  return Math.min(500, Math.round(301 + ((500 - 301) / (500.4 - 250.5)) * (pm25 - 250.5)));
}

// Severe winter smog curve (ug/m3): peaks 06:00-09:00 and 19:00-22:00, lowest afternoon mixing 13:00-16:00; hour 23 intentionally null (missing data)
const DELHI_SEVERE_PM25_CURVE: readonly (number | null)[] = [
  248, 255, 262, 270, 285, 305, // 00-05
  328, 342, 318, 268, 215, 178, // 06-11
  146, 122, 112, 118, 134, 168, // 12-17
  214, 266, 298, 312, 290, null, // 18-23 (hour 23 missing-data condition)
];

// Moderate winter haze curve for scenario comparison
const DELHI_MODERATE_PM25_CURVE: readonly (number | null)[] = [
  115, 118, 120, 126, 134, 145, // 00-05
  158, 164, 152, 132, 108, 92,  // 06-11
  78, 66, 60, 64, 72, 88,       // 12-17
  112, 136, 148, 154, 142, null, // 18-23
];

/**
 * Five anonymous households in Shanti Residential Community (Delhi).
 * Carefully constructed to genuinely exercise EVERY scenario required by Section 23:
 * 1. Feasible routine improvement (HH-A101 Morning walk / Grocery trip shifts to afternoon lower-PM2.5 window).
 * 2. Essential activity that cannot be rescheduled (HH-A101 Fixed Office Commute 08:30).
 * 3. Beneficial trip consolidation accepted by FairAir (HH-A101 + HH-B204 + HH-C302 shared Sector-14 Fresh Market grocery run -> saves 2 trips, positive km saved).
 * 4. Proposal rejected due to fairness constraint (HH-D401 has maxAdditionalExposureUgH=0 / time limit exceeded or non-consenting carrier for Pharmacy Hub).
 * 5. Proposal rejected due to insufficient distance savings (HH-E502 & HH-C302 walking/0-km or no-saving local errand).
 * 6. Zero-budget indoor recommendation (HH-A101 uses incense, no HEPA purifier, zero_budget).
 * 7. Missing-data condition (HH-E502 late-night errand overlapping hour 23 where PM2.5 is null + HH-D401 pharmacy errand with unknown roundTripKm: null).
 */
export function createShantiDemoHouseholds(): HouseholdProfile[] {
  return [
    {
      id: 'HH-A101',
      anonymousLabel: 'Household A-101 (Block A)',
      city: 'New Delhi',
      memberCount: 4,
      priorities: ['Protect older adults', 'Keep fixed work hours', 'Zero upfront cost'],
      budgetCategory: 'zero_budget',
      equipment: {
        hasHepaPurifier: false,
        hasKitchenExhaust: true,
        hasCrossVentilation: true,
        hasN95Masks: true,
        hasDampMop: true,
        usesIncenseOrDhoop: true,
        cookingFuel: 'lpg_png',
      },
      communityPrefs: {
        voluntaryParticipation: true,
        adultManagedConfirmed: true,
        maxAdditionalTimeMinutes: 25,
        maxAdditionalExposureUgH: 25,
        carryingCapacityUnits: 8,
      },
      activities: [
        {
          id: 'act-a101-office',
          householdId: 'HH-A101',
          title: 'Office Commute (Fixed Shift)',
          category: 'office_commute',
          environment: 'outdoor',
          isFixed: true,
          isEssential: true,
          startMinute: 8 * 60 + 30, // 08:30
          durationMinutes: 45,
          windowStartMinute: 8 * 60 + 30,
          windowEndMinute: 9 * 60 + 15,
          travelBufferMinutes: 15,
          transportMode: 'petrol_car',
          roundTripKm: 18,
          destinationId: 'dest-cyber-hub',
          destinationLabel: 'Central Business District',
          errandCompatible: false,
          loadUnits: 1,
          isExertionOutdoor: false,
        },
        {
          id: 'act-a101-walk',
          householdId: 'HH-A101',
          title: 'Morning Brisk Walk',
          category: 'exercise',
          environment: 'outdoor',
          isFixed: false,
          isEssential: false,
          startMinute: 7 * 60, // 07:00 (Peak smog 342 ug/m3!)
          durationMinutes: 45,
          windowStartMinute: 6 * 60 + 30,
          windowEndMinute: 17 * 60, // Flexible until 17:00 -> shifts to 14:00 (112 ug/m3)!
          travelBufferMinutes: 0,
          transportMode: 'walk',
          roundTripKm: 0,
          destinationId: null,
          destinationLabel: 'Community Park Loop',
          errandCompatible: false,
          loadUnits: 0,
          isExertionOutdoor: true,
        },
        {
          id: 'act-a101-grocery',
          householdId: 'HH-A101',
          title: 'Weekly Produce & Staples Run',
          category: 'grocery',
          environment: 'outdoor',
          isFixed: false,
          isEssential: true,
          startMinute: 18 * 60 + 30, // 18:30 (214-266 ug/m3)
          durationMinutes: 40,
          windowStartMinute: 14 * 60,
          windowEndMinute: 20 * 60, // Flexible 14:00-20:00 -> shifts to 14:00-15:00 window!
          travelBufferMinutes: 10,
          transportMode: 'petrol_car',
          roundTripKm: 6.4,
          destinationId: 'dest-sector14-market',
          destinationLabel: 'Sector 14 Fresh Market',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 3,
          isExertionOutdoor: false,
        },
      ],
    },
    {
      id: 'HH-B204',
      anonymousLabel: 'Household B-204 (Block B)',
      city: 'New Delhi',
      memberCount: 3,
      priorities: ['Reduce car trips', 'Coordinate weekend errands'],
      budgetCategory: 'low_budget',
      equipment: {
        hasHepaPurifier: false,
        hasKitchenExhaust: true,
        hasCrossVentilation: true,
        hasN95Masks: true,
        hasDampMop: true,
        usesIncenseOrDhoop: false,
        cookingFuel: 'lpg_png',
      },
      communityPrefs: {
        voluntaryParticipation: true,
        adultManagedConfirmed: true,
        maxAdditionalTimeMinutes: 20,
        maxAdditionalExposureUgH: 0,
        carryingCapacityUnits: 5,
      },
      activities: [
        {
          id: 'act-b204-grocery',
          householdId: 'HH-B204',
          title: 'Fruit & Dairy Pickup',
          category: 'grocery',
          environment: 'outdoor',
          isFixed: false,
          isEssential: true,
          startMinute: 17 * 60 + 30,
          durationMinutes: 35,
          windowStartMinute: 14 * 60,
          windowEndMinute: 19 * 60 + 30,
          travelBufferMinutes: 10,
          transportMode: 'petrol_car',
          roundTripKm: 6.4,
          destinationId: 'dest-sector14-market',
          destinationLabel: 'Sector 14 Fresh Market',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 2,
          isExertionOutdoor: false,
        },
        {
          id: 'act-b204-pharmacy',
          householdId: 'HH-B204',
          title: 'Monthly Prescription Refill',
          category: 'pharmacy',
          environment: 'outdoor',
          isFixed: false,
          isEssential: true,
          startMinute: 16 * 60,
          durationMinutes: 25,
          windowStartMinute: 15 * 60,
          windowEndMinute: 18 * 60,
          travelBufferMinutes: 10,
          transportMode: 'two_wheeler',
          roundTripKm: 4.2,
          destinationId: 'dest-med-plaza',
          destinationLabel: 'Civic Medical Plaza',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 1,
          isExertionOutdoor: false,
        },
      ],
    },
    {
      id: 'HH-C302',
      anonymousLabel: 'Household C-302 (Block C)',
      city: 'New Delhi',
      memberCount: 2,
      priorities: ['Lower exposure', 'Share grocery errands'],
      budgetCategory: 'moderate_budget',
      equipment: {
        hasHepaPurifier: true,
        hasKitchenExhaust: true,
        hasCrossVentilation: true,
        hasN95Masks: true,
        hasDampMop: true,
        usesIncenseOrDhoop: false,
        cookingFuel: 'electric_induction',
      },
      communityPrefs: {
        voluntaryParticipation: true,
        adultManagedConfirmed: true,
        maxAdditionalTimeMinutes: 10,
        maxAdditionalExposureUgH: 0, // Strict zero extra exposure limit -> triggers FairAir EXPOSURE_LIMIT_EXCEEDED if carrier!
        carryingCapacityUnits: 4,
      },
      activities: [
        {
          id: 'act-c302-grocery',
          householdId: 'HH-C302',
          title: 'Organic Vegetables Pickup',
          category: 'grocery',
          environment: 'outdoor',
          isFixed: false,
          isEssential: true,
          startMinute: 15 * 60,
          durationMinutes: 30,
          windowStartMinute: 13 * 60 + 30,
          windowEndMinute: 18 * 60,
          travelBufferMinutes: 10,
          transportMode: 'cng_car',
          roundTripKm: 6.4,
          destinationId: 'dest-sector14-market',
          destinationLabel: 'Sector 14 Fresh Market',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 2,
          isExertionOutdoor: false,
        },
        {
          id: 'act-c302-bakery',
          householdId: 'HH-C302',
          title: 'Gate-Side Bakery Stop',
          category: 'local_errand',
          environment: 'outdoor',
          isFixed: false,
          isEssential: false,
          startMinute: 14 * 60,
          durationMinutes: 20,
          windowStartMinute: 13 * 60,
          windowEndMinute: 17 * 60,
          travelBufferMinutes: 5,
          transportMode: 'walk',
          roundTripKm: 0, // Non-motorized / 0 vehicle km -> consolidation yields NO_DISTANCE_SAVING!
          destinationId: 'dest-gate-bakery',
          destinationLabel: 'Society Gate Bakery',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 1,
          isExertionOutdoor: false,
        },
      ],
    },
    {
      id: 'HH-D401',
      anonymousLabel: 'Household D-401 (Block D)',
      city: 'New Delhi',
      memberCount: 5,
      priorities: ['Minimize extra workload', 'Strict time budget'],
      budgetCategory: 'low_budget',
      equipment: {
        hasHepaPurifier: false,
        hasKitchenExhaust: false,
        hasCrossVentilation: true,
        hasN95Masks: true,
        hasDampMop: true,
        usesIncenseOrDhoop: true,
        cookingFuel: 'lpg_png',
      },
      communityPrefs: {
        voluntaryParticipation: true,
        adultManagedConfirmed: true,
        maxAdditionalTimeMinutes: 5, // Very tight 5-min limit -> triggers TIME_LIMIT_EXCEEDED / EXPOSURE_LIMIT_EXCEEDED on Civic Medical Plaza!
        maxAdditionalExposureUgH: 0,
        carryingCapacityUnits: 2,
      },
      activities: [
        {
          id: 'act-d401-pharmacy',
          householdId: 'HH-D401',
          title: 'Inhaler & First-Aid Pickup',
          category: 'pharmacy',
          environment: 'outdoor',
          isFixed: false,
          isEssential: true,
          startMinute: 16 * 60 + 15,
          durationMinutes: 25,
          windowStartMinute: 15 * 60,
          windowEndMinute: 18 * 60,
          travelBufferMinutes: 10,
          transportMode: 'petrol_car',
          roundTripKm: 4.2,
          destinationId: 'dest-med-plaza',
          destinationLabel: 'Civic Medical Plaza',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 2,
          isExertionOutdoor: false,
        },
        {
          id: 'act-d401-hardware',
          householdId: 'HH-D401',
          title: 'Hardware & Weatherstrip Supplies',
          category: 'local_errand',
          environment: 'outdoor',
          isFixed: false,
          isEssential: false,
          startMinute: 15 * 60,
          durationMinutes: 30,
          windowStartMinute: 14 * 60,
          windowEndMinute: 17 * 60,
          travelBufferMinutes: 10,
          transportMode: 'two_wheeler',
          roundTripKm: null, // Intentionally missing declared road distance -> triggers INSUFFICIENT_DATA!
          destinationId: 'dest-hardware-lane',
          destinationLabel: 'Old Market Hardware Lane',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 2,
          isExertionOutdoor: false,
        },
      ],
    },
    {
      id: 'HH-E502',
      anonymousLabel: 'Household E-502 (Block E)',
      city: 'New Delhi',
      memberCount: 2,
      priorities: ['Privacy first', 'Independent schedule'],
      budgetCategory: 'flexible_budget',
      equipment: {
        hasHepaPurifier: true,
        hasKitchenExhaust: true,
        hasCrossVentilation: true,
        hasN95Masks: true,
        hasDampMop: true,
        usesIncenseOrDhoop: false,
        cookingFuel: 'lpg_png',
      },
      communityPrefs: {
        voluntaryParticipation: false, // Explicitly opts out -> tests CONSENT_REQUIRED!
        adultManagedConfirmed: true,
        maxAdditionalTimeMinutes: 15,
        maxAdditionalExposureUgH: 0,
        carryingCapacityUnits: 4,
      },
      activities: [
        {
          id: 'act-e502-bakery',
          householdId: 'HH-E502',
          title: 'Evening Bread Pickup',
          category: 'local_errand',
          environment: 'outdoor',
          isFixed: false,
          isEssential: false,
          startMinute: 14 * 60 + 30,
          durationMinutes: 15,
          windowStartMinute: 13 * 60,
          windowEndMinute: 17 * 60,
          travelBufferMinutes: 5,
          transportMode: 'walk',
          roundTripKm: 0,
          destinationId: 'dest-gate-bakery',
          destinationLabel: 'Society Gate Bakery',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 1,
          isExertionOutdoor: false,
        },
        {
          id: 'act-e502-hardware',
          householdId: 'HH-E502',
          title: 'Spare Filter & Seal Pickup',
          category: 'local_errand',
          environment: 'outdoor',
          isFixed: false,
          isEssential: false,
          startMinute: 15 * 60 + 15,
          durationMinutes: 25,
          windowStartMinute: 14 * 60,
          windowEndMinute: 17 * 60,
          travelBufferMinutes: 10,
          transportMode: 'petrol_car',
          roundTripKm: 5.0,
          destinationId: 'dest-hardware-lane',
          destinationLabel: 'Old Market Hardware Lane',
          errandCompatible: true,
          handoffVerified: true,
          loadUnits: 1,
          isExertionOutdoor: false,
        },
        {
          id: 'act-e502-latenight',
          householdId: 'HH-E502',
          title: 'Late-Night Parcel Drop (Missing Forecast Hour)',
          category: 'local_errand',
          environment: 'outdoor',
          isFixed: false,
          isEssential: true,
          startMinute: 23 * 60, // Overlaps hour 23 where PM2.5 is null -> tests honest missing-data handling!
          durationMinutes: 30,
          windowStartMinute: 22 * 60 + 30,
          windowEndMinute: 23 * 60 + 45,
          travelBufferMinutes: 5,
          transportMode: 'two_wheeler',
          roundTripKm: 2.8,
          destinationId: null,
          destinationLabel: 'Parcel Locker',
          errandCompatible: false,
          loadUnits: 1,
          isExertionOutdoor: false,
        },
      ],
    },
  ];
}

export const DEMO_SCENARIOS: readonly DemoScenarioPreset[] = [
  {
    id: 'shanti-delhi-severe',
    name: 'Shanti Residential Community — Delhi Winter Smog',
    subtitle: 'Severe morning/evening inversion (PM2.5 112–342 µg/m³)',
    description:
      'Five anonymous households in a Delhi residential society demonstrating feasible routine shifts, locked office shifts, FairAir-approved grocery pooling, fairness/no-savings rejections, zero-budget indoor actions, and missing-data honesty.',
    forecast: buildSyntheticForecast(
      DELHI_SEVERE_PM25_CURVE,
      'Shanti Residential Community — Delhi Winter Smog',
    ),
    households: createShantiDemoHouseholds(),
  },
  {
    id: 'shanti-delhi-moderate',
    name: 'Shanti Community — Moderate Inversion Comparison',
    subtitle: 'Lower midday haze (PM2.5 60–164 µg/m³)',
    description:
      'Same five residential households evaluated against a milder post-wind winter day to compare exposure proxy reductions and pooling stability across pollution regimes.',
    forecast: buildSyntheticForecast(
      DELHI_MODERATE_PM25_CURVE,
      'Shanti Community — Moderate Inversion Day',
    ),
    households: createShantiDemoHouseholds(),
  },
  {
    id: 'shanti-rwa-high-coop',
    name: 'Shanti RWA Pilot — Expanded Voluntary Participation',
    subtitle: 'All 5 households opt in with higher shared capacity',
    description:
      'What-if comparison where Household D-401 and Household E-502 opt into voluntary shared errands with declared distances and a 20-minute buffer, illustrating how consent and fairness bounds govern community impact.',
    forecast: buildSyntheticForecast(
      DELHI_SEVERE_PM25_CURVE,
      'Shanti RWA Pilot — High Cooperation',
    ),
    households: createShantiDemoHouseholds().map((hh) => {
      if (hh.id === 'HH-D401') {
        return {
          ...hh,
          communityPrefs: {
            ...hh.communityPrefs,
            maxAdditionalTimeMinutes: 25,
            maxAdditionalExposureUgH: 20,
            carryingCapacityUnits: 6,
          },
          activities: hh.activities.map((a) =>
            a.id === 'act-d401-hardware' ? { ...a, roundTripKm: 5.0 } : a,
          ),
        };
      }
      if (hh.id === 'HH-E502') {
        return {
          ...hh,
          communityPrefs: {
            ...hh.communityPrefs,
            voluntaryParticipation: true,
            maxAdditionalTimeMinutes: 20,
            maxAdditionalExposureUgH: 20,
            carryingCapacityUnits: 6,
          },
        };
      }
      return hh;
    }),
  },
];

export function getDemoScenarioById(id: string): DemoScenarioPreset {
  return DEMO_SCENARIOS.find((s) => s.id === id) ?? DEMO_SCENARIOS[0];
}
