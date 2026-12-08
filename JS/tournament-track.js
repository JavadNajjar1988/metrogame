/**
 * Live Competition Race Track Controller ("پیست زنده رقابت‌ها")
 *
 * Powers the oval stadium race track inside the Tournament section.
 * Displays participating teams or gaming centers in real time as competitions
 * progress, keeping whoever is ahead visibly in front on the oval track, with
 * live score updates and a frosted-glass side inspector.
 */

import { toPersianDigits } from './dashboard-metrics.mjs?v=20261109-3';
import {
  TRACK_GEOMETRY,
  TRACK_BAND_WIDTH,
  sampleStadiumTrack,
  buildStadiumSvgPath,
  buildCompetitionMilestoneTicks,
  getTrackEligibleTournaments,
  selectDefaultLiveTournament,
  computeTournamentTrackStandings,
} from './tournament-track-engine.mjs?v=20261207-3';

const SVG_NS = 'http://www.w3.org/2000/svg';

const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  tournaments: [],
  selectedTournamentId: null,
  viewMode: 'competitors', // 'competitors' | 'gamenets'
  selectedRunnerId: null,
  hoveredRunnerId: null,
  standings: null,
  callbacks: {},
  rafId: null,
  startEpochMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
  svgKey: null,
  mountedRoot: null,
  isUpdatingScore: false,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function faNum(value) {
  return toPersianDigits(String(value ?? 0));
}

function formatDiff(diff) {
  const n = Number(diff) || 0;
  if (n > 0) return `+${faNum(n)}`;
  if (n < 0) return `−${faNum(Math.abs(n))}`;
  return faNum(0);
}

function getSelectedTournament() {
  return selectDefaultLiveTournament(state.tournaments, state.selectedTournamentId);
}

function findRunnerById(runnerId) {
  if (!runnerId || !state.standings?.runners) return null;
  return state.standings.runners.find((r) => String(r.id) === String(runnerId)) || null;
}

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Builds the static SVG oval track geometry with stage milestones tailored
 * to knockout brackets vs 2-team head-to-head duels.
 */
function buildStaticTrackSvg(isHeadToHead) {
  const svg = document.getElementById('trnTrackSvg');
  if (!svg) return;
  const key = `${isHeadToHead ? 'h2h' : 'bracket'}`;
  if (state.svgKey === key && svg.querySelector('#trnTrackHighlightArc')) return;

  state.svgKey = key;
  svg.innerHTML = '';

  const defs = createSvgEl('defs');
  const grad = createSvgEl('linearGradient', {
    id: 'trnTrackArcGrad',
    x1: '0%',
    y1: '0%',
    x2: '100%',
    y2: '0%',
  });
  grad.appendChild(createSvgEl('stop', { offset: '0%', 'stop-color': 'var(--mg-accent-2, #8B5CF6)' }));
  grad.appendChild(createSvgEl('stop', { offset: '55%', 'stop-color': '#10B981' }));
  grad.appendChild(createSvgEl('stop', { offset: '100%', 'stop-color': '#F59E0B' }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  const halfBand = TRACK_BAND_WIDTH / 2;
  const centerPathD = buildStadiumSvgPath(TRACK_GEOMETRY, 0);
  const outerRimD = buildStadiumSvgPath(TRACK_GEOMETRY, halfBand);
  const innerRimD = buildStadiumSvgPath(TRACK_GEOMETRY, -halfBand);

  // Track surface band
  svg.appendChild(
    createSvgEl('path', {
      d: centerPathD,
      class: 'mg-track-band',
      'stroke-width': TRACK_BAND_WIDTH,
      fill: 'none',
    })
  );

  // Outer & inner luminous rims
  svg.appendChild(createSvgEl('path', { d: outerRimD, class: 'mg-track-rim-outer', fill: 'none' }));
  svg.appendChild(createSvgEl('path', { d: innerRimD, class: 'mg-track-rim-inner', fill: 'none' }));

  // Subtle center racing dashed lane
  svg.appendChild(createSvgEl('path', { d: centerPathD, class: 'mg-track-lane-dash', fill: 'none' }));

  // Dynamic highlight progress arc (follows hovered/selected runner or current leader)
  svg.appendChild(
    createSvgEl('path', {
      id: 'trnTrackHighlightArc',
      d: '',
      class: 'mg-track-highlight-arc trn-track-highlight-arc',
      fill: 'none',
    })
  );

  // Start / Finish Gate at top-left start/finish line (u = 0)
  const gateInner = sampleStadiumTrack(0, TRACK_GEOMETRY, -(halfBand + 5));
  const gateOuter = sampleStadiumTrack(0, TRACK_GEOMETRY, halfBand + 5);
  svg.appendChild(
    createSvgEl('line', {
      x1: gateInner.x.toFixed(1),
      y1: gateInner.y.toFixed(1),
      x2: gateOuter.x.toFixed(1),
      y2: gateOuter.y.toFixed(1),
      class: 'mg-track-start-line',
    })
  );

  // Competition stage milestone ticks & labels
  const ticks = buildCompetitionMilestoneTicks(isHeadToHead, TRACK_GEOMETRY);
  const tickGroup = createSvgEl('g', { id: 'trnTrackTicksGroup' });
  ticks.forEach((tk, idx) => {
    tickGroup.appendChild(
      createSvgEl('line', {
        x1: tk.inner.x.toFixed(1),
        y1: tk.inner.y.toFixed(1),
        x2: tk.outer.x.toFixed(1),
        y2: tk.outer.y.toFixed(1),
        class: `mg-track-tick${idx === 0 ? ' is-start' : ''}`,
        'data-milestone-index': idx,
      })
    );

    const textEl = createSvgEl('text', {
      x: tk.labelPt.x.toFixed(1),
      y: tk.labelPt.y.toFixed(1),
      class: 'mg-track-milestone-label',
      'data-milestone-index': idx,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
    });
    textEl.textContent = tk.label;
    tickGroup.appendChild(textEl);
  });
  svg.appendChild(tickGroup);
}

/**
 * Updates the glowing progress arc from start (u=0) up to the focused runner's progress.
 */
function updateHighlightArc(progress, tone = 'leader') {
  const arcEl = document.getElementById('trnTrackHighlightArc');
  if (!arcEl) return;

  if (progress === null || progress === undefined || progress <= 0.01) {
    arcEl.setAttribute('d', '');
    arcEl.classList.remove('is-visible');
    return;
  }

  const clamped = Math.min(0.985, Math.max(0.02, Number(progress) || 0));
  const steps = Math.max(16, Math.round(clamped * 80));
  const cmds = [];
  for (let i = 0; i <= steps; i++) {
    const u = (clamped * i) / steps;
    const pt = sampleStadiumTrack(u, TRACK_GEOMETRY, 0);
    cmds.push(`${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`);
  }
  arcEl.setAttribute('d', cmds.join(' '));
  arcEl.dataset.tone = tone;
  arcEl.classList.add('is-visible');
}

/**
 * Syncs tournament selector dropdown, view mode toggle, and header metadata.
 */
function renderHeaderControls(tournament, standings) {
  const selectEl = document.getElementById('trnTrackTournamentSelect');
  const ordered = getTrackEligibleTournaments(state.tournaments);

  if (selectEl) {
    const prevVal = tournament?.id || '';
    selectEl.innerHTML = '';
    if (ordered.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'تورنومنتی ثبت نشده است';
      selectEl.appendChild(opt);
      selectEl.disabled = true;
    } else {
      selectEl.disabled = false;
      ordered.forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.id;
        const prefix =
          t.status === 'live'
            ? '● زنده — '
            : t.status === 'registration'
              ? '○ ثبت‌نام — '
              : '✓ پایان — ';
        opt.textContent = `${prefix}${t.title}`;
        selectEl.appendChild(opt);
      });
      if (prevVal) selectEl.value = prevVal;
    }
  }

  const liveBadgeEl = document.getElementById('trnTrackLivePill');
  if (liveBadgeEl) {
    if (!tournament) {
      liveBadgeEl.textContent = 'آماده رقابت';
      liveBadgeEl.dataset.state = 'idle';
    } else if (tournament.status === 'live') {
      liveBadgeEl.textContent = 'رقابت زنده';
      liveBadgeEl.dataset.state = 'live';
    } else if (tournament.status === 'completed') {
      liveBadgeEl.textContent = 'نتیجه نهایی';
      liveBadgeEl.dataset.state = 'completed';
    } else {
      liveBadgeEl.textContent = 'در انتظار شروع';
      liveBadgeEl.dataset.state = 'registration';
    }
  }

  const metaEl = document.getElementById('trnTrackMeta');
  if (metaEl) {
    if (!tournament || !standings) {
      metaEl.textContent = 'برای مشاهده پیست زنده، یک تورنومنت یا دیدار را شروع کنید.';
    } else {
      const scopeLabel = tournament.scope === 'internal' ? 'مسابقه داخلی سالن' : 'رقابت بین‌گیم‌نتی';
      const activeText =
        tournament.status === 'live'
          ? `${faNum(standings.activeCount)} مدعی فعال · ${faNum(standings.liveMatchCount)} دیدار در جریان`
          : tournament.status === 'completed'
            ? `تورنومنت پایان‌یافته · ${faNum(standings.runners.length)} شرکت‌کننده`
            : `${faNum(standings.runners.length)} تیم آماده شروع`;
      metaEl.textContent = `${tournament.gameName} · ${scopeLabel} · ${activeText}`;
    }
  }

  // Show/hide Team vs Gaming Center toggle cleanly
  const viewSwitch = document.getElementById('trnTrackViewSwitch');
  if (viewSwitch) {
    viewSwitch.hidden = !standings?.canToggleGamenets;
    viewSwitch.querySelectorAll('.mg-mode-btn[data-trn-track-view]').forEach((btn) => {
      const isAct = btn.getAttribute('data-trn-track-view') === standings?.effectiveViewMode;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    });
  }

  const openBracketBtn = document.getElementById('trnTrackOpenBracketBtn');
  if (openBracketBtn) {
    openBracketBtn.disabled = !tournament;
  }
}

/**
 * Renders the central stadium readout (Current Leader by default, or hovered/selected competitor).
 */
function renderCenterReadout(tournament, standings) {
  const primaryEl = document.getElementById('trnTrackCenterPrimary');
  const subEl = document.getElementById('trnTrackCenterSub');
  const badgeEl = document.getElementById('trnTrackCenterBadge');
  if (!primaryEl || !subEl || !badgeEl) return;

  if (!tournament || !standings || standings.runners.length === 0) {
    primaryEl.textContent = 'پیست آماده رقابت';
    subEl.textContent = 'با شروع مسابقه یا قرعه‌کشی، جایگاه زنده تیم‌ها اینجا نمایش داده می‌شود';
    badgeEl.textContent = 'بدون مسابقه فعال';
    badgeEl.dataset.state = 'idle';
    return;
  }

  const focused =
    findRunnerById(state.hoveredRunnerId) ||
    findRunnerById(state.selectedRunnerId) ||
    standings.leader;

  if (!focused) return;

  const isInspecting = Boolean(state.hoveredRunnerId || state.selectedRunnerId);
  const titleName =
    standings.effectiveViewMode === 'gamenets' ? focused.gamenetName : focused.playerName;

  if (isInspecting) {
    primaryEl.textContent = `#${faNum(focused.rank)} ${titleName}`;
    const liveSnippet = focused.liveMatch
      ? `دیدار زنده: ${faNum(focused.liveMatch.myScore)} - ${faNum(focused.liveMatch.oppScore)} مقابل ${focused.liveMatch.opponentName}`
      : `${focused.gamenetName} · ${faNum(focused.wins)} برد · تفاضل ${formatDiff(focused.scoreDiff)}`;
    subEl.textContent = liveSnippet;
    badgeEl.textContent = focused.statusLabel;
    badgeEl.dataset.state = focused.status;
    return;
  }

  // Default stadium center summary: clearly announces who is currently ahead!
  if (focused.status === 'champion') {
    primaryEl.textContent = `قهرمان: ${titleName}`;
    subEl.textContent = `${focused.gamenetName} · ${faNum(focused.wins)} برد · امتیاز ${faNum(focused.totalScoreFor)}-${faNum(focused.totalScoreAgainst)}`;
    badgeEl.textContent = 'قهرمان نهایی پیست';
    badgeEl.dataset.state = 'champion';
  } else if (tournament.status === 'registration') {
    primaryEl.textContent = `${faNum(standings.runners.length)} تیم آماده شروع`;
    subEl.textContent = `${tournament.gameName} · منتظر قرعه‌کشی و سوت آغاز مسابقه`;
    badgeEl.textContent = 'در صف استارت';
    badgeEl.dataset.state = 'waiting';
  } else if (standings.isHeadToHead && focused.liveLead === 0 && focused.wins === 0) {
    const opp = standings.runners[1];
    primaryEl.textContent = 'رقابت شانه به شانه';
    subEl.textContent = opp
      ? `${focused.gamenetName} مقابل ${opp.gamenetName} · امتیاز زنده ثبت کنید`
      : `${focused.gamenetName}`;
    badgeEl.textContent = 'مسابقه زنده در جریان';
    badgeEl.dataset.state = 'competing';
  } else {
    primaryEl.textContent = `پیشتاز: ${titleName}`;
    const clubPrefix =
      standings.effectiveViewMode === 'gamenets'
        ? focused.secondaryLabel
        : focused.gamenetName;
    const scorePart = focused.liveMatch && focused.liveMatch.hasLiveScore
      ? `امتیاز زنده ${faNum(focused.liveMatch.myScore)}-${faNum(focused.liveMatch.oppScore)}`
      : `${faNum(focused.wins)} برد · تفاضل ${formatDiff(focused.scoreDiff)}`;
    subEl.textContent = `${clubPrefix} · ${scorePart}`;
    badgeEl.textContent = `${focused.currentRoundName} · پیشتاز لحظه‌ای`;
    badgeEl.dataset.state = 'leader';
  }
}

/**
 * Renders the compact live standings podium strip directly under the oval.
 */
function renderPodiumStrip(standings) {
  const strip = document.getElementById('trnTrackPodiumStrip');
  if (!strip) return;

  if (!standings || standings.runners.length === 0) {
    strip.innerHTML = '';
    strip.hidden = true;
    return;
  }

  strip.hidden = false;
  const topRunners = standings.runners.slice(0, 6);
  strip.innerHTML = topRunners
    .map((r) => {
      const isSelected = String(r.id) === String(state.selectedRunnerId);
      const label = standings.effectiveViewMode === 'gamenets' ? r.gamenetName : r.playerName;
      const subMeta =
        r.liveMatch && r.liveMatch.hasLiveScore
          ? `${faNum(r.liveMatch.myScore)}-${faNum(r.liveMatch.oppScore)}`
          : r.matchesPlayed > 0
            ? `${faNum(r.wins)} برد (${formatDiff(r.scoreDiff)})`
            : r.currentRoundName;

      return `
        <button
          type="button"
          class="trn-podium-chip is-${escapeHtml(r.status)}${isSelected ? ' is-selected' : ''}${r.isLocal ? ' is-local-club' : ''}"
          data-trn-podium-runner="${escapeHtml(r.id)}"
        >
          <span class="trn-podium-rank">#${escapeHtml(faNum(r.rank))}</span>
          <span class="trn-podium-name">${escapeHtml(label)}</span>
          ${
            standings.effectiveViewMode === 'competitors' && standings.canToggleGamenets
              ? `<span class="trn-podium-club">${escapeHtml(r.gamenetName)}</span>`
              : ''
          }
          <span class="trn-podium-score">${escapeHtml(subMeta)}</span>
        </button>
      `;
    })
    .join('');
}

/**
 * Rebuilds runner DOM tokens inside `#trnRunnersLayer`.
 */
function syncRunnerTokens(standings) {
  const layer = document.getElementById('trnRunnersLayer');
  if (!layer) return;

  if (!standings || standings.runners.length === 0) {
    layer.innerHTML = '';
    return;
  }

  const existingNodes = new Map();
  layer.querySelectorAll('.trn-race-runner[data-runner-id]').forEach((node) => {
    existingNodes.set(node.getAttribute('data-runner-id'), node);
  });

  const activeIds = new Set();

  standings.runners.forEach((runner) => {
    const id = String(runner.id);
    activeIds.add(id);

    let btn = existingNodes.get(id);
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mg-runner-token trn-race-runner';
      btn.setAttribute('data-runner-id', id);
      btn.innerHTML = `
        <span class="mg-runner-orbit" aria-hidden="true"></span>
        <span class="mg-runner-core trn-runner-core"></span>
        <span class="trn-runner-tag"></span>
      `;
      layer.appendChild(btn);
    }

    const core = btn.querySelector('.trn-runner-core');
    const tag = btn.querySelector('.trn-runner-tag');
    if (core) {
      core.textContent = runner.status === 'champion' ? '★' : faNum(runner.rank);
    }
    if (tag) {
      const scoreSuffix =
        runner.liveMatch && runner.liveMatch.hasLiveScore
          ? ` ${faNum(runner.liveMatch.myScore)}-${faNum(runner.liveMatch.oppScore)}`
          : '';
      tag.textContent = `${runner.displayTag}${scoreSuffix}`;
    }

    const isSelected = String(state.selectedRunnerId) === id;
    const isHovered = String(state.hoveredRunnerId) === id;

    btn.classList.toggle('is-leader', runner.status === 'leader');
    btn.classList.toggle('is-champion', runner.status === 'champion');
    btn.classList.toggle('is-competing', runner.status === 'competing');
    btn.classList.toggle('is-eliminated', runner.status === 'eliminated');
    btn.classList.toggle('is-waiting', runner.status === 'waiting');
    btn.classList.toggle('is-local-club', Boolean(runner.isLocal));
    btn.classList.toggle('is-selected', isSelected);
    btn.classList.toggle('is-hovered', isHovered);
    btn.setAttribute(
      'aria-label',
      `رتبه ${faNum(runner.rank)}: ${runner.playerName} (${runner.gamenetName}) — ${runner.statusLabel}`
    );
    btn.setAttribute('aria-pressed', String(isSelected));
  });

  // Remove stale nodes from previous tournament
  existingNodes.forEach((node, id) => {
    if (!activeIds.has(id)) node.remove();
  });
}

/**
 * Updates token pixel/percent positions along the oval (called on initial render & RAF frames).
 */
function positionRunnersOnOval(elapsedSec = 0) {
  const layer = document.getElementById('trnRunnersLayer');
  const standings = state.standings;
  if (!layer || !standings || standings.runners.length === 0) {
    updateHighlightArc(null);
    return;
  }

  let focusedProgress = null;
  let focusedTone = 'leader';
  const focusId = state.hoveredRunnerId || state.selectedRunnerId || standings.leader?.id || null;

  standings.runners.forEach((runner) => {
    const id = String(runner.id);
    const btn = layer.querySelector(`.trn-race-runner[data-runner-id="${CSS.escape(id)}"]`);
    if (!btn) return;

    const pt = sampleStadiumTrack(runner.trackProgress, TRACK_GEOMETRY, runner.laneOffset || 0);
    btn.style.left = `${pt.xPct.toFixed(3)}%`;
    btn.style.top = `${pt.yPct.toFixed(3)}%`;

    // Position the readable pill tag outward (above on upper oval, below on lower oval),
    // flipping inner-lane tokens inward when two runners race side-by-side so tags never collide.
    const isUpperHalf = pt.y <= TRACK_GEOMETRY.cy;
    const isInnerLane = (runner.laneOffset || 0) < -4;
    const placeAbove = isInnerLane ? !isUpperHalf : isUpperHalf;
    btn.classList.toggle('tag-above', placeAbove);
    btn.classList.toggle('tag-below', !placeAbove);

    // Higher ranked runners layer cleanly on top if tags sit close
    const baseZ = 30 - Math.min(20, runner.rank);
    btn.style.zIndex =
      id === String(state.hoveredRunnerId)
        ? '60'
        : id === String(state.selectedRunnerId)
          ? '55'
          : String(baseZ);

    if (focusId && id === String(focusId)) {
      focusedProgress = runner.trackProgress;
      focusedTone = runner.status;
    }
  });

  updateHighlightArc(focusedProgress, focusedTone);
}

/**
 * Renders the frosted-glass Side Inspector for the clicked team / gaming center.
 */
function renderInspector() {
  const layout = document.getElementById('trnArenaLayout');
  const inspector = document.getElementById('trnTrackInspector');
  const body = document.getElementById('trnInspectorBody');
  if (!layout || !inspector || !body) return;

  const tournament = getSelectedTournament();
  const runner = findRunnerById(state.selectedRunnerId);

  if (!tournament || !runner) {
    inspector.hidden = true;
    layout.classList.remove('has-inspector');
    return;
  }

  inspector.hidden = false;
  layout.classList.add('has-inspector');

  const statusEl = document.getElementById('trnInspectorStatus');
  const titleEl = document.getElementById('trnInspectorTitle');
  const metaEl = document.getElementById('trnInspectorMeta');

  if (statusEl) {
    statusEl.textContent = runner.statusLabel;
    statusEl.dataset.state = runner.status;
  }
  if (titleEl) {
    titleEl.textContent =
      state.standings?.effectiveViewMode === 'gamenets' ? runner.gamenetName : runner.playerName;
  }
  if (metaEl) {
    metaEl.textContent =
      state.standings?.effectiveViewMode === 'gamenets'
        ? `${runner.city} · ${runner.secondaryLabel}`
        : `${runner.gamenetName} (${runner.city}) · رتبه #${faNum(runner.rank)} از ${faNum(state.standings?.runners.length || 1)}`;
  }

  const progressPct = Math.round(Math.min(100, Math.max(5, runner.trackProgress * 100)));
  const lm = runner.liveMatch;

  let liveMatchHtml = '';
  if (lm && tournament.status === 'live') {
    liveMatchHtml = `
      <div class="trn-insp-live-box">
        <div class="trn-insp-live-head">
          <span class="trn-insp-live-dot" aria-hidden="true"></span>
          <span>دیدار زنده (${escapeHtml(lm.roundName)})</span>
        </div>
        <div class="trn-insp-scoreboard">
          <div class="trn-insp-side${lm.side === 'A' ? ' is-focus' : ''}">
            <span class="trn-insp-side-name">${escapeHtml(lm.playerAName)}</span>
            <div class="trn-insp-stepper">
              <button type="button" class="trn-step-btn" data-trn-live-delta="A:-1" data-match-id="${escapeHtml(lm.matchId)}" aria-label="کاهش امتیاز طرف اول">−</button>
              <strong class="trn-insp-score-num">${escapeHtml(faNum(lm.scoreA))}</strong>
              <button type="button" class="trn-step-btn" data-trn-live-delta="A:+1" data-match-id="${escapeHtml(lm.matchId)}" aria-label="افزایش امتیاز طرف اول">+</button>
            </div>
          </div>
          <span class="trn-insp-vs" aria-hidden="true">VS</span>
          <div class="trn-insp-side${lm.side === 'B' ? ' is-focus' : ''}">
            <span class="trn-insp-side-name">${escapeHtml(lm.playerBName)}</span>
            <div class="trn-insp-stepper">
              <button type="button" class="trn-step-btn" data-trn-live-delta="B:-1" data-match-id="${escapeHtml(lm.matchId)}" aria-label="کاهش امتیاز طرف دوم">−</button>
              <strong class="trn-insp-score-num">${escapeHtml(faNum(lm.scoreB))}</strong>
              <button type="button" class="trn-step-btn" data-trn-live-delta="B:+1" data-match-id="${escapeHtml(lm.matchId)}" aria-label="افزایش امتیاز طرف دوم">+</button>
            </div>
          </div>
        </div>
        <button type="button" class="btn mg-btn mg-btn-primary mg-btn-sm trn-insp-action-btn" data-trn-insp-record="${escapeHtml(lm.matchId)}">
          ثبت نتیجه نهایی دیدار
        </button>
      </div>
    `;
  } else if (runner.lastMatchSummary) {
    liveMatchHtml = `
      <div class="trn-insp-last-match">
        <span>آخرین دیدار:</span>
        <strong>${escapeHtml(runner.lastMatchSummary)}</strong>
      </div>
    `;
  }

  body.innerHTML = `
    <div class="mg-inspector-progress-wrap">
      <div class="mg-inspector-progress-meta">
        <span>پیشروی در پیست مسابقه</span>
        <span>${escapeHtml(faNum(progressPct))}٪</span>
      </div>
      <div class="mg-inspector-progress-track">
        <div class="mg-inspector-progress-fill trn-insp-fill-${escapeHtml(runner.status)}" style="width: ${progressPct}%;"></div>
      </div>
    </div>

    <div class="mg-inspector-cost-grid">
      <div class="mg-inspector-cost-row">
        <span>جایگاه فعلی</span>
        <strong>#${escapeHtml(faNum(runner.rank))} (${escapeHtml(runner.currentRoundName)})</strong>
      </div>
      <div class="mg-inspector-cost-row">
        <span>برد / باخت</span>
        <strong>${escapeHtml(faNum(runner.wins))} برد · ${escapeHtml(faNum(runner.losses))} باخت</strong>
      </div>
      <div class="mg-inspector-cost-row">
        <span>امتیاز زده / خورده</span>
        <strong>${escapeHtml(faNum(runner.totalScoreFor))} / ${escapeHtml(faNum(runner.totalScoreAgainst))}</strong>
      </div>
      <div class="mg-inspector-cost-row is-total">
        <span>تفاضل امتیاز</span>
        <strong>${escapeHtml(formatDiff(runner.scoreDiff))}</strong>
      </div>
    </div>

    ${liveMatchHtml}

    <div class="mg-inspector-footer">
      <button type="button" class="btn mg-btn mg-btn-sm mg-inspector-secondary-btn" data-trn-insp-open-bracket="1">
        مشاهده کامل جدول مسابقه
      </button>
    </div>
  `;
}

/**
 * Starts or stops the subtle live-race animation loop cleanly.
 */
function syncAnimationLoop() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  positionRunnersOnOval(0);
}

/**
 * Full re-render of the Live Competition Track from current state.
 */
function renderTrack() {
  const section = document.getElementById('trnLiveTrackSection');
  if (!section) return;

  const tournament = getSelectedTournament();
  if (tournament) {
    state.selectedTournamentId = tournament.id;
  }

  const standings = computeTournamentTrackStandings(tournament, state.viewMode);
  state.standings = standings;

  // Clear selected runner if it doesn't exist in the current tournament/view
  if (state.selectedRunnerId && !findRunnerById(state.selectedRunnerId)) {
    state.selectedRunnerId = null;
  }

  buildStaticTrackSvg(standings.isHeadToHead);
  renderHeaderControls(tournament, standings);
  syncRunnerTokens(standings);
  renderCenterReadout(tournament, standings);
  renderPodiumStrip(standings);
  renderInspector();
  syncAnimationLoop();
}

/**
 * Binds delegated DOM events once per mounted `#trnLiveTrackSection`.
 */
function bindTrackEventsOnce() {
  const section = document.getElementById('trnLiveTrackSection');
  if (!section || section.dataset.trnTrackBound === '1') return;
  section.dataset.trnTrackBound = '1';
  state.mountedRoot = section;
  state.svgKey = null;

  section.addEventListener('change', (e) => {
    const sel = e.target.closest('#trnTrackTournamentSelect');
    if (sel) {
      state.selectedTournamentId = sel.value || null;
      state.selectedRunnerId = null;
      state.hoveredRunnerId = null;
      renderTrack();
      if (state.selectedTournamentId && typeof state.callbacks.onSelectTournament === 'function') {
        state.callbacks.onSelectTournament(state.selectedTournamentId);
      }
    }
  });

  section.addEventListener('click', async (e) => {
    // 1. View Mode switch (Teams vs Gaming Centers)
    const viewBtn = e.target.closest('.mg-mode-btn[data-trn-track-view]');
    if (viewBtn) {
      const nextMode = viewBtn.getAttribute('data-trn-track-view') || 'competitors';
      if (nextMode !== state.viewMode) {
        state.viewMode = nextMode;
        state.selectedRunnerId = null;
        state.hoveredRunnerId = null;
        renderTrack();
      }
      return;
    }

    // 2. Open Bracket button in header or inspector
    if (e.target.closest('#trnTrackOpenBracketBtn') || e.target.closest('[data-trn-insp-open-bracket]')) {
      const t = getSelectedTournament();
      if (t && typeof state.callbacks.onOpenBracket === 'function') {
        state.callbacks.onOpenBracket(t.id);
      }
      return;
    }

    // 3. Close inspector
    if (e.target.closest('#trnInspectorCloseBtn')) {
      state.selectedRunnerId = null;
      renderTrack();
      return;
    }

    // 4. Live score stepper (- / +) inside inspector
    const stepBtn = e.target.closest('[data-trn-live-delta]');
    if (stepBtn && !state.isUpdatingScore) {
      const t = getSelectedTournament();
      const runner = findRunnerById(state.selectedRunnerId);
      const lm = runner?.liveMatch;
      if (!t || !lm || typeof state.callbacks.onUpdateLiveScore !== 'function') return;

      const [side, deltaStr] = String(stepBtn.getAttribute('data-trn-live-delta') || '').split(':');
      const delta = Number(deltaStr) || 0;
      const nextScoreA = Math.max(0, Math.min(999, (Number(lm.scoreA) || 0) + (side === 'A' ? delta : 0)));
      const nextScoreB = Math.max(0, Math.min(999, (Number(lm.scoreB) || 0) + (side === 'B' ? delta : 0)));

      state.isUpdatingScore = true;
      try {
        await state.callbacks.onUpdateLiveScore({
          tournamentId: t.id,
          matchId: lm.matchId,
          scoreA: nextScoreA,
          scoreB: nextScoreB,
        });
      } finally {
        state.isUpdatingScore = false;
      }
      return;
    }

    // 5. Record Final Match Result CTA inside inspector
    const recordBtn = e.target.closest('[data-trn-insp-record]');
    if (recordBtn) {
      const t = getSelectedTournament();
      const matchId = recordBtn.getAttribute('data-trn-insp-record');
      if (t && matchId && typeof state.callbacks.onRecordMatch === 'function') {
        state.callbacks.onRecordMatch(t.id, matchId);
      }
      return;
    }

    // 6. Click runner token on oval OR podium chip below oval
    const runnerEl =
      e.target.closest('.trn-race-runner[data-runner-id]') ||
      e.target.closest('[data-trn-podium-runner]');
    if (runnerEl) {
      const rId =
        runnerEl.getAttribute('data-runner-id') ||
        runnerEl.getAttribute('data-trn-podium-runner');
      state.selectedRunnerId = String(state.selectedRunnerId) === String(rId) ? null : rId;
      renderTrack();
    }
  });

  section.addEventListener('pointerover', (e) => {
    const runnerEl = e.target.closest('.trn-race-runner[data-runner-id]');
    if (!runnerEl) return;
    const rId = runnerEl.getAttribute('data-runner-id');
    if (rId !== state.hoveredRunnerId) {
      state.hoveredRunnerId = rId;
      renderCenterReadout(getSelectedTournament(), state.standings);
      syncRunnerTokens(state.standings);
      positionRunnersOnOval((performance.now() - state.startEpochMs) / 1000);
    }
  });

  section.addEventListener('pointerout', (e) => {
    const runnerEl = e.target.closest('.trn-race-runner[data-runner-id]');
    if (!runnerEl) return;
    if (runnerEl.contains(e.relatedTarget)) return;
    if (state.hoveredRunnerId) {
      state.hoveredRunnerId = null;
      renderCenterReadout(getSelectedTournament(), state.standings);
      syncRunnerTokens(state.standings);
      positionRunnersOnOval((performance.now() - state.startEpochMs) / 1000);
    }
  });
}

/**
 * Public API called by JS/tournaments.js on initial load and after every mutation.
 */
export function updateTournamentLiveTrack({
  tournaments = [],
  preferredTournamentId = null,
  callbacks = {},
} = {}) {
  state.tournaments = Array.isArray(tournaments) ? tournaments : [];
  state.callbacks = callbacks || {};

  if (
    preferredTournamentId &&
    state.tournaments.some((t) => String(t.id) === String(preferredTournamentId))
  ) {
    // Only override if nothing was picked yet or preferred changed explicitly
    if (!state.selectedTournamentId) {
      state.selectedTournamentId = preferredTournamentId;
    }
  }
  if (
    state.selectedTournamentId &&
    !state.tournaments.some((t) => String(t.id) === String(state.selectedTournamentId))
  ) {
    state.selectedTournamentId = null;
  }

  bindTrackEventsOnce();
  renderTrack();
}

/**
 * Explicitly focuses a specific tournament on the Live Competition Track.
 */
export function focusTournamentOnTrack(tournamentId) {
  if (!tournamentId) return;
  state.selectedTournamentId = tournamentId;
  state.selectedRunnerId = null;
  state.hoveredRunnerId = null;
  renderTrack();
}

export function destroyTournamentLiveTrack() {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}
