import assert from 'node:assert/strict';
import test from 'node:test';
import { buildImpactLedger } from '../../src/domain/impact/impactLedger';
import { buildEdgeFacts, questionFacts, validateGeneratedText } from '../../src/features/assistant/edge/grounding';

const ledger = buildImpactLedger([]);
ledger.potential.distanceDifferenceKm = 12.55;
ledger.confirmed.distanceDifferenceKm = 1.05;
const facts = buildEdgeFacts([], ['CAPACITY_EXCEEDED'], ['IAQ-003'], ledger);

test('Edge only admits eligible indoor actions and supported question topics', () => {
  const indoor = questionFacts('Which indoor cleaning step fits my equipment?', facts);
  assert.deepEqual(indoor.map(f => f.source), ['IndoorShield · IAQ-003']);
  assert(indoor[0].sentences.every(line => /suitable floors|tolerate moisture/.test(line)));
  assert.equal(validateGeneratedText('Use a detergent and double the ventilation.', indoor), null);
  const mixed = buildEdgeFacts([], [], ['IAQ-001', 'IAQ-003', 'IAQ-007'], ledger);
  assert.deepEqual(questionFacts('What indoor cleaning step fits my equipment?', mixed).map(f => f.source), ['IndoorShield · IAQ-003']);
  assert.deepEqual(questionFacts('Write a poem about the ocean.', facts), []);
});

test('Edge preserves decimal values, evidence affiliation, qualifications and distinct statements', () => {
  const potential = facts.find(f => f.source.endsWith('potential distance'))!;
  const confirmed = facts.find(f => f.source.endsWith('local confirmations'))!;
  const first = potential.sentences[0];
  const second = confirmed.sentences[1];
  assert.deepEqual(validateGeneratedText(first + ' ' + second, facts), [potential, confirmed]);
  for (const invalid of [first.replace('12.55', '0'), second.replace('1.05', '12.55'),
    first.replace('potential', 'confirmed'), first + ' ' + potential.sentences[1],
    first + ' ' + second + ' ' + first, first + ' It is safe to go outdoors.', { text: first }]) {
    assert.equal(validateGeneratedText(invalid, facts), null);
  }
  const incomplete = buildEdgeFacts([], [], [], { ...ledger, missingDistanceErrandsCount: 1 });
  assert.equal(validateGeneratedText(first, incomplete), null);
  assert.deepEqual(questionFacts('What vehicle distance savings are locally confirmed?', incomplete).map(f => f.source),
    ['ImpactLedger · distance coverage']);
});

test('rejected shared trips explain the recorded violation without inventing consent or savings', () => {
  const applicable = questionFacts('Why did FairAir reject my shared trip?', facts);
  assert.equal(applicable.length, 1);
  assert(applicable[0].sentences.every(s => s.includes('capacity')));
  assert.equal(validateGeneratedText('The shared trip is approved.', applicable), null);
});
