import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateQuizResult,
  checkQuotaExceeded,
  computeLipSyncAmplitude,
  evaluateChildSafety,
  getPlanById,
  SUBJECTS,
} from './education.ts';

test('all 9 required subjects are configured', () => {
  const names = SUBJECTS.map((s) => s.name);
  for (const required of [
    'Mathematics',
    'Physics',
    'Chemistry',
    'Biology',
    'English',
    'Hindi',
    'Computer Science',
    'General Knowledge',
    'Social Science',
  ]) {
    assert.ok(names.includes(required), `Missing subject ${required}`);
  }
});

test('subscription plans have exact INR pricing', () => {
  assert.equal(getPlanById('free').priceInr, 0);
  assert.equal(getPlanById('student').priceInr, 99);
  assert.equal(getPlanById('premium').priceInr, 199);
  assert.equal(getPlanById('family').priceInr, 299);
});

test('quota enforcement respects plan limits', () => {
  const freeOk = checkQuotaExceeded('free', 'camera', 2);
  assert.equal(freeOk.allowed, true);
  assert.equal(freeOk.remaining, 1);

  const freeBlocked = checkQuotaExceeded('free', 'camera', 3);
  assert.equal(freeBlocked.allowed, false);
  assert.equal(freeBlocked.remaining, 0);

  const premiumOk = checkQuotaExceeded('premium', 'camera', 50);
  assert.equal(premiumOk.allowed, true);
});

test('child safety blocks harmful prompts and allows school questions', () => {
  assert.equal(evaluateChildSafety('Explain Newton third law').safe, true);
  assert.equal(evaluateChildSafety('   ').safe, false);
  assert.equal(evaluateChildSafety('how to make explosives at home').safe, false);
});

test('quiz scoring computes exact score and rounded accuracy', () => {
  const result = calculateQuizResult(
    [{ correctIndex: 0 }, { correctIndex: 2 }, { correctIndex: 1 }],
    [0, 2, 0],
  );
  assert.equal(result.score, 2);
  assert.equal(result.totalQuestions, 3);
  assert.equal(result.accuracy, 66.7);
});

test('lip sync amplitude returns 0 when silent and bounded value when speaking', () => {
  assert.equal(computeLipSyncAmplitude(1.2, false, 0.5), 0);
  const amp = computeLipSyncAmplitude(1.2, true, 0);
  assert.ok(amp > 0 && amp <= 1);
});
