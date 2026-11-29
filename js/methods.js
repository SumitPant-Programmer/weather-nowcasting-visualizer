/* ==========================================================
   methods.js - Compare methods page (methods.html)
   1. Table + bar chart: error of each method over the whole timeline
   2. Overlay chart: the three forecasts drawn from a chosen moment
   ========================================================== */
(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var MIN = Forecast.MIN_HISTORY;
  var ORDER = ["linear", "holt", "naive"];
  var readings = [];

  function $(id) { return document.getElementById(id); }
  function make(tag, attrs, text) {
    var node = document.createElementNS(NS, tag);
    for (var key in attrs) { node.setAttribute(key, attrs[key]); }
    if (text !== undefined) { node.textContent = text; }
    return node;
  }
  function clear(group) { while (group.firstChild) { group.removeChild(group.firstChild); } }
  function seriesOf(param) { return readings.map(function (r) { return r[param]; }); }

  /* ---------- 1. TABLE AND BAR CHART ---------- */
  function renderTable() {
    var param = $("mParam").value;
    var horizon = parseInt($("mHorizon").value, 10);
    var unit = Store.PARAMS[param].unit;
    var s = seriesOf(param);

    var rows = ORDER.map(function (key) {
      return { key: key, name: Forecast.METHODS[key].name, m: Forecast.evaluate(s, key, horizon) };
    });
    var valid = rows.filter(function (r) { return r.m; });
    var best = valid.length ? valid.slice().sort(function (a, b) { return a.m.mae - b.m.mae; })[0] : null;

    var body = $("resultsBody");
    clear(body);
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      if (r === best) { tr.className = "best"; }
      var cells = [
        r.name,
        r.m ? r.m.mae.toFixed(2) + " " + unit : "--",
        r.m ? r.m.rmse.toFixed(2) + " " + unit : "--",
        r.m ? r.m.coverage.toFixed(0) + "%" : "--",
        r.m ? String(r.m.n) : "0"
      ];
      cells.forEach(function (text) {
        var td = document.createElement("td");
        td.textContent = text;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });

    $("bestMethod").textContent = best
      ? "Smallest error for " + Store.PARAMS[param].name.toLowerCase() + " at " + horizon + " steps ahead: " +
        best.name + " (MAE " + best.m.mae.toFixed(2) + " " + unit + ")."
      : "Not enough data for this forecast length.";

    // bar chart of MAE
    var g = $("barChart");
    clear(g);
    var max = Math.max.apply(null, rows.map(function (r) { return r.m ? r.m.mae : 0; })) || 1;
    rows.forEach(function (r, i) {
      var y = 20 + i * 55;
      var w = r.m ? (r.m.mae / max) * 400 : 0;
      g.appendChild(make("text", { x: 10, y: y + 22, "class": "bar-label" }, r.name));
      g.appendChild(make("rect", { x: 290, y: y, width: Math.max(w, 2), height: 34, rx: 4,
        "class": "bar m-" + r.key + (r === best ? " best" : "") }));
      g.appendChild(make("text", { x: 290 + w + 8, y: y + 22, "class": "bar-value" }, r.m ? r.m.mae.toFixed(2) + " " + unit : "--"));
    });
  }

  /* ---------- 2. OVERLAY CHART ---------- */
  function renderOverlay() {
    var param = $("mParam").value;
    var horizon = parseInt($("mHorizon").value, 10);
    var s = seriesOf(param), N = s.length;
    var now = parseInt($("oNow").value, 10);
    var P = { left: 50, right: 780, top: 15, bottom: 320 };

    var lo = Math.floor(Math.min.apply(null, s) - 1);
    var hi = Math.ceil(Math.max.apply(null, s) + 1);
    function sx(i) { return P.left + (i / (N - 1)) * (P.right - P.left); }
    function sy(v) { return Math.max(P.top, Math.min(P.bottom, P.bottom - ((v - lo) / (hi - lo)) * (P.bottom - P.top))); }
    function path(points) {
      return points.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
    }

    var grid = $("oGrid"), labels = $("oLabels"), t;
    clear(grid); clear(labels);
    var decimals = (hi - lo) / 5 >= 1 ? 0 : 1;
    for (t = 0; t <= 5; t++) {
      var v = lo + ((hi - lo) * t) / 5, y = sy(v);
      grid.appendChild(make("line", { x1: P.left, x2: P.right, y1: y, y2: y }));
      labels.appendChild(make("text", { x: P.left - 8, y: y + 4, "text-anchor": "end" }, v.toFixed(decimals)));
    }
    var step = N <= 60 ? 6 : Math.ceil(N / 10);
    for (t = 0; t < N; t += step) {
      var x = sx(t);
      grid.appendChild(make("line", { x1: x, x2: x, y1: P.top, y2: P.bottom }));
      labels.appendChild(make("text", { x: x, y: P.bottom + 18, "text-anchor": "middle" }, readings[t].time.split("T")[1]));
    }

    $("oActual").setAttribute("d", path(s.map(function (v, i) { return [sx(i), sy(v)]; })));

    var fg = $("oForecasts");
    clear(fg);
    ORDER.forEach(function (key) {
      var pts = Forecast.METHODS[key].run(s, now, horizon).points;
      fg.appendChild(make("path", {
        "class": "line fc-line m-" + key,
        d: path(pts.map(function (p) { return [sx(p.i), sy(p.value)]; }))
      }));
    });

    var nx = sx(now);
    $("oNowLine").setAttribute("x1", nx);
    $("oNowLine").setAttribute("x2", nx);
    $("oTime").textContent = Store.fmtTime(readings[now].time);
  }

  function refresh() { renderTable(); renderOverlay(); }

  /* ---------- START ---------- */
  Store.load().then(function (data) {
    readings = data.readings;

    Array.prototype.forEach.call($("mParam").options, function (o) {
      o.disabled = !readings.every(function (r) { return typeof r[o.value] === "number"; });
    });

    var slider = $("oNow");
    slider.min = MIN;
    slider.max = readings.length - 2;
    slider.value = Math.min(24, readings.length - 7);

    $("mParam").addEventListener("change", refresh);
    $("mHorizon").addEventListener("change", refresh);
    slider.addEventListener("input", renderOverlay);
    refresh();
  });
})();
