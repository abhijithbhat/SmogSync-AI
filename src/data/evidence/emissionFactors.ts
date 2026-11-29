import type { TransportMode } from '../../../shared/schemas/domain';

export interface EmissionFactorSpec {
  mode: TransportMode;
  label: string;
  /** Illustrative tailpipe CO2 in grams per vehicle-km, or null when not applicable / unavailable */
  tailpipeCo2GPerKm: number | null;
  provenance: string;
  applicability: string;
  limitations: string;
  countsAsMotorizedVehicleTrip: boolean;
}

/**
 * Documented illustrative tailpipe CO2 factors for urban Indian passenger vehicles.
 * Explicitly represents tailpipe CO2 only — NEVER converted to PM2.5, PM10, or AQI improvement.
 */
export const EMISSION_FACTORS: Record<TransportMode, EmissionFactorSpec> = {
  petrol_car: {
    mode: 'petrol_car',
    label: 'Petrol Car',
    tailpipeCo2GPerKm: 158,
    provenance: 'Illustrative urban Indian passenger car benchmark aligned with India GHG Program / ARAI fleet averages (compact–midsize petrol hatchback/sedan, ~14–16 km/L urban cycle).',
    applicability: 'Single private petrol passenger car trip in urban stop-and-go conditions.',
    limitations: 'Actual tailpipe CO2 varies substantially with engine displacement, AC load, traffic congestion, vehicle age, and maintenance. Excludes upstream fuel lifecycle and non-CO2 pollutants.',
    countsAsMotorizedVehicleTrip: true,
  },
  cng_car: {
    mode: 'cng_car',
    label: 'CNG Car',
    tailpipeCo2GPerKm: 122,
    provenance: 'Illustrative urban Indian CNG passenger car reference (India GHG Program / BEE typical urban CNG efficiency).',
    applicability: 'Private compressed natural gas passenger vehicle.',
    limitations: 'Excludes upstream methane leakage and non-CO2 tailpipe emissions. Actual fuel economy depends on drive cycle.',
    countsAsMotorizedVehicleTrip: true,
  },
  two_wheeler: {
    mode: 'two_wheeler',
    label: 'Petrol Two-Wheeler (Scooter/Motorcycle)',
    tailpipeCo2GPerKm: 48,
    provenance: 'Illustrative urban Indian 110–150cc petrol two-wheeler reference (India GHG Program, ~45–50 km/L urban cycle).',
    applicability: 'Individual petrol scooter or commuter motorcycle.',
    limitations: 'Does not capture evaporative emissions, cold-start PM, or NOx/HC differences relative to cars.',
    countsAsMotorizedVehicleTrip: true,
  },
  electric_vehicle: {
    mode: 'electric_vehicle',
    label: 'Electric Vehicle (2W/4W)',
    tailpipeCo2GPerKm: 0,
    provenance: 'Zero direct tailpipe CO2 by definition; grid electricity generation emissions are excluded from tailpipe accounting.',
    applicability: 'Battery-electric vehicle during operation.',
    limitations: 'Upstream grid CO2 (India grid average ~0.71 kg CO2/kWh per CEA) and non-exhaust tire/brake wear particulates are NOT included in tailpipe CO2.',
    countsAsMotorizedVehicleTrip: true,
  },
  public_transit: {
    mode: 'public_transit',
    label: 'Public Transit (Metro / Bus)',
    tailpipeCo2GPerKm: null,
    provenance: 'No single per-vehicle-trip factor assigned because scheduled transit operates regardless of one household trip.',
    applicability: 'Shared scheduled urban rail or bus service.',
    limitations: 'Emission factor intentionally omitted rather than invented; distance avoided is tracked separately from private vehicle km.',
    countsAsMotorizedVehicleTrip: false,
  },
  walk: {
    mode: 'walk',
    label: 'Walking',
    tailpipeCo2GPerKm: 0,
    provenance: 'Non-motorized mode.',
    applicability: 'Pedestrian travel.',
    limitations: 'Note: Walking during severe PM2.5 peaks increases inhalation exposure and is never recommended purely for emission reduction.',
    countsAsMotorizedVehicleTrip: false,
  },
  cycle: {
    mode: 'cycle',
    label: 'Cycling',
    tailpipeCo2GPerKm: 0,
    provenance: 'Non-motorized mode.',
    applicability: 'Human-powered bicycle.',
    limitations: 'Note: Elevated respiratory exertion outdoors during severe smog raises particulate intake.',
    countsAsMotorizedVehicleTrip: false,
  },
  none: {
    mode: 'none',
    label: 'No Travel / At Home',
    tailpipeCo2GPerKm: 0,
    provenance: 'No vehicle journey.',
    applicability: 'Indoor or home-based activity.',
    limitations: 'Not a transport trip.',
    countsAsMotorizedVehicleTrip: false,
  },
};
