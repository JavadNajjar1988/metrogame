import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeThemeRippleRadius,
  computeElasticPillPlan,
  easeOutCubic,
  interpolateCount,
} from './control-center-motion.mjs';

test('computeThemeRippleRadius covers farthest viewport corner from trigger point', () => {
  const r = computeThemeRippleRadius(40, 40, 1440, 900);
  assert.ok(r >= Math.hypot(1400, 860));
  assert.equal(computeThemeRippleRadius(0, 0, 300, 400), 500);
});

test('computeElasticPillPlan gives leading edge faster timing than trailing edge in both directions', () => {
  // Moving right: right edge leads (340ms), left edge trails (520ms)
  const rightPlan = computeElasticPillPlan(
    { left: 10, width: 80 },
    { left: 200, width: 100 },
    400
  );
  assert.equal(rightPlan.immediate, false);
  assert.equal(rightPlan.left, 200);
  assert.equal(rightPlan.right, 100);
  assert.ok(rightPlan.rightDurationMs < rightPlan.leftDurationMs);

  // Moving left: left edge leads (340ms), right edge trails (520ms)
  const leftPlan = computeElasticPillPlan(
    { left: 200, width: 100 },
    { left: 10, width: 80 },
    400
  );
  assert.equal(leftPlan.left, 10);
  assert.equal(leftPlan.right, 310);
  assert.ok(leftPlan.leftDurationMs < leftPlan.rightDurationMs);

  // Initial mount without previous rect is immediate
  const initPlan = computeElasticPillPlan(null, { left: 20, width: 90 }, 400);
  assert.equal(initPlan.immediate, true);
  assert.equal(initPlan.leftDurationMs, 0);
});

test('easeOutCubic and interpolateCount clamp cleanly and reach exact endpoints', () => {
  assert.equal(easeOutCubic(-0.5), 0);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(2), 1);
  assert.ok(easeOutCubic(0.5) > 0.8);

  assert.equal(interpolateCount(0, 12, 0), 0);
  assert.equal(interpolateCount(0, 12, 1), 12);
  assert.ok(interpolateCount(2, 10, 0.5) >= 8);
});
