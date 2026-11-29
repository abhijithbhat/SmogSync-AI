import type { ImpactLedgerReport, RoutineDecisionTrace } from '../../../../shared/schemas/domain';
import { formatMinuteOfDay } from '../../../domain/exposure/exposureProxy';

type Topic = 'routine' | 'community' | 'indoor' | 'impact';
export interface EdgeFact {
  topic: Topic;
  source: string;
  sentences: string[];
}

// Each slot admits equivalent, independently valid phrases. Bind measured values
// and required qualifications before decoding, never by parsing numbers from the model.
function fact(topic: Topic, source: string, ...slots: string[][]): EdgeFact {
  let variants = [''];
  for (const slot of slots) variants = variants.flatMap(prefix => slot.map(phrase => prefix + phrase));
  return { topic, source, sentences: variants.map(sentence => sentence + '.') };
}

export function buildEdgeFacts(routines: RoutineDecisionTrace[], violationCodes: string[], indoorIds: string[], ledger: ImpactLedgerReport): EdgeFact[] {
  const facts: EdgeFact[] = [];
  const shift = routines.find(r => r.status === 'rescheduled' && (r.exposureDeltaUgH ?? 0) < 0);
  if (shift) {
    const before = formatMinuteOfDay(shift.baselineStartMinute);
    const after = formatMinuteOfDay(shift.proposedStartMinute);
    facts.push(fact('routine', shift.title, ['Consider moving', 'You could shift'],
      [` the flexible activity from ${before} to ${after}`],
      [' for lower modelled outdoor exposure', ' to use the lower-exposure forecast window']));
  }
  const fixed = routines.find(r => r.status === 'kept_fixed');
  if (fixed) facts.push(fact('routine', fixed.title, ['The fixed activity', 'Your fixed commitment'],
    [` stays at ${formatMinuteOfDay(fixed.baselineStartMinute)}`],
    [' because its start time is locked', ' to preserve the household schedule']));
  if (violationCodes.includes('TIME_LIMIT_EXCEEDED')) facts.push(fact('community', 'FairAir time check',
    ['A proposed shared trip', 'One shared errand option'],
    [' exceeded a participant’s extra time limit', ' required more time than a participant agreed to']));
  if (violationCodes.includes('CONSENT_REQUIRED') || violationCodes.includes('ADULT_CONFIRMATION_REQUIRED')) {
    facts.push(fact('community', 'FairAir participation check', ['A proposed shared trip', 'One shared errand option'],
      [' failed the participation check', ' lacked the required participation approval']));
  }
  const reasons: Record<string, string> = {
    EXPOSURE_LIMIT_EXCEEDED: 'would exceed the carrier’s added exposure limit',
    CAPACITY_EXCEEDED: 'would exceed the carrier’s capacity',
    FIXED_COMMITMENT_CONFLICT: 'would interfere with a fixed commitment',
    INSUFFICIENT_DATA: 'lacked enough information to establish feasibility',
    NO_DISTANCE_SAVING: 'did not meet the distance savings requirement',
    ESSENTIAL_ERRAND_UNFULFILLED: 'would leave an essential errand unfulfilled',
    DUPLICATE_ASSIGNMENT: 'would assign the same errand more than once',
    HANDOFF_UNVERIFIED: 'lacked a verified hand-off',
    SCHEDULE_CONFLICT: 'would create a schedule conflict',
  };
  for (const code of new Set(violationCodes)) {
    if (reasons[code]) facts.push(fact('community', 'FairAir · ' + code,
      ['A proposed shared trip', 'One shared errand option'], [' ' + reasons[code]]));
  }
  if (!violationCodes.length) facts.push(fact('community', 'FairAir · active household',
    ['The current plan has', 'FairAir lists'], [' no shared trip rejected by FairAir for this household']));
  if (indoorIds.includes('IAQ-001')) facts.push(fact('indoor', 'IndoorShield · IAQ-001',
    ['Pause', 'Skip'], [' indoor incense burning'], [' to avoid creating more smoke indoors', ' to remove a source of indoor smoke']));
  if (indoorIds.includes('IAQ-003')) facts.push(fact('indoor', 'IndoorShield · IAQ-003',
    ['Use a damp mop', 'Try damp mopping'], [' on suitable floors', ' on floors that tolerate moisture'],
    [' and avoid leaving standing water', ', leaving the surface dry']));
  if (indoorIds.includes('IAQ-007')) facts.push(fact('indoor', 'IndoorShield · IAQ-007',
    ['Leave dusty footwear', 'Keep outdoor shoes'], [' by the door', ' at the entryway'],
    [' to limit tracked-in dust', ' to keep road dust off indoor floors']));
  if (ledger.missingDistanceErrandsCount > 0) {
    facts.push(fact('impact', 'ImpactLedger · distance coverage', ['Some journeys lack declared distances'],
      [', so the distance estimate is incomplete', ', limiting the distance comparison']));
  } else {
    facts.push(fact('impact', 'ImpactLedger · potential distance', ['The plan estimates', 'ImpactLedger shows'],
      [` ${ledger.potential.distanceDifferenceKm} km`], [' in potential vehicle distance savings', ' of potential vehicle distance savings']));
    facts.push(fact('impact', 'ImpactLedger · local confirmations', ['Locally confirmed plans', 'Local confirmations'],
      [' account for', ' represent'], [` ${ledger.confirmed.distanceDifferenceKm} km in estimated vehicle distance savings`]));
  }
  facts.push(fact('impact', 'ImpactLedger · methodology', ['The outdoor exposure comparison', 'The outdoor exposure estimate'],
    [' uses modelled pollution and time outdoors', ' combines forecast concentrations with time outdoors']));
  facts.push(fact('impact', 'ImpactLedger · tailpipe accounting', ['The tailpipe CO₂ estimate', 'The illustrative tailpipe estimate'],
    [' depends on declared journey distances and vehicle emission factors', ' uses declared distances and tailpipe factors']));
  return facts;
}

export function questionFacts(question: string, facts: EdgeFact[]): EdgeFact[] {
  const topics: [Topic, RegExp][] = [
    ['indoor', /indoor|equipment|budget|cleaning|mop|incense|shoe/i],
    ['community', /communit|fairair|shared|consolidat|reject/i],
    ['routine', /routine|shift|fixed|schedule|commute|walk/i],
    ['impact', /impact|distance|savings|ledger|kilomet|confirmed|co[2₂]|exposure/i],
  ];
  const matched = topics.filter(([, pattern]) => pattern.test(question)).map(([topic]) => topic);
  const eligible = facts.filter(item => matched.includes(item.topic));
  // When a question names a particular resource, use its own evidence card.
  const focus = [
    [/mop|cleaning/i, 'IAQ-003'], [/shoe|footwear/i, 'IAQ-007'],
    [/incense|dhoop/i, 'IAQ-001'], [/confirmed/i, 'local confirmations'],
    [/potential/i, 'potential distance'], [/co[2₂]|tailpipe/i, 'tailpipe accounting'],
  ] as const;
  const focused = eligible.filter(item => focus.some(([pattern, source]) => pattern.test(question) && item.source.includes(source)));
  if (focused.length) return focused;
  if (/distance|savings|confirmed|potential|kilomet/i.test(question)) {
    const coverage = eligible.filter(item => item.source === 'ImpactLedger · distance coverage');
    if (coverage.length) return coverage;
  }
  return eligible;
}

export function validateGeneratedText(text: unknown, facts: EdgeFact[]): EdgeFact[] | null {
  if (typeof text !== 'string' || text.length > 650) return null;
  const parts = text.trim().split(/(?<=\.)\s+/);
  if (parts.length > 2) return null;
  const sources: EdgeFact[] = [];
  for (const part of parts) {
    const match = facts.find(item => item.sentences.includes(part));
    if (!match || sources.includes(match)) return null;
    sources.push(match);
  }
  return sources;
}
