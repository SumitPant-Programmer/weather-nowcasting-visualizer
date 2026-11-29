/* ==========================================================
   forecast.js - all forecasting maths (no machine learning).
   Used by the Dashboard and the Compare-methods page.

   Every method has the same signature:
     run(series, now, horizon) -> { points, slope, sigma }
   where points[k] = { i, value, upper, lower } for k = 0..horizon.
   Only series[0..now] is used, so a forecast never "sees" the future.
   ========================================================== */
(function (root) {
  "use strict";

  var MA_WINDOW = 3;     // moving-average window
  var FIT_WINDOW = 4;    // recent points used for trend / deviation
  var MIN_HISTORY = 8;   // earliest "now"
  var Z = 2.5;           // band multiplier (checked against the data: see accuracy panel)
  var DAMP = 0.8;        // trend damping: the slope fades step by step
  var ALPHA = 0.5;       // Holt: level smoothing
  var BETA = 0.3;        // Holt: trend smoothing

  /* Moving average: each value becomes the mean of the last w values. */
  function movingAverage(values, w) {
    return values.map(function (_, i) {
      var from = Math.max(0, i - w + 1), sum = 0;
      for (var j = from; j <= i; j++) { sum += values[j]; }
      return sum / (i - from + 1);
    });
  }

  /* Turn (start value, slope per step, sigma) into forecast points.
     The band half-width grows with sqrt(k): further ahead = less sure. */
  function build(series, now, horizon, base, slope, sigma, damp) {
    var maxK = Math.min(horizon, series.length - 1 - now);
    var points = [], moved = 0;
    for (var k = 0; k <= maxK; k++) {
      if (k > 0) { moved += Math.pow(damp, k); }   // damp = 1 means a plain straight line
      var value = base + slope * moved;
      var half = k === 0 ? 0 : Z * Math.max(sigma, 0.1) * Math.sqrt(k);
      points.push({ i: now + k, value: value, upper: value + half, lower: value - half });
    }
    return { points: points, slope: slope, sigma: sigma };
  }

  /* METHOD 1 - moving average + linear trend (the project's main method) */
  function linear(series, now, horizon) {
    var smooth = movingAverage(series.slice(0, now + 1), MA_WINDOW);
    var start = Math.max(0, now - FIT_WINDOW + 1);
    var xs = [], ys = [], i;
    for (i = start; i <= now; i++) { xs.push(i); ys.push(smooth[i]); }
    var n = xs.length;
    var mx = xs.reduce(function (a, b) { return a + b; }, 0) / n;
    var my = ys.reduce(function (a, b) { return a + b; }, 0) / n;

    var num = 0, den = 0;                       // least-squares slope
    for (i = 0; i < n; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      den += (xs[i] - mx) * (xs[i] - mx);
    }
    var slope = den === 0 ? 0 : num / den;

    // sigma: how far the recent real readings sit from the line that ends at "now"
    var sq = 0;
    for (i = 0; i < n; i++) {
      var diff = series[xs[i]] - (series[now] + slope * (xs[i] - now));
      sq += diff * diff;
    }
    // the forecast starts from the latest real reading and the trend fades (DAMP)
    return build(series, now, horizon, series[now], slope, Math.sqrt(sq / n), DAMP);
  }

  /* METHOD 2 - Holt's linear exponential smoothing (level + trend) */
  function holt(series, now, horizon) {
    var level = series[0], trend = series[1] - series[0];
    var sq = 0, cnt = 0, from = Math.max(1, now - FIT_WINDOW + 1);
    for (var i = 1; i <= now; i++) {
      var err = series[i] - (level + trend);    // one-step-ahead error
      if (i >= from) { sq += err * err; cnt++; }
      var newLevel = ALPHA * series[i] + (1 - ALPHA) * (level + trend);
      trend = BETA * (newLevel - level) + (1 - BETA) * trend;
      level = newLevel;
    }
    return build(series, now, horizon, level, trend, cnt ? Math.sqrt(sq / cnt) : 0, 1);
  }

  /* METHOD 3 - naive: "it will stay as it is now" (baseline to beat) */
  function naive(series, now, horizon) {
    var sq = 0, cnt = 0;
    for (var i = Math.max(1, now - FIT_WINDOW + 1); i <= now; i++) {
      var d = series[i] - series[i - 1];
      sq += d * d; cnt++;
    }
    return build(series, now, horizon, series[now], 0, cnt ? Math.sqrt(sq / cnt) : 0, 1);
  }

  var METHODS = {
    linear: { name: "Moving average + linear trend", run: linear },
    holt: { name: "Holt's exponential smoothing", run: holt },
    naive: { name: "Naive (repeat last value)", run: naive }
  };

  /* Accuracy over the WHOLE timeline: forecast `horizon` steps ahead from
     every possible "now" and compare with what really happened. */
  function evaluate(series, method, horizon) {
    var run = METHODS[method].run, abs = 0, sq = 0, inside = 0, n = 0;
    for (var now = MIN_HISTORY; now + horizon < series.length; now++) {
      var pts = run(series, now, horizon).points;
      var p = pts[pts.length - 1];
      var actual = series[now + horizon];
      var err = p.value - actual;
      abs += Math.abs(err);
      sq += err * err;
      if (actual >= p.lower && actual <= p.upper) { inside++; }
      n++;
    }
    return n ? { mae: abs / n, rmse: Math.sqrt(sq / n), coverage: (100 * inside) / n, n: n } : null;
  }

  root.Forecast = { MIN_HISTORY: MIN_HISTORY, METHODS: METHODS, movingAverage: movingAverage, evaluate: evaluate };
})(window);
