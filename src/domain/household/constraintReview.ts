import { HouseholdProfileSchema, type ActivityItem, type ExtractedConstraintPatch, type HouseholdProfile } from '../../../shared/schemas/domain';
import { formatMinuteOfDay } from '../exposure/exposureProxy';
import { planRevision } from '../plan/revision';

type Scalar = string | number | boolean;
interface ReviewChange { label: string; before: Scalar; after: Scalar; sensitive: boolean }
export interface ConstraintReview {
  householdId: string;
  revision: string;
  updates: ReviewChange[];
  warnings: string[];
  updated: HouseholdProfile | null;
}

export function householdRevision(household: HouseholdProfile): string {
  return planRevision(household);
}

export function previewConstraintPatch(household: HouseholdProfile, patch: ExtractedConstraintPatch): ConstraintReview {
  const next = structuredClone(household);
  const updates: ReviewChange[] = [];
  const warnings: string[] = [];
  const record = (label: string, before: Scalar, after: Scalar, sensitive = false) => {
    if (before !== after) updates.push({ label, before, after, sensitive });
  };
  if (patch.budgetCategory !== null) {
    record('Budget', household.budgetCategory, patch.budgetCategory);
    next.budgetCategory = patch.budgetCategory;
  }
  for (const [field, label] of [['hasHepaPurifier', 'HEPA purifier available'], ['usesIncenseOrDhoop', 'Incense use']] as const) {
    if (patch[field] !== null) {
      record(label, household.equipment[field], patch[field]);
      next.equipment[field] = patch[field];
    }
  }
  for (const [field, label] of [
    ['voluntaryParticipation', 'Community participation'], ['maxAdditionalTimeMinutes', 'Daily added time limit (minutes)'],
    ['maxAdditionalExposureUgH', 'Daily added outdoor proxy limit (µg·h/m³)'],
  ] as const) {
    const value = patch[field];
    if (value === null) continue;
    record(label, household.communityPrefs[field], value, true);
    if (field === 'voluntaryParticipation') next.communityPrefs.voluntaryParticipation = patch.voluntaryParticipation!;
    else if (field === 'maxAdditionalTimeMinutes') next.communityPrefs.maxAdditionalTimeMinutes = patch.maxAdditionalTimeMinutes!;
    else next.communityPrefs.maxAdditionalExposureUgH = patch.maxAdditionalExposureUgH!;
  }

  const matches = new Map<string, typeof patch.activityUpdates>();
  for (const update of patch.activityUpdates) {
    const key = update.matchTitleOrCategory.trim().toLowerCase();
    const byTitle = household.activities.filter((activity) => activity.title.trim().toLowerCase() === key || activity.id.toLowerCase() === key);
    const eligible = byTitle.length ? byTitle : household.activities.filter((activity) => activity.category === key);
    if (eligible.length !== 1) {
      warnings.push(eligible.length ? `Several activities match “${key}”. Edit them individually.` : `No activity matches “${key}”.`);
      continue;
    }
    const current = matches.get(eligible[0].id) ?? [];
    current.push(update);
    matches.set(eligible[0].id, current);
  }
  next.activities = next.activities.map((activity): ActivityItem => {
    const proposals = matches.get(activity.id);
    if (!proposals?.length) return activity;
    if (proposals.length > 1) {
      warnings.push(`Several updates target “${activity.title}”. Make this change manually.`);
      return activity;
    }
    const update = proposals[0];
    const updated = {
      ...activity, isFixed: update.isFixed ?? activity.isFixed,
      windowStartMinute: update.windowStartMinute ?? activity.windowStartMinute,
      windowEndMinute: update.windowEndMinute ?? activity.windowEndMinute,
      transportMode: update.transportMode ?? activity.transportMode,
    };
    if (updated.transportMode !== activity.transportMode) {
      warnings.push(`Review “${activity.title}” transport and distance in the activity editor.`);
      updated.transportMode = activity.transportMode;
    }
    record(`${activity.title} commitment fixed`, activity.isFixed, updated.isFixed, true);
    record(`${activity.title} window starts`, formatMinuteOfDay(activity.windowStartMinute), formatMinuteOfDay(updated.windowStartMinute), activity.isFixed);
    record(`${activity.title} window ends`, formatMinuteOfDay(activity.windowEndMinute), formatMinuteOfDay(updated.windowEndMinute), activity.isFixed);
    return updated;
  });
  const result = HouseholdProfileSchema.safeParse(next);
  if (!result.success) warnings.push('The proposed changes contain an invalid activity window. Review the activity manually.');
  return { householdId: household.id, revision: householdRevision(household), updates, warnings, updated: result.success ? result.data : null };
}

export function canApplyReview(household: HouseholdProfile | undefined, review: ConstraintReview, allowSensitive: boolean): boolean {
  return Boolean(household && review.updated && review.updates.length && household.id === review.householdId &&
    householdRevision(household) === review.revision && (allowSensitive || !review.updates.some(({ sensitive }) => sensitive)));
}
