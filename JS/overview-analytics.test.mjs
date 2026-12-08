import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  safeAmount,
  parsePayDate,
  formatCompactToman,
  normalizePaymentRecords,
  buildRevenueTrendSeries,
  buildSmoothAreaGeometry,
  buildSparklinePath,
  computePaymentMix,
  computeConsolePerformance,
  buildStationFloorMatrix,
  buildRecentActivityLedger,
} from './overview-analytics.mjs';

const sampleCredit = [
  { gameTotal: '7561', Buffet: [['hot_drink', '2000']], consoleType: 'ps4', paydate: 'Saturday, 11/18/2023' },
  { gameTotal: '32000', Buffet: [['cold_drink', '25000'], ['snack', '10000']], consoleType: 'ps50', paydate: 'Monday, 11/20/2023' },
  { gameTotal: '45000', Buffet: '0', consoleType: 'ps4', paydate: '85' },
  { gameTotal: '60000', Buffet: [['fastfood', '40000']], consoleType: 'xbox', paydate: 'Mon Nov 09 2026 09:21:57 GMT+0330 (Iran Standard Time)' },
];

const sampleCash = [
  { gameTotal: '124000', Buffet: 0, consoleType: 'ps4', paydate: 'Wed Nov 22 2023 10:05:15 GMT+0330 (Iran Standard Time)' },
  { gameTotal: '20000', Buffet: [['cold_drink', '25000']], consoleType: 'ps4', paydate: 'Wed Nov 22 2023 11:05:15 GMT+0330 (Iran Standard Time)' },
];

const sampleCustomer = [
  { gameTotal: '25000', Buffet: [['cold_drink', '125000']], consoleType: 'ps4', paydate: 'Saturday, 11/18/2023' },
];

describe('overview-analytics pure helpers', () => {
  it('parses safe amounts and rejects malformed dates like "85"', () => {
    assert.equal(safeAmount('124,000'), 124000);
    assert.equal(safeAmount(-50), 0);
    assert.equal(safeAmount(null), 0);

    assert.equal(parsePayDate('85'), null);
    assert.equal(parsePayDate(''), null);
    assert.ok(parsePayDate('Saturday, 11/18/2023') instanceof Date);
    assert.ok(parsePayDate('Wed Nov 22 2023 10:05:15 GMT+0330 (Iran Standard Time)') instanceof Date);
  });

  it('formats compact Toman ticks in Persian digits', () => {
    assert.equal(formatCompactToman(0), '۰');
    assert.equal(formatCompactToman(450000), '۴۵۰ هزار');
    assert.equal(formatCompactToman(1500000), '۱.۵ م');
    assert.equal(formatCompactToman(2000000), '۲ م');
  });
});

describe('buildRevenueTrendSeries', () => {
  it('aggregates records chronologically into valid day buckets and isolates undated records', () => {
    const trend = buildRevenueTrendSeries({
      cashPay: sampleCash,
      creditPay: sampleCredit,
      customerPay: sampleCustomer,
      seriesMode: 'all',
      cumulative: false,
    });

    assert.equal(trend.totalInvoices, 7);
    assert.equal(trend.points.length, 4); // 2023-11-18, 2023-11-20, 2023-11-22, 2026-11-09
    assert.deepEqual(
      trend.points.map((p) => p.dayKey),
      ['2023-11-18', '2023-11-20', '2023-11-22', '2026-11-09']
    );
    assert.equal(trend.undated.count, 1);
    assert.equal(trend.undated.total, 45000);
    assert.equal(trend.points[0].dailyTotal, 7561 + 2000 + 25000 + 125000);
    assert.equal(trend.points[2].dailyTotal, 124000 + 20000 + 25000);
    assert.equal(trend.sparklines.all.length, 4);
  });

  it('supports game-only, buffet-only, and cumulative series modes', () => {
    const buffetCum = buildRevenueTrendSeries({
      cashPay: sampleCash,
      creditPay: sampleCredit,
      customerPay: sampleCustomer,
      seriesMode: 'buffet',
      cumulative: true,
    });
    assert.equal(buffetCum.mode, 'buffet');
    assert.equal(buffetCum.cumulative, true);
    // Buffet sums per day: 127000 -> +35000 = 162000 -> +25000 = 187000 -> +40000 = 227000
    assert.deepEqual(
      buffetCum.points.map((p) => p.value),
      [127000, 162000, 187000, 227000]
    );
  });

  it('handles empty datasets gracefully', () => {
    const empty = buildRevenueTrendSeries();
    assert.equal(empty.points.length, 0);
    assert.equal(empty.totalAll, 0);
    assert.equal(empty.avgTicket, 0);
    assert.equal(empty.peakPoint, null);
  });
});

describe('SVG chart & sparkline geometry', () => {
  it('generates valid cubic spline linePath, areaPath, and Y ticks', () => {
    const geom = buildSmoothAreaGeometry([
      { value: 120000 },
      { value: 340000 },
      { value: 210000 },
      { value: 480000 },
    ]);
    assert.equal(geom.coords.length, 4);
    assert.equal(geom.yTicks.length, 5);
    assert.ok(geom.linePath.startsWith('M '));
    assert.ok(geom.linePath.includes(' C '));
    assert.ok(geom.areaPath.endsWith(' Z'));
    assert.ok(geom.maxValue >= 480000);
  });

  it('handles single-point and empty-point geometry safely', () => {
    const single = buildSmoothAreaGeometry([{ value: 50000 }]);
    assert.equal(single.coords.length, 1);
    assert.ok(single.linePath.startsWith('M '));

    const empty = buildSmoothAreaGeometry([]);
    assert.equal(empty.linePath, '');
    assert.equal(empty.coords.length, 0);
  });

  it('builds compact sparklines cleanly', () => {
    const spark = buildSparklinePath([100, 250, 180, 420]);
    assert.ok(spark.linePath.startsWith('M '));
    assert.ok(spark.areaPath.endsWith(' Z'));
    assert.ok(spark.lastPoint && Number.isFinite(spark.lastPoint.x));

    const emptySpark = buildSparklinePath([]);
    assert.equal(emptySpark.linePath, '');
    assert.equal(emptySpark.lastPoint, null);
  });
});

describe('computePaymentMix & computeConsolePerformance', () => {
  it('computes accurate payment channel totals and game/buffet split', () => {
    const mix = computePaymentMix({
      cashPay: sampleCash,
      creditPay: sampleCredit,
      customerPay: sampleCustomer,
    });
    assert.equal(mix.invoiceCount, 7);
    assert.equal(mix.grandTotal, mix.split.gameTotal + mix.split.buffetTotal);
    assert.equal(mix.split.gamePercent + mix.split.buffetPercent, 100);
    assert.equal(mix.channels.length, 3);
    assert.ok(mix.channels[0].amount >= mix.channels[1].amount);
  });

  it('ranks consoles by revenue and tracks live active counts', () => {
    const perf = computeConsolePerformance({
      cashPay: sampleCash,
      creditPay: sampleCredit,
      customerPay: sampleCustomer,
      reservations: [
        { tableNumber: '2', consoleType: 'ps4' },
        { tableNumber: '5', consoleType: 'ps50' },
      ],
    });
    assert.ok(perf[0].name.includes('PS4'));
    assert.equal(perf[0].activeCount, 1);
    assert.equal(perf[0].barWidthPercent, 100);
    const ps5 = perf.find((c) => c.name.includes('PS5'));
    assert.ok(ps5);
    assert.equal(ps5.activeCount, 1);
  });
});

describe('buildStationFloorMatrix & buildRecentActivityLedger', () => {
  it('maps 12 stations with occupied, running, waiting, and buffet totals', () => {
    const floor = buildStationFloorMatrix({
      reservations: [
        { tableNumber: '2', consoleType: 'ps4', postPayment: 'post-payment' },
        { tableNumber: '3', consoleType: 'ps50', prePayment: 'pre-payment' },
      ],
      clickTimes: [{ tableNumber: '2', clickTime: '1794204236' }],
      finishTimes: [],
      buffetTemp: {
        2: [{ title: 'نوشابه', quantity: '2', unitPrice: '25000' }],
      },
      totalStations: 12,
    });

    assert.equal(floor.capacity, 12);
    assert.equal(floor.occupiedCount, 2);
    assert.equal(floor.runningCount, 1);
    assert.equal(floor.waitingCount, 1);
    assert.equal(floor.freeCount, 10);

    const st2 = floor.stations.find((s) => s.stationNumber === 2);
    assert.equal(st2.statusKey, 'running');
    assert.equal(st2.shortConsoleName, 'PS4');
    assert.equal(st2.buffetTotal, 50000);
    assert.equal(st2.paymentModeLabel, 'پس‌کرایه');

    const st3 = floor.stations.find((s) => s.stationNumber === 3);
    assert.equal(st3.statusKey, 'waiting');
    assert.equal(st3.shortConsoleName, 'PS5');
    assert.equal(st3.paymentModeLabel, 'پیش‌پرداخت');
  });

  it('sorts recent ledger newest-first and formats Persian values', () => {
    const normalized = normalizePaymentRecords({
      cashPay: sampleCash,
      creditPay: sampleCredit,
      customerPay: sampleCustomer,
    });
    assert.equal(normalized.length, 7);

    const ledger = buildRecentActivityLedger({
      cashPay: sampleCash,
      creditPay: sampleCredit,
      customerPay: sampleCustomer,
      limit: 4,
    });
    assert.equal(ledger.length, 4);
    assert.ok(ledger[0].consoleName.includes('Xbox')); // 2026-11-09 is newest
    assert.equal(ledger[0].totalAmount, 100000);
  });
});
