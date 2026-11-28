# Short-Term Weather Nowcasting Visualizer

GLA University - Mini Project 1 (Batch 11, Section SD) - Guide: Mr. Anurag Das

A browser-only visualizer that shows a short-term weather projection, a confidence band that widens with forecast distance, and a scrubber to compare projected vs actual values. Built with HTML, CSS and vanilla JavaScript. No framework, no libraries, no build step.

## Run it
- Live: https://sumitpant-programmer.github.io/weather-nowcasting-visualizer/
- Locally: open `index.html` in a browser (if `data/weather.json` cannot load from a local file, a built-in sample dataset is used automatically).

## Features
- Bundled dataset (`data/weather.json`): 48 hourly temperature and humidity readings
- Inline SVG chart with axes, grid lines and labels (no chart library)
- Projection engine: moving average + linear trend extrapolation
- Confidence band that widens with forecast distance
- Play/pause animation, reset, and a timeline scrubber
- Projected vs actual toggle with numeric error
- Choose parameter (temperature/humidity) and forecast length
- Responsive layout (Flexbox + Grid)

## How the projection is calculated
This is simple statistics, not machine learning.
1. **Moving average:** each reading is replaced by the average of the last 3 readings.
2. **Linear trend:** a straight line is fitted (least squares) through the last 8 smoothed values.
3. **Forecast:** the line is extended forward, step k gives `value = fitted_now + slope * k`.
4. **Confidence band:** `sigma` is the spread of recent readings around the trend line. Half-width of the band at step k is `1.64 * sigma * sqrt(k)`, so it grows with distance (about 90% band).
5. **Error:** projected value minus actual value at the forecast time.

## Files
```
index.html        page structure + SVG chart markup
css/style.css     layout, theme, band styling, responsive rules
js/app.js         data loading, projection, drawing, animation, scrubber
data/weather.json bundled historical dataset
```

## Team
| Member | Role |
| --- | --- |
| Sumit Pant | Team Lead, HTML structure, SVG markup, GitHub management |
| Supriya Chaudhary | UI/UX and CSS styling |
| Tanishka Parashar | JavaScript logic, dataset, testing, documentation |

## Future scope
Live weather API, more parameters, Holt's exponential smoothing, accuracy metrics (MAE), CSV upload, dark mode, PWA.
