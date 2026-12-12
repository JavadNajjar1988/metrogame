import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HERO_PREVIEW_TABS,
  FEATURE_STORY_CHAPTERS,
  PINNED_STORY_STAGES,
  TOURNAMENT_STORY_BEATS,
  TOURNAMENT_DISCIPLINES,
  SUBSCRIPTION_TIERS,
  COMPARISON_ROWS,
  resolveLandingTheme,
  getPreviewSrc,
  getFeatureChapter,
  getTournamentDiscipline,
  getComparisonRows,
  computeStageTilt,
  computeHeroScrollState,
  computePinnedStoryState,
  computeTournamentRevealState,
  computeAmbientState,
  computeMagneticOffset,
  getTierCapabilitiesSummary,
  toggleFaqState,
  validateDemoInquiry,
  buildEquipmentSummary,
  validateLogoDataUrl,
  SOFTWARE_TOUR_STOPS,
  HORIZONTAL_EXHIBITION_PANELS,
  computeSceneOneReveal,
  computeSceneTwoSoftware,
  computeSceneThreeHorizontal,
  computeSceneFourTournament,
  computeSceneFivePricing,
  stepSmoothValue,
  PROBLEM_SOLUTION_ITEMS,
  PRODUCT_EXPLORER_MODULES,
  TOURNAMENT_WORKFLOW_STAGES,
  PLAN_FINDER_NEEDS,
  clampComparisonSplit,
  computeComparisonSplitFromPointer,
  getExplorerModule,
  getTournamentStage,
  filterComparisonRows,
  recommendPlansForNeeds,
  computeCommercialHeroMotion,
  computeBeforeAfterMotion,
  computeExplorerScrollState,
  computeDetailZoomTransform,
  computeCapabilitiesMotion,
  computeHotspotFocusBox,
} from './landing-logic.mjs';

test('resolveLandingTheme defaults safely to dark and accepts light', () => {
  assert.equal(resolveLandingTheme('light'), 'light');
  assert.equal(resolveLandingTheme('dark'), 'dark');
  assert.equal(resolveLandingTheme(undefined), 'dark');
  assert.equal(resolveLandingTheme('invalid'), 'dark');
});

test('getPreviewSrc returns matching dark and light product screenshots', () => {
  assert.equal(HERO_PREVIEW_TABS.length, 4);
  assert.equal(getPreviewSrc('studio3d', 'dark'), 'assets/images/landing/preview-3d-dark.jpg');
  assert.equal(getPreviewSrc('studio3d', 'light'), 'assets/images/landing/preview-3d-light.jpg');
  assert.equal(getPreviewSrc('unknown', 'light'), 'assets/images/landing/preview-overview-light.jpg');
});

test('FEATURE_STORY_CHAPTERS covers all 6 core product capabilities with real dark/light previews', () => {
  assert.equal(FEATURE_STORY_CHAPTERS.length, 6);
  const ids = FEATURE_STORY_CHAPTERS.map((c) => c.id);
  assert.deepEqual(ids, ['stations', 'consoles', 'pc', 'physical', 'buffet', 'finance']);
  for (const ch of FEATURE_STORY_CHAPTERS) {
    assert.ok(ch.darkSrc.startsWith('assets/images/landing/preview-'));
    assert.ok(ch.lightSrc.startsWith('assets/images/landing/preview-'));
    assert.equal(ch.highlights.length, 3);
  }
  assert.equal(getFeatureChapter('buffet').id, 'buffet');
  assert.equal(getFeatureChapter('missing').id, 'stations');
});

test('PINNED_STORY_STAGES covers 4 sequential scroll storytelling stages with real previews', () => {
  assert.equal(PINNED_STORY_STAGES.length, 4);
  assert.deepEqual(
    PINNED_STORY_STAGES.map((s) => s.id),
    ['stations', 'buffet', 'finance', 'tournaments']
  );
  for (const stage of PINNED_STORY_STAGES) {
    assert.ok(stage.darkSrc.startsWith('assets/images/landing/preview-'));
    assert.ok(stage.lightSrc.startsWith('assets/images/landing/preview-'));
    assert.equal(stage.metrics.length, 3);
    assert.ok(stage.focusBox.w > 0 && stage.focusBox.h > 0);
  }
});

test('computeHeroScrollState smoothly flattens tilt, scales dashboard, and lifts headline continuously', () => {
  const start = computeHeroScrollState(0);
  const mid = computeHeroScrollState(0.5);
  const end = computeHeroScrollState(1);

  assert.equal(start.copyY, 0);
  assert.equal(start.copyOpacity, 1);
  assert.ok(start.stageRotateX > mid.stageRotateX && mid.stageRotateX > end.stageRotateX);
  assert.equal(end.stageRotateX, 0);
  assert.ok(end.stageScale > mid.stageScale && mid.stageScale > start.stageScale);
  assert.ok(end.copyY < mid.copyY && mid.copyY < start.copyY);
  assert.equal(end.satellitesY[0], 0);
  assert.deepEqual(computeHeroScrollState(-1), start);
  assert.deepEqual(computeHeroScrollState(3), end);
});

test('computePinnedStoryState maps continuous scroll progress across 4 crossfading layers reversibly', () => {
  const s0 = computePinnedStoryState(0);
  const s1 = computePinnedStoryState(0.35);
  const s2 = computePinnedStoryState(0.62);
  const s3 = computePinnedStoryState(0.98);

  assert.equal(s0.activeIndex, 0);
  assert.equal(s0.layers[0].opacity, 1);
  assert.equal(s0.layers[3].opacity, 0);

  assert.equal(s1.activeIndex, 1);
  assert.ok(s1.layers[1].opacity > 0.7);

  assert.equal(s2.activeIndex, 2);
  assert.ok(s2.layers[2].opacity > 0.7);

  assert.equal(s3.activeIndex, 3);
  assert.equal(s3.layers[3].opacity, 1);
  assert.equal(s3.layers[0].opacity, 0);
});

test('computeTournamentRevealState scrubs H2H clubs, VS emblem, connectors, bracket, and leaderboard in order', () => {
  assert.equal(TOURNAMENT_STORY_BEATS.length, 4);
  const t0 = computeTournamentRevealState(0);
  const tMid = computeTournamentRevealState(0.5);
  const tEnd = computeTournamentRevealState(1);

  assert.equal(t0.storyBeatIndex, 0);
  assert.ok(t0.clubAOffsetX > 0 && t0.clubBOffsetX < 0);
  assert.equal(t0.connectorDashOffset, 120);

  assert.equal(tMid.storyBeatIndex, 2);
  assert.equal(tMid.clubAOffsetX, 0);
  assert.equal(tMid.clubBOffsetX, 0);
  assert.ok(tMid.connectorDashOffset < 120);

  assert.equal(tEnd.storyBeatIndex, 3);
  assert.equal(tEnd.connectorDashOffset, 0);
  assert.equal(tEnd.bracketDashOffset, 0);
  assert.equal(tEnd.leaderboardOpacity, 1);
});

test('computeAmbientState and computeMagneticOffset stay smoothly bounded', () => {
  const a0 = computeAmbientState(0);
  const a1 = computeAmbientState(1);
  assert.ok(Math.abs(a0.orb1X) <= 10);
  assert.ok(a1.depthShiftY < a0.depthShiftY);

  const mag = computeMagneticOffset(2, -2, 6);
  assert.deepEqual(mag, { tx: 6, ty: -6 });
  assert.deepEqual(computeMagneticOffset(0, 0, 6), { tx: 0, ty: 0 });
});

test('getTierCapabilitiesSummary counts unlocked and locked features accurately per plan', () => {
  const std = getTierCapabilitiesSummary('standard');
  const sil = getTierCapabilitiesSummary('silver');
  const gld = getTierCapabilitiesSummary('gold');
  const ult = getTierCapabilitiesSummary('ultimate');

  assert.equal(std.persianName, 'عادی');
  assert.equal(std.includedCount + std.excludedCount, COMPARISON_ROWS.length);
  assert.ok(std.includedCount < sil.includedCount);
  assert.ok(sil.includedCount < gld.includedCount);
  assert.ok(gld.includedCount < ult.includedCount);
  assert.equal(ult.includedCount, COMPARISON_ROWS.length);
  assert.equal(ult.excludedCount, 0);
});

test('TOURNAMENT_DISCIPLINES covers video games, billiards, and foosball with H2H, bracket, and leaderboard', () => {
  assert.equal(TOURNAMENT_DISCIPLINES.length, 3);
  assert.deepEqual(
    TOURNAMENT_DISCIPLINES.map((d) => d.id),
    ['video', 'billiards', 'foosball']
  );
  const billiards = getTournamentDiscipline('billiards');
  assert.equal(billiards.clubA.name, 'مترو گیم');
  assert.ok(billiards.leaderboard.length >= 4);
  assert.ok(billiards.bracket.final.a);
});

test('SUBSCRIPTION_TIERS defines عادی، نقره‌ای، طلایی، ویژه with ویژه featured and zero invented prices', () => {
  assert.equal(SUBSCRIPTION_TIERS.length, 4);
  assert.deepEqual(
    SUBSCRIPTION_TIERS.map((t) => t.persianName),
    ['عادی', 'نقره‌ای', 'طلایی', 'ویژه']
  );
  const featured = SUBSCRIPTION_TIERS.filter((t) => t.featured);
  assert.equal(featured.length, 1);
  assert.equal(featured[0].id, 'ultimate');
  assert.equal(featured[0].persianName, 'ویژه');
  for (const tier of SUBSCRIPTION_TIERS) {
    assert.equal(/\d{3,}/.test(tier.pricePlaceholder), false);
    assert.equal(/تومان|ریال|\$/.test(tier.pricePlaceholder), false);
  }
});

test('getComparisonRows filters cleanly across categories with explicit included/excluded states', () => {
  assert.equal(getComparisonRows('all').length, COMPARISON_ROWS.length);
  const netRows = getComparisonRows('network');
  assert.ok(netRows.length >= 3);
  for (const row of COMPARISON_ROWS) {
    for (const tierKey of ['standard', 'silver', 'gold', 'ultimate']) {
      assert.ok(['included', 'excluded'].includes(row.tiers[tierKey]));
    }
  }
});

test('computeStageTilt clamps subtle perspective angles and maps specular hotspot cleanly', () => {
  const center = computeStageTilt(0, 0, 3);
  assert.deepEqual(center, { rotateX: 0, rotateY: 0, spotX: 50, spotY: 50 });

  const clamped = computeStageTilt(5, -5, 3);
  assert.equal(clamped.rotateY, 3);
  assert.equal(clamped.rotateX, 3);
  assert.equal(clamped.spotX, 100);
  assert.equal(clamped.spotY, 0);
});

test('toggleFaqState opens and closes FAQ accordion items cleanly', () => {
  assert.equal(toggleFaqState(null, 'faq-1'), 'faq-1');
  assert.equal(toggleFaqState('faq-1', 'faq-1'), null);
  assert.equal(toggleFaqState('faq-1', 'faq-2'), 'faq-2');
});

test('validateDemoInquiry rejects incomplete inputs and accepts valid Persian-digit phone numbers', () => {
  const invalid = validateDemoInquiry({ fullName: 'ع', centerName: '', phone: '123' });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.fullName);
  assert.ok(invalid.errors.centerName);
  assert.ok(invalid.errors.phone);

  const valid = validateDemoInquiry({
    fullName: 'آرش محمدی',
    centerName: 'گیم‌نت مترو گیم',
    phone: '۰۹۱۲-۳۴۵-۶۷۸۹',
    city: 'تهران',
    email: 'arash@metrogame.ir',
    contactChannel: 'telegram',
    tierId: 'ultimate',
    equipment: { consoles: 12, pcs: 8, billiard: 2, other: 1 },
    requestedFeatures: ['buffet', 'studio3d', 'invalid_feature'],
    notes: '۱۵ کنسول PS5 و ۳ میز بیلیارد',
    logoDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalized.phone, '09123456789');
  assert.equal(valid.normalized.city, 'تهران');
  assert.equal(valid.normalized.tierId, 'ultimate');
  assert.equal(valid.normalized.planId, 'ultimate');
  assert.equal(valid.normalized.tierLabel, 'پلن ویژه');
  assert.equal(valid.normalized.stationCount, '12 کنسول + 8 سیستم PC + 2 میز بیلیارد + 1 ایستگاه دیگر');
  assert.deepEqual(valid.normalized.requestedFeatures, ['buffet', 'studio3d']);
  assert.ok(valid.normalized.logoDataUrl.startsWith('data:image/png;base64,'));

  // Reject unsafe SVG logo data URLs
  const svgAttack = validateLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+');
  assert.equal(svgAttack.ok, false);
  assert.equal(buildEquipmentSummary({ consoles: 10, billiard: 3 }), '10 کنسول + 3 میز بیلیارد');
});

test('Scene One (computeSceneOneReveal) executes 3-phase headline split, frontal rotation, and near-fullscreen expansion', () => {
  const s0 = computeSceneOneReveal(0);
  const sMid = computeSceneOneReveal(0.45);
  const sEnd = computeSceneOneReveal(1);

  assert.equal(s0.phase, 1);
  assert.equal(s0.line1X, 0);
  assert.equal(s0.line2X, 0);
  assert.equal(s0.copyOpacity, 1);
  assert.ok(s0.stageRotateX >= 8 && s0.stageRotateX <= 12);

  assert.equal(sMid.phase, 2);
  assert.ok(sMid.line1X > 0 && sMid.line2X < 0);
  assert.ok(sMid.stageRotateX < s0.stageRotateX);
  assert.ok(sMid.stageScale > s0.stageScale);

  assert.equal(sEnd.phase, 3);
  assert.equal(sEnd.stageRotateX, 0);
  assert.equal(sEnd.copyOpacity, 0);
  assert.ok(sEnd.stageScale >= 0.99 && sEnd.stageScale <= 1.01);
  assert.equal(sEnd.handoffOpacity, 1);
  assert.deepEqual(computeSceneOneReveal(-2), s0);
  assert.deepEqual(computeSceneOneReveal(4), sEnd);
});

test('Scene Two (computeSceneTwoSoftware) covers 5 authentic software stops with crisp clip-path transitions and camera pan/zoom', () => {
  assert.equal(SOFTWARE_TOUR_STOPS.length, 5);
  assert.deepEqual(
    SOFTWARE_TOUR_STOPS.map((s) => s.id),
    ['stations', 'customers', 'buffet', 'finance', 'tournaments']
  );

  const t0 = computeSceneTwoSoftware(0);
  const t2 = computeSceneTwoSoftware(0.5);
  const t4 = computeSceneTwoSoftware(1);

  assert.equal(t0.activeIndex, 0);
  assert.equal(t0.layers[0].clipPct, 0);
  assert.equal(t0.layers[1].clipPct, 100);
  assert.ok(t0.cameraScale > 1);

  assert.equal(t2.activeIndex, 2);
  assert.equal(t2.layers[2].clipPct, 0);
  assert.equal(t2.layers[4].clipPct, 100);

  assert.equal(t4.activeIndex, 4);
  assert.equal(t4.layers[4].clipPct, 0);
  assert.equal(t4.calloutOpacity, 1);
});

test('Scene Three (computeSceneThreeHorizontal) glides RTL exhibition panels smoothly with bounded 3D depth', () => {
  assert.equal(HORIZONTAL_EXHIBITION_PANELS.length, 5);
  const h0 = computeSceneThreeHorizontal(0, 5, 2400);
  const hMid = computeSceneThreeHorizontal(0.5, 5, 2400);
  const hEnd = computeSceneThreeHorizontal(1, 5, 2400);

  assert.equal(h0.trackTranslateX, 0);
  assert.equal(h0.activeIndex, 0);
  assert.ok(hMid.trackTranslateX > 900 && hMid.trackTranslateX < 1500);
  assert.equal(hMid.activeIndex, 2);
  assert.equal(hEnd.trackTranslateX, 2400);
  assert.equal(hEnd.activeIndex, 4);

  for (const panel of hMid.panels) {
    assert.ok(Math.abs(panel.rotateY) <= 6);
    assert.ok(panel.scale >= 0.9 && panel.scale <= 1.0);
  }
});

test('Scene Four (computeSceneFourTournament) transforms centered single card into H2H, bracket, and champion leaderboard', () => {
  const f0 = computeSceneFourTournament(0.05);
  const fSplit = computeSceneFourTournament(0.36);
  const fBracket = computeSceneFourTournament(0.64);
  const fChamp = computeSceneFourTournament(0.98);

  assert.equal(f0.beatIndex, 0);
  assert.ok(f0.homeCenterOffsetPct < -40);
  assert.equal(f0.challengerOpacity, 0);
  assert.equal(f0.bracketOpacity, 0);

  assert.equal(fSplit.beatIndex, 1);
  assert.ok(fSplit.challengerOpacity > 0.7);
  assert.ok(fSplit.vsOpacity > 0.5);
  assert.ok(fSplit.vsDashOffset < 120);

  assert.equal(fBracket.beatIndex, 2);
  assert.equal(fBracket.homeCenterOffsetPct, 0);
  assert.ok(fBracket.bracketOpacity > 0.7);

  assert.equal(fChamp.beatIndex, 3);
  assert.equal(fChamp.bracketDashOffset, 0);
  assert.equal(fChamp.leaderboardOpacity, 1);
  assert.equal(fChamp.championHighlight, 1);
});

test('Scene Five (computeSceneFivePricing) fans converged glass monolith into 4 stationary readable pricing cards', () => {
  const p0 = computeSceneFivePricing(0);
  const pMid = computeSceneFivePricing(0.45);
  const pSettled = computeSceneFivePricing(0.92);

  assert.equal(p0.settled, false);
  assert.ok(p0.cards[0].offsetX < 0 && p0.cards[3].offsetX > 0);
  assert.ok(Math.abs(pMid.cards[0].offsetX) < Math.abs(p0.cards[0].offsetX));

  assert.equal(pSettled.settled, true);
  assert.equal(pSettled.featureOpacity, 1);
  assert.equal(pSettled.ultimateGlow, 1);
  for (const card of pSettled.cards) {
    assert.equal(card.offsetX, 0);
    assert.equal(card.offsetY, 0);
    assert.equal(card.rotateY, 0);
    assert.equal(card.scale, 1);
    assert.equal(card.opacity, 1);
  }
});

test('stepSmoothValue eases smoothly toward target regardless of frame delta and snaps cleanly within epsilon', () => {
  const step1 = stepSmoothValue(0, 100, 16.67, 14);
  const step2 = stepSmoothValue(step1, 100, 16.67, 14);
  assert.ok(step1 > 10 && step1 < 35);
  assert.ok(step2 > step1 && step2 < 60);

  // Larger frame delta advances further (frame-rate independent)
  const slowFrame = stepSmoothValue(0, 100, 33.33, 14);
  assert.ok(slowFrame > step1);

  // Snaps cleanly when within epsilon so rAF loop can stop at rest
  assert.equal(stepSmoothValue(99.92, 100, 16.67, 14, 0.15), 100);
  assert.equal(stepSmoothValue(100, 100, 16.67, 14, 0.15), 100);

  // Scene Two keeps inactive layers hidden (opacity 0) for zero wasted GPU overdraw
  const s2 = computeSceneTwoSoftware(0.5);
  assert.equal(s2.layers[0].visible, false);
  assert.equal(s2.layers[2].visible, true);
  assert.equal(s2.layers[2].opacity, 1);
  assert.equal(s2.layers[4].visible, false);
});

test('PROBLEM_SOLUTION_ITEMS and clampComparisonSplit model authentic before/after flow without invented claims', () => {
  assert.equal(PROBLEM_SOLUTION_ITEMS.length, 4);
  for (const item of PROBLEM_SOLUTION_ITEMS) {
    assert.ok(item.challengeTitle.length > 5);
    assert.ok(item.beforeNote.length > 10);
    assert.ok(item.afterNote.length > 10);
  }
  assert.equal(clampComparisonSplit(50), 50);
  assert.equal(clampComparisonSplit(-10), 0);
  assert.equal(clampComparisonSplit(120), 100);
  assert.equal(clampComparisonSplit(-10, 8, 92), 8);
  assert.equal(clampComparisonSplit(120, 8, 92), 92);
  assert.equal(clampComparisonSplit(0, 0, 100), 0);
  assert.equal(clampComparisonSplit(100, 0, 100), 100);
  assert.equal(clampComparisonSplit(NaN), 52);

  // Pointer-to-split mapping reaches exact 0% and 100% at and beyond viewport edges
  assert.equal(computeComparisonSplitFromPointer(100, 100, 800), 0);
  assert.equal(computeComparisonSplitFromPointer(20, 100, 800), 0);
  assert.equal(computeComparisonSplitFromPointer(500, 100, 800), 50);
  assert.equal(computeComparisonSplitFromPointer(900, 100, 800), 100);
  assert.equal(computeComparisonSplitFromPointer(980, 100, 800), 100);
  assert.equal(computeComparisonSplitFromPointer(500, 100, 0), 50);
});

test('PRODUCT_EXPLORER_MODULES covers all 6 requested modules with authentic dark/light previews and hotspots', () => {
  assert.equal(PRODUCT_EXPLORER_MODULES.length, 6);
  const ids = PRODUCT_EXPLORER_MODULES.map((m) => m.id);
  assert.deepEqual(ids, ['consoles', 'tables', 'customers', 'buffet', 'finance', 'tournaments']);
  for (const mod of PRODUCT_EXPLORER_MODULES) {
    assert.ok(mod.darkSrc.startsWith('assets/images/landing/preview-'));
    assert.ok(mod.lightSrc.startsWith('assets/images/landing/preview-'));
    assert.ok(mod.whatItDoes.length > 10);
    assert.ok(mod.taskAddressed.length > 10);
    assert.ok(mod.managerBenefit.length > 10);
    assert.ok(Array.isArray(mod.hotspots) && mod.hotspots.length >= 2);
  }
  assert.equal(getExplorerModule('buffet').id, 'buffet');
  assert.equal(getExplorerModule(5).id, 'tournaments');
  assert.equal(getExplorerModule('unknown').id, 'consoles');
});

test('TOURNAMENT_WORKFLOW_STAGES covers Challenge invitation -> Acceptance -> Competition -> Results', () => {
  assert.equal(TOURNAMENT_WORKFLOW_STAGES.length, 4);
  assert.deepEqual(
    TOURNAMENT_WORKFLOW_STAGES.map((s) => s.id),
    ['invite', 'accept', 'compete', 'results']
  );
  assert.equal(getTournamentStage('compete').step, '۰۳');
  assert.equal(getTournamentStage(3).id, 'results');
  assert.equal(getTournamentStage('invalid').id, 'invite');
});

test('recommendPlansForNeeds and filterComparisonRows strictly reflect defined COMPARISON_ROWS entitlements', () => {
  assert.equal(PLAN_FINDER_NEEDS.length, 4);

  const empty = recommendPlansForNeeds([]);
  assert.equal(empty.primaryTierId, null);
  assert.equal(empty.matchingTierIds.length, 4);

  const coreOnly = recommendPlansForNeeds(['core-ops']);
  assert.equal(coreOnly.primaryTierId, 'standard');
  assert.deepEqual(coreOnly.matchingTierIds, ['standard', 'silver', 'gold', 'ultimate']);

  const loyalty = recommendPlansForNeeds(['loyalty-internal']);
  assert.equal(loyalty.primaryTierId, 'silver');
  assert.deepEqual(loyalty.matchingTierIds, ['silver', 'gold', 'ultimate']);

  const network3d = recommendPlansForNeeds(['studio3d-network']);
  assert.equal(network3d.primaryTierId, 'gold');
  assert.deepEqual(network3d.matchingTierIds, ['gold', 'ultimate']);

  const customOnly = recommendPlansForNeeds(['custom-scale']);
  assert.equal(customOnly.primaryTierId, 'ultimate');
  assert.deepEqual(customOnly.matchingTierIds, ['ultimate']);

  const diffRows = filterComparisonRows({ category: 'all', differencesOnly: true });
  assert.ok(diffRows.length > 0 && diffRows.length < COMPARISON_ROWS.length);
  for (const row of diffRows) {
    assert.ok(new Set(Object.values(row.tiers)).size > 1);
  }
});

test('computeCommercialHeroMotion splits headline, flattens perspective, expands scale, and reverses cleanly', () => {
  const start = computeCommercialHeroMotion(0);
  const mid = computeCommercialHeroMotion(0.45);
  const end = computeCommercialHeroMotion(1);

  assert.equal(start.line1X, 0);
  assert.equal(start.line2X, 0);
  assert.equal(start.copyOpacity, 1);
  assert.ok(start.stageRotateX >= 8.5);
  assert.ok(start.stageScale < 0.95);

  assert.ok(mid.line1X > 0 && mid.line2X < 0);
  assert.ok(mid.stageRotateX < start.stageRotateX && mid.stageRotateX > end.stageRotateX);
  assert.ok(mid.stageScale > start.stageScale && mid.stageScale < end.stageScale);

  assert.equal(end.stageRotateX, 0);
  assert.equal(end.stageRotateY, 0);
  assert.ok(end.stageScale > 1.0 && end.stageScale <= 1.04);
  assert.ok(end.rimShiftX > start.rimShiftX);
  assert.deepEqual(computeCommercialHeroMotion(-1), start);
  assert.deepEqual(computeCommercialHeroMotion(2), end);
});

test('computeBeforeAfterMotion settles perspective and yields autoSplit once user interacts', () => {
  const s0 = computeBeforeAfterMotion(0, false);
  const sMid = computeBeforeAfterMotion(0.5, false);
  const sEnd = computeBeforeAfterMotion(1, false);
  const sUser = computeBeforeAfterMotion(0.5, true);

  assert.ok(s0.studioRotateX >= 8 && sEnd.studioRotateX === 0);
  assert.ok(s0.autoSplit > sMid.autoSplit && sMid.autoSplit > sEnd.autoSplit);
  assert.equal(sUser.autoSplit, null);
});

test('computeExplorerScrollState drives 6 reversible GPU layers, sweep beam, and bounded hotspot focus boxes', () => {
  const e0 = computeExplorerScrollState(0);
  const eMid = computeExplorerScrollState(0.4);
  const eEnd = computeExplorerScrollState(1);

  assert.equal(e0.activeIndex, 0);
  assert.equal(e0.layers[0].opacity, 1);
  assert.equal(e0.layers[0].visible, true);
  assert.equal(e0.layers[0].scale, 1);
  assert.equal(e0.layers[5].visible, false);

  assert.equal(eMid.activeIndex, 2);
  assert.equal(eMid.layers[2].visible, true);
  assert.equal(eMid.layers[2].scale, 1);
  assert.ok(eMid.cameraScale >= 1.0 && eMid.cameraScale <= 1.02);

  assert.equal(eEnd.activeIndex, 5);
  assert.equal(eEnd.layers[5].opacity, 1);
  assert.equal(eEnd.layers[5].scale, 1);
  assert.equal(eEnd.layers[0].visible, false);

  // Detail-view zoom inspector stays bounded and preserves natural aspect ratio
  const zOverview = computeDetailZoomTransform(0.5, 0.5, 1);
  assert.deepEqual(zOverview, { scale: 1, originX: 50, originY: 50, zoomed: false });
  const zEdge = computeDetailZoomTransform(0, 1, 1.75);
  assert.equal(zEdge.zoomed, true);
  assert.equal(zEdge.scale, 1.75);
  assert.equal(zEdge.originX, 10);
  assert.equal(zEdge.originY, 90);
  const zCenter = computeDetailZoomTransform(0.5, 0.5, 2.0);
  assert.equal(zCenter.originX, 50);
  assert.equal(zCenter.originY, 50);

  const boxEdge = computeHotspotFocusBox({ x: 96, y: 4 });
  assert.ok(boxEdge.x >= 2 && boxEdge.x + boxEdge.w <= 98);
  assert.ok(boxEdge.y >= 3 && boxEdge.y + boxEdge.h <= 97);
});

test('computeCapabilitiesMotion settles 3D marquee perspective and staggers reversible editorial blocks', () => {
  const c0 = computeCapabilitiesMotion(0, 4);
  const cMid = computeCapabilitiesMotion(0.5, 4);
  const cEnd = computeCapabilitiesMotion(1, 4);

  assert.ok(c0.marqueeRotateX > 5 && cEnd.marqueeRotateX === 0);
  assert.ok(c0.marqueeRotateY > 3 && cEnd.marqueeRotateY === 0);
  assert.ok(c0.copyParallaxY > cEnd.copyParallaxY);
  assert.ok(c0.visualParallaxY < cEnd.visualParallaxY);
  assert.equal(cMid.blocks.length, 4);
  assert.ok(cMid.blocks[0].opacity > cMid.blocks[3].opacity);
  for (const b of cEnd.blocks) {
    assert.equal(b.opacity, 1);
    assert.equal(b.y, 0);
    assert.equal(b.scale, 1);
  }
});


