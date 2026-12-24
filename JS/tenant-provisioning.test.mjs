import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  normalizeTenantPlanId,
  getPlanEntitlements,
  canPlanAccessFeature,
  isActionAllowedForPlan,
  getFeatureForDataFile,
  isDataFileAllowedForPlan,
  isTenantSubscriptionActive,
  isValidTenantSlug,
  transliterateToSlugBase,
  generateUniqueTenantSlug,
  generateTenantUsername,
  buildInitialPasswordFromBytes,
  buildEmptyTenantDataDefaults,
} from './tenant-provisioning.mjs';

test('normalizeTenantPlanId maps standard to basic and defaults invalid values safely', () => {
  assert.equal(normalizeTenantPlanId('standard'), 'basic');
  assert.equal(normalizeTenantPlanId('silver'), 'silver');
  assert.equal(normalizeTenantPlanId('gold'), 'gold');
  assert.equal(normalizeTenantPlanId('ultimate'), 'ultimate');
  assert.equal(normalizeTenantPlanId('unknown_plan'), 'basic');
});

test('plan entitlements accurately unlock features across basic, silver, gold, and ultimate', () => {
  assert.equal(canPlanAccessFeature('basic', 'core'), true);
  assert.equal(canPlanAccessFeature('basic', 'loyalty'), false);
  assert.equal(canPlanAccessFeature('basic', 'studio3d'), false);
  assert.equal(canPlanAccessFeature('basic', 'tournaments'), false);

  assert.equal(canPlanAccessFeature('silver', 'loyalty'), true);
  assert.equal(canPlanAccessFeature('silver', 'tournaments'), true);
  assert.equal(canPlanAccessFeature('silver', 'studio3d'), false);
  assert.equal(canPlanAccessFeature('silver', 'interCenterNetwork'), false);

  assert.equal(canPlanAccessFeature('gold', 'studio3d'), true);
  assert.equal(canPlanAccessFeature('gold', 'interCenterNetwork'), true);
  assert.equal(canPlanAccessFeature('gold', 'customPriority'), false);

  assert.equal(canPlanAccessFeature('ultimate', 'customPriority'), true);
  assert.equal(getPlanEntitlements('ultimate').features.length, 7);
});

test('isActionAllowedForPlan enforces backend action gating by subscription tier', () => {
  assert.equal(isActionAllowedForPlan('basic', 'process.php'), true);
  assert.equal(isActionAllowedForPlan('basic', 'save_layout.php'), false);
  assert.equal(isActionAllowedForPlan('basic', 'tournaments_api.php'), false);
  assert.equal(isActionAllowedForPlan('basic', 'costomers.php'), false);
  assert.equal(isActionAllowedForPlan('basic', 'customer_loyalty.php'), false);
  assert.equal(isActionAllowedForPlan('basic', 'customerpay.php'), false);

  assert.equal(isActionAllowedForPlan('silver', 'costomers.php'), true);
  assert.equal(isActionAllowedForPlan('silver', 'customer_loyalty.php'), true);
  assert.equal(isActionAllowedForPlan('silver', 'customerpay.php'), true);
  assert.equal(isActionAllowedForPlan('silver', 'tournaments_api.php'), true);
  assert.equal(isActionAllowedForPlan('silver', 'tournaments_api.php', { action: 'create', scope: 'internal' }), true);
  assert.equal(isActionAllowedForPlan('silver', 'tournaments_api.php', { action: 'create', scope: 'inter_center' }), false);
  assert.equal(isActionAllowedForPlan('silver', 'tournaments_api.php', { action: 'create_challenge' }), false);
  assert.equal(isActionAllowedForPlan('silver', 'tournaments_api.php', { action: 'create_direct_challenge' }), false);
  assert.equal(isActionAllowedForPlan('silver', 'tournaments_api.php', { action: 'create_team' }), true);
  assert.equal(isActionAllowedForPlan('silver', 'save_layout.php'), false);

  assert.equal(isActionAllowedForPlan('gold', 'save_layout.php'), true);
  assert.equal(isActionAllowedForPlan('gold', 'tournaments_api.php', { action: 'create', scope: 'inter_center' }), true);
  assert.equal(isActionAllowedForPlan('gold', 'tournaments_api.php', { action: 'create_direct_challenge' }), true);
  assert.equal(isActionAllowedForPlan('ultimate', 'save_layout.php'), true);
  assert.equal(isActionAllowedForPlan('ultimate', 'tournaments_api.php', { action: 'create_challenge' }), true);
});

test('isDataFileAllowedForPlan enforces GET data-file gating across all plans', () => {
  assert.equal(getFeatureForDataFile('gamenet_layout.json'), 'studio3d');
  assert.equal(getFeatureForDataFile('tournaments.json'), 'tournaments');
  assert.equal(getFeatureForDataFile('tournament_challenges.json'), 'interCenterNetwork');
  assert.equal(getFeatureForDataFile('customer_data.json'), 'loyalty');
  assert.equal(getFeatureForDataFile('data.json'), 'core');

  assert.equal(isDataFileAllowedForPlan('basic', 'data.json'), true);
  assert.equal(isDataFileAllowedForPlan('basic', 'tournaments.json'), false);
  assert.equal(isDataFileAllowedForPlan('basic', 'gamenet_layout.json'), false);
  assert.equal(isDataFileAllowedForPlan('basic', 'customer_data.json'), false);

  assert.equal(isDataFileAllowedForPlan('silver', 'tournaments.json'), true);
  assert.equal(isDataFileAllowedForPlan('silver', 'customer_data.json'), true);
  assert.equal(isDataFileAllowedForPlan('silver', 'gamenet_layout.json'), false);
  assert.equal(isDataFileAllowedForPlan('silver', 'tournament_challenges.json'), false);

  assert.equal(isDataFileAllowedForPlan('gold', 'gamenet_layout.json'), true);
  assert.equal(isDataFileAllowedForPlan('gold', 'tournament_challenges.json'), true);
  assert.equal(isDataFileAllowedForPlan('ultimate', 'gamenet_layout.json'), true);
});

test('isTenantSubscriptionActive allows active/expiring and blocks suspended/expired/inquiry', () => {
  assert.equal(isTenantSubscriptionActive('active'), true);
  assert.equal(isTenantSubscriptionActive('expiring'), true);
  assert.equal(isTenantSubscriptionActive('suspended'), false);
  assert.equal(isTenantSubscriptionActive('expired'), false);
  assert.equal(isTenantSubscriptionActive('cancelled'), false);
  assert.equal(isTenantSubscriptionActive('inquiry'), false);
});

test('slug transliteration and validation produce safe ASCII slugs and block traversal/reserved names', () => {
  const base = transliterateToSlugBase('گیم‌نت پارس آرنا');
  assert.equal(isValidTenantSlug(base), true);
  assert.match(base, /^[a-z0-9-]+$/);

  const unique1 = generateUniqueTenantSlug('گیم‌نت پارس آرنا', []);
  const unique2 = generateUniqueTenantSlug('گیم‌نت پارس آرنا', [unique1]);
  assert.notEqual(unique1, unique2);
  assert.equal(isValidTenantSlug(unique2), true);

  assert.equal(isValidTenantSlug('../etc'), false);
  assert.equal(isValidTenantSlug('api'), false);
  assert.equal(isValidTenantSlug('control-center'), false);
  assert.equal(isValidTenantSlug('a'), false);
});

test('generateTenantUsername and buildInitialPasswordFromBytes produce collision-free strong credentials', () => {
  const u1 = generateTenantUsername('pars-arena', []);
  const u2 = generateTenantUsername('pars-arena', [u1]);
  assert.equal(u1, 'pars-arena');
  assert.equal(u2, 'pars-arena-2');

  const pw = buildInitialPasswordFromBytes(randomBytes(16));
  assert.match(pw, /^MG-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
  assert.throws(() => buildInitialPasswordFromBytes(Buffer.alloc(4)));
});

test('buildEmptyTenantDataDefaults starts every provisioned game-net with a completely clean slate', () => {
  const defaults = buildEmptyTenantDataDefaults();
  assert.deepEqual(defaults['data.json'], { consoles: [] });
  assert.deepEqual(defaults['reservations.json'], []);
  assert.deepEqual(defaults['products.json'], []);
  assert.deepEqual(defaults['customer_data.json'], {});
  assert.equal(defaults['gamenet_layout.json'], null);
  assert.deepEqual(defaults['tournaments.json'], []);
});
