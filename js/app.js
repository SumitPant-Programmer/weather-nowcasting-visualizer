/* ==========================================================
   app.js - Dashboard page (index.html)
   Uses: Store (common.js) for data, Forecast (forecast.js) for maths.
   Sections: 1 settings/state  2 helpers  3 drawing  4 accuracy
             5 export PNG      6 controls, animation, keyboard
   ========================================================== */
(function () {
  "use strict";

  /* ---------- 1. SETTINGS & STATE ---------- */
  var SVG_NS = "http://www.w3.org/2000/svg";
  var PLOT = { left: 60, right: 780, top: 20, bottom: 350 }; // same numbers as index.html
  var MIN_HISTORY = Forecast.MIN_HISTORY;
  var STEP_MS = 700;                                          // animation speed
  var PARAMS = Store.PARAMS;

  var state = {
    readings: [],
    now: MIN_HISTORY,      // index of the "current" moment
    horizon: 6,            // steps ahead (1 step = 1 reading, 1 hour in the sample)
    param: "temperature",
    method: "linear",
    compare: true,         // show actual values over the forecast
    playing: false,
    timer: null
  };

  /* ---------- 2. HELPERS ---------- */
  function $(id) { return document.getElementById(id); }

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
  function seriesOf(param) { return state.readings.map(function (r) { return r[param]; }); }

  /* ---------- 3. DRAWING ---------- */
  function render() {
    var N = state.readings.length;
    var info = PARAMS[state.param];
    var series = seriesOf(state.param);

    // scales: the axis stays fixed while time moves
    var lo = Math.floor(Math.min.apply(null, series) - 1);
    var hi = Math.ceil(Math.max.apply(null, series) + 1);
    function sx(i) { return PLOT.left + (i / (N - 1)) * (PLOT.right - PLOT.left); }
    function sy(v) {
      var y = PLOT.bottom - ((v - lo) / (hi - lo)) * (PLOT.bottom - PLOT.top);
      return Math.max(PLOT.top, Math.min(PLOT.bottom, y));
    }

    // grid and tick labels
    var grid = $("gridLines"), xl = $("xLabels"), yl = $("yLabels"), t;
    clear(grid); clear(xl); clear(yl);
    var yTicks = 5, decimals = (hi - lo) / yTicks >= 1 ? 0 : 1;
    for (t = 0; t <= yTicks; t++) {
      var val = lo + ((hi - lo) * t) / yTicks, y = sy(val);
      grid.appendChild(make("line", { x1: PLOT.left, x2: PLOT.right, y1: y, y2: y }));
      yl.appendChild(make("text", { x: PLOT.left - 8, y: y + 4, "text-anchor": "end" }, val.toFixed(decimals)));
    }
    var tickStep = N <= 60 ? 6 : Math.ceil(N / 10);
    for (t = 0; t < N; t += tickStep) {
      var x = sx(t), stamp = state.readings[t].time;
      var label = stamp.split("T")[1].slice(0, 2) === "00" ? Store.fmtTime(stamp).split(",")[0] : stamp.split("T")[1];
      grid.appendChild(make("line", { x1: x, x2: x, y1: PLOT.top, y2: PLOT.bottom }));
      xl.appendChild(make("text", { x: x, y: PLOT.bottom + 18, "text-anchor": "middle" }, label));
    }
    $("yTitle").textContent = info.title;

    // forecast with the chosen method
    var model = Forecast.METHODS[state.method].run(series, state.now, state.horizon);
    var pts = model.points;

    // actual line: history, plus the "future" actual values when compare is on
    var lastActual = state.compare ? Math.min(N - 1, state.now + state.horizon) : state.now;
    var actualPts = [];
    for (var i = 0; i <= lastActual; i++) { actualPts.push([sx(i), sy(series[i])]); }
    $("actualLine").setAttribute("d", pathFrom(actualPts));

    $("projectedLine").setAttribute("d", pathFrom(pts.map(function (p) { return [sx(p.i), sy(p.value)]; })));

    // confidence band: upper edge forward, lower edge backward, then close
    var upper = pts.map(function (p) { return [sx(p.i), sy(p.upper)]; });
    var lower = pts.map(function (p) { return [sx(p.i), sy(p.lower)]; }).reverse();
    $("confidenceBand").setAttribute("d", pts.length > 1 ? pathFrom(upper.concat(lower)) + " Z" : "");

    // "Now" divider
    var nx = sx(state.now);
    $("nowLine").setAttribute("x1", nx);
    $("nowLine").setAttribute("x2", nx);
    $("nowLabel").setAttribute("x", nx);

    // readout at the forecast target (now + horizon)
    var target = pts[pts.length - 1];
    var actualAtTarget = series[target.i];
    $("projectedDot").setAttribute("cx", sx(target.i));
    $("projectedDot").setAttribute("cy", sy(target.value));
    $("actualDot").setAttribute("cx", sx(target.i));
    $("actualDot").setAttribute("cy", sy(actualAtTarget));
    $("actualDot").style.visibility = state.compare ? "visible" : "hidden";

    $("valTime").textContent = Store.fmtTime(state.readings[target.i].time);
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
    var s = model.slope;
    var word = Math.abs(s) < 0.05 ? "steady" : (s > 0 ? "rising" : "falling");
    $("valTrend").textContent = (s >= 0 ? "+" : "") + s.toFixed(2) + " " + info.unit + "/step (" + word + ")";

    $("scrubber").value = state.now;
    $("scrubberTime").textContent = Store.fmtTime(state.readings[state.now].time);
  }

  /* ---------- 4. ACCURACY OVER THE WHOLE TIMELINE ---------- */
  function updateAccuracy() {
    var m = Forecast.evaluate(seriesOf(state.param), state.method, state.horizon);
    var unit = PARAMS[state.param].unit;
    $("accMethod").textContent = Forecast.METHODS[state.method].name + ", " + state.horizon + " steps ahead";
    $("accMae").textContent = m ? m.mae.toFixed(2) + " " + unit : "--";
    $("accRmse").textContent = m ? m.rmse.toFixed(2) + " " + unit : "--";
    $("accCover").textContent = m ? m.coverage.toFixed(0) + "%" : "--";
  }

  /* ---------- 5. EXPORT CHART AS PNG ---------- */
  function exportPNG() {
    var svg = $("chart");
    var clone = svg.cloneNode(true);
    var src = svg.querySelectorAll("*"), dst = clone.querySelectorAll("*");
    var props = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity",
                 "stroke-linejoin", "stroke-linecap", "font-size", "font-weight", "font-family", "visibility"];
    // copy the computed look onto each element, because a standalone SVG has no stylesheet
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]);
      for (var j = 0; j < props.length; j++) { dst[i].style.setProperty(props[j], cs.getPropertyValue(props[j])); }
    }
    var bg = make("rect", { x: 0, y: 0, width: 800, height: 400 });
    bg.style.fill = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim() || "#ffffff";
    clone.insertBefore(bg, clone.firstChild);
    clone.setAttribute("xmlns", SVG_NS);
    clone.setAttribute("width", 1600);
    clone.setAttribute("height", 800);

    var img = new Image();
    img.onload = function () {
      var canvas = document.createElement("canvas");
      canvas.width = 1600; canvas.height = 800;
      canvas.getContext("2d").drawImage(img, 0, 0, 1600, 800);
      canvas.toBlob(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "nowcast-chart-" + state.param + ".png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
    };
    img.onerror = function () { alert("Sorry, this browser could not export the chart image."); };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  }

  /* ---------- 6. CONTROLS, ANIMATION, KEYBOARD ---------- */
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

  function step(delta) {
    setPlaying(false);
    state.now = Math.max(MIN_HISTORY, Math.min(state.readings.length - 1, state.now + delta));
    render();
  }

  // disable parameters that the loaded dataset does not have
  function syncParamOptions() {
    var sel = $("paramSelect");
    Array.prototype.forEach.call(sel.options, function (o) {
      o.disabled = !state.readings.every(function (r) { return typeof r[o.value] === "number"; });
    });
    if (sel.options[sel.selectedIndex].disabled) { sel.value = "temperature"; state.param = "temperature"; }
  }

  function bindControls() {
    var scrub = $("scrubber");
    scrub.min = MIN_HISTORY;
    scrub.max = state.readings.length - 1;
    scrub.value = state.now;

    $("playBtn").addEventListener("click", function () { setPlaying(!state.playing); });
    $("resetBtn").addEventListener("click", function () { setPlaying(false); state.now = MIN_HISTORY; render(); });
    scrub.addEventListener("input", function () { setPlaying(false); state.now = parseInt(scrub.value, 10); render(); });
    $("paramSelect").addEventListener("change", function (e) { state.param = e.target.value; render(); updateAccuracy(); });
    $("horizonSelect").addEventListener("change", function (e) { state.horizon = parseInt(e.target.value, 10); render(); updateAccuracy(); });
    $("methodSelect").addEventListener("change", function (e) { state.method = e.target.value; render(); updateAccuracy(); });
    $("compareToggle").addEventListener("change", function (e) { state.compare = e.target.checked; render(); });
    $("exportBtn").addEventListener("click", exportPNG);
  }

  function bindKeys() {
    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) { return; }
      var tag = e.target.tagName, type = e.target.type;
      if (tag === "SELECT" || tag === "TEXTAREA" || (tag === "INPUT" && type !== "range" && type !== "checkbox")) { return; }

      var key = e.key.toLowerCase();
      if (key === " ") {
        if (tag === "BUTTON" || type === "checkbox") { return; }   // the browser already clicks these
        e.preventDefault();
        setPlaying(!state.playing);
      } else if (key === "arrowright" || key === "arrowleft") {
        if (type === "range") { return; }                           // slider moves itself
        e.preventDefault();
        step(key === "arrowright" ? 1 : -1);
      } else if (key === "r") {
        setPlaying(false); state.now = MIN_HISTORY; render();
      } else if (key === "c") {
        var box = $("compareToggle");
        box.checked = !box.checked;
        state.compare = box.checked;
        render();
      } else if (key === "d") {
        Store.toggleTheme();
      } else if (key === "e") {
        exportPNG();
      }
    });
  }

  /* ---------- START ---------- */
  Store.load().then(function (data) {
    state.readings = data.readings;
    $("datasetInfo").textContent = data.location + " - " + data.readings.length + " readings, every " + data.interval +
      (data.custom ? " (your uploaded data)" : "");
    syncParamOptions();
    bindControls();
    bindKeys();
    render();
    updateAccuracy();
  });
})();
