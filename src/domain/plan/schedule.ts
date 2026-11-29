import type { ActivityItem } from '../../../shared/schemas/domain';

export interface ScheduleInterval {
  activityId: string;
  householdId: string;
  start: number;
  end: number;
  blockedStart: number;
  blockedEnd: number;
}

export function activityInterval(activity: ActivityItem, start = activity.startMinute, duration = activity.durationMinutes): ScheduleInterval {
  return {
    activityId: activity.id,
    householdId: activity.householdId,
    start,
    end: start + duration,
    blockedStart: start - activity.travelBufferMinutes,
    blockedEnd: start + duration + activity.travelBufferMinutes,
  };
}

export function overlaps(a: ScheduleInterval, b: ScheduleInterval): boolean {
  return a.householdId === b.householdId && a.activityId !== b.activityId &&
    a.blockedStart < b.blockedEnd && b.blockedStart < a.blockedEnd;
}

export interface ScheduleViolation {
  code: 'OVERLAP' | 'FIXED_MOVED' | 'ESSENTIAL_UNFULFILLED' | 'DUPLICATE_ACTIVITY' | 'OUTSIDE_WINDOW' | 'DUPLICATE_ASSIGNMENT' | 'HANDOFF_UNVERIFIED' | 'DAILY_BURDEN_EXCEEDED';
  householdId: string;
  activityId: string;
  otherActivityId?: string;
}

export function validateSchedule(
  originals: readonly ActivityItem[],
  intervals: readonly ScheduleInterval[],
  fulfilledElsewhere: ReadonlySet<string> = new Set(),
): ScheduleViolation[] {
  const violations: ScheduleViolation[] = [];
  const byId = new Map<string, ScheduleInterval>();
  const byHousehold = new Map<string, ScheduleInterval[]>();
  for (const interval of intervals) {
    const { activityId, householdId } = interval;
    if (byId.has(activityId)) violations.push({ code: 'DUPLICATE_ACTIVITY', activityId, householdId });
    byId.set(activityId, interval);
    const previous = byHousehold.get(householdId) ?? [];
    for (const other of previous) {
      if (overlaps(interval, other)) {
        violations.push({ code: 'OVERLAP', activityId, householdId, otherActivityId: other.activityId });
      }
    }
    previous.push(interval);
    byHousehold.set(householdId, previous);
  }
  for (const activity of originals) {
    const interval = byId.get(activity.id);
    const details = { activityId: activity.id, householdId: activity.householdId };
    if (activity.isFixed && (!interval || interval.start !== activity.startMinute || interval.end !== activity.startMinute + activity.durationMinutes)) {
      violations.push({ code: 'FIXED_MOVED', ...details });
    } else if (activity.isEssential && !interval && !fulfilledElsewhere.has(activity.id)) {
      violations.push({ code: 'ESSENTIAL_UNFULFILLED', ...details });
    } else if (interval && (interval.start !== activity.startMinute || interval.end !== activity.startMinute + activity.durationMinutes) &&
      (interval.start < activity.windowStartMinute || interval.end > activity.windowEndMinute)) {
      violations.push({ code: 'OUTSIDE_WINDOW', ...details });
    }
  }
  return violations;
}
