/* ==========================================================
   data.js - Data page (data.html)
   Shows summary + all readings, lets the user upload a CSV/JSON
   file (kept in the browser only) or download the current data.
   ========================================================== */
(function () {
  "use strict";

  var readings = [];

  function $(id) { return document.getElementById(id); }
  function clear(node) { while (node.firstChild) { node.removeChild(node.firstChild); } }

  function row(parent, cells, tag) {
    var tr = document.createElement("tr");
    cells.forEach(function (text) {
      var cell = document.createElement(tag || "td");
      cell.textContent = text;
      tr.appendChild(cell);
    });
    parent.appendChild(tr);
  }

  // parameters that every reading has a number for
  function available() {
    return Object.keys(Store.PARAMS).filter(function (p) {
      return readings.every(function (r) { return typeof r[p] === "number"; });
    });
  }

  function message(text, isError) {
    var box = $("uploadMsg");
    box.textContent = text;
    box.className = "msg " + (isError ? "err" : "ok");
  }

  function render(info) {
    var params = available();
    $("datasetInfo").textContent = info.location + " - " + readings.length + " readings" + (info.custom ? " (your uploaded data)" : "");

    var stats = $("statsBody");
    clear(stats);
    params.forEach(function (p) {
      var values = readings.map(function (r) { return r[p]; });
      var sum = values.reduce(function (a, b) { return a + b; }, 0);
      var unit = " " + Store.PARAMS[p].unit;
      row(stats, [
        Store.PARAMS[p].name,
        Math.min.apply(null, values).toFixed(1) + unit,
        Math.max.apply(null, values).toFixed(1) + unit,
        (sum / values.length).toFixed(1) + unit,
        values[values.length - 1].toFixed(1) + unit
      ]);
    });

    var head = $("dataHead"), body = $("dataBody");
    clear(head); clear(body);
    row(head, ["Time"].concat(params.map(function (p) { return Store.PARAMS[p].title; })), "th");
    readings.forEach(function (r) {
      row(body, [Store.fmtTime(r.time)].concat(params.map(function (p) { return r[p].toFixed(1); })));
    });
  }

  function reload() {
    return Store.load().then(function (data) {
      readings = data.readings;
      render(data);
    });
  }

  function downloadCSV() {
    var params = available();
    var lines = [["time"].concat(params).join(",")];
    readings.forEach(function (r) {
      lines.push([r.time].concat(params.map(function (p) { return r[p]; })).join(","));
    });
    var blob = new Blob([lines.join("\n")], { type: "text/csv" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "weather-readings.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function handleFile(e) {
    var file = e.target.files[0];
    if (!file) { return; }
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var text = String(reader.result);
        var rows = /\.json$/i.test(file.name) ? Store.parseJSON(text) : Store.parseCSV(text);
        if (!Store.saveCustom(rows, file.name)) { throw new Error("The browser blocked storage, so the data could not be kept."); }
        message("Loaded " + rows.length + " readings from " + file.name + ". Open the Dashboard to see the forecast.", false);
        reload();
      } catch (err) {
        message(err.message, true);
      }
      e.target.value = "";
    };
    reader.onerror = function () { message("Could not read that file.", true); };
    reader.readAsText(file);
  }

  $("fileInput").addEventListener("change", handleFile);
  $("downloadBtn").addEventListener("click", downloadCSV);
  $("resetBtn").addEventListener("click", function () {
    Store.clearCustom();
    message("Back to the sample dataset.", false);
    reload();
  });

  reload();
})();
