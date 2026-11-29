/* ==========================================================
   common.js - shared by every page.
   - Dark / light theme (remembered in the browser)
   - Highlights the current page in the navigation bar
   - Store: loads the dataset (uploaded one, weather.json, or built-in
     sample), parses uploaded CSV/JSON, formats times
   ========================================================== */
(function (root) {
  "use strict";

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var PARAMS = {
    temperature: { name: "Temperature", title: "Temperature (\u00B0C)", unit: "\u00B0C" },
    humidity: { name: "Humidity", title: "Humidity (%)", unit: "%" },
    wind: { name: "Wind speed", title: "Wind speed (km/h)", unit: "km/h" },
    pressure: { name: "Pressure", title: "Pressure (hPa)", unit: "hPa" }
  };
  var CUSTOM_KEY = "nowcast-custom-data";
  var THEME_KEY = "nowcast-theme";
  var TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

  /* ---------- browser storage (wrapped: it can be blocked) ---------- */
  function getItem(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }
  function setItem(k, v) { try { root.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function delItem(k) { try { root.localStorage.removeItem(k); } catch (e) { /* ignore */ } }

  /* ---------- theme ---------- */
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    var btn = document.getElementById("themeBtn");
    if (btn) { btn.textContent = theme === "dark" ? "Light mode" : "Dark mode"; }
  }
  function toggleTheme() {
    var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    setItem(THEME_KEY, next);
    applyTheme(next);
  }

  function initPage() {
    var saved = getItem(THEME_KEY);
    var prefersDark = root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
    var btn = document.getElementById("themeBtn");
    if (btn) { btn.addEventListener("click", toggleTheme); }

    var file = root.location.pathname.split("/").pop() || "index.html";
    var links = document.querySelectorAll(".nav a");
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute("href") === file) {
        links[i].classList.add("active");
        links[i].setAttribute("aria-current", "page");
      }
    }
  }

  /* ---------- time format ---------- */
  // "2026-09-20T14:00" -> "20 Sep, 14:00" (plain string work, no timezone maths)
  function fmtTime(str) {
    var parts = str.split("T");
    var d = parts[0].split("-");
    return parseInt(d[2], 10) + " " + MONTHS[parseInt(d[1], 10) - 1] + ", " + parts[1].slice(0, 5);
  }

  /* ---------- built-in sample (used if weather.json cannot be fetched) ---------- */
  function round1(v) { return Math.round(v * 10) / 10; }

  function fallback() {
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; }
    var readings = [];
    for (var i = 0; i < 48; i++) {
      var h = i % 24, day = 20 + Math.floor(i / 24);
      var wave = Math.sin((2 * Math.PI * (h - 9)) / 24);
      readings.push({
        time: "2026-09-" + day + "T" + (h < 10 ? "0" : "") + h + ":00",
        temperature: round1(29 + 5 * wave + 0.04 * i + rnd()),
        humidity: round1(68 - 14 * wave + rnd() * 3),
        wind: round1(9 + 5 * Math.max(0, Math.sin((2 * Math.PI * (h - 8)) / 24)) + rnd() * 2),
        pressure: round1(1008 + 2 * Math.sin((2 * Math.PI * (h - 4)) / 12) - 0.03 * i + rnd() * 0.6)
      });
    }
    return { location: "Delhi, India (built-in sample)", interval: "1 hour", readings: readings };
  }

  /* ---------- validation of uploaded data ---------- */
  function clean(rows) {
    if (!Array.isArray(rows) || rows.length < 24) { throw new Error("Need at least 24 readings."); }
    return rows.map(function (r, i) {
      var t = String(r.time || "").trim().replace(" ", "T");
      if (!TIME_RE.test(t)) { throw new Error("Row " + (i + 1) + ": time must look like 2026-09-20T14:00"); }
      var temp = parseFloat(r.temperature), hum = parseFloat(r.humidity);
      if (isNaN(temp) || isNaN(hum)) { throw new Error("Row " + (i + 1) + ": temperature and humidity must be numbers."); }
      var w = parseFloat(r.wind), p = parseFloat(r.pressure);
      return { time: t.slice(0, 16), temperature: temp, humidity: hum, wind: isNaN(w) ? null : w, pressure: isNaN(p) ? null : p };
    });
  }

  function parseCSV(text) {
    var lines = text.trim().split(/\r?\n/);
    var head = lines[0].split(",").map(function (s) { return s.trim().toLowerCase(); });
    ["time", "temperature", "humidity"].forEach(function (c) {
      if (head.indexOf(c) < 0) { throw new Error("CSV needs the columns: time, temperature, humidity"); }
    });
    var rows = [];
    for (var i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) { continue; }
      var cells = lines[i].split(","), obj = {};
      for (var j = 0; j < head.length; j++) { obj[head[j]] = cells[j]; }
      rows.push(obj);
    }
    return clean(rows);
  }

  function parseJSON(text) {
    var d = JSON.parse(text);
    return clean(Array.isArray(d) ? d : d.readings);
  }

  /* ---------- dataset loading ---------- */
  function saveCustom(readings, name) {
    return setItem(CUSTOM_KEY, JSON.stringify({ location: name || "Uploaded data", interval: "1 step", readings: readings }));
  }
  function clearCustom() { delItem(CUSTOM_KEY); }

  function load() {
    var saved = getItem(CUSTOM_KEY);
    if (saved) {
      try {
        var d = JSON.parse(saved);
        if (d && d.readings && d.readings.length >= 24) { d.custom = true; return Promise.resolve(d); }
      } catch (e) { /* fall through to sample data */ }
    }
    return fetch("data/weather.json")
      .then(function (res) {
        if (!res.ok) { throw new Error("HTTP " + res.status); }
        return res.json();
      })
      .catch(function (err) {
        console.warn("Using built-in sample data:", err);
        return fallback();
      });
  }

  root.Store = {
    PARAMS: PARAMS, load: load, fmtTime: fmtTime, parseCSV: parseCSV, parseJSON: parseJSON,
    saveCustom: saveCustom, clearCustom: clearCustom, toggleTheme: toggleTheme
  };

  initPage();
})(window);
