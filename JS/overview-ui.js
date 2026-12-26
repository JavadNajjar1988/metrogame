/**
 * Modern Executive Overview Analytics Renderer (پیشخوان)
 * Stripe / Linear / Vercel / Tremor inspired analytics workspace powered 100% by live backend data.
 */

import { toPersianDigits, formatToman } from './dashboard-metrics.mjs?v=20261109-3';
import {
  buildRevenueTrendSeries,
  buildSmoothAreaGeometry,
  buildSparklinePath,
  computePaymentMix,
  computeConsolePerformance,
  buildStationFloorMatrix,
  buildRecentActivityLedger,
} from './overview-analytics.mjs?v=20261207-4';

const overviewState = {
  seriesMode: 'all', // 'all' | 'game' | 'buffet'
  cumulative: false,
  hoveredIndex: -1,
  lastPayload: null,
  controlsBound: false,
  onNavigate: null,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setElText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

/**
 * Render an inline SVG sparkline inside a target container.
 */
function renderMiniSparkline(containerId, values, strokeColor, gradId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const { linePath, areaPath, lastPoint } = buildSparklinePath(values, 96, 32);
  if (!linePath) {
    container.innerHTML = `
      <svg class="ov-spark-svg" viewBox="0 0 96 32" aria-hidden="true">
        <line x1="3" y1="24" x2="93" y2="24" stroke="currentColor" stroke-opacity="0.18" stroke-width="1.5" stroke-dasharray="3 3" />
      </svg>`;
    return;
  }

  container.innerHTML = `
    <svg class="ov-spark-svg" viewBox="0 0 96 32" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#${gradId})" />
      <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      ${
        lastPoint
          ? `<circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="2.75" fill="${strokeColor}" />`
          : ''
      }
    </svg>`;
}

/**
 * Render the 12-tick inline occupancy meter in KPI 3.
 */
function renderCapacityMeter(containerId, stations) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const slots = Array.isArray(stations) ? stations.slice(0, 12) : [];
  el.innerHTML = slots
    .map((st) => {
      const cls = st.running ? 'is-running' : st.occupied ? 'is-waiting' : 'is-free';
      return `<span class="ov-cap-tick ${cls}" title="میز ${escapeHtml(st.stationLabel)} — ${escapeHtml(st.statusLabel)}"></span>`;
    })
    .join('');
}

/**
 * Render the primary interactive Revenue Trend smooth area chart.
 */
function renderRevenueTrendChart(payload) {
  const host = document.getElementById('ovTrendChartHost');
  if (!host) return;

  const trend = buildRevenueTrendSeries({
    cashPay: payload.cashPay,
    creditPay: payload.creditPay,
    customerPay: payload.customerPay,
    seriesMode: overviewState.seriesMode,
    cumulative: overviewState.cumulative,
  });

  // Update Hero Chart summary figures
  const modeTitles = {
    all: 'درآمد فاکتورهای تسویه‌شده',
    game: 'مجموع درآمد بازی (تسویه‌شده)',
    buffet: 'مجموع فروش بوفه (تسویه‌شده)',
  };
  setElText('ovTrendHeroLabel', modeTitles[trend.mode] || modeTitles.all);
  setElText('ovTrendHeroTotal', `${formatToman(trend.activeSeriesTotal)} تومان`);

  const metaParts = [`${toPersianDigits(trend.totalInvoices)} فاکتور تسویه‌شده`];
  if (trend.peakPoint && trend.peakPoint.peakValue > 0) {
    metaParts.push(`اوج فروش: ${trend.peakPoint.fullLabel} (${formatToman(trend.peakPoint.peakValue)} ت)`);
  }
  if (trend.avgTicket > 0) {
    metaParts.push(`میانگین فاکتور: ${formatToman(trend.avgTicket)} ت`);
  }
  setElText('ovTrendMetaLine', metaParts.join('  ·  '));

  // Sync active segmented button states
  document.querySelectorAll('[data-ov-series]').forEach((btn) => {
    const active = btn.getAttribute('data-ov-series') === trend.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-ov-cumulative]').forEach((btn) => {
    const isCum = btn.getAttribute('data-ov-cumulative') === 'true';
    const active = isCum === trend.cumulative;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });

  if (!trend.points.length) {
    host.innerHTML = `
      <div class="ov-empty-state">
        <p class="ov-empty-title">هنوز تراکنش تاریخ‌داری ثبت نشده است</p>
        <p class="ov-empty-sub">با تسویه اولین میز در بخش میزها، نمودار روند درآمد به صورت خودکار ترسیم می‌شود.</p>
      </div>`;
    return;
  }

  // Match SVG coordinate space 1:1 to real rendered container width so text & circles never squish
  const measuredWidth = Math.round(host.getBoundingClientRect().width || host.clientWidth || 720);
  const width = Math.max(300, measuredWidth);
  const isCompact = width < 460;
  const height = isCompact ? 214 : 244;
  const padLeft = isCompact ? 26 : 36;
  const padRight = isCompact ? 58 : 74;
  const geom = buildSmoothAreaGeometry(trend.points, {
    width,
    height,
    padLeft,
    padRight,
    padTop: 22,
    padBottom: 34,
  });

  const strokeColor =
    trend.mode === 'game'
      ? '#10B981'
      : trend.mode === 'buffet'
      ? '#F59E0B'
      : 'var(--mg-accent-1, #8B5CF6)';

  // Explicit direction="ltr" on SVG text prevents RTL text-anchor inversion
  const yGridSvg = geom.yTicks
    .map(
      (tick) => `
      <g class="ov-chart-y-row">
        <line x1="${geom.padLeft}" y1="${tick.y}" x2="${width - geom.padRight}" y2="${tick.y}" class="ov-chart-gridline" />
        <text x="${width - geom.padRight + 10}" y="${tick.y + 4}" class="ov-chart-axis-text" direction="ltr" unicode-bidi="plaintext" text-anchor="start">${escapeHtml(tick.label)}</text>
      </g>`
    )
    .join('');

  // Render X-axis labels centered on their points with safe edge clamping
  const maxLabels = isCompact ? 4 : 7;
  const step = geom.coords.length > maxLabels ? Math.ceil(geom.coords.length / (maxLabels - 1)) : 1;
  const xLabelsSvg = geom.coords
    .map((c, idx) => {
      const show = idx === 0 || idx === geom.coords.length - 1 || idx % step === 0;
      if (!show) return '';
      return `<text x="${c.x}" y="${height - 10}" class="ov-chart-axis-text ov-chart-x-label" direction="ltr" unicode-bidi="plaintext" text-anchor="middle">${escapeHtml(c.point.shortLabel)}</text>`;
    })
    .join('');

  // Interactive hit targets + focusable nodes
  const hitColumnsWidth =
    geom.coords.length > 1
      ? Math.max(28, (width - geom.padLeft - geom.padRight) / (geom.coords.length - 1))
      : width - geom.padLeft - geom.padRight;

  const nodesSvg = geom.coords
    .map((c, idx) => {
      const colX = Math.max(geom.padLeft, c.x - hitColumnsWidth / 2);
      const colW = Math.min(width - geom.padRight - colX, hitColumnsWidth);
      return `
        <g class="ov-chart-node-group" data-point-idx="${idx}">
          <rect
            x="${colX.toFixed(1)}"
            y="${geom.padTop}"
            width="${Math.max(20, colW).toFixed(1)}"
            height="${(geom.baselineY - geom.padTop).toFixed(1)}"
            class="ov-chart-hit-col"
            data-point-idx="${idx}"
            tabindex="0"
            role="button"
            aria-label="${escapeHtml(c.point.fullLabel)} — ${escapeHtml(formatToman(c.point.value))} تومان"
          />
          <circle cx="${c.x}" cy="${c.y}" r="4" class="ov-chart-dot" data-dot-idx="${idx}" fill="${strokeColor}" />
        </g>`;
    })
    .join('');

  const defaultIdx = geom.coords.length - 1;

  host.innerHTML = `
    <div class="ov-chart-canvas-wrap" id="ovTrendCanvasWrap" style="height: ${height}px;">
      <svg class="ov-trend-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="نمودار روند درآمد گیم‌نت">
        <defs>
          <linearGradient id="ovTrendAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.26" />
            <stop offset="75%" stop-color="${strokeColor}" stop-opacity="0.04" />
            <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0" />
          </linearGradient>
        </defs>
        ${yGridSvg}
        <path d="${geom.areaPath}" fill="url(#ovTrendAreaGrad)" class="ov-chart-area-path" />
        <path d="${geom.linePath}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="ov-chart-line-path" />
        <line id="ovChartCrosshair" x1="${geom.coords[defaultIdx].x}" y1="${geom.padTop}" x2="${geom.coords[defaultIdx].x}" y2="${geom.baselineY}" class="ov-chart-crosshair" style="opacity:0;" />
        <circle id="ovChartActiveHalo" cx="${geom.coords[defaultIdx].x}" cy="${geom.coords[defaultIdx].y}" r="9" fill="${strokeColor}" fill-opacity="0.18" style="opacity:0;" />
        ${xLabelsSvg}
        ${nodesSvg}
      </svg>
      <div class="ov-chart-tooltip" id="ovChartTooltip" aria-live="polite" hidden></div>
    </div>`;

  // Bind interactive hover / focus crosshair
  const wrap = document.getElementById('ovTrendCanvasWrap');
  const crosshair = document.getElementById('ovChartCrosshair');
  const halo = document.getElementById('ovChartActiveHalo');
  const tooltip = document.getElementById('ovChartTooltip');

  const activatePoint = (idx) => {
    const coord = geom.coords[idx];
    if (!coord || !crosshair || !halo || !tooltip || !wrap) return;
    overviewState.hoveredIndex = idx;

    crosshair.setAttribute('x1', String(coord.x));
    crosshair.setAttribute('x2', String(coord.x));
    crosshair.style.opacity = '1';

    halo.setAttribute('cx', String(coord.x));
    halo.setAttribute('cy', String(coord.y));
    halo.style.opacity = '1';

    host.querySelectorAll('.ov-chart-dot').forEach((dot) => {
      dot.classList.toggle('is-focused', Number(dot.getAttribute('data-dot-idx')) === idx);
    });

    const pt = coord.point;
    const modeLabel = trend.cumulative ? 'مجموع تجمعی' : 'درآمد این روز';
    tooltip.innerHTML = `
      <div class="ov-tt-head">
        <span class="ov-tt-date">${escapeHtml(pt.fullLabel)}</span>
        <span class="ov-tt-count">${toPersianDigits(pt.count)} فاکتور</span>
      </div>
      <div class="ov-tt-main">
        <span>${modeLabel}</span>
        <strong>${formatToman(pt.value)} تومان</strong>
      </div>
      <div class="ov-tt-split">
        <span>بازی: ${formatToman(pt.dailyGame)} ت</span>
        <span>بوفه: ${formatToman(pt.dailyBuffet)} ت</span>
      </div>`;
    tooltip.hidden = false;

    const pctX = (coord.x / width) * 100;
    const pctY = (coord.y / height) * 100;
    const clampedLeft = Math.min(82, Math.max(18, pctX));
    tooltip.style.left = `${clampedLeft}%`;
    tooltip.style.top = pctY < 38 ? `${Math.min(72, pctY + 14)}%` : `${Math.max(8, pctY - 12)}%`;
    tooltip.classList.toggle('is-below', pctY < 38);
  };

  const clearPoint = () => {
    overviewState.hoveredIndex = -1;
    if (crosshair) crosshair.style.opacity = '0';
    if (halo) halo.style.opacity = '0';
    if (tooltip) tooltip.hidden = true;
    host.querySelectorAll('.ov-chart-dot.is-focused').forEach((dot) => dot.classList.remove('is-focused'));
  };

  host.querySelectorAll('.ov-chart-hit-col').forEach((col) => {
    const idx = Number(col.getAttribute('data-point-idx'));
    col.addEventListener('mouseenter', () => activatePoint(idx));
    col.addEventListener('focus', () => activatePoint(idx));
    col.addEventListener('click', () => activatePoint(idx));
  });

  if (wrap) {
    wrap.addEventListener('mouseleave', clearPoint);
  }
}

/**
 * Render Payment Channels Stacked Bar + Game/Buffet Composition Card.
 */
function renderPaymentMixCard(payload) {
  const host = document.getElementById('ovPaymentMixHost');
  if (!host) return;

  const mix = computePaymentMix({
    cashPay: payload.cashPay,
    creditPay: payload.creditPay,
    customerPay: payload.customerPay,
  });

  setElText('ovMixInvoiceSummary', `${toPersianDigits(mix.invoiceCount)} فاکتور · میانگین ${formatToman(mix.avgInvoice)} تومان`);

  if (mix.grandTotal <= 0) {
    host.innerHTML = `
      <div class="ov-empty-state">
        <p class="ov-empty-title">داده پرداختی ثبت نشده است</p>
        <p class="ov-empty-sub">ترکیب روش‌های پرداخت پس از اولین تسویه نمایش داده می‌شود.</p>
      </div>`;
    return;
  }

  const barSegmentsHtml = mix.channels
    .filter((ch) => ch.amount > 0)
    .map(
      (ch) => `
      <div
        class="ov-stack-seg"
        data-ov-channel="${escapeHtml(ch.key)}"
        style="width: ${Math.max(3, ch.exactPercent)}%; background: ${ch.colorVar};"
        title="${escapeHtml(ch.label)}: ${toPersianDigits(ch.percent)}٪ (${formatToman(ch.amount)} تومان)"
      ></div>`
    )
    .join('');

  const rowsHtml = mix.channels
    .map(
      (ch) => `
      <div class="ov-mix-row" data-ov-channel-row="${escapeHtml(ch.key)}">
        <div class="ov-mix-row-label">
          <span class="ov-color-dot" style="background: ${ch.colorVar};"></span>
          <span class="ov-mix-name">${escapeHtml(ch.label)}</span>
          <span class="ov-mix-count">${toPersianDigits(ch.count)} فاکتور</span>
        </div>
        <div class="ov-mix-row-values">
          <strong class="ov-tabular">${formatToman(ch.amount)} <small>ت</small></strong>
          <span class="ov-mix-pct ov-tabular">${toPersianDigits(ch.percent)}٪</span>
        </div>
      </div>`
    )
    .join('');

  host.innerHTML = `
    <div class="ov-stack-bar" role="img" aria-label="نسبت روش‌های پرداخت">
      ${barSegmentsHtml}
    </div>
    <div class="ov-mix-list">
      ${rowsHtml}
    </div>
    <div class="ov-split-divider"></div>
    <div class="ov-split-section">
      <div class="ov-split-head">
        <span class="ov-split-title">نسبت درآمد بازی به بوفه</span>
        <span class="ov-split-ratio ov-tabular">${toPersianDigits(mix.split.gamePercent)}٪ بازی · ${toPersianDigits(mix.split.buffetPercent)}٪ بوفه</span>
      </div>
      <div class="ov-dual-bar" aria-hidden="true">
        <span class="ov-dual-game" style="width: ${mix.split.gamePercent}%;"></span>
        <span class="ov-dual-buffet" style="width: ${mix.split.buffetPercent}%;"></span>
      </div>
      <div class="ov-dual-legend">
        <div class="ov-dual-item">
          <span class="ov-color-dot" style="background: var(--mg-accent-1, #8B5CF6);"></span>
          <span>بازی</span>
          <strong class="ov-tabular">${formatToman(mix.split.gameTotal)} ت</strong>
        </div>
        <div class="ov-dual-item">
          <span class="ov-color-dot" style="background: #F59E0B;"></span>
          <span>بوفه</span>
          <strong class="ov-tabular">${formatToman(mix.split.buffetTotal)} ت</strong>
        </div>
      </div>
    </div>`;

  // Hover sync between rows and stacked bar segments
  host.querySelectorAll('[data-ov-channel-row]').forEach((row) => {
    const key = row.getAttribute('data-ov-channel-row');
    row.addEventListener('mouseenter', () => {
      host.querySelectorAll('.ov-stack-seg').forEach((seg) => {
        seg.classList.toggle('is-dimmed', seg.getAttribute('data-ov-channel') !== key);
      });
    });
    row.addEventListener('mouseleave', () => {
      host.querySelectorAll('.ov-stack-seg').forEach((seg) => seg.classList.remove('is-dimmed'));
    });
  });
}

/**
 * Render Console Performance Leaderboard (Tremor / Vercel BarList style).
 */
function renderConsolePerformanceCard(payload) {
  const host = document.getElementById('ovConsolePerfHost');
  if (!host) return;

  const ranked = computeConsolePerformance({
    cashPay: payload.cashPay,
    creditPay: payload.creditPay,
    customerPay: payload.customerPay,
    reservations: payload.reservations,
    consoles: payload.consoles,
  });

  setElText('ovConsolePerfSub', `${toPersianDigits(ranked.length)} نوع کنسول ثبت‌شده در فروش`);

  if (!ranked.length) {
    host.innerHTML = `
      <div class="ov-empty-state">
        <p class="ov-empty-title">آماری برای کنسول‌ها ثبت نشده است</p>
        <p class="ov-empty-sub">با شروع سشن‌ها و ثبت فاکتور، سهم درآمد هر کنسول در اینجا رتبه‌بندی می‌شود.</p>
      </div>`;
    return;
  }

  host.innerHTML = `<div class="ov-barlist">${ranked
    .slice(0, 6)
    .map(
      (item, idx) => `
      <div class="ov-barlist-row">
        <div class="ov-barlist-track" aria-hidden="true">
          <div class="ov-barlist-fill ${idx === 0 ? 'is-leader' : ''}" style="width: ${item.barWidthPercent}%;"></div>
        </div>
        <div class="ov-barlist-content">
          <div class="ov-barlist-left">
            <span class="ov-rank-num ov-tabular">${toPersianDigits(item.rank)}</span>
            <div class="ov-barlist-titles">
              <strong class="ov-barlist-name">${escapeHtml(item.name)}</strong>
              <span class="ov-barlist-meta">
                ${toPersianDigits(item.invoiceCount)} فاکتور${
                  item.activeCount > 0 ? ` · ${toPersianDigits(item.activeCount)} میز فعال اکنون` : ''
                }
              </span>
            </div>
          </div>
          <div class="ov-barlist-right">
            <strong class="ov-tabular">${formatToman(item.totalRevenue)} <small>تومان</small></strong>
            <span class="ov-barlist-share ov-tabular">${toPersianDigits(item.sharePercent)}٪</span>
          </div>
        </div>
      </div>`
    )
    .join('')}</div>`;
}

/**
 * Render Live 12-Station Floor Capacity Matrix.
 */
function renderStationFloorCard(payload) {
  const host = document.getElementById('ovFloorGridHost');
  if (!host) return;

  const floor = buildStationFloorMatrix({
    reservations: payload.reservations,
    clickTimes: payload.clickTimes,
    finishTimes: payload.finishTimes,
    buffetTemp: payload.buffetTemp,
    totalStations: 12,
  });

  setElText(
    'ovFloorSummaryLine',
    `${toPersianDigits(floor.occupiedCount)} مشغول · ${toPersianDigits(floor.freeCount)} آزاد · ${toPersianDigits(floor.runningCount)} تایمر فعال`
  );

  host.innerHTML = `<div class="ov-floor-grid">${floor.stations
    .map((st) => {
      const stateCls = st.running ? 'is-running' : st.occupied ? 'is-waiting' : 'is-free';
      const subLine = st.occupied
        ? `${escapeHtml(st.shortConsoleName)} · ${escapeHtml(st.statusLabel)}`
        : 'آماده رزرو';
      const buffetLine =
        st.buffetTotal > 0
          ? `<span class="ov-station-buffet ov-tabular">بوفه ${formatToman(st.buffetTotal)} ت</span>`
          : st.occupied
          ? `<span class="ov-station-mode">${escapeHtml(st.paymentModeLabel)}</span>`
          : '<span class="ov-station-mode is-muted">ایستگاه آزاد</span>';

      return `
        <button
          type="button"
          class="ov-station-tile ${stateCls}"
          data-ov-station="${st.stationNumber}"
          data-ov-occupied="${st.occupied ? 'true' : 'false'}"
          title="میز ${escapeHtml(st.stationLabel)} — ${escapeHtml(st.statusLabel)} (کلیک برای مدیریت میز)"
        >
          <div class="ov-station-top">
            <span class="ov-station-num ov-tabular">میز ${escapeHtml(st.stationLabel)}</span>
            <span class="ov-station-dot" aria-hidden="true"></span>
          </div>
          <div class="ov-station-console">${subLine}</div>
          ${buffetLine}
        </button>`;
    })
    .join('')}</div>`;

  // Interactive click: jump straight to tables view (and prefill tableNumber if free)
  host.querySelectorAll('.ov-station-tile').forEach((btn) => {
    btn.addEventListener('click', () => {
      const num = btn.getAttribute('data-ov-station');
      const occupied = btn.getAttribute('data-ov-occupied') === 'true';
      if (typeof overviewState.onNavigate === 'function') {
        overviewState.onNavigate('tables', { stationNumber: num, occupied });
      } else {
        window.location.hash = '#tables-section';
      }
    });
  });

  return floor;
}

/**
 * Render Recent Settled Transactions Ledger Table.
 */
function renderRecentLedgerCard(payload) {
  const tbody = document.getElementById('ovRecentLedgerBody');
  const countEl = document.getElementById('ovLedgerCountLabel');
  if (!tbody) return;

  const rows = buildRecentActivityLedger({
    cashPay: payload.cashPay,
    creditPay: payload.creditPay,
    customerPay: payload.customerPay,
    limit: 6,
  });

  if (countEl) {
    countEl.textContent =
      rows.length > 0 ? `نمایش ${toPersianDigits(rows.length)} تراکنش اخیر` : 'بدون تراکنش';
  }

  if (!rows.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="ov-table-empty">هنوز فاکتور تسویه‌شده‌ای ثبت نشده است.</td>
      </tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map(
      (r) => `
      <tr>
        <td class="ov-td-date ov-tabular">
          <span class="ov-date-main">${escapeHtml(r.dateLabel)}</span>
          ${r.timeLabel ? `<span class="ov-date-time">${escapeHtml(r.timeLabel)}</span>` : ''}
        </td>
        <td class="ov-td-console">${escapeHtml(r.consoleName)}</td>
        <td class="ov-td-channel">
          <span class="ov-channel-indicator is-${escapeHtml(r.channel)}"></span>
          <span>${escapeHtml(r.channelLabel)}</span>
        </td>
        <td class="ov-td-num ov-tabular">${r.formattedGame} <small>ت</small></td>
        <td class="ov-td-num ov-tabular">${r.buffetAmount > 0 ? `${r.formattedBuffet} <small>ت</small>` : '—'}</td>
        <td class="ov-td-total ov-tabular">${r.formattedTotal} <small>تومان</small></td>
      </tr>`
    )
    .join('');
}

/**
 * Bind segmented controls and action links once.
 */
function bindOverviewControlsOnce() {
  if (overviewState.controlsBound) return;
  overviewState.controlsBound = true;

  document.querySelectorAll('[data-ov-series]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-ov-series');
      if (!mode || mode === overviewState.seriesMode) return;
      overviewState.seriesMode = mode;
      if (overviewState.lastPayload) {
        renderRevenueTrendChart(overviewState.lastPayload);
      }
    });
  });

  document.querySelectorAll('[data-ov-cumulative]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextCum = btn.getAttribute('data-ov-cumulative') === 'true';
      if (nextCum === overviewState.cumulative) return;
      overviewState.cumulative = nextCum;
      if (overviewState.lastPayload) {
        renderRevenueTrendChart(overviewState.lastPayload);
      }
    });
  });

  document.querySelectorAll('[data-ov-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      const target = el.getAttribute('data-ov-nav');
      if (target && typeof overviewState.onNavigate === 'function') {
        e.preventDefault();
        overviewState.onNavigate(target, {});
      }
    });
  });

  // Re-render trend SVG cleanly when container width changes (desktop <-> tablet <-> mobile)
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (!overviewState.lastPayload) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (overviewState.lastPayload) {
        renderRevenueTrendChart(overviewState.lastPayload);
      }
    }, 140);
  });
}

/**
 * Main entrypoint called from dashboard-ui.js inside loadDashboardMetrics().
 */
export function renderModernOverview(payload) {
  const overviewPane = document.getElementById('mgOverviewView');
  if (!overviewPane) return;

  overviewState.lastPayload = payload;
  if (typeof payload.onNavigate === 'function') {
    overviewState.onNavigate = payload.onNavigate;
  }

  bindOverviewControlsOnce();

  const metrics = payload.metrics || {};
  const trendAll = buildRevenueTrendSeries({
    cashPay: payload.cashPay,
    creditPay: payload.creditPay,
    customerPay: payload.customerPay,
    seriesMode: 'all',
    cumulative: false,
  });

  const totalRev = Number(metrics.totalRevenue) || 0;
  const gameRev = Number(metrics.gameRevenue) || 0;
  const buffetRev = Number(metrics.buffetRevenue) || 0;
  const gameSharePct = totalRev > 0 ? Math.round((gameRev / totalRev) * 100) : 0;
  const buffetSharePct = totalRev > 0 ? Math.max(0, 100 - gameSharePct) : 0;

  // 1. Update Executive KPI Cards (with real sparklines & clean inline metadata)
  setElText('ovKpiTotalRevenue', formatToman(totalRev));
  setElText(
    'ovKpiRevenueMeta',
    `${toPersianDigits(trendAll.totalInvoices)} فاکتور · میانگین ${formatToman(trendAll.avgTicket)} ت`
  );
  setElText('ovKpiRevenueShare', `سهم بازی ${toPersianDigits(gameSharePct)}٪`);
  renderMiniSparkline('ovSparkRevenue', trendAll.sparklines.all, 'var(--mg-accent-1, #8B5CF6)', 'ovSparkGradRev');

  setElText('ovKpiBuffetRevenue', formatToman(buffetRev));
  setElText(
    'ovKpiBuffetMeta',
    `${toPersianDigits(metrics.activeBuffetItemsCount || 0)} سفارش باز (${formatToman(metrics.activeBuffetTotal || 0)} ت)`
  );
  setElText('ovKpiBuffetShare', `${toPersianDigits(buffetSharePct)}٪ از فروش`);
  renderMiniSparkline('ovSparkBuffet', trendAll.sparklines.buffet, '#F59E0B', 'ovSparkGradBuf');

  const floor = renderStationFloorCard(payload);
  setElText(
    'ovKpiStationsRatio',
    `${toPersianDigits(metrics.occupiedStations || 0)} از ${toPersianDigits(metrics.stationCapacity || 12)}`
  );
  setElText('ovKpiOccupancyPct', `${toPersianDigits(metrics.occupancyPercent || 0)}٪ اشغال`);
  setElText(
    'ovKpiStationsMeta',
    `${toPersianDigits(metrics.activeSessionsCount || 0)} تایمر فعال · ${toPersianDigits(metrics.waitingSessionsCount || 0)} آماده استارت`
  );
  if (floor) {
    renderCapacityMeter('ovKpiCapacityMeter', floor.stations);
  }

  const customersCount = Number(payload.customersCount) || 0;
  const activeTournamentsCount = Number(payload.activeTournamentsCount) || 0;
  const debtorsCount = Number(payload.debtorsCount) || 0;
  setElText('ovKpiCustomersCount', toPersianDigits(customersCount));
  setElText(
    'ovKpiClubHighlight',
    activeTournamentsCount > 0 ? `${toPersianDigits(activeTournamentsCount)} رقابت فعال` : 'بدون رقابت فعال'
  );
  setElText(
    'ovKpiClubMeta',
    `${toPersianDigits(metrics.consolesCount || 0)} کنسول تعریف‌شده · ${toPersianDigits(debtorsCount)} پرونده بدهکار`
  );
  renderMiniSparkline('ovSparkGame', trendAll.sparklines.game, '#10B981', 'ovSparkGradGame');

  // 2. Render Hero Revenue Trend Chart
  renderRevenueTrendChart(payload);

  // 3. Render Payment Channels & Revenue Split
  renderPaymentMixCard(payload);

  // 4. Render Console Performance Leaderboard
  renderConsolePerformanceCard(payload);

  // 5. Render Recent Financial Ledger
  renderRecentLedgerCard(payload);
}
