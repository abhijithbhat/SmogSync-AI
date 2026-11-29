import test from 'node:test';
import assert from 'node:assert/strict';
import { ExplainPlanResponseSchema, ExtractedConstraintPatchSchema, type ExplainPlanRequest } from '../../shared/schemas/domain';
import { HybridSyncMindProvider, explainPlanDeterministically, extractConstraintsDeterministically } from '../../server/adapters/aiProvider';
import { createPersonalHousehold } from '../../src/storage/workspaceStorage';
import { canApplyReview, previewConstraintPatch } from '../../src/domain/household/constraintReview';

const request: ExplainPlanRequest = {
  question: 'Explain my private example and the routine.',
  language: 'en',
  planContext: {
    city: 'Private example city', dataState: 'demo', currentPm25: 100, currentUsAqi: 120,
    routineSummaries: Array.from({ length: 25 }, (_, i) => ({
      title: `${i}${'x'.repeat(98)}`, status: 'rescheduled', baselineStartMinute: 540, proposedStartMinute: 600,
      exposureDeltaUgH: -30, reason: 'Fixture shift',
    })),
    communitySummaries: [], approvedIndoorIds: ['IAQ-001', 'UNRECOGNISED'],
    potentialKmSaved: 0, confirmedKmSaved: 0, omittedCount: 5,
  },
};

test('both deterministic fallback response types satisfy the client boundaries', () => {
  const result = explainPlanDeterministically(request, null);
  assert.ok(ExplainPlanResponseSchema.safeParse(result).success);
  assert.ok(result.answer.includes('25 detail(s)'));
  const note = 'grocery between 2 PM and 6 PM. '.repeat(10);
  const extracted = extractConstraintsDeterministically(note);
  assert.ok(ExtractedConstraintPatchSchema.safeParse(extracted).success);
  assert.equal(extracted.activityUpdates.length, 8);
});

test('provider double sees only neutral IDs and rendering ignores generated prose', async () => {
  let outbound = '';
  const provider = new HybridSyncMindProvider({ model: 'double', geminiClient: {
    async generateJson({ contents }) {
      outbound = contents;
      return JSON.stringify({ facts: ['routine'], referencedIndoorIds: ['IAQ-001', 'UNRECOGNISED'], answer: 'Unverified dramatic claim.' });
    },
  } });
  const result = await provider.explainPlan(request);
  assert.equal(result.mode, 'gemini');
  assert.deepEqual(result.referencedIndoorIds, ['IAQ-001']);
  assert.ok(result.answer.includes('100 µg/m³'));
  assert.ok(!result.answer.includes('Unverified dramatic'));
  assert.ok(!outbound.includes('Private example'));
  assert.ok(!outbound.includes('xxxxxxxx'));
});

test('review is bound to one unchanged household and sensitive fields require approval', () => {
  const household = createPersonalHousehold('one');
  const patch = extractConstraintsDeterministically('I am happy to share and have a low budget.');
  const review = previewConstraintPatch(household, patch);
  assert.deepEqual(review.updates.find(({ sensitive }) => sensitive), {
    label: 'Community participation', before: false, after: true, sensitive: true,
  });
  assert.equal(canApplyReview(household, review, false), false);
  assert.equal(canApplyReview(household, review, true), true);
  assert.equal(canApplyReview({ ...household, memberCount: 2 }, review, true), false);
  assert.equal(canApplyReview(createPersonalHousehold('two'), review, true), false);
});

test('provider timeout cancels its signal and in-flight admission is bounded', async () => {
  let requests = 0;
  let aborted = 0;
  const provider = new HybridSyncMindProvider({ model: 'double', timeoutMs: 10, geminiClient: {
    async generateJson({ signal }) {
      requests++;
      return await new Promise((_, reject) => signal.addEventListener('abort', () => {
        aborted++;
        reject(new Error('aborted'));
      }, { once: true }));
    },
  } });
  const answers = await Promise.all([provider.explainPlan(request), provider.explainPlan(request), provider.explainPlan(request)]);
  assert.equal(requests, 2);
  assert.equal(aborted, 2);
  assert.ok(answers.every(({ mode }) => mode === 'deterministic_fallback'));
});
