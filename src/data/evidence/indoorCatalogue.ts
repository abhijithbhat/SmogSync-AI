import type { IndoorRecommendation } from '../../../shared/schemas/domain.js';

export const INDOOR_CATALOGUE_VERSION = '2026.1';

export const INDOOR_RECOMMENDATION_CATALOGUE: readonly IndoorRecommendation[] = [
  {
    id: 'IAQ-001',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Pause indoor incense, dhoop, and smoke-generating routines during smog peaks',
    description:
      'Eliminating avoidable indoor combustion sources is the single highest-priority, zero-cost step to prevent adding fine particles inside living areas when outdoor air limits safe dilution.',
    category: 'source_control',
    applicableConditions: ['uses_incense', 'high_outdoor_pm25', 'all_households'],
    requiredResources: [],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Directly removes an indoor combustion source of fine particulate matter (PM2.5) and volatile organic compounds.',
    preconditions: ['Household currently uses incense, dhoop, mosquito coils, or scented candles indoors.'],
    contraindications: ['Never replace with unventilated liquid chemical sprays that introduce indoor VOCs.'],
    sourceTitle: 'US EPA — Sources of Indoor Particulate Matter (PM)',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm',
    evidenceLimitations:
      'Actual indoor concentration reduction depends on room volume, air exchange rate, and other indoor particle sources; numerical % reduction cannot be inferred without indoor sensors.',
  },
  {
    id: 'IAQ-002',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Run existing kitchen exhaust fan continuously while cooking and for 15 minutes after',
    description:
      'Use your installed kitchen exhaust or chimney vented outdoors during frying, tempering (tadka), or high-heat gas cooking to capture cooking aerosols at the source.',
    category: 'ventilation',
    applicableConditions: ['has_kitchen_exhaust', 'gas_or_biomass_cooking'],
    requiredResources: ['Kitchen exhaust fan or ducted chimney'],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Local exhaust ventilation removes combustion gases (NO2, CO) and cooking particulate plumes before they disperse into living spaces.',
    preconditions: ['Exhaust vents outdoors rather than merely recirculating unfiltered air back into the kitchen.'],
    contraindications: [
      'Never seal the kitchen completely while operating gas burners or exhaust fans; maintain safe make-up air to avoid combustion backdrafting.',
    ],
    sourceTitle: 'US EPA — Improving Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality',
    evidenceLimitations:
      'Capture efficiency varies with fan airflow, duct condition, and burner proximity (back burners generally capture better under hoods).',
  },
  {
    id: 'IAQ-003',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Switch from dry sweeping to damp mopping and wet microfiber dusting',
    description:
      'Replace dry brooms and feather dusters with a damp mop and lightly dampened cloth so settled winter dust and coarse particles are collected instead of resuspended into breathing zones.',
    category: 'cleaning',
    applicableConditions: ['has_damp_mop', 'all_households'],
    requiredResources: ['Damp mop or clean damp cloth'],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Moisture binds settled coarse and fine dust particles, minimizing mechanical resuspension during routine floor and surface cleaning.',
    preconditions: ['Floor and surface materials tolerate damp wiping without slip hazards.'],
    contraindications: [
      'Avoid leaving standing water or persistent dampness that could encourage indoor mold growth; ensure damp cloths are rinsed and dried.',
    ],
    sourceTitle: 'US EPA — Care for Your Air: A Guide to Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/care-your-air-guide-indoor-air-quality',
    evidenceLimitations:
      'Primarily limits resuspension of settled particles (PM10 and larger) and does not remove suspended ambient PM2.5 infiltrating from outdoors.',
  },
  {
    id: 'IAQ-004',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Time brief cross-ventilation strictly to lower-pollution forecast windows',
    description:
      'Rather than sealing rooms indefinitely (which traps indoor CO2, moisture, and cooking pollutants), briefly flush stale indoor air during the day’s lowest modelled outdoor PM2.5 window.',
    category: 'ventilation',
    applicableConditions: ['has_cross_ventilation', 'high_outdoor_pm25'],
    requiredResources: ['Operable windows on opposite or adjacent walls'],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Balances indoor pollutant dilution (CO2, VOCs, cooking aerosols) against outdoor PM2.5 infiltration by selecting relatively lower-pollution hours.',
    preconditions: ['Hourly modelled outdoor PM2.5 forecast is available for the current location.'],
    contraindications: [
      'Never seal a room indefinitely or obstruct mandatory ventilation near gas water heaters or fuel-burning appliances. Lower-pollution windows during severe smog are relative, not guaranteed clean.',
    ],
    sourceTitle: 'US EPA — Improving Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality',
    evidenceLimitations:
      'Modelled regional PM2.5 may miss hyper-local street dust or nearby open burning; check local visual/odor cues before opening windows.',
  },
  {
    id: 'IAQ-005',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Operate existing portable HEPA purifier in the primary occupied room with doors closed during active use',
    description:
      'Concentrate your existing mechanical HEPA air cleaner in the bedroom or main family room rather than trying to treat an entire open floor plan, and verify the pre-filter is clean.',
    category: 'filtration',
    applicableConditions: ['has_hepa_purifier', 'high_outdoor_pm25'],
    requiredResources: ['Existing portable HEPA air purifier'],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Mechanical HEPA filtration captures airborne fine particles as indoor air cycles through the unit at its rated Clean Air Delivery Rate (CADR).',
    preconditions: ['Device uses a certified mechanical particulate filter (not an ozone-generating ionizer) and filter is within service life.'],
    contraindications: [
      'Avoid ozone-generating air cleaners, which can irritate lungs. Do not keep occupied rooms sealed without periodic fresh-air exchange.',
    ],
    sourceTitle: 'US EPA — Care for Your Air: A Guide to Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/care-your-air-guide-indoor-air-quality',
    evidenceLimitations:
      'Effectiveness depends on room size relative to CADR, filter seal integrity, and outdoor air leakage; exact indoor PM2.5 reduction is unmeasured without a sensor.',
  },
  {
    id: 'IAQ-006',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Adjust cooking methods on severe smog days (lid-on simmering, steaming, pressure cooking)',
    description:
      'Use covered pots, pressure cookers, or electric appliances when available, and defer deep-frying or heavy dry-roasting on days when outdoor smog prevents prolonged open-window ventilation.',
    category: 'source_control',
    applicableConditions: ['high_outdoor_pm25', 'all_households'],
    requiredResources: ['Standard cookware with lids'],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Lower-temperature and covered cooking significantly reduces thermal oil aerosolization and indoor particulate spikes.',
    preconditions: ['Applicable to standard household meal preparation.'],
    contraindications: ['Never modify fuel-burning stoves or block kitchen air vents.'],
    sourceTitle: 'US EPA — Sources of Indoor Particulate Matter (PM)',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm',
    evidenceLimitations:
      'Qualitative source-control guidance; emission rates vary widely by oil smoke point, burner fuel, and ventilation.',
  },
  {
    id: 'IAQ-007',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Keep outdoor footwear and dusty outer layers at the entryway',
    description:
      'Designate a simple mat and shoe rack near the main door to limit tracking road dust, soot, and settled particulate matter onto indoor floors and bedding.',
    category: 'cleaning',
    applicableConditions: ['all_households'],
    requiredResources: ['Entryway mat'],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Reduces track-in of settled soil, brake dust, and coarse urban particulates that otherwise get resuspended indoors.',
    preconditions: ['Accessible entryway area available without creating a trip hazard.'],
    contraindications: ['Ensure mats lie flat to prevent falls for older adults or mobility-aid users.'],
    sourceTitle: 'US EPA — Care for Your Air: A Guide to Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/care-your-air-guide-indoor-air-quality',
    evidenceLimitations:
      'Reduces tracked-in coarse dust rather than infiltrating fine combustion aerosols.',
  },
  {
    id: 'IAQ-008',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Reduce avoidable indoor aerosol sprays (air fresheners, spray cleaners, hair sprays)',
    description:
      'Switch from aerosolized room fresheners and spray cleaners to unscented liquid or wipe-based alternatives during winter inversion periods when indoor air exchange is reduced.',
    category: 'source_control',
    applicableConditions: ['all_households'],
    requiredResources: [],
    budgetCategory: 'zero_budget',
    qualitativeMechanism:
      'Prevents release of propellant droplets, secondary organic aerosols, and volatile organic compounds in closed indoor spaces.',
    preconditions: ['Alternative non-aerosol cleaning supplies are available.'],
    contraindications: ['Never mix chemical cleaning products (such as bleach and ammonia/acidic cleaners).'],
    sourceTitle: 'US EPA — Improving Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality',
    evidenceLimitations:
      'Qualitative source reduction; health sensitivity to fragrances and VOCs varies across individuals.',
  },
  {
    id: 'IAQ-009',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Fit simple weatherstripping on drafty exterior door gaps (non-combustion rooms)',
    description:
      'Use low-cost adhesive foam or brush draft excluders on visibly leaky exterior door frames to slow direct smog infiltration while preserving intentional ventilation openings.',
    category: 'behavioral',
    applicableConditions: ['high_outdoor_pm25', 'low_budget_or_higher'],
    requiredResources: ['Adhesive weatherstripping tape or door sweep'],
    budgetCategory: 'low_budget',
    qualitativeMechanism:
      'Reduces uncontrolled air leakage through large envelope cracks during outdoor smog spikes.',
    preconditions: ['Applied only to exterior gaps in rooms without unvented fuel-burning appliances.'],
    contraindications: [
      'Never seal rooms indefinitely or block combustion air supply for gas geysers, stoves, or heaters.',
    ],
    sourceTitle: 'US EPA — Care for Your Air: A Guide to Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/care-your-air-guide-indoor-air-quality',
    evidenceLimitations:
      'Building envelope leakage occurs through many pathways; selective door sealing offers modest, unquantified infiltration buffering.',
  },
  {
    id: 'IAQ-010',
    version: INDOOR_CATALOGUE_VERSION,
    title: 'Consider a certified mechanical HEPA air cleaner sized to bedroom CADR (only if budget permits)',
    description:
      'If source control and ventilation timing are already in place and household budget allows, a certified non-ozone HEPA purifier matched to a single bedroom’s area can supplement particulate control.',
    category: 'filtration',
    applicableConditions: ['no_hepa_purifier', 'moderate_budget_or_higher', 'high_outdoor_pm25'],
    requiredResources: ['Certified HEPA air cleaner + replacement filter budget'],
    budgetCategory: 'moderate_budget',
    qualitativeMechanism:
      'Provides continuous mechanical fine-particle filtration in the room where residents spend sleeping hours.',
    preconditions: ['Budget permits both upfront purchase and periodic genuine replacement filters; electrical outlet is safe and grounded.'],
    contraindications: [
      'Do not attempt unsafe homemade electrical modifications. Avoid ozone-producing ionizers. Source control remains essential even with filtration.',
    ],
    sourceTitle: 'US EPA — Improving Indoor Air Quality',
    sourceUrl: 'https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality',
    evidenceLimitations:
      'Real-world performance depends on running speed, noise tolerance, filter maintenance, and room air-tightness; does not remove gaseous pollutants unless fitted with substantial activated carbon.',
  },
];
