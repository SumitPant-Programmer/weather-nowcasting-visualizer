# Short-Term Weather Nowcasting Visualizer

GLA University - Mini Project 1 (Batch 11, Section SD) - Guide: Mr. Anurag Das

A browser-only weather nowcasting visualizer. It shows a short-term projection, a confidence band that widens with forecast distance, and a timeline scrubber to compare projected and actual values. Built only with HTML, CSS and vanilla JavaScript: no framework, no libraries, no build step. It is **not** a machine-learning project.

Live: https://sumitpant-programmer.github.io/weather-nowcasting-visualizer/

## Run it
Open `index.html` in a browser. If the browser blocks loading `data/weather.json` from a local file, a built-in sample dataset is used automatically. On GitHub Pages the JSON file is loaded normally.

## Pages
| Page | What it does |
| --- | --- |
| `index.html` Dashboard | Animated chart, scrubber, play/pause, parameter / method / forecast-length selectors, projected vs actual with error, trend readout, accuracy over the whole timeline, save chart as PNG |
| `methods.html` Compare methods | MAE / RMSE / band coverage of three methods, bar chart, and the three forecasts drawn side by side |
| `data.html` Data | Summary statistics, all readings, CSV download, upload your own CSV or JSON |
| `about.html` About | Problem, method, limits, technology, team |

## Features
- Inline SVG line chart with axes, grid and labels (no chart library)
- Four parameters: temperature, humidity, wind speed, pressure
- Three methods: moving average + linear trend (main), Holt's exponential smoothing, naive baseline
- Confidence band that widens with forecast distance
- Accuracy metrics (MAE, RMSE, share of actual values inside the band) over the whole timeline
- Upload your own dataset (kept in the browser only)
- Dark mode, keyboard shortcuts (Space, arrows, R, C, D, E), responsive layout

## How the projection is calculated
1. **Moving average:** each reading becomes the mean of the last 3 readings (removes small jumps).
2. **Linear trend:** a least-squares line is fitted through the last 4 smoothed values; its slope is the rise or fall per step.
3. **Forecast:** it starts from the latest real reading and adds the slope, which fades by a factor of 0.8 each step (a damped trend, because weather does not keep rising forever): `forecast[k] = now_value + slope * (0.8 + 0.8^2 + ... + 0.8^k)`.
4. **Band:** `sigma` = how far the recent readings sit from the trend line; half-width = `2.5 * sigma * sqrt(k)`, so it widens with distance. The multiplier was chosen by checking how often the actual value fell inside the band; the Dashboard shows this as "Actual inside band".
5. **Error:** projected minus actual at the forecast time. **MAE** = average absolute error over every forecast made on the timeline.

Holt's method keeps a running level and trend (alpha 0.5, beta 0.3). Naive repeats the last value and is the baseline to beat.

## Files
```
index.html  methods.html  data.html  about.html
css/style.css
js/common.js     theme, navigation, data loading and upload parsing
js/forecast.js   forecasting methods and accuracy evaluation
js/app.js        dashboard
js/methods.js    compare-methods page
js/data.js       data page
data/weather.json
```

## Data format
CSV: `time,temperature,humidity` (optional `wind,pressure`), time like `2026-09-20T14:00`, evenly spaced, at least 24 rows. JSON: a list of such readings or `{"readings": [...]}`.

## Team
| Member | Role |
| --- | --- |
| Sumit Pant | Team lead, HTML structure, SVG markup, GitHub management |
| Supriya Chaudhary | UI/UX and CSS styling |
| Tanishka Parashar | JavaScript logic, dataset, testing, documentation |

## Limits
Sample data, not live. A straight-line trend cannot predict turning points, so the error grows there. The band is a rule of thumb, not a formal prediction interval.

## Future scope
Live weather API, rainfall probability, PWA/offline mode.
