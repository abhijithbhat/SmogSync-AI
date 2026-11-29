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
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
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
  const rows: string[][] = [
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
      String(ledger.potential.baselineVehicleTrips),
      String(ledger.confirmed.baselineVehicleTrips),
      'trips',
    ],
    [
      'Proposed Motorized Vehicle Trips',
      String(ledger.potential.proposedVehicleTrips),
      String(ledger.confirmed.proposedVehicleTrips),
      'trips',
    ],
    [
      'Motorized Trips Avoided',
      String(ledger.potential.tripsAvoided),
      String(ledger.confirmed.tripsAvoided),
      'trips',
    ],
    [
      'Baseline Vehicle Distance',
      String(ledger.potential.baselineVehicleKm),
      String(ledger.confirmed.baselineVehicleKm),
      'km',
    ],
    [
      'Proposed Vehicle Distance',
      String(ledger.potential.proposedVehicleKm),
      String(ledger.confirmed.proposedVehicleKm),
      'km',
    ],
    [
      'Vehicle Distance Avoided',
      String(ledger.potential.distanceDifferenceKm),
      String(ledger.confirmed.distanceDifferenceKm),
      'km',
    ],
    [
      'Outdoor Exposure Proxy Change (Signed)',
      ledger.potential.exposureDifferenceUgH !== null ? String(ledger.potential.exposureDifferenceUgH) : 'N/A',
      ledger.confirmed.exposureDifferenceUgH !== null ? String(ledger.confirmed.exposureDifferenceUgH) : 'N/A',
      'ug*h/m3',
    ],
    [
      'Illustrative Tailpipe CO2 Avoided (Not PM2.5/AQI)',
      ledger.potential.illustrativeCo2SavedKg !== null ? String(ledger.potential.illustrativeCo2SavedKg) : 'N/A',
      ledger.confirmed.illustrativeCo2SavedKg !== null ? String(ledger.confirmed.illustrativeCo2SavedKg) : 'N/A',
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
      t.baselineExposureUgH !== null ? String(t.baselineExposureUgH) : 'Missing Data',
      t.proposedExposureUgH !== null ? String(t.proposedExposureUgH) : 'Missing Data',
      t.exposureDeltaUgH !== null ? String(t.exposureDeltaUgH) : 'Missing Data',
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
      String(p.tripsAvoided),
      p.kmSaved !== null ? String(p.kmSaved) : 'Missing Data',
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
  if (rawJson.length > 512_000) {
    return { ok: false, error: 'Imported file exceeds the 500 KB safety limit.' };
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
