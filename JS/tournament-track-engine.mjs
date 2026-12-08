/**
 * Pure Competition Live Race Track Engine ("پیست زنده رقابت‌ها")
 *
 * Computes live tournament standings, monotonic race-track progress along the
 * stadium oval, gaming-center aggregation, and subtle live racing motion for
 * started/active tournaments and head-to-head matches.
 *
 * Zero DOM dependencies — shared cleanly between JS/tournament-track.js and
 * unit tests in JS/tournament-track-engine.test.mjs.
 */

import {
  TRACK_GEOMETRY,
  clamp,
  normalizeProgress,
  sampleStadiumTrack,
  buildStadiumSvgPath,
  assignRunnerLanes,
} from './track-engine.mjs';

export const COMPETITION_TRACK_MILESTONES_BRACKET = [
  { progress: 0.0, label: 'شروع' },
  { progress: 0.25, label: 'دور اول' },
  { progress: 0.5, label: 'نیمه‌نهایی' },
  { progress: 0.75, label: 'فینال' },
];

export const COMPETITION_TRACK_MILESTONES_H2H = [
  { progress: 0.0, label: 'شروع' },
  { progress: 0.25, label: 'شروع رقابت' },
  { progress: 0.5, label: 'تساوی میانه' },
  { progress: 0.75, label: 'آستانه پیروزی' },
];

export {
  TRACK_GEOMETRY,
  clamp,
  normalizeProgress,
  sampleStadiumTrack,
  buildStadiumSvgPath,
  assignRunnerLanes,
};

const LOCAL_GAMENET_ID = 'game-district';

/**
 * Truncates a Persian/Latin label cleanly for compact on-track pill tags.
 */
export function shortenTrackLabel(text, maxChars = 15) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'تیم';
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(4, maxChars - 1)).trim()}…`;
}

/**
 * Orders tournaments so live/started competitions appear first in the selector.
 */
export function getTrackEligibleTournaments(tournaments = []) {
  const list = Array.isArray(tournaments) ? tournaments.filter(Boolean) : [];
  const statusWeight = (status) => {
    if (status === 'live') return 0;
    if (status === 'registration') return 1;
    if (status === 'completed') return 2;
    return 3;
  };
  return [...list].sort((a, b) => {
    const sw = statusWeight(a.status) - statusWeight(b.status);
    if (sw !== 0) return sw;
    const scopeA = a.scope === 'inter_center' ? 0 : 1;
    const scopeB = b.scope === 'inter_center' ? 0 : 1;
    if (scopeA !== scopeB) return scopeA - scopeB;
    const pCountDiff = (b.participants?.length || 0) - (a.participants?.length || 0);
    if (pCountDiff !== 0) return pCountDiff;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

/**
 * Selects the best default tournament to display on the Live Competition Track.
 * Prefers started (`live`) inter-center tournaments, then any `live` tournament.
 */
export function selectDefaultLiveTournament(tournaments = [], preferredId = null) {
  const ordered = getTrackEligibleTournaments(tournaments);
  if (ordered.length === 0) return null;
  if (preferredId) {
    const found = ordered.find((t) => String(t.id) === String(preferredId));
    if (found) return found;
  }
  return ordered[0];
}

export const TRACK_BAND_WIDTH = 48;

/**
 * Builds SVG tick marks and stage labels tailored to a tournament's format.
 * Stage labels sit on the inner rim while runner name tags sit on the outer edge,
 * preventing any visual collision.
 */
export function buildCompetitionMilestoneTicks(isHeadToHead = false, geom = TRACK_GEOMETRY) {
  const milestones = isHeadToHead
    ? COMPETITION_TRACK_MILESTONES_H2H
    : COMPETITION_TRACK_MILESTONES_BRACKET;

  const halfBand = TRACK_BAND_WIDTH / 2;
  return milestones.map((m) => {
    const pt = sampleStadiumTrack(m.progress, geom, 0);
    const inner = sampleStadiumTrack(m.progress, geom, -(halfBand + 2));
    const outer = sampleStadiumTrack(m.progress, geom, halfBand + 2);
    const labelPt = sampleStadiumTrack(m.progress, geom, -(halfBand + 18));
    return {
      progress: m.progress,
      label: m.label,
      center: pt,
      inner,
      outer,
      labelPt,
    };
  });
}

function toFiniteScore(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

/**
 * Extracts per-participant competitive stats and live match context from a tournament.
 */
function buildParticipantStatsMap(tournament) {
  const map = new Map();
  const orderList = [];

  const ensureEntry = (p) => {
    if (!p || !p.id) return null;
    const key = String(p.id);
    if (!map.has(key)) {
      const entry = {
        id: key,
        orderIndex: orderList.length,
        playerName: String(p.playerName || 'شرکت‌کننده').trim(),
        onlineId: String(p.onlineId || '').trim(),
        gamenetId: String(p.gamenetId || tournament.hostGamenetId || LOCAL_GAMENET_ID),
        gamenetName: String(p.gamenetName || tournament.hostGamenetName || 'مترو گیم').trim(),
        city: String(p.city || tournament.hostCity || 'تهران').trim(),
        isLocal: String(p.gamenetId || tournament.hostGamenetId || LOCAL_GAMENET_ID) === LOCAL_GAMENET_ID,
        wins: 0,
        losses: 0,
        matchesPlayed: 0,
        scoreFor: 0,
        scoreAgainst: 0,
        liveScoreFor: 0,
        liveScoreAgainst: 0,
        highestRoundIndex: 0,
        currentRoundName: 'ثبت‌نام‌شده',
        eliminated: false,
        eliminatedRoundIndex: null,
        isChampion: false,
        isRunnerUp: false,
        liveMatch: null,
        lastMatchSummary: '',
      };
      map.set(key, entry);
      orderList.push(entry);
    }
    return map.get(key);
  };

  const participants = Array.isArray(tournament?.participants) ? tournament.participants : [];
  participants.forEach(ensureEntry);

  const rounds = Array.isArray(tournament?.bracket?.rounds) ? tournament.bracket.rounds : [];
  const totalRounds = rounds.length;

  rounds.forEach((round, rIdx) => {
    const roundName = String(round.name || `دور ${rIdx + 1}`)
      .replace(/\s*\(Head-to-Head\)\s*/gi, '')
      .trim();
    const matches = Array.isArray(round.matches) ? round.matches : [];
    matches.forEach((match) => {
      const entryA = match.playerA ? ensureEntry(match.playerA) : null;
      const entryB = match.playerB ? ensureEntry(match.playerB) : null;

      if (entryA && rIdx >= entryA.highestRoundIndex) {
        entryA.highestRoundIndex = rIdx;
        entryA.currentRoundName = roundName;
      }
      if (entryB && rIdx >= entryB.highestRoundIndex) {
        entryB.highestRoundIndex = rIdx;
        entryB.currentRoundName = roundName;
      }

      const sA = toFiniteScore(match.scoreA);
      const sB = toFiniteScore(match.scoreB);

      if (match.status === 'done' && match.winnerId && entryA && entryB) {
        const aWon = String(match.winnerId) === entryA.id;
        entryA.matchesPlayed += 1;
        entryB.matchesPlayed += 1;

        if (sA !== null && sB !== null) {
          entryA.scoreFor += sA;
          entryA.scoreAgainst += sB;
          entryB.scoreFor += sB;
          entryB.scoreAgainst += sA;
        }

        if (aWon) {
          entryA.wins += 1;
          entryB.losses += 1;
          entryB.eliminated = true;
          entryB.eliminatedRoundIndex = rIdx;
          entryA.lastMatchSummary = `برد مقابل ${entryB.playerName}${sA !== null && sB !== null ? ` (${sA}-${sB})` : ''}`;
          entryB.lastMatchSummary = `باخت مقابل ${entryA.playerName}${sA !== null && sB !== null ? ` (${sB}-${sA})` : ''}`;
        } else {
          entryB.wins += 1;
          entryA.losses += 1;
          entryA.eliminated = true;
          entryA.eliminatedRoundIndex = rIdx;
          entryB.lastMatchSummary = `برد مقابل ${entryA.playerName}${sA !== null && sB !== null ? ` (${sB}-${sA})` : ''}`;
          entryA.lastMatchSummary = `باخت مقابل ${entryB.playerName}${sA !== null && sB !== null ? ` (${sA}-${sB})` : ''}`;
        }
      } else if (match.status === 'ready' && entryA && entryB) {
        // Ongoing / live match! Interim live scores count toward live lead!
        if (sA !== null && sB !== null) {
          entryA.liveScoreFor += sA;
          entryA.liveScoreAgainst += sB;
          entryB.liveScoreFor += sB;
          entryB.liveScoreAgainst += sA;
        }
        entryA.liveMatch = {
          matchId: match.id,
          roundIndex: rIdx,
          roundName,
          side: 'A',
          myScore: sA ?? 0,
          oppScore: sB ?? 0,
          hasLiveScore: sA !== null && sB !== null,
          opponentId: entryB.id,
          opponentName: entryB.playerName,
          opponentGamenetName: entryB.gamenetName,
          scoreA: sA ?? 0,
          scoreB: sB ?? 0,
          playerAName: entryA.playerName,
          playerBName: entryB.playerName,
        };
        entryB.liveMatch = {
          matchId: match.id,
          roundIndex: rIdx,
          roundName,
          side: 'B',
          myScore: sB ?? 0,
          oppScore: sA ?? 0,
          hasLiveScore: sA !== null && sB !== null,
          opponentId: entryA.id,
          opponentName: entryA.playerName,
          opponentGamenetName: entryA.gamenetName,
          scoreA: sA ?? 0,
          scoreB: sB ?? 0,
          playerAName: entryA.playerName,
          playerBName: entryB.playerName,
        };
      }
    });
  });

  const champId = tournament?.bracket?.champion?.id ? String(tournament.bracket.champion.id) : null;
  const runnerUpId = tournament?.bracket?.runnerUp?.id ? String(tournament.bracket.runnerUp.id) : null;

  const list = orderList.map((entry) => {
    const totalScoreFor = entry.scoreFor + entry.liveScoreFor;
    const totalScoreAgainst = entry.scoreAgainst + entry.liveScoreAgainst;
    const scoreDiff = totalScoreFor - totalScoreAgainst;
    const liveLead = entry.liveMatch && entry.liveMatch.hasLiveScore
      ? entry.liveMatch.myScore - entry.liveMatch.oppScore
      : 0;
    const isChampion = champId !== null && entry.id === champId;
    const isRunnerUp = runnerUpId !== null && entry.id === runnerUpId;

    return {
      ...entry,
      totalScoreFor,
      totalScoreAgainst,
      scoreDiff,
      liveLead,
      isChampion,
      isRunnerUp,
      totalRounds,
    };
  });

  return list;
}

/**
 * Comparator that puts the currently leading team/player strictly first.
 */
function compareCompetitors(a, b) {
  if (a.isChampion !== b.isChampion) return a.isChampion ? -1 : 1;
  if (a.isRunnerUp !== b.isRunnerUp) return a.isRunnerUp ? -1 : 1;
  if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
  if (b.highestRoundIndex !== a.highestRoundIndex) return b.highestRoundIndex - a.highestRoundIndex;
  if (b.wins !== a.wins) return b.wins - a.wins;
  if (b.liveLead !== a.liveLead) return b.liveLead - a.liveLead;
  if (b.scoreDiff !== a.scoreDiff) return b.scoreDiff - a.scoreDiff;
  if (b.totalScoreFor !== a.totalScoreFor) return b.totalScoreFor - a.totalScoreFor;
  return a.orderIndex - b.orderIndex;
}

/**
 * Computes normalized performance score to map rank gaps naturally along the oval.
 */
function computeStrengthMetric(entry) {
  return (
    entry.highestRoundIndex * 24 +
    entry.wins * 14 +
    entry.liveLead * 5 +
    entry.scoreDiff * 1.8 +
    entry.totalScoreFor * 0.25
  );
}

/**
 * Assigns strictly monotonic oval track progress (`0.08` .. `0.96`) so whoever is
 * ahead in the tournament/match is unmistakably further forward on the oval.
 */
function assignMonotonicTrackProgress(sortedEntries, tournament) {
  const count = sortedEntries.length;
  if (count === 0) return [];

  const isRegistration = tournament.status === 'registration' || !tournament.bracket?.rounds?.length;
  const isCompleted = tournament.status === 'completed' || Boolean(tournament.bracket?.champion);
  const isHeadToHead = Boolean(tournament.isHeadToHead || count === 2);

  // Registration (not yet started): staged calmly near the start grid
  if (isRegistration) {
    const startSpan = Math.min(0.22, Math.max(0.06, (count - 1) * 0.04));
    return sortedEntries.map((entry, idx) => {
      const frac = count > 1 ? idx / (count - 1) : 0;
      const progress = clamp(0.18 - frac * startSpan, 0.04, 0.2);
      return {
        ...entry,
        rank: idx + 1,
        status: 'waiting',
        statusLabel: 'در صف شروع',
        trackProgress: Number(progress.toFixed(4)),
      };
    });
  }

  // Head-to-Head 2-team duel (live or completed)
  if (isHeadToHead && count === 2) {
    const [first, second] = sortedEntries;
    let p1 = 0.52;
    let p2 = 0.48;

    if (isCompleted && first.isChampion) {
      p1 = 0.96;
      const margin = Math.max(1, first.scoreDiff);
      p2 = clamp(0.76 - margin * 0.03, 0.56, 0.74);
    } else if (first.liveLead > 0 || first.scoreDiff > second.scoreDiff || first.wins > second.wins) {
      const gap = Math.max(1, first.liveLead || (first.scoreDiff - second.scoreDiff));
      p1 = clamp(0.64 + gap * 0.055, 0.66, 0.88);
      p2 = clamp(0.44 - gap * 0.025, 0.26, 0.42);
    } else {
      // Exact tie in an active head-to-head match: neck-and-neck mid-track
      p1 = 0.51;
      p2 = 0.49;
    }

    return [
      {
        ...first,
        rank: 1,
        status: first.isChampion ? 'champion' : first.liveLead > 0 || first.wins > second.wins ? 'leader' : 'competing',
        statusLabel: first.isChampion
          ? 'قهرمان دیدار'
          : first.liveLead > 0 || first.scoreDiff > second.scoreDiff
            ? 'پیشتاز رقابت'
            : 'رقابت شانه به شانه',
        trackProgress: Number(p1.toFixed(4)),
      },
      {
        ...second,
        rank: 2,
        status: isCompleted ? 'eliminated' : 'competing',
        statusLabel: isCompleted
          ? 'نایب‌قهرمان'
          : first.liveLead > 0 || first.scoreDiff > second.scoreDiff
            ? 'در تعقیب پیشتاز'
            : 'رقابت شانه به شانه',
        trackProgress: Number(p2.toFixed(4)),
      },
    ];
  }

  // Multi-team knockout bracket (4 / 8 / 16 competitors)
  const activePack = sortedEntries.filter((e) => !e.eliminated);
  const eliminatedPack = sortedEntries.filter((e) => e.eliminated);

  const progressById = new Map();

  // 1. Place active contenders in the front racing zone [0.46, 0.96]
  if (activePack.length === 1) {
    const sole = activePack[0];
    progressById.set(sole.id, sole.isChampion ? 0.96 : 0.88);
  } else if (activePack.length > 1) {
    const metrics = activePack.map(computeStrengthMetric);
    const maxM = Math.max(...metrics);
    const minM = Math.min(...metrics);
    const span = maxM - minM;

    const topBound = isCompleted ? 0.96 : 0.88;
    const lowBound = Math.max(0.44, topBound - Math.min(0.42, (activePack.length - 1) * 0.11));

    let prevP = topBound + 0.06;
    activePack.forEach((entry, idx) => {
      if (entry.isChampion) {
        progressById.set(entry.id, 0.96);
        prevP = 0.96;
        return;
      }
      const rankFrac = activePack.length > 1 ? 1 - idx / (activePack.length - 1) : 1;
      const metricFrac = span > 0 ? (metrics[idx] - minM) / span : rankFrac;
      // Blend 55% metric proportion + 45% strict rank spacing so leaders visibly pull away
      const blended = metricFrac * 0.55 + rankFrac * 0.45;
      let candidate = lowBound + blended * (topBound - lowBound);
      // Enforce strict separation so rank #1 is always noticeably ahead of #2, #2 ahead of #3, etc.
      const minGap = Math.min(0.055, (topBound - lowBound) / Math.max(2, activePack.length));
      if (candidate > prevP - minGap) {
        candidate = prevP - minGap;
      }
      candidate = clamp(candidate, 0.42, topBound);
      progressById.set(entry.id, candidate);
      prevP = candidate;
    });
  }

  // 2. Place eliminated competitors behind the active pack [0.12, 0.36]
  if (eliminatedPack.length > 0) {
    const highElim = isCompleted ? 0.72 : 0.35;
    const lowElim = 0.11;
    let prevP = highElim + 0.05;
    eliminatedPack.forEach((entry, idx) => {
      let candidate;
      if (entry.isRunnerUp && isCompleted) {
        candidate = 0.74;
      } else {
        const frac = eliminatedPack.length > 1 ? 1 - idx / (eliminatedPack.length - 1) : 0.5;
        const maxNonRunner = isCompleted ? 0.44 : highElim;
        candidate = lowElim + frac * (maxNonRunner - lowElim);
      }
      const minGap = 0.032;
      if (candidate > prevP - minGap) {
        candidate = prevP - minGap;
      }
      candidate = clamp(candidate, 0.09, isCompleted ? 0.74 : 0.36);
      progressById.set(entry.id, candidate);
      prevP = candidate;
    });
  }

  return sortedEntries.map((entry, idx) => {
    const rank = idx + 1;
    let status = 'competing';
    let statusLabel = 'در حال رقابت';

    if (entry.isChampion) {
      status = 'champion';
      statusLabel = 'قهرمان مسابقه';
    } else if (entry.eliminated) {
      status = 'eliminated';
      statusLabel = entry.isRunnerUp ? 'نایب‌قهرمان' : `حذف در ${entry.currentRoundName}`;
    } else if (rank === 1) {
      status = 'leader';
      statusLabel = 'پیشتاز مسابقه';
    } else {
      status = 'competing';
      statusLabel = `مدعی در ${entry.currentRoundName}`;
    }

    return {
      ...entry,
      rank,
      status,
      statusLabel,
      trackProgress: Number((progressById.get(entry.id) ?? 0.25).toFixed(4)),
    };
  });
}

/**
 * Aggregates individual/team competitors by Gaming Center so operators can watch
 * which gaming center is leading in an inter-center competition.
 */
function aggregateByGamenet(competitorRunners, tournament) {
  const byCenter = new Map();
  competitorRunners.forEach((r) => {
    const key = r.gamenetId || r.gamenetName;
    if (!byCenter.has(key)) {
      byCenter.set(key, {
        id: `gn-${key}`,
        orderIndex: byCenter.size,
        playerName: r.gamenetName,
        onlineId: r.city,
        gamenetId: r.gamenetId,
        gamenetName: r.gamenetName,
        city: r.city,
        isLocal: r.isLocal,
        wins: 0,
        losses: 0,
        matchesPlayed: 0,
        scoreFor: 0,
        scoreAgainst: 0,
        liveScoreFor: 0,
        liveScoreAgainst: 0,
        totalScoreFor: 0,
        totalScoreAgainst: 0,
        scoreDiff: 0,
        liveLead: 0,
        highestRoundIndex: 0,
        currentRoundName: r.currentRoundName,
        eliminated: true,
        eliminatedRoundIndex: r.eliminatedRoundIndex,
        isChampion: false,
        isRunnerUp: false,
        liveMatch: null,
        lastMatchSummary: '',
        totalRounds: r.totalRounds,
        memberEntries: [],
      });
    }
    const g = byCenter.get(key);
    g.memberEntries.push(r.playerName);
    g.wins += r.wins;
    g.losses += r.losses;
    g.matchesPlayed += r.matchesPlayed;
    g.scoreFor += r.scoreFor;
    g.scoreAgainst += r.scoreAgainst;
    g.liveScoreFor += r.liveScoreFor;
    g.liveScoreAgainst += r.liveScoreAgainst;
    g.totalScoreFor += r.totalScoreFor;
    g.totalScoreAgainst += r.totalScoreAgainst;
    g.scoreDiff = g.totalScoreFor - g.totalScoreAgainst;
    if (!r.eliminated) {
      g.eliminated = false;
      g.eliminatedRoundIndex = null;
    }
    if (r.highestRoundIndex >= g.highestRoundIndex) {
      g.highestRoundIndex = r.highestRoundIndex;
      g.currentRoundName = r.currentRoundName;
    }
    if (r.isChampion) g.isChampion = true;
    if (r.isRunnerUp) g.isRunnerUp = true;
    if (!g.liveMatch && r.liveMatch) {
      g.liveMatch = r.liveMatch;
      g.liveLead = r.liveLead;
    } else if (r.liveMatch && r.liveLead > g.liveLead) {
      g.liveMatch = r.liveMatch;
      g.liveLead = r.liveLead;
    }
    if (!g.lastMatchSummary && r.lastMatchSummary) {
      g.lastMatchSummary = r.lastMatchSummary;
    }
  });

  const sorted = Array.from(byCenter.values()).sort(compareCompetitors);
  return assignMonotonicTrackProgress(sorted, tournament).map((g) => ({
    ...g,
    displayTag: shortenTrackLabel(g.gamenetName, 14),
    secondaryLabel:
      g.memberEntries.length > 1
        ? `${g.memberEntries.length} نماینده (${g.memberEntries.slice(0, 2).join('، ')})`
        : g.memberEntries[0] || g.gamenetName,
  }));
}

/**
 * Main entry point: computes all live race-track runners, leader summary,
 * and lane assignments for a tournament in either 'competitors' or 'gamenets' view.
 */
export function computeTournamentTrackStandings(tournament, viewMode = 'competitors') {
  if (!tournament) {
    return {
      tournamentId: null,
      title: '',
      status: 'empty',
      isLive: false,
      isHeadToHead: false,
      effectiveViewMode: 'competitors',
      canToggleGamenets: false,
      runners: [],
      leader: null,
      activeCount: 0,
      liveMatchCount: 0,
    };
  }

  const rawEntries = buildParticipantStatsMap(tournament);
  const sortedEntries = [...rawEntries].sort(compareCompetitors);
  const competitorRunners = assignMonotonicTrackProgress(sortedEntries, tournament);

  // Count how many distinct gaming centers participate to decide whether gamenet view is meaningful
  const gamenetCounts = new Map();
  competitorRunners.forEach((r) => {
    const key = r.gamenetId || r.gamenetName;
    gamenetCounts.set(key, (gamenetCounts.get(key) || 0) + 1);
  });
  const distinctGamenets = gamenetCounts.size;
  const canToggleGamenets = tournament.scope === 'inter_center' && distinctGamenets >= 2;
  const effectiveViewMode = viewMode === 'gamenets' && canToggleGamenets ? 'gamenets' : 'competitors';

  let finalRunners;
  if (effectiveViewMode === 'gamenets') {
    finalRunners = aggregateByGamenet(competitorRunners, tournament);
  } else {
    finalRunners = competitorRunners.map((r) => {
      const centerHasSingleEntry = (gamenetCounts.get(r.gamenetId || r.gamenetName) || 0) === 1;
      // Show team/player name cleanly; for inter-center single-entry clubs, include concise club context
      const primaryTag =
        tournament.scope === 'inter_center' && centerHasSingleEntry && !r.playerName.includes('تیم')
          ? shortenTrackLabel(r.gamenetName, 14)
          : shortenTrackLabel(r.playerName, 14);
      return {
        ...r,
        displayTag: primaryTag,
        secondaryLabel:
          tournament.scope === 'inter_center'
            ? `${r.playerName} · ${r.gamenetName}`
            : r.playerName,
      };
    });
  }

  // Assign non-overlapping radial lanes so nearby tokens never cover each other
  const rawLanes = assignRunnerLanes(
    finalRunners.map((r) => ({
      ...r,
      displayProgress: r.trackProgress,
    })),
    0.095
  );
  const runnersWithLanes =
    rawLanes.length === 2 && Math.abs(rawLanes[0].trackProgress - rawLanes[1].trackProgress) < 0.08
      ? [
          { ...rawLanes[0], laneOffset: 14 },
          { ...rawLanes[1], laneOffset: -14 },
        ]
      : rawLanes;

  const rounds = Array.isArray(tournament.bracket?.rounds) ? tournament.bracket.rounds : [];
  let liveMatchCount = 0;
  rounds.forEach((round) => {
    (round.matches || []).forEach((m) => {
      if (m.status === 'ready' && m.playerA && m.playerB) liveMatchCount += 1;
    });
  });

  const activeCount = runnersWithLanes.filter((r) => !r.eliminated).length;
  const leader = runnersWithLanes[0] || null;

  return {
    tournamentId: tournament.id,
    title: tournament.title || '',
    gameName: tournament.gameName || '',
    status: tournament.status || 'registration',
    isLive: tournament.status === 'live',
    isHeadToHead: Boolean(tournament.isHeadToHead || runnersWithLanes.length === 2),
    effectiveViewMode,
    canToggleGamenets,
    runners: runnersWithLanes,
    leader,
    activeCount,
    liveMatchCount,
  };
}

/**
 * Computes subtle live race motion around a runner's true competitive progress.
 * Strictly preserves competitive ordering so a trailing team never visually passes a leader.
 */
export function computeCompetitionRunnerVisual(runner, elapsedSec = 0, options = {}) {
  const base = normalizeProgress(runner?.trackProgress ?? 0);
  const isLive = Boolean(options.isLive);
  const reducedMotion = Boolean(options.reducedMotion);

  if (!isLive || reducedMotion || !runner) {
    return { progress: base, pulse: 0 };
  }

  if (runner.status === 'eliminated' || runner.status === 'champion' || runner.status === 'waiting') {
    return { progress: base, pulse: 0 };
  }

  // Subtle rhythmic racing surge bounded to +/-0.006 so ranks can never cross visually
  const phase = (runner.rank || 1) * 1.15;
  const speed = runner.status === 'leader' ? 2.1 : 1.65;
  const wave = Math.sin(elapsedSec * speed + phase);
  const amplitude = runner.status === 'leader' ? 0.0055 : 0.004;
  const progress = clamp(base + wave * amplitude, 0.05, 0.94);

  return {
    progress: Number(progress.toFixed(5)),
    pulse: (wave + 1) * 0.5,
  };
}
