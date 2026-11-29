import { ActivityItemSchema, type ActivityCategory, type ActivityItem, type TransportMode } from '../../../shared/schemas/domain';

export interface ActivityDraft {
  title: string;
  category: ActivityCategory;
  environment: ActivityItem['environment'];
  isFixed: boolean;
  isEssential: boolean;
  start: string;
  duration: string;
  windowStart: string;
  windowEnd: string;
  mode: TransportMode;
  distance: string;
  destinationLabel: string;
  venueId: string;
  journeyId: string;
  handoffVerified: boolean;
  errandCompatible: boolean;
  loadUnits: string;
}

export const defaultActivityDraft: Readonly<ActivityDraft> = {
  title: '',
  category: 'grocery',
  environment: 'outdoor',
  isFixed: false,
  isEssential: true,
  start: '17:00',
  duration: '30',
  windowStart: '13:00',
  windowEnd: '20:00',
  mode: 'none',
  distance: '',
  destinationLabel: '',
  venueId: '',
  journeyId: '',
  handoffVerified: false,
  errandCompatible: false,
  loadUnits: '2',
};

export function parseClockTime(value: string): number | null {
  const time = /^(\d{2}):(\d{2})$/.exec(value);
  if (!time) return null;
  const hours = Number(time[1]);
  const minutes = Number(time[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function buildActivity(draft: ActivityDraft, id: string, householdId: string):
  { ok: true; activity: ActivityItem } | { ok: false; error: string } {
  const title = draft.title.trim();
  if (title.length < 2) return { ok: false, error: 'Enter an activity title of at least 2 characters.' };

  const start = parseClockTime(draft.start);
  const duration = Number(draft.duration);
  if (start === null) return { ok: false, error: 'Enter a valid activity start time.' };
  if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
    return { ok: false, error: 'Enter a whole duration between 5 and 480 minutes.' };
  }

  const windowStart = draft.isFixed ? start : parseClockTime(draft.windowStart);
  const endOnClock = draft.isFixed ? start + duration : parseClockTime(draft.windowEnd);
  if (windowStart === null || endOnClock === null) {
    return { ok: false, error: 'Enter a valid start and end for the permitted window.' };
  }
  const windowEnd = endOnClock < windowStart ? endOnClock + 1440 : endOnClock;
  if (windowEnd - windowStart < duration) {
    return { ok: false, error: 'The permitted window must be at least as long as the activity duration.' };
  }
  if (windowEnd > 1919) return { ok: false, error: 'The permitted window may extend until 07:59 the next day.' };

  const outdoor = draft.environment === 'outdoor';
  const distance = outdoor ? (draft.distance.trim() ? Number(draft.distance) : null) : 0;
  if (distance !== null && (!Number.isFinite(distance) || distance < 0 || distance > 200)) {
    return { ok: false, error: 'Leave round-trip distance blank if unknown or enter a value between 0 and 200 km.' };
  }
  const loadUnits = outdoor ? Number(draft.loadUnits) : 0;
  if (!Number.isInteger(loadUnits) || loadUnits < 0 || loadUnits > 10) {
    return { ok: false, error: 'Enter a whole number of load units between 0 and 10.' };
  }

  const venueId = draft.venueId.trim();
  const destination = draft.destinationLabel.trim();
  const compatible = outdoor && draft.errandCompatible;
  if (compatible && (!venueId || !destination)) {
    return { ok: false, error: 'Enter an agreed venue identifier and a display name for matching.' };
  }

  const result = ActivityItemSchema.safeParse({
    id, householdId, title, category: draft.category, environment: draft.environment,
    isFixed: draft.isFixed, isEssential: draft.isEssential,
    startMinute: start, durationMinutes: duration, windowStartMinute: windowStart, windowEndMinute: windowEnd,
    travelBufferMinutes: outdoor ? 10 : 0,
    transportMode: outdoor ? draft.mode : 'none',
    roundTripKm: distance,
    destinationId: compatible ? venueId : null,
    journeyId: outdoor ? draft.journeyId.trim() || undefined : undefined,
    destinationLabel: destination || 'Local Destination',
    errandCompatible: compatible,
    handoffVerified: compatible && draft.handoffVerified,
    loadUnits,
    isExertionOutdoor: outdoor && draft.category === 'exercise',
  });
  return result.success
    ? { ok: true, activity: result.data }
    : { ok: false, error: 'Check the activity title, venue and journey identifiers before saving.' };
}
