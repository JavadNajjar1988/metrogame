/**
 * Pure Analytics Engine for the Modern Overview Dashboard (پیشخوان)
 * Zero DOM dependencies — 100% unit-testable with node:test.
 * Computes revenue time-series, SVG spline/sparkline geometry, payment channel mix,
 * console performance rankings, 12-station live floor matrix, and recent ledger rows
 * strictly from real backend datasets.
 */

import {
  toPersianDigits,
  formatToman,
  getConsoleDisplayName,
} from './dashboard-metrics.mjs';

/**
 * Sum a payment record's Buffet field (supports 0, "0", numeric strings, or [["type","25000"], ...]).
 * @param {unknown} buffetField
 * @returns {number}
 */
export function parseBuffetTotal(buffetField) {
  if (!buffetField || buffetField === '0' || buffetField === 0) return 0;
  if (typeof buffetField === 'number') return Number.isFinite(buffetField) && buffetField > 0 ? Math.round(buffetField) : 0;
  if (typeof buffetField === 'string') return safeAmount(buffetField);
  if (Array.isArray(buffetField)) {
    return buffetField.reduce((sum, entry) => {
      if (Array.isArray(entry)) {
        return sum + safeAmount(entry[1]);
      }
      if (entry && typeof entry === 'object') {
        const qty = Math.max(1, safeAmount(entry.quantity) || 1);
        const unit = safeAmount(entry.unitPrice ?? entry.price ?? entry.amount);
        return sum + qty * unit;
      }
      return sum + safeAmount(entry);
    }, 0);
  }
  return 0;
}

/**
 * Compact console code/label for dense station tiles (e.g. "PS4", "PS5", "Xbox").
 * @param {unknown} rawType
 * @returns {string}
 */
export function getShortConsoleName(rawType) {
  const s = String(rawType || '').trim().toLowerCase();
  if (!s) return 'کنسول';
  if (s.includes('ps5') || s === 'ps50') return 'PS5';
  if (s.includes('ps4')) return 'PS4';
  if (s.includes('xbox')) return 'Xbox';
  if (s.includes('pc') || s.includes('computer')) return 'PC';
  if (s.includes('billiard') || s.includes('8ball')) return 'بیلیارد';
  if (s.includes('foosball')) return 'فوتبال‌دستی';
  if (s.includes('vip')) return 'VIP';
  return String(rawType).trim().toUpperCase().slice(0, 10);
}

const CHANNEL_META = {
  credit: { key: 'credit', label: 'کارتخوان', colorVar: 'var(--mg-accent-1, #8B5CF6)', fallbackColor: '#8B5CF6' },
  cash: { key: 'cash', label: 'نقدی', colorVar: '#10B981', fallbackColor: '#10B981' },
  customer: { key: 'customer', label: 'حساب کاربری', colorVar: '#F59E0B', fallbackColor: '#F59E0B' },
};

/**
 * Safely parse a numeric field into a non-negative integer.
 * @param {unknown} value
 * @returns {number}
 */
export function safeAmount(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  }
  return 0;
}

/**
 * Parse a payment date string into a valid Date object (or null for malformed entries like "85").
 * @param {unknown} raw
 * @returns {Date|null}
 */
export function parsePayDate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // Reject bare short integers like "85" that V8 Date.parse may interpret loosely
  if (!trimmed || /^\d{1,5}$/.test(trimmed)) return null;
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  const year = date.getUTCFullYear();
  if (year < 2000 || year > 2100) return null;
  return date;
}

/**
 * Format a Date into a concise Jalali (Persian calendar) short date string, e.g. "۲۷ آبان".
 * Falls back gracefully if Intl Persian calendar is unavailable.
 * @param {Date|null} date
 * @param {boolean} [includeYear=false]
 * @returns {string}
 */
export function formatPersianShortDate(date, includeYear = false) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return 'بدون تاریخ';
  }
  try {
    const options = includeYear
      ? { year: 'numeric', month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric' };
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', options).format(date);
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return toPersianDigits(includeYear ? `${y}/${m}/${d}` : `${m}/${d}`);
  }
}

/**
 * Format a compact Persian currency tick label for chart Y-axis (e.g. "۱.۲ م" or "۴۵۰ هزار").
 * @param {number} amount
 * @returns {string}
 */
export function formatCompactToman(amount) {
  const num = Number(amount) || 0;
  if (num <= 0) return '۰';
  if (num >= 1_000_000) {
    const millions = num / 1_000_000;
    const formatted = millions % 1 === 0 ? String(millions) : millions.toFixed(1).replace(/\.0$/, '');
    return `${toPersianDigits(formatted)} م`;
  }
  if (num >= 1_000) {
    const thousands = Math.round(num / 1_000);
    return `${toPersianDigits(thousands)} هزار`;
  }
  return toPersianDigits(Math.round(num));
}

/**
 * Normalize all payment arrays (cash, credit, customer) into a unified array of records.
 * @param {{ cashPay?: Array, creditPay?: Array, customerPay?: Array }} params
 * @returns {Array<{
 *   id: string,
 *   channel: 'cash'|'credit'|'customer',
 *   channelLabel: string,
 *   consoleType: string,
 *   consoleName: string,
 *   gameAmount: number,
 *   buffetAmount: number,
 *   totalAmount: number,
 *   rawDate: string,
 *   date: Date|null,
 *   dayKey: string|null,
 *   timestamp: number,
 *   seqIndex: number
 * }>}
 */
export function normalizePaymentRecords({ cashPay = [], creditPay = [], customerPay = [] } = {}) {
  const records = [];
  let seqIndex = 0;

  const ingest = (list, channel) => {
    if (!Array.isArray(list)) return;
    const meta = CHANNEL_META[channel];
    list.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const gameAmount = item.reverses ? item.gameTotal : safeAmount(item.gameTotal);
      const buffetAmount = item.reverses ? item.Buffet.reduce((n,r)=>n+r[1],0) : parseBuffetTotal(item.Buffet);
      const totalAmount = gameAmount + buffetAmount;
      const date = parsePayDate(item.paydate);
      const dayKey = date
        ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
        : null;
      const consoleType = String(item.consoleType || 'unknown').trim() || 'unknown';
      records.push({
        id: `${channel}-${idx}-${seqIndex}`,
        channel,
        channelLabel: meta.label,
        consoleType,
        consoleName: getConsoleDisplayName(consoleType),
        gameAmount,
        buffetAmount,
        totalAmount,
        rawDate: typeof item.paydate === 'string' ? item.paydate : '',
        date,
        dayKey,
        timestamp: date ? date.getTime() : 0,
        seqIndex: seqIndex++,
      });
    });
  };

  ingest(creditPay, 'credit');
  ingest(cashPay, 'cash');
  ingest(customerPay, 'customer');

  return records;
}

/**
 * Group normalized payment records into chronological daily buckets for the main trend chart.
 * Supports seriesMode: 'all' | 'game' | 'buffet' and cumulative toggle.
 * @param {{
 *   cashPay?: Array,
 *   creditPay?: Array,
 *   customerPay?: Array,
 *   seriesMode?: 'all'|'game'|'buffet',
 *   cumulative?: boolean
 * }} params
 */
export function buildRevenueTrendSeries({
  cashPay = [],
  creditPay = [],
  customerPay = [],
  seriesMode = 'all',
  cumulative = false,
} = {}) {
  const records = normalizePaymentRecords({ cashPay, creditPay, customerPay });
  const mode = seriesMode === 'game' || seriesMode === 'buffet' ? seriesMode : 'all';

  const bucketMap = new Map();
  let undatedTotal = 0;
  let undatedGame = 0;
  let undatedBuffet = 0;
  let undatedCount = 0;

  records.forEach((rec) => {
    if (!rec.dayKey || !rec.date) {
      undatedTotal += rec.totalAmount;
      undatedGame += rec.gameAmount;
      undatedBuffet += rec.buffetAmount;
      undatedCount += 1;
      return;
    }
    const existing = bucketMap.get(rec.dayKey);
    if (existing) {
      existing.total += rec.totalAmount;
      existing.game += rec.gameAmount;
      existing.buffet += rec.buffetAmount;
      existing.count += 1;
      if (rec.timestamp > existing.latestTs) existing.latestTs = rec.timestamp;
    } else {
      bucketMap.set(rec.dayKey, {
        dayKey: rec.dayKey,
        date: rec.date,
        latestTs: rec.timestamp,
        total: rec.totalAmount,
        game: rec.gameAmount,
        buffet: rec.buffetAmount,
        count: 1,
      });
    }
  });

  const sortedDays = Array.from(bucketMap.values()).sort((a, b) => a.dayKey.localeCompare(b.dayKey));
  const yearsSet = new Set(sortedDays.map((d) => d.date.getFullYear()));
  const multiYear = yearsSet.size > 1;

  let runningTotal = 0;
  let runningGame = 0;
  let runningBuffet = 0;
  let runningCount = 0;

  const points = sortedDays.map((bucket) => {
    runningTotal += bucket.total;
    runningGame += bucket.game;
    runningBuffet += bucket.buffet;
    runningCount += bucket.count;

    const rawValue = mode === 'game' ? bucket.game : mode === 'buffet' ? bucket.buffet : bucket.total;
    const cumValue = mode === 'game' ? runningGame : mode === 'buffet' ? runningBuffet : runningTotal;
    const value = cumulative ? cumValue : rawValue;

    return {
      dayKey: bucket.dayKey,
      shortLabel: formatPersianShortDate(bucket.date, false),
      fullLabel: formatPersianShortDate(bucket.date, multiYear),
      value,
      dailyTotal: bucket.total,
      dailyGame: bucket.game,
      dailyBuffet: bucket.buffet,
      count: cumulative ? runningCount : bucket.count,
      dailyCount: bucket.count,
    };
  });

  const totalAll = records.reduce((s, r) => s + r.totalAmount, 0);
  const totalGame = records.reduce((s, r) => s + r.gameAmount, 0);
  const totalBuffet = records.reduce((s, r) => s + r.buffetAmount, 0);
  const activeSeriesTotal = mode === 'game' ? totalGame : mode === 'buffet' ? totalBuffet : totalAll;
  const totalInvoices = records.length;
  const avgTicket = totalInvoices > 0 ? Math.round(totalAll / totalInvoices) : 0;

  let peakPoint = null;
  points.forEach((pt) => {
    const compareVal = mode === 'game' ? pt.dailyGame : mode === 'buffet' ? pt.dailyBuffet : pt.dailyTotal;
    if (!peakPoint || compareVal > peakPoint.peakValue) {
      peakPoint = { ...pt, peakValue: compareVal };
    }
  });

  // Compute sparkline series arrays (daily raw values for all, game, buffet)
  const sparkAll = sortedDays.map((d) => d.total);
  const sparkGame = sortedDays.map((d) => d.game);
  const sparkBuffet = sortedDays.map((d) => d.buffet);

  return {
    mode,
    cumulative,
    points,
    totalAll,
    totalGame,
    totalBuffet,
    activeSeriesTotal,
    totalInvoices,
    avgTicket,
    peakPoint,
    undated: {
      count: undatedCount,
      total: undatedTotal,
      game: undatedGame,
      buffet: undatedBuffet,
    },
    sparklines: {
      all: sparkAll,
      game: sparkGame,
      buffet: sparkBuffet,
    },
  };
}

/**
 * Generate smooth cubic spline SVG line path, closed area path, Y-axis ticks, and plotted point coords.
 * Uses monotone-safe horizontal tangent interpolation (Fritsch-Carlson style) so curves never overshoot below 0.
 * @param {Array<{ value: number }>} points
 * @param {{ width?: number, height?: number, padLeft?: number, padRight?: number, padTop?: number, padBottom?: number }} [dims]
 */
export function buildSmoothAreaGeometry(points = [], dims = {}) {
  const width = dims.width ?? 720;
  const height = dims.height ?? 232;
  const padLeft = dims.padLeft ?? 18;
  const padRight = dims.padRight ?? 66;
  const padTop = dims.padTop ?? 20;
  const padBottom = dims.padBottom ?? 34;

  const innerWidth = Math.max(1, width - padLeft - padRight);
  const innerHeight = Math.max(1, height - padTop - padBottom);
  const baselineY = padTop + innerHeight;

  if (!Array.isArray(points) || points.length === 0) {
    return {
      linePath: '',
      areaPath: '',
      coords: [],
      yTicks: [],
      maxValue: 0,
      baselineY,
      padLeft,
      padRight,
      padTop,
      padBottom,
      width,
      height,
    };
  }

  const rawMax = Math.max(...points.map((p) => Number(p.value) || 0), 0);
  // Nice rounded upper ceiling for crisp gridlines
  let niceMax = 100_000;
  if (rawMax > 0) {
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const normalized = rawMax / magnitude;
    let step = 1;
    if (normalized <= 1.2) step = 1.2;
    else if (normalized <= 1.5) step = 1.5;
    else if (normalized <= 2) step = 2;
    else if (normalized <= 2.5) step = 2.5;
    else if (normalized <= 4) step = 4;
    else if (normalized <= 5) step = 5;
    else if (normalized <= 6) step = 6;
    else if (normalized <= 8) step = 8;
    else step = 10;
    niceMax = Math.ceil(step * magnitude);
    if (niceMax < rawMax) niceMax = rawMax;
  }

  const yTickCount = 4;
  const yTicks = [];
  for (let i = 0; i <= yTickCount; i += 1) {
    const ratio = i / yTickCount;
    const val = Math.round(niceMax * ratio);
    const y = Number((baselineY - ratio * innerHeight).toFixed(2));
    yTicks.push({
      value: val,
      label: formatCompactToman(val),
      y,
    });
  }

  const count = points.length;
  const coords = points.map((pt, idx) => {
    const xRatio = count === 1 ? 0.5 : idx / (count - 1);
    const x = Number((padLeft + xRatio * innerWidth).toFixed(2));
    const val = Math.max(0, Number(pt.value) || 0);
    const yRatio = niceMax > 0 ? val / niceMax : 0;
    const y = Number((baselineY - yRatio * innerHeight).toFixed(2));
    return { x, y, index: idx, point: pt };
  });

  if (coords.length === 1) {
    const only = coords[0];
    const linePath = `M ${padLeft} ${only.y} L ${padLeft + innerWidth} ${only.y}`;
    const areaPath = `${linePath} L ${padLeft + innerWidth} ${baselineY} L ${padLeft} ${baselineY} Z`;
    return {
      linePath,
      areaPath,
      coords,
      yTicks,
      maxValue: niceMax,
      baselineY,
      padLeft,
      padRight,
      padTop,
      padBottom,
      width,
      height,
    };
  }

  // Smooth monotone-clamped cubic Bezier path
  let linePath = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const dx = (p1.x - p0.x) * 0.42;
    const c1x = Number((p0.x + dx).toFixed(2));
    const c1y = p0.y;
    const c2x = Number((p1.x - dx).toFixed(2));
    const c2y = p1.y;
    linePath += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p1.x} ${p1.y}`;
  }

  const last = coords[coords.length - 1];
  const first = coords[0];
  const areaPath = `${linePath} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;

  return {
    linePath,
    areaPath,
    coords,
    yTicks,
    maxValue: niceMax,
    baselineY,
    padLeft,
    padRight,
    padTop,
    padBottom,
    width,
    height,
  };
}

/**
 * Generate a compact SVG sparkline line + area path for KPI cards.
 * @param {number[]} values
 * @param {number} [width=92]
 * @param {number} [height=30]
 * @returns {{ linePath: string, areaPath: string, lastPoint: { x: number, y: number }|null }}
 */
export function buildSparklinePath(values = [], width = 92, height = 30) {
  const clean = Array.isArray(values) ? values.map((v) => Math.max(0, Number(v) || 0)) : [];
  if (clean.length === 0) {
    return { linePath: '', areaPath: '', lastPoint: null };
  }
  const padX = 3;
  const padY = 4;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);
  const maxVal = Math.max(...clean, 1);
  const minVal = Math.min(...clean, 0);
  const span = Math.max(1, maxVal - minVal);

  const pts = clean.map((val, i) => {
    const xRatio = clean.length === 1 ? 1 : i / (clean.length - 1);
    const x = Number((padX + xRatio * innerW).toFixed(2));
    const yRatio = (val - minVal) / span;
    const y = Number((padY + innerH - yRatio * innerH).toFixed(2));
    return { x, y };
  });

  if (pts.length === 1) {
    const y = pts[0].y;
    const linePath = `M ${padX} ${y} L ${width - padX} ${y}`;
    const areaPath = `${linePath} L ${width - padX} ${height - 1} L ${padX} ${height - 1} Z`;
    return { linePath, areaPath, lastPoint: { x: width - padX, y } };
  }

  let linePath = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const dx = (p1.x - p0.x) * 0.4;
    linePath += ` C ${(p0.x + dx).toFixed(2)} ${p0.y}, ${(p1.x - dx).toFixed(2)} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  const lastPoint = pts[pts.length - 1];
  const areaPath = `${linePath} L ${lastPoint.x} ${height - 1} L ${pts[0].x} ${height - 1} Z`;

  return { linePath, areaPath, lastPoint };
}

/**
 * Compute payment channel breakdown (کارتخوان / نقدی / حساب کاربری) and Game vs Buffet split.
 * @param {{ cashPay?: Array, creditPay?: Array, customerPay?: Array }} params
 */
export function computePaymentMix({ cashPay = [], creditPay = [], customerPay = [] } = {}) {
  const records = normalizePaymentRecords({ cashPay, creditPay, customerPay });
  const totals = {
    credit: { ...CHANNEL_META.credit, amount: 0, count: 0 },
    cash: { ...CHANNEL_META.cash, amount: 0, count: 0 },
    customer: { ...CHANNEL_META.customer, amount: 0, count: 0 },
  };

  let gameTotal = 0;
  let buffetTotal = 0;

  records.forEach((rec) => {
    const bucket = totals[rec.channel];
    if (bucket) {
      bucket.amount += rec.totalAmount;
      bucket.count += 1;
    }
    gameTotal += rec.gameAmount;
    buffetTotal += rec.buffetAmount;
  });

  const grandTotal = gameTotal + buffetTotal;
  const channels = [totals.credit, totals.cash, totals.customer]
    .map((ch) => ({
      ...ch,
      percent: grandTotal > 0 ? Math.round((ch.amount / grandTotal) * 100) : 0,
      exactPercent: grandTotal > 0 ? Number(((ch.amount / grandTotal) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const gamePercent = grandTotal > 0 ? Math.round((gameTotal / grandTotal) * 100) : 0;
  const buffetPercent = grandTotal > 0 ? Math.max(0, 100 - gamePercent) : 0;
  const invoiceCount = records.length;
  const avgInvoice = invoiceCount > 0 ? Math.round(grandTotal / invoiceCount) : 0;

  return {
    grandTotal,
    invoiceCount,
    avgInvoice,
    channels,
    split: {
      gameTotal,
      buffetTotal,
      gamePercent,
      buffetPercent,
    },
  };
}

/**
 * Rank consoles by revenue, share %, transaction count, and currently active tables.
 * @param {{ cashPay?: Array, creditPay?: Array, customerPay?: Array, reservations?: Array, consoles?: Array }} params
 */
export function computeConsolePerformance({
  cashPay = [],
  creditPay = [],
  customerPay = [],
  reservations = [],
  consoles = [],
} = {}) {
  const records = normalizePaymentRecords({ cashPay, creditPay, customerPay });
  const map = new Map();

  const ensureEntry = (rawType) => {
    const normalized = String(rawType || 'unknown').trim().toLowerCase() || 'unknown';
    const displayName = getConsoleDisplayName(normalized);
    // Group aliases like ps5 and ps50 under canonical display name
    const key = displayName.toLowerCase();
    if (!map.has(key)) {
      map.set(key, {
        key,
        consoleType: normalized,
        name: displayName,
        totalRevenue: 0,
        gameRevenue: 0,
        buffetRevenue: 0,
        invoiceCount: 0,
        activeCount: 0,
      });
    }
    return map.get(key);
  };

  if (Array.isArray(consoles)) {
    consoles.forEach((c) => {
      if (c && c.name) ensureEntry(c.name);
    });
  }

  records.forEach((rec) => {
    const entry = ensureEntry(rec.consoleType);
    entry.totalRevenue += rec.totalAmount;
    entry.gameRevenue += rec.gameAmount;
    entry.buffetRevenue += rec.buffetAmount;
    entry.invoiceCount += 1;
  });

  if (Array.isArray(reservations)) {
    reservations.forEach((res) => {
      if (!res || !res.consoleType) return;
      const entry = ensureEntry(res.consoleType);
      entry.activeCount += 1;
    });
  }

  const items = Array.from(map.values())
    .filter((item) => item.totalRevenue > 0 || item.activeCount > 0 || item.invoiceCount > 0)
    .sort((a, b) => b.totalRevenue - a.totalRevenue || b.activeCount - a.activeCount);

  const totalRevenue = items.reduce((sum, item) => sum + item.totalRevenue, 0);
  const maxRevenue = items.length > 0 ? Math.max(...items.map((item) => item.totalRevenue), 1) : 1;

  return items.map((item, index) => ({
    ...item,
    rank: index + 1,
    sharePercent: totalRevenue > 0 ? Math.round((item.totalRevenue / totalRevenue) * 100) : 0,
    barWidthPercent: item.totalRevenue > 0 ? Math.max(6, Math.round((item.totalRevenue / maxRevenue) * 100)) : 0,
  }));
}

/**
 * Build the 12-station live floor capacity matrix.
 * @param {{
 *   reservations?: Array,
 *   clickTimes?: Array,
 *   finishTimes?: Array,
 *   buffetTemp?: Object|Array,
 *   totalStations?: number
 * }} params
 */
export function buildStationFloorMatrix({
  reservations = [],
  clickTimes = [],
  finishTimes = [],
  buffetTemp = {},
  totalStations = 12,
} = {}) {
  const runningSet = new Set();
  if (Array.isArray(clickTimes)) {
    clickTimes.forEach((c) => {
      if (c && c.tableNumber != null && c.clickTime) {
        runningSet.add(String(c.tableNumber).trim());
      }
    });
  }
  if (Array.isArray(finishTimes)) {
    finishTimes.forEach((f) => {
      if (f && f.tableNumber != null && f.finishTime) {
        runningSet.add(String(f.tableNumber).trim());
      }
    });
  }

  const buffetTotalsByTable = new Map();
  if (buffetTemp && typeof buffetTemp === 'object' && !Array.isArray(buffetTemp)) {
    Object.entries(buffetTemp).forEach(([tableKey, items]) => {
      if (!Array.isArray(items)) return;
      let sum = 0;
      let count = 0;
      items.forEach((it) => {
        const qty = Math.max(1, safeAmount(it?.quantity) || 1);
        const unit = safeAmount(it?.unitPrice);
        sum += qty * unit;
        count += qty;
      });
      if (sum > 0 || count > 0) {
        buffetTotalsByTable.set(String(tableKey).trim(), { total: sum, count });
      }
    });
  }

  const resByTable = new Map();
  let highestTable = totalStations;
  if (Array.isArray(reservations)) {
    reservations.forEach((r) => {
      if (!r || r.tableNumber == null) return;
      const numStr = String(r.tableNumber).trim();
      resByTable.set(numStr, r);
      const parsedNum = Number(numStr);
      if (Number.isInteger(parsedNum) && parsedNum > highestTable && parsedNum <= 24) {
        highestTable = parsedNum;
      }
    });
  }

  const stations = [];
  for (let i = 1; i <= highestTable; i += 1) {
    const numStr = String(i);
    const res = resByTable.get(numStr);
    const buffet = buffetTotalsByTable.get(numStr) || { total: 0, count: 0 };
    if (res) {
      const isRunning = runningSet.has(numStr);
      const isPrepaid = res.prePayment === 'pre-payment' || res.paymentType === 'pre-payment';
      stations.push({
        stationNumber: i,
        stationLabel: toPersianDigits(i),
        occupied: true,
        running: isRunning,
        statusKey: isRunning ? 'running' : 'waiting',
        statusLabel: isRunning ? 'در حال اجرا' : 'آماده استارت',
        consoleType: res.consoleType || '',
        consoleName: getConsoleDisplayName(res.consoleType || ''),
        shortConsoleName: getShortConsoleName(res.consoleType || ''),
        paymentModeLabel: isPrepaid ? 'پیش‌پرداخت' : 'پس‌کرایه',
        buffetTotal: buffet.total,
        buffetCount: buffet.count,
      });
    } else {
      stations.push({
        stationNumber: i,
        stationLabel: toPersianDigits(i),
        occupied: false,
        running: false,
        statusKey: 'free',
        statusLabel: 'آزاد',
        consoleType: '',
        consoleName: '',
        shortConsoleName: '',
        paymentModeLabel: '',
        buffetTotal: 0,
        buffetCount: 0,
      });
    }
  }

  const occupiedCount = stations.filter((s) => s.occupied).length;
  const runningCount = stations.filter((s) => s.running).length;
  const freeCount = stations.length - occupiedCount;

  return {
    stations,
    capacity: stations.length,
    occupiedCount,
    runningCount,
    waitingCount: Math.max(0, occupiedCount - runningCount),
    freeCount,
    occupancyPercent: stations.length > 0 ? Math.round((occupiedCount / stations.length) * 100) : 0,
  };
}

/**
 * Return the latest settled financial transactions sorted newest-first for the Overview ledger.
 * @param {{ cashPay?: Array, creditPay?: Array, customerPay?: Array, limit?: number }} params
 */
export function buildRecentActivityLedger({
  cashPay = [],
  creditPay = [],
  customerPay = [],
  limit = 6,
} = {}) {
  const records = normalizePaymentRecords({ cashPay, creditPay, customerPay });
  const maxRows = Math.max(1, Number(limit) || 6);

  const sorted = [...records].sort((a, b) => {
    if (a.timestamp !== b.timestamp) return b.timestamp - a.timestamp;
    return b.seqIndex - a.seqIndex;
  });

  return sorted.slice(0, maxRows).map((rec) => {
    let timeLabel = '';
    if (rec.date) {
      const hours = rec.date.getHours();
      const mins = rec.date.getMinutes();
      if (hours !== 0 || mins !== 0) {
        timeLabel = toPersianDigits(`${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`);
      }
    }
    const dateLabel = rec.date ? formatPersianShortDate(rec.date, true) : 'تاریخ ثبت‌نشده';
    return {
      id: rec.id,
      dateLabel,
      timeLabel,
      consoleName: rec.consoleName,
      channel: rec.channel,
      channelLabel: rec.channelLabel,
      gameAmount: rec.gameAmount,
      buffetAmount: rec.buffetAmount,
      totalAmount: rec.totalAmount,
      formattedGame: formatToman(rec.gameAmount),
      formattedBuffet: formatToman(rec.buffetAmount),
      formattedTotal: formatToman(rec.totalAmount),
    };
  });
}
