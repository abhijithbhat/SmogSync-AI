import {
  WorkspaceStateV1Schema,
  type AirQualitySnapshot,
  type ConsolidationProposal,
  type ImpactLedgerReport,
  type RoutineDecisionTrace,
  type WorkspaceStateV1,
} from '../../../shared/schemas/domain';
import { formatMinuteOfDay } from '../exposure/exposureProxy';

/**
 * Neutralizes spreadsheet formula injection (CSV Injection / DDE) by prefixing cells
 * beginning with =, +, -, @, tab, or carriage return with a single apostrophe.
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let str = String(value);
  const interpreted = str.normalize('NFKC').replace(/^[\s\u200B-\u200F\uFEFF]+/, '');
  if (/^[=+\-@]/.test(interpreted) || /^[\t\r\n]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  if (/[",\n\r]/.test(escaped)) {
    return `"${escaped}"`;
  }
  return escaped;
}

export function generateImpactCsvReport(
  airQuality: AirQualitySnapshot,
  routineTraces: readonly RoutineDecisionTrace[],
  proposals: readonly ConsolidationProposal[],
  ledger: ImpactLedgerReport,
): string {
  const rows: (string | number)[][] = [
    ['SmogSync AI — Counterfactual Impact & Plan Report'],
    ['Generated At (UTC)', new Date().toISOString()],
    ['Location', `${airQuality.location.name}, ${airQuality.location.country}`],
    ['Environmental Data State', airQuality.dataState],
    ['Environmental Data Source', airQuality.source],
    ['Forecast Timestamp', airQuality.forecastTimestamp],
    ['Retrieved Timestamp', airQuality.retrievedAt],
    ['Verification Disclaimer', ledger.unmeasuredActualNote],
    [],
    ['Summary Metric', 'Potential Planned', 'User-Confirmed Planned', 'Units'],
    [
      'Baseline Motorized Vehicle Trips',
      ledger.potential.baselineVehicleTrips,
      ledger.confirmed.baselineVehicleTrips,
      'trips',
    ],
    [
      'Proposed Motorized Vehicle Trips',
      ledger.potential.proposedVehicleTrips,
      ledger.confirmed.proposedVehicleTrips,
      'trips',
    ],
    [
      'Motorized Trips Avoided',
      ledger.potential.tripsAvoided,
      ledger.confirmed.tripsAvoided,
      'trips',
    ],
    [
      'Baseline Vehicle Distance',
      ledger.potential.baselineVehicleKm,
      ledger.confirmed.baselineVehicleKm,
      'km',
    ],
    [
      'Proposed Vehicle Distance',
      ledger.potential.proposedVehicleKm,
      ledger.confirmed.proposedVehicleKm,
      'km',
    ],
    [
      'Vehicle Distance Avoided',
      ledger.potential.distanceDifferenceKm,
      ledger.confirmed.distanceDifferenceKm,
      'km',
    ],
    [
      'Outdoor Exposure Proxy Change (Signed)',
      ledger.potential.exposureDifferenceUgH !== null ? ledger.potential.exposureDifferenceUgH : 'N/A',
      ledger.confirmed.exposureDifferenceUgH !== null ? ledger.confirmed.exposureDifferenceUgH : 'N/A',
      'ug*h/m3',
    ],
    [
      'Illustrative Tailpipe CO2 Avoided (Not PM2.5/AQI)',
      ledger.potential.illustrativeCo2SavedKg !== null ? ledger.potential.illustrativeCo2SavedKg : 'N/A',
      ledger.confirmed.illustrativeCo2SavedKg !== null ? ledger.confirmed.illustrativeCo2SavedKg : 'N/A',
      'kg CO2',
    ],
    [],
    [
      'Routine Household',
      'Activity',
      'Status',
      'Baseline Start',
      'Proposed Start',
      'Baseline Exposure (ug*h/m3)',
      'Proposed Exposure (ug*h/m3)',
      'Delta (ug*h/m3)',
      'User Decision',
      'Reason',
    ],
    ...routineTraces.map((t) => [
      t.householdId,
      t.title,
      t.status,
      formatMinuteOfDay(t.baselineStartMinute),
      formatMinuteOfDay(t.proposedStartMinute),
      t.baselineExposureUgH !== null ? t.baselineExposureUgH : 'Missing Data',
      t.proposedExposureUgH !== null ? t.proposedExposureUgH : 'Missing Data',
      t.exposureDeltaUgH !== null ? t.exposureDeltaUgH : 'Missing Data',
      t.userDecision,
      t.reason,
    ]),
    [],
    [
      'Community Proposal ID',
      'Destination',
      'Carrier',
      'Status',
      'Local Confirmation',
      'Trips Avoided',
      'Distance Saved (km)',
      'FairAir Violations',
      'Rationale',
    ],
    ...proposals.map((p) => [
      p.id,
      p.destinationLabel,
      p.carrierHouseholdLabel,
      p.status,
      p.localConfirmation,
      p.tripsAvoided,
      p.kmSaved !== null ? p.kmSaved : 'Missing Data',
      p.fairness.violations.map((v) => v.code).join('; ') || 'None',
      p.rationale,
    ]),
  ];

  return rows.map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
}

export function serializeWorkspaceJson(workspace: WorkspaceStateV1): string {
  return JSON.stringify(workspace, null, 2);
}

export type WorkspaceImportResult =
  | { ok: true; data: WorkspaceStateV1 }
  | { ok: false; error: string };

/**
 * Safely parses and strictly validates imported workspace JSON against WorkspaceStateV1Schema.
 * Protects against malformed JSON, oversized payloads, and schema violations.
 */
export function parseImportedWorkspaceJson(rawJson: string): WorkspaceImportResult {
  if (new TextEncoder().encode(rawJson).byteLength > 512_000) {
    return { ok: false, error: 'Imported file exceeds 512,000 bytes.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax. Please select a valid SmogSync workspace export.' };
  }

  const result = WorkspaceStateV1Schema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue ? firstIssue.path.join('.') : 'root';
    return {
      ok: false,
      error: `Workspace validation failed at "${path}": ${firstIssue?.message ?? 'schema mismatch'}.`,
    };
  }

  return { ok: true, data: result.data };
}
