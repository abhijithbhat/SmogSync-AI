import type {
  ActivityItem,
  HouseholdProfile,
  HourlyForecastPoint,
  RoutineDecisionTrace,
  UserDecisionState,
} from '../../../shared/schemas/domain';
import {
  calculateExposureProxy,
  formatMinuteOfDay,
  round2,
} from '../exposure/exposureProxy';

export const ROUTINE_STEP_MINUTES = 15;
export const MIN_BENEFICIAL_EXPOSURE_REDUCTION_UGH = 1.0;
export const SEVERE_PM25_EXERTION_THRESHOLD = 100;

interface OccupiedInterval {
  activityId: string;
  start: number;
  end: number;
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function buildOccupiedBlock(activity: ActivityItem, startMinute: number): OccupiedInterval {
  const start = Math.max(0, startMinute - activity.travelBufferMinutes);
  const end = startMinute + activity.durationMinutes + activity.travelBufferMinutes;
  return { activityId: activity.id, start, end };
}

/**
 * Deterministic constraint-aware household routine optimiser (Module 3 — RoutineShift).
 *
 * Complexity: O(A * (W / STEP) * (A + D)) where A <= 25 activities, W <= 1440 min, STEP = 15 min.
 * Guarantees:
 * - Fixed commitments are never altered.
 * - Indoor activities are never given fabricated indoor PM2.5 proxies.
 * - Essential activities are never silently cancelled.
 * - Outdoor exertion during high PM2.5 receives an explicit safety advisory; never promotes
 *   extra outdoor exertion purely to cut transport emissions.
 * - Missing forecast hours produce an explicit `kept_insufficient_data` trace (no 0 substitution).
 * - Stable deterministic ordering and tie-breaking.
 */
export function optimiseHouseholdRoutine(
  household: HouseholdProfile,
  hourly: readonly HourlyForecastPoint[],
  userDecisions: Readonly<Record<string, UserDecisionState>> = {},
): RoutineDecisionTrace[] {
  const sortedActivities = [...household.activities].sort(
    (a, b) => Number(b.isFixed) - Number(a.isFixed) || a.startMinute - b.startMinute || a.id.localeCompare(b.id),
  );

  // Reserve all fixed commitments first so flexible activities can never collide with them.
  const occupied: OccupiedInterval[] = sortedActivities
    .filter((a) => a.isFixed)
    .map((a) => buildOccupiedBlock(a, a.startMinute));

  const traces: RoutineDecisionTrace[] = [];

  for (const activity of sortedActivities) {
    const decisionState = userDecisions[activity.id] ?? 'pending';
    const constraintsChecked: string[] = [];

    if (activity.environment === 'indoor') {
      occupied.push(buildOccupiedBlock(activity, activity.startMinute));
      traces.push({
        activityId: activity.id,
        householdId: household.id,
        title: activity.title,
        category: activity.category,
        environment: activity.environment,
        isFixed: activity.isFixed,
        isEssential: activity.isEssential,
        status: 'kept_indoor',
        baselineStartMinute: activity.startMinute,
        proposedStartMinute: activity.startMinute,
        durationMinutes: activity.durationMinutes,
        baselineExposureUgH: null,
        proposedExposureUgH: null,
        exposureDeltaUgH: null,
        scheduleShiftMinutes: 0,
        constraintsChecked: ['Indoor activity — outdoor PM2.5 proxy not applied'],
        reason:
          'Indoor activity retained as scheduled. SmogSync does not infer indoor PM2.5 from outdoor data alone; review IndoorShield for indoor controls.',
        rejectedAlternativesCount: 0,
        exertionAdvisory: null,
        userDecision: decisionState,
      });
      continue;
    }

    const baselineExposure = calculateExposureProxy(
      activity.startMinute,
      activity.durationMinutes,
      hourly,
    );

    const exertionAdvisory =
      activity.isExertionOutdoor &&
      baselineExposure.averagePm25 !== null &&
      baselineExposure.averagePm25 >= SEVERE_PM25_EXERTION_THRESHOLD
        ? `High modelled outdoor PM2.5 (${baselineExposure.averagePm25} µg/m³ avg) during outdoor exertion. Consider moving exercise indoors rather than increasing breathing rate outdoors.`
        : null;

    if (activity.isFixed) {
      constraintsChecked.push('Fixed commitment preserved exactly');
      if (activity.isEssential) constraintsChecked.push('Essential commitment protected');
      traces.push({
        activityId: activity.id,
        householdId: household.id,
        title: activity.title,
        category: activity.category,
        environment: activity.environment,
        isFixed: true,
        isEssential: activity.isEssential,
        status: 'kept_fixed',
        baselineStartMinute: activity.startMinute,
        proposedStartMinute: activity.startMinute,
        durationMinutes: activity.durationMinutes,
        baselineExposureUgH: baselineExposure.exposureUgH,
        proposedExposureUgH: baselineExposure.exposureUgH,
        exposureDeltaUgH: baselineExposure.valid ? 0 : null,
        scheduleShiftMinutes: 0,
        constraintsChecked,
        reason:
          'Fixed household commitment cannot be shifted. Preserved at its exact scheduled time; focus on transit cabin filtration or N95 respiratory protection when outdoors.',
        rejectedAlternativesCount: 0,
        exertionAdvisory,
        userDecision: decisionState,
      });
      continue;
    }

    if (!baselineExposure.valid || baselineExposure.exposureUgH === null) {
      occupied.push(buildOccupiedBlock(activity, activity.startMinute));
      constraintsChecked.push('Forecast coverage check failed (missing hourly PM2.5)');
      traces.push({
        activityId: activity.id,
        householdId: household.id,
        title: activity.title,
        category: activity.category,
        environment: activity.environment,
        isFixed: false,
        isEssential: activity.isEssential,
        status: 'kept_insufficient_data',
        baselineStartMinute: activity.startMinute,
        proposedStartMinute: activity.startMinute,
        durationMinutes: activity.durationMinutes,
        baselineExposureUgH: null,
        proposedExposureUgH: null,
        exposureDeltaUgH: null,
        scheduleShiftMinutes: 0,
        constraintsChecked,
        reason: `Hourly PM2.5 forecast data is missing for hour index ${baselineExposure.missingHourIndices.join(', ')}. Original schedule kept without fabricating exposure numbers.`,
        rejectedAlternativesCount: 0,
        exertionAdvisory: null,
        userDecision: decisionState,
      });
      continue;
    }

    // Enumerate feasible candidate start times within permitted window
    const latestValidStart = activity.windowEndMinute - activity.durationMinutes;
    constraintsChecked.push(
      `Permitted window ${formatMinuteOfDay(activity.windowStartMinute)}–${formatMinuteOfDay(activity.windowEndMinute)}`,
    );
    constraintsChecked.push(`Travel buffer ±${activity.travelBufferMinutes} min`);
    constraintsChecked.push('Conflict check against fixed & placed commitments');

    let bestStart = activity.startMinute;
    let bestExposure = baselineExposure.exposureUgH;
    let bestAvgPm25 = baselineExposure.averagePm25 ?? 0;
    let rejectedCount = 0;

    if (latestValidStart >= activity.windowStartMinute) {
      for (
        let candStart = activity.windowStartMinute;
        candStart <= latestValidStart;
        candStart += ROUTINE_STEP_MINUTES
      ) {
        const candBlock = buildOccupiedBlock(activity, candStart);
        const hasConflict = occupied.some(
          (occ) =>
            occ.activityId !== activity.id &&
            intervalsOverlap(candBlock.start, candBlock.end, occ.start, occ.end),
        );
        if (hasConflict) {
          rejectedCount++;
          continue;
        }

        const candExposure = calculateExposureProxy(candStart, activity.durationMinutes, hourly);
        if (!candExposure.valid || candExposure.exposureUgH === null) {
          rejectedCount++;
          continue;
        }

        const improvement = bestExposure - candExposure.exposureUgH;
        const candDisruption = Math.abs(candStart - activity.startMinute);
        const bestDisruption = Math.abs(bestStart - activity.startMinute);

        const isStrictlyLowerExposure = improvement > 1e-6;
        const isTieWithLessDisruption =
          Math.abs(improvement) <= 1e-6 &&
          (candDisruption < bestDisruption ||
            (candDisruption === bestDisruption && candStart < bestStart));

        if (isStrictlyLowerExposure || isTieWithLessDisruption) {
          bestStart = candStart;
          bestExposure = candExposure.exposureUgH;
          bestAvgPm25 = candExposure.averagePm25 ?? bestAvgPm25;
        } else {
          rejectedCount++;
        }
      }
    }

    const rawDelta = round2(bestExposure - baselineExposure.exposureUgH);
    const meaningfulImprovement =
      bestStart !== activity.startMinute &&
      baselineExposure.exposureUgH - bestExposure >= MIN_BENEFICIAL_EXPOSURE_REDUCTION_UGH;

    const finalStart = meaningfulImprovement ? bestStart : activity.startMinute;
    const finalExposure = meaningfulImprovement ? bestExposure : baselineExposure.exposureUgH;
    const finalDelta = meaningfulImprovement ? rawDelta : 0;
    const shiftMinutes = finalStart - activity.startMinute;

    // Reserve the effective start time (if user explicitly rejected, reserve baseline)
    const effectiveStart = decisionState === 'rejected' ? activity.startMinute : finalStart;
    occupied.push(buildOccupiedBlock(activity, effectiveStart));

    const updatedExertionAdvisory =
      activity.isExertionOutdoor && bestAvgPm25 >= SEVERE_PM25_EXERTION_THRESHOLD
        ? `Even at the relatively lower-pollution slot (${formatMinuteOfDay(finalStart)}, ~${bestAvgPm25} µg/m³ avg), modelled PM2.5 remains elevated. Avoid strenuous outdoor exertion and consider indoor exercise.`
        : exertionAdvisory;

    let status: RoutineDecisionTrace['status'];
    let reason: string;

    if (meaningfulImprovement) {
      status = 'rescheduled';
      const pct =
        baselineExposure.exposureUgH > 0
          ? Math.round(((baselineExposure.exposureUgH - finalExposure) / baselineExposure.exposureUgH) * 100)
          : 0;
      reason = `Shifting from ${formatMinuteOfDay(activity.startMinute)} to ${formatMinuteOfDay(finalStart)} lowers modelled outdoor PM2.5 exposure proxy by ${round2(baselineExposure.exposureUgH - finalExposure)} µg·h/m³ (${pct}% lower relative to baseline) within your allowed window without conflicting with fixed commitments.`;
    } else if (latestValidStart < activity.windowStartMinute) {
      status = 'kept_no_better_slot';
      reason = 'Permitted scheduling window is narrower than activity duration; original timing retained.';
    } else {
      status = 'kept_optimal';
      reason = `Current start time (${formatMinuteOfDay(activity.startMinute)}) is already at or within ${MIN_BENEFICIAL_EXPOSURE_REDUCTION_UGH} µg·h/m³ of the lowest feasible modelled outdoor exposure in your window.`;
    }

    traces.push({
      activityId: activity.id,
      householdId: household.id,
      title: activity.title,
      category: activity.category,
      environment: activity.environment,
      isFixed: false,
      isEssential: activity.isEssential,
      status,
      baselineStartMinute: activity.startMinute,
      proposedStartMinute: finalStart,
      durationMinutes: activity.durationMinutes,
      baselineExposureUgH: baselineExposure.exposureUgH,
      proposedExposureUgH: finalExposure,
      exposureDeltaUgH: finalDelta,
      scheduleShiftMinutes: shiftMinutes,
      constraintsChecked,
      reason,
      rejectedAlternativesCount: rejectedCount,
      exertionAdvisory: updatedExertionAdvisory,
      userDecision: decisionState,
    });
  }

  // Return in chronological baseline order for intuitive reading
  return traces.sort(
    (a, b) => a.baselineStartMinute - b.baselineStartMinute || a.activityId.localeCompare(b.activityId),
  );
}
