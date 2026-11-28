/* ==========================================================
   Short-Term Weather Nowcasting Visualizer - app.js
   Plain JavaScript. No libraries, no machine learning.
   Sections:
     1. Settings        4. Projection engine
     2. State & DOM     5. Drawing (SVG)
     3. Data loading    6. Controls & animation
   ========================================================== */
(function () {
  "use strict";

  /* ---------- 1. SETTINGS ---------- */
  var SVG_NS = "http://www.w3.org/2000/svg";
  var PLOT = { left: 60, right: 780, top: 20, bottom: 350 }; // same as index.html
  var MA_WINDOW = 3;     // moving-average window (readings)
  var FIT_WINDOW = 8;    // how many recent smoothed points the trend line uses
  var MIN_HISTORY = 8;   // earliest "now" the scrubber can go to
  var STEP_MS = 700;     // animation speed
  var Z = 1.64;          // band multiplier (about 90% band)
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var PARAMS = {
    temperature: { title: "Temperature (\u00B0C)", unit: "\u00B0C" },
    humidity: { title: "Humidity (%)", unit: "%" }
  };

  /* ---------- 2. STATE & DOM ---------- */
  function $(id) { return document.getElementById(id); }

  var state = {
    readings: [],
    now: MIN_HISTORY,   // index of the "current" moment
    horizon: 6,         // how many steps ahead to project
    param: "temperature",
    compare: true,      // show actual values over the forecast
    playing: false,
    timer: null
  };

  /* ---------- 3. DATA LOADING ---------- */
  // Tries data/weather.json first. If the page is opened straight from a
  // folder (file://), browsers block fetch, so we use a built-in sample.
  function loadData() {
    return fetch("data/weather.json")
      .then(function (res) {
        if (!res.ok) { throw new Error("HTTP " + res.status); }
        return res.json();
      })
      .catch(function (err) {
        console.warn("Using built-in sample data:", err);
        return buildFallback();
      });
  }

  function buildFallback() {
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }
    var readings = [];
    for (var i = 0; i < 48; i++) {
      var h = i % 24;
      var day = 20 + Math.floor(i / 24);
      var wave = Math.sin((2 * Math.PI * (h - 9)) / 24);
      readings.push({
        time: "2026-09-" + day + "T" + (h < 10 ? "0" : "") + h + ":00",
        temperature: +(29 + 5 * wave + rnd()).toFixed(1),
        humidity: +(68 - 14 * wave + rnd() * 3).toFixed(1)
      });
    }
    return { location: "Delhi, India (built-in sample)", interval: "1 hour", readings: readings };
  }

  // "2026-09-20T14:00" -> "20 Sep, 14:00" (no timezone maths needed)
  function fmtTime(str) {
    var parts = str.split("T");
    var d = parts[0].split("-");
    return parseInt(d[2], 10) + " " + MONTHS[parseInt(d[1], 10) - 1] + ", " + parts[1].slice(0, 5);
  }

  /* ---------- 4. PROJECTION ENGINE ---------- */
  // Step 1: moving average. Each value becomes the mean of the last w values.
  function movingAverage(values, w) {
    return values.map(function (_, i) {
      var from = Math.max(0, i - w + 1), sum = 0;
      for (var j = from; j <= i; j++) { sum += values[j]; }
      return sum / (i - from + 1);
    });
  }

  // Steps 2-4: fit a line through recent smoothed values, extend it forward,
  // and build a band from how far recent readings sit from that line.
  function project(series, now, horizon) {
    var smooth = movingAverage(series.slice(0, now + 1), MA_WINDOW);
    var start = Math.max(0, now - FIT_WINDOW + 1);
    var xs = [], ys = [], i;
    for (i = start; i <= now; i++) { xs.push(i); ys.push(smooth[i]); }

    var n = xs.length;
    var mx = xs.reduce(function (a, b) { return a + b; }, 0) / n;
    var my = ys.reduce(function (a, b) { return a + b; }, 0) / n;

    // least-squares slope of the trend line
    var num = 0, den = 0;
    for (i = 0; i < n; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      den += (xs[i] - mx) * (xs[i] - mx);
    }
    var slope = den === 0 ? 0 : num / den;

    // sigma = recent deviation of the real readings around the trend line
    var sq = 0;
    for (i = 0; i < n; i++) {
      var diff = series[xs[i]] - (my + slope * (xs[i] - mx));
      sq += diff * diff;
    }
    var sigma = Math.sqrt(sq / n);

    var base = my + slope * (now - mx);               // trend value at "now"
    var maxK = Math.min(horizon, series.length - 1 - now);
    var points = [];
    for (var k = 0; k <= maxK; k++) {
      var value = base + slope * k;
      var half = k === 0 ? 0 : Z * Math.max(sigma, 0.1) * Math.sqrt(k); // widens with k
      points.push({ i: now + k, value: value, upper: value + half, lower: value - half });
    }
    return { points: points, slope: slope, sigma: sigma };
  }

  /* ---------- 5. DRAWING (SVG) ---------- */
  function make(tag, attrs, text) {
    var node = document.createElementNS(SVG_NS, tag);
    for (var key in attrs) { node.setAttribute(key, attrs[key]); }
    if (text !== undefined) { node.textContent = text; }
    return node;
  }
  function clear(group) { while (group.firstChild) { group.removeChild(group.firstChild); } }

  function pathFrom(points) {
    return points.map(function (p, idx) {
      return (idx === 0 ? "M" : "L") + p[0].toFixed(1) + " " + p[1].toFixed(1);
    }).join(" ");
  }

  function render() {
    var N = state.readings.length;
    var info = PARAMS[state.param];
    var series = state.readings.map(function (r) { return r[state.param]; });

    // --- scales (axis stays fixed while time moves) ---
    var lo = Math.floor(Math.min.apply(null, series) - 1);
    var hi = Math.ceil(Math.max.apply(null, series) + 1);
    function sx(i) { return PLOT.left + (i / (N - 1)) * (PLOT.right - PLOT.left); }
    function sy(v) {
      var y = PLOT.bottom - ((v - lo) / (hi - lo)) * (PLOT.bottom - PLOT.top);
      return Math.max(PLOT.top, Math.min(PLOT.bottom, y)); // keep inside plot
    }

    // --- grid and labels ---
    var grid = $("gridLines"), xl = $("xLabels"), yl = $("yLabels"), t;
    clear(grid); clear(xl); clear(yl);
    var ticks = 5;
    for (t = 0; t <= ticks; t++) {
      var val = lo + ((hi - lo) * t) / ticks;
      var y = sy(val);
      grid.appendChild(make("line", { x1: PLOT.left, x2: PLOT.right, y1: y, y2: y }));
      yl.appendChild(make("text", { x: PLOT.left - 8, y: y + 4, "text-anchor": "end" }, val.toFixed((hi - lo) / ticks >= 1 ? 0 : 1)));
    }
    for (t = 0; t < N; t += 6) {
      var x = sx(t);
      grid.appendChild(make("line", { x1: x, x2: x, y1: PLOT.top, y2: PLOT.bottom }));
      var parts = state.readings[t].time.split("T");
      var label = parts[1].slice(0, 2) === "00" ? fmtTime(state.readings[t].time).split(",")[0] : parts[1].slice(0, 5);
      xl.appendChild(make("text", { x: x, y: PLOT.bottom + 18, "text-anchor": "middle" }, label));
    }
    $("yTitle").textContent = info.title;

    // --- projection ---
    var proj = project(series, state.now, state.horizon);
    var pts = proj.points;

    // actual line: history, plus future actual values when compare is on
    var lastActual = state.compare ? Math.min(N - 1, state.now + state.horizon) : state.now;
    var actualPts = [];
    for (var i = 0; i <= lastActual; i++) { actualPts.push([sx(i), sy(series[i])]); }
    $("actualLine").setAttribute("d", pathFrom(actualPts));

    // projected line
    $("projectedLine").setAttribute("d", pathFrom(pts.map(function (p) { return [sx(p.i), sy(p.value)]; })));

    // confidence band: upper edge forward, lower edge backward
    var upper = pts.map(function (p) { return [sx(p.i), sy(p.upper)]; });
    var lower = pts.map(function (p) { return [sx(p.i), sy(p.lower)]; }).reverse();
    $("confidenceBand").setAttribute("d", pts.length > 1 ? pathFrom(upper.concat(lower)) + " Z" : "");

    // "Now" divider
    var nx = sx(state.now);
    var nowLine = $("nowLine");
    nowLine.setAttribute("x1", nx); nowLine.setAttribute("x2", nx);
    $("nowLabel").setAttribute("x", nx);

    // --- readout at the forecast target (now + horizon) ---
    var target = pts[pts.length - 1];
    var actualAtTarget = series[target.i];
    var pDot = $("projectedDot"), aDot = $("actualDot");
    pDot.setAttribute("cx", sx(target.i)); pDot.setAttribute("cy", sy(target.value));
    aDot.setAttribute("cx", sx(target.i)); aDot.setAttribute("cy", sy(actualAtTarget));
    aDot.style.visibility = state.compare ? "visible" : "hidden";

    $("valTime").textContent = fmtTime(state.readings[target.i].time);
    $("valProjected").textContent = target.value.toFixed(1) + " " + info.unit;
    $("valBand").textContent = target.lower.toFixed(1) + " to " + target.upper.toFixed(1);
    if (state.compare) {
      var err = target.value - actualAtTarget;
      $("valActual").textContent = actualAtTarget.toFixed(1) + " " + info.unit;
      $("valError").textContent = (err >= 0 ? "+" : "") + err.toFixed(1) + " " + info.unit;
    } else {
      $("valActual").textContent = "hidden";
      $("valError").textContent = "--";
    }

    // scrubber label shows the "now" time
    $("scrubber").value = state.now;
    $("scrubberTime").textContent = fmtTime(state.readings[state.now].time);
  }

  /* ---------- 6. CONTROLS & ANIMATION ---------- */
  function setPlaying(on) {
    state.playing = on;
    $("playBtn").textContent = on ? "Pause" : "Play";
    $("playBtn").setAttribute("aria-pressed", on ? "true" : "false");
    clearInterval(state.timer);
    if (on) {
      state.timer = setInterval(function () {
        state.now = state.now >= state.readings.length - 1 ? MIN_HISTORY : state.now + 1;
        render();
      }, STEP_MS);
    }
  }

  function bindControls() {
    var scrub = $("scrubber");
    scrub.min = MIN_HISTORY;
    scrub.max = state.readings.length - 1;
    scrub.value = state.now;

    $("playBtn").addEventListener("click", function () { setPlaying(!state.playing); });
    $("resetBtn").addEventListener("click", function () {
      setPlaying(false);
      state.now = MIN_HISTORY;
      render();
    });
    scrub.addEventListener("input", function () {
      setPlaying(false);                 // dragging freezes the view
      state.now = parseInt(scrub.value, 10);
      render();
    });
    $("paramSelect").addEventListener("change", function (e) { state.param = e.target.value; render(); });
    $("horizonSelect").addEventListener("change", function (e) { state.horizon = parseInt(e.target.value, 10); render(); });
    $("compareToggle").addEventListener("change", function (e) { state.compare = e.target.checked; render(); });
  }

  /* ---------- START ---------- */
  loadData().then(function (data) {
    state.readings = data.readings;
    $("datasetInfo").textContent = data.location + " - " + data.readings.length + " readings, every " + data.interval;
    bindControls();
    render();
  });
})();
