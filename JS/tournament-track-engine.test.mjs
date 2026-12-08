import test from 'node:test';
import assert from 'node:assert/strict';

import {
  selectDefaultLiveTournament,
  getTrackEligibleTournaments,
  computeTournamentTrackStandings,
  computeCompetitionRunnerVisual,
  buildCompetitionMilestoneTicks,
  shortenTrackLabel,
} from './tournament-track-engine.mjs';
import {
  createSeedTournaments,
  generateSingleEliminationBracket,
  recordBracketMatchWinner,
} from './tournaments-engine.mjs';

test('selectDefaultLiveTournament prioritizes live inter-center tournaments over completed or registration ones', () => {
  const seeds = createSeedTournaments();
  const picked = selectDefaultLiveTournament(seeds);
  assert.ok(picked, 'should pick a tournament');
  assert.equal(picked.status, 'live');
  assert.equal(picked.scope, 'inter_center');
  assert.equal(picked.id, 'trn-fc25-autumn');

  // Respects explicit preferredId when valid
  const preferred = selectDefaultLiveTournament(seeds, 'trn-billiards-tehran-open');
  assert.equal(preferred.id, 'trn-billiards-tehran-open');
});

test('getTrackEligibleTournaments sorts live before registration before completed', () => {
  const ordered = getTrackEligibleTournaments([
    { id: 'done-1', status: 'completed', scope: 'inter_center', participants: [1, 2, 3, 4] },
    { id: 'reg-1', status: 'registration', scope: 'inter_center', participants: [1, 2] },
    { id: 'live-int', status: 'live', scope: 'internal', participants: [1, 2, 3, 4] },
    { id: 'live-net', status: 'live', scope: 'inter_center', participants: [1, 2, 3, 4] },
  ]);
  assert.deepEqual(
    ordered.map((t) => t.id),
    ['live-net', 'live-int', 'reg-1', 'done-1']
  );
});

test('computeTournamentTrackStandings places active leaders strictly ahead of trailing and eliminated teams', () => {
  const seeds = createSeedTournaments();
  const fc = seeds.find((t) => t.id === 'trn-fc25-autumn');
  const standings = computeTournamentTrackStandings(fc, 'competitors');

  assert.equal(standings.isLive, true);
  assert.equal(standings.runners.length, 8);
  assert.equal(standings.activeCount, 4);
  assert.equal(standings.leader.rank, 1);
  assert.equal(standings.leader.status, 'leader');

  // Strict monotonic trackProgress along rank order
  for (let i = 1; i < standings.runners.length; i++) {
    assert.ok(
      standings.runners[i - 1].trackProgress > standings.runners[i].trackProgress,
      `rank ${i} (${standings.runners[i - 1].trackProgress}) must be strictly ahead of rank ${i + 1} (${standings.runners[i].trackProgress})`
    );
  }

  // All active contenders are clearly ahead of eliminated competitors
  const activeRunners = standings.runners.filter((r) => !r.eliminated);
  const elimRunners = standings.runners.filter((r) => r.eliminated);
  const minActive = Math.min(...activeRunners.map((r) => r.trackProgress));
  const maxElim = Math.max(...elimRunners.map((r) => r.trackProgress));
  assert.ok(minActive > maxElim + 0.05, 'active contenders should be clearly ahead of eliminated teams');
});

test('head-to-head live score update moves the leading team/gamenet visibly ahead on the track', () => {
  const seeds = createSeedTournaments();
  const h2h = structuredClone(seeds.find((t) => t.id === 'trn-h2h-parsian-fc25'));

  // Initially 0-0 / null scores -> neck and neck around mid-track
  const tied = computeTournamentTrackStandings(h2h, 'competitors');
  assert.equal(tied.isHeadToHead, true);
  assert.equal(tied.runners.length, 2);
  assert.ok(Math.abs(tied.runners[0].trackProgress - tied.runners[1].trackProgress) <= 0.04);

  // Now مترو گیم (playerB) takes a 3-1 live lead!
  h2h.bracket.rounds[0].matches[0].scoreA = 1;
  h2h.bracket.rounds[0].matches[0].scoreB = 3;

  const updated = computeTournamentTrackStandings(h2h, 'competitors');
  assert.equal(updated.leader.gamenetName, 'مترو گیم');
  assert.equal(updated.leader.status, 'leader');
  assert.ok(
    updated.runners[0].trackProgress - updated.runners[1].trackProgress >= 0.25,
    'leading team in live head-to-head match must pull significantly ahead on track'
  );
});

test('recording a semi-final win immediately advances that competitor into pole position', () => {
  const participants = [
    { id: 't1', playerName: 'تیم آلفا', gamenetId: 'game-district', gamenetName: 'مترو گیم' },
    { id: 't2', playerName: 'تیم آرنا', gamenetId: 'arena-plus', gamenetName: 'آرنا پلاس' },
    { id: 't3', playerName: 'تیم سایبر', gamenetId: 'cyberland-isf', gamenetName: 'سایبرلند' },
    { id: 't4', playerName: 'تیم نئون', gamenetId: 'neonzone-mhd', gamenetName: 'نئون‌زون' },
  ];
  let bracket = generateSingleEliminationBracket(participants, 4);
  bracket = recordBracketMatchWinner(bracket, 'r1-m1', 'A', 5, 2).bracket;
  const tournament = {
    id: 'trn-test-live',
    title: 'مسابقه تست زنده',
    gameName: 'EA Sports FC 25',
    scope: 'inter_center',
    status: 'live',
    participants,
    bracket,
  };

  const standings = computeTournamentTrackStandings(tournament, 'competitors');
  assert.equal(standings.leader.id, 't1');
  assert.equal(standings.leader.wins, 1);
  assert.equal(standings.leader.status, 'leader');

  // Now complete the final -> champion reaches finish line (0.96)
  bracket = recordBracketMatchWinner(bracket, 'r1-m2', 'B', 1, 4).bracket;
  bracket = recordBracketMatchWinner(bracket, 'r2-m1', 'B', 2, 6).bracket;
  tournament.bracket = bracket;
  tournament.status = 'completed';

  const doneStandings = computeTournamentTrackStandings(tournament, 'competitors');
  assert.equal(doneStandings.leader.id, 't4');
  assert.equal(doneStandings.leader.status, 'champion');
  assert.equal(doneStandings.leader.trackProgress, 0.96);
});

test('gamenets view aggregates multi-player inter-center tournaments into one runner per gaming center', () => {
  const seeds = createSeedTournaments();
  const fc = seeds.find((t) => t.id === 'trn-fc25-autumn');
  const byCenter = computeTournamentTrackStandings(fc, 'gamenets');

  assert.equal(byCenter.canToggleGamenets, true);
  assert.equal(byCenter.effectiveViewMode, 'gamenets');
  // 8 participants across 6 distinct gaming centers
  assert.equal(byCenter.runners.length, 6);
  const centerNames = new Set(byCenter.runners.map((r) => r.gamenetName));
  assert.equal(centerNames.size, 6);
  assert.ok(byCenter.runners[0].trackProgress > byCenter.runners[1].trackProgress);
});

test('computeCompetitionRunnerVisual keeps subtle motion strictly bounded so ranks never cross', () => {
  const leader = { rank: 1, status: 'leader', trackProgress: 0.88 };
  const second = { rank: 2, status: 'competing', trackProgress: 0.78 };
  const elim = { rank: 5, status: 'eliminated', trackProgress: 0.25 };

  for (let t = 0; t < 20; t += 0.35) {
    const v1 = computeCompetitionRunnerVisual(leader, t, { isLive: true });
    const v2 = computeCompetitionRunnerVisual(second, t, { isLive: true });
    const ve = computeCompetitionRunnerVisual(elim, t, { isLive: true });
    assert.ok(v1.progress > v2.progress, 'leader must stay strictly ahead at all animation times');
    assert.equal(ve.progress, 0.25, 'eliminated runner must stay stationary');
  }

  // Reduced motion disables oscillation
  const staticLead = computeCompetitionRunnerVisual(leader, 3.2, { isLive: true, reducedMotion: true });
  assert.equal(staticLead.progress, 0.88);
});

test('buildCompetitionMilestoneTicks and shortenTrackLabel produce clean finite SVG geometry', () => {
  const bracketTicks = buildCompetitionMilestoneTicks(false);
  const h2hTicks = buildCompetitionMilestoneTicks(true);
  assert.equal(bracketTicks.length, 4);
  assert.equal(h2hTicks.length, 4);
  assert.equal(bracketTicks[0].label, 'شروع');
  assert.equal(bracketTicks[3].label, 'فینال');
  for (const tk of [...bracketTicks, ...h2hTicks]) {
    assert.ok(Number.isFinite(tk.inner.x) && Number.isFinite(tk.inner.y));
    assert.ok(Number.isFinite(tk.outer.x) && Number.isFinite(tk.outer.y));
    assert.ok(Number.isFinite(tk.labelPt.x) && Number.isFinite(tk.labelPt.y));
    assert.ok(Number.isFinite(tk.center.xPct) && Number.isFinite(tk.center.yPct));
  }
  assert.equal(shortenTrackLabel('تیم فوق‌العاده طولانی تست رقابت', 12).length, 12);
});
