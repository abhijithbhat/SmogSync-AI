import {
  ExplainPlanResponseSchema, ExtractedConstraintPatchSchema, SYNCMIND_LIMITS,
  type ExplainPlanRequest, type ExplainPlanResponse, type ExtractedConstraintPatch,
} from './schemas/domain.js';
import { INDOOR_RECOMMENDATION_CATALOGUE } from '../src/data/evidence/indoorCatalogue.js';
import { formatMinuteOfDay } from '../src/domain/exposure/exposureProxy.js';

const VALID_INDOOR_IDS = new Set(INDOOR_RECOMMENDATION_CATALOGUE.map(({ id }) => id));

function parseHourToken(hourStr: string, merStr?: string): number | null {
  const raw = Number.parseInt(hourStr, 10);
  if (!Number.isFinite(raw) || raw < 0 || raw > 23) return null;
  const mer = merStr?.toLowerCase();
  if (mer === 'pm' && raw < 12) return (raw + 12) * 60;
  if (mer === 'am' && raw === 12) return 0;
  return raw * 60;
}

/**
 * Deterministic rule-based constraint extractor & plan explainer.
 * Ensures SmogSync AI remains genuinely useful without external AI credentials or when quotas fail.
 */
export function extractConstraintsDeterministically(text: string): ExtractedConstraintPatch {
  const lower = text.toLowerCase();
  const warnings: string[] = [];
  const activityUpdates: ExtractedConstraintPatch['activityUpdates'] = [];

  // Guard against prompt-injection style commands
  if (/ignore\s+(all\s+)?previous|override\s+fairness|bypass\s+constraints|system\s+prompt/i.test(text)) {
    warnings.push(
      'Instruction-like text was ignored; SyncMind treats household notes strictly as untrusted data and never overrides fairness rules.',
    );
  }

  let budgetCategory: ExtractedConstraintPatch['budgetCategory'] = null;
  let hasHepaPurifier: boolean | null = null;
  let usesIncenseOrDhoop: boolean | null = null;
  let voluntaryParticipation: boolean | null = null;
  let maxAdditionalTimeMinutes: number | null = null;
  let maxAdditionalExposureUgH: number | null = null;

  if (/cannot afford.*purifier|no\s+budget|zero\s+budget|tight\s+budget|free\s+only/i.test(lower)) {
    budgetCategory = 'zero_budget';
    hasHepaPurifier = false;
  } else if (/low\s+budget|minimal\s+cost/i.test(lower)) {
    budgetCategory = 'low_budget';
  } else if (/have\s+(a\s+)?(hepa|air\s+purifier)|own\s+(a\s+)?purifier/i.test(lower)) {
    hasHepaPurifier = true;
  } else if (/no\s+(hepa|air\s+purifier)|don't\s+have\s+a\s+purifier/i.test(lower)) {
    hasHepaPurifier = false;
  }

  if (/no\s+incense|stopped\s+incense|don't\s+burn\s+incense/i.test(lower)) {
    usesIncenseOrDhoop = false;
  } else if (/burn\s+incense|use\s+incense|dhoop|agarbatti/i.test(lower)) {
    usesIncenseOrDhoop = true;
  }

  if (/don't\s+want\s+to\s+share|opt\s+out|no\s+community\s+errand|not\s+participat/i.test(lower)) {
    voluntaryParticipation = false;
  } else if (/happy\s+to\s+share|join\s+community|voluntary\s+errand|pool\s+grocer/i.test(lower)) {
    voluntaryParticipation = true;
  }

  const timeMatch = lower.match(/(?:max|at\s+most|up\s+to)\s+(\d{1,3})\s*(?:min|minutes)/i);
  if (timeMatch) {
    const mins = Number.parseInt(timeMatch[1], 10);
    if (mins >= 0 && mins <= 120) maxAdditionalTimeMinutes = mins;
  }

  if (/zero\s+extra\s+exposure|no\s+extra\s+exposure/i.test(lower)) {
    maxAdditionalExposureUgH = 0;
  }

  if (/office.*fixed|fixed.*office|work\s+timings?\s+(?:are|is)\s+fixed/i.test(lower)) {
    activityUpdates.push({
      matchTitleOrCategory: 'office_commute',
      isFixed: true,
      windowStartMinute: null,
      windowEndMinute: null,
      transportMode: null,
    });
  }

  const windowRegex =
    /(grocery|market|pharmacy|walk|exercise|errand)[^.!?]*?(?:between|from)\s+(\d{1,2})\s*(am|pm)?\s*(?:and|to|-)\s*(\d{1,2})\s*(am|pm)?/gi;
  for (const match of text.matchAll(windowRegex)) {
    const keyword = match[1].toLowerCase();
    const startMin = parseHourToken(match[2], match[3]);
    const endMin = parseHourToken(match[4], match[5]);
    if (activityUpdates.length >= SYNCMIND_LIMITS.activityUpdates) break;
    if (startMin !== null && endMin !== null && endMin > startMin) {
      const category =
        keyword === 'market'
          ? 'grocery'
          : keyword === 'walk'
            ? 'exercise'
            : keyword === 'errand'
              ? 'local_errand'
              : keyword;
      activityUpdates.push({
        matchTitleOrCategory: category,
        isFixed: false,
        windowStartMinute: startMin,
        windowEndMinute: endMin,
        transportMode: null,
      });
    }
  }

  const summaryParts: string[] = [];
  if (budgetCategory) summaryParts.push(`budget set to ${budgetCategory.replace('_', ' ')}`);
  if (hasHepaPurifier !== null) summaryParts.push(hasHepaPurifier ? 'has HEPA purifier' : 'no HEPA purifier');
  if (voluntaryParticipation !== null) {
    summaryParts.push(voluntaryParticipation ? 'voluntary community participation enabled' : 'opted out of community sharing');
  }
  for (const upd of activityUpdates) {
    if (upd.isFixed) summaryParts.push(`${upd.matchTitleOrCategory} marked fixed`);
    if (upd.windowStartMinute !== null && upd.windowEndMinute !== null) {
      summaryParts.push(
        `${upd.matchTitleOrCategory} window ${formatMinuteOfDay(upd.windowStartMinute)}–${formatMinuteOfDay(upd.windowEndMinute)}`,
      );
    }
  }

  const summary = summaryParts.length > 0
    ? `Rule-based extraction identified: ${summaryParts.join(', ')}. Review the exact fields before applying.`
    : 'No structured changes matched. Try fixed timings, purifier budget, or a flexible errand window.';
  return ExtractedConstraintPatchSchema.parse({
    summary: summary.slice(0, SYNCMIND_LIMITS.patchSummary),
    budgetCategory,
    hasHepaPurifier,
    usesIncenseOrDhoop,
    voluntaryParticipation,
    maxAdditionalTimeMinutes,
    maxAdditionalExposureUgH,
    activityUpdates,
    warnings,
  });
}

export function explainPlanDeterministically(
  request: ExplainPlanRequest,
  fallbackReason: string | null,
  selectedFacts?: ReadonlySet<string>,
): ExplainPlanResponse {
  const { planContext, question, language } = request;
  const qLower = question.toLowerCase();
  const relevant = (id: string) => !selectedFacts?.size || selectedFacts.has(id);

  const rescheduled = planContext.routineSummaries.filter((r) => r.status === 'rescheduled');
  const fixed = planContext.routineSummaries.filter((r) => r.status === 'kept_fixed');
  const missingData = planContext.routineSummaries.filter((r) => r.status === 'kept_insufficient_data');
  const acceptedCommunity = planContext.communitySummaries.filter(
    (c) => c.status === 'accepted_eligible',
  );
  const rejectedCommunity = planContext.communitySummaries.filter(
    (c) => c.status !== 'accepted_eligible',
  );

  const lines: string[] = [];

  if (language === 'hi') {
    lines.push(
      `${planContext.city} के लिए वर्तमान मॉडल डेटा (${planContext.dataState}) के आधार पर यह सारांश तैयार किया गया है।`,
    );
  } else {
    lines.push(
      `Based on the validated deterministic plan for ${planContext.city} (${planContext.dataState} data; current modelled PM2.5: ${planContext.currentPm25 !== null ? `${planContext.currentPm25} µg/m³` : 'unavailable'}, US AQI: ${planContext.currentUsAqi ?? 'unavailable'}):`,
    );
  }

  if (qLower.includes('reject') || qLower.includes('fair') || qLower.includes('deny') || rejectedCommunity.length > 0) {
    if (rejectedCommunity.length > 0 && relevant('fairness')) {
      lines.push(
        `FairAir Rejections (${rejectedCommunity.length}): ${rejectedCommunity.slice(0, 3)
          .map(
            (c) =>
              `${c.destinationLabel} was rejected [${c.violationCodes.join(', ')}].`,
          )
          .join(' ')}`,
      );
    }
  }

  if (rescheduled.length > 0 && relevant('routine')) {
    lines.push(
      `Routine Shifts (${rescheduled.length}): ${rescheduled.slice(0, 5)
        .map(
          (r) =>
            `"${r.title}" moved from ${formatMinuteOfDay(r.baselineStartMinute)} to ${formatMinuteOfDay(r.proposedStartMinute)} (${r.exposureDeltaUgH !== null ? `${r.exposureDeltaUgH} µg·h/m³` : 'n/a'}).`,
        )
        .join(' ')}`,
    );
  }

  if (fixed.length > 0 && relevant('routine')) {
    lines.push(
      `Protected Fixed Commitments (${fixed.length}): ${fixed.slice(0, 4).map((f) => `"${f.title}" at ${formatMinuteOfDay(f.baselineStartMinute)}`).join(', ')} remained untouched.`,
    );
  }

  if (acceptedCommunity.length > 0 && relevant('journeys')) {
    lines.push(
      `CommunitySync Consolidations (${acceptedCommunity.length} eligible): ${acceptedCommunity.slice(0, 3)
        .map(
          (c) =>
            `${c.destinationLabel} avoids ${c.tripsAvoided} vehicle trip(s) and ${c.kmSaved ?? 0} km.`,
        )
        .join(' ')} Potential distance avoided is ${planContext.potentialKmSaved} km; locally confirmed distance avoided is ${planContext.confirmedKmSaved} km.`,
    );
  }

  if (missingData.length > 0) {
    lines.push(
      `Missing Forecast Data Honesty: ${missingData.length} activity (${missingData.slice(0, 3).map((m) => m.title).join(', ')}) overlapped a missing hourly PM2.5 slot and was retained without fabricating exposure estimates.`,
    );
  }

  const referencedIndoorIds = planContext.approvedIndoorIds
    .filter((id) => VALID_INDOOR_IDS.has(id))
    .slice(0, 4);

  const omitted = (planContext.omittedCount ?? 0) + Math.max(0, rejectedCommunity.length - 3) +
    Math.max(0, rescheduled.length - 5) + Math.max(0, fixed.length - 4) + Math.max(0, acceptedCommunity.length - 3) +
    Math.max(0, missingData.length - 3);
  const note = omitted ? `

${omitted} detail(s) were omitted from this summary. Open the relevant plan view for the full records.` : '';
  return ExplainPlanResponseSchema.parse({
    mode: 'deterministic_fallback',
    modelUsed: null,
    answer: lines.join('\n\n').slice(0, SYNCMIND_LIMITS.answer - note.length) + note,
    referencedIndoorIds,
    assumptionsAndLimits: [
      'Exposure proxy uses modelled outdoor hourly PM2.5 (not personal sensor or indoor PM2.5 readings).',
      'Community proposals remain hypothetical until participating adults confirm locally.',
      'Tailpipe CO2 figures (when shown) are illustrative and never converted into neighbourhood AQI changes.',
    ],
    fallbackReason,
  });
}
