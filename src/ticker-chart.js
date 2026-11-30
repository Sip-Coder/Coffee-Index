import { formatTickerMonth, formatTickerValue } from "./ticker-data.js";
import "./ticker-chart.css";

const SVG_NS = "http://www.w3.org/2000/svg";
const RANGE_MONTHS = [12, 36, 60];
const TREND_MONTHS = 12;
const axisNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function svgElement(tag, attributes, label) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    node.setAttribute(name, value);
  }
  if (label !== undefined) node.textContent = label;
  return node;
}

function linePath(values, x, y) {
  return values.map((value, index) => {
    if (value == null) return "";
    const command = values[index - 1] == null ? "M" : "L";
    return command + x(index).toFixed(2) + " " + y(value).toFixed(2);
  }).join(" ");
}

function priceScale(values) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = max - min || Math.abs(max) * 0.1 || 1;
  const approximateStep = width / 4;
  const magnitude = 10 ** Math.floor(Math.log10(approximateStep));
  const step = [1, 2, 5, 10].map((multiple) => multiple * magnitude)
    .find((candidate) => candidate >= approximateStep);
  const firstTick = Math.floor(min / step);
  const lastTick = Math.max(firstTick + 1, Math.ceil(max / step));
  return Array.from({ length: lastTick - firstTick + 1 }, (_, index) => (firstTick + index) * step);
}

function movingAverage(points) {
  return points.map((_, index) => {
    if (index < TREND_MONTHS - 1) return null;
    const window = points.slice(index - TREND_MONTHS + 1, index + 1);
    if (window.some(({ value }) => value == null)) return null;
    return window.reduce((total, { value }) => total + value, 0) / TREND_MONTHS;
  });
}

export function createSparkline(points, direction) {
  const svg = svgElement("svg", {
    class: "ticker-sparkline",
    "data-direction": direction,
    viewBox: "0 0 100 30",
    "aria-hidden": "true",
    focusable: "false",
  });
  const values = points.map(({ value }) => value);
  const recorded = values.filter((value) => value != null);
  if (!recorded.length) return svg;
  const min = Math.min(...recorded);
  const span = Math.max(...recorded) - min;
  const x = (index) => 2 + 96 * index / Math.max(1, values.length - 1);
  const y = (value) => span ? 27 - 24 * (value - min) / span : 15;
  svg.append(svgElement("path", { d: linePath(values, x, y) }));
  return svg;
}

export function createPriceChart(container, initialTicker) {
  container.classList.add("ticker-chart");
  container.innerHTML = `
    <div class="ticker-chart__controls">
      <div class="ticker-chart__readout" aria-live="polite" aria-atomic="true">
        <time></time>
        <strong></strong>
        <span></span>
      </div>
      <div class="ticker-chart__ranges" role="group" aria-label="Chart range">
        ${RANGE_MONTHS.map((months) => `
          <button type="button" data-months="${months}" aria-label="${months / 12}Y (${months / 12} year${months === 12 ? "" : "s"})">
            ${months / 12}Y
          </button>
        `).join("")}
      </div>
    </div>
    <div class="ticker-chart__legend" role="group" aria-label="Chart legend">
      <span>Monthly price</span>
      <span>12-month moving average</span>
    </div>
    <div class="ticker-chart__plot" role="group" tabindex="0"></div>
    <p class="ticker-chart__notice" hidden></p>
  `;

  const ranges = [...container.querySelectorAll("[data-months]")];
  const dateReadout = container.querySelector("time");
  const valueReadout = container.querySelector("strong");
  const unitReadout = container.querySelector(".ticker-chart__readout span");
  const plot = container.querySelector(".ticker-chart__plot");
  const notice = container.querySelector(".ticker-chart__notice");
  const svg = svgElement("svg", { "aria-hidden": "true", focusable: "false" });
  plot.append(svg);

  let ticker;
  let range = 60;
  let points;
  let trend;
  let width = 0;
  let currentIndex = null;
  let geometry;
  let cursor;

  function inspect(index) {
    currentIndex = index;
    const point = points[index] ?? ticker.latest;
    dateReadout.dateTime = point.date;
    dateReadout.textContent = formatTickerMonth(point.date);
    valueReadout.textContent = point.value == null ? "No reported price" : formatTickerValue(point.value);
    unitReadout.textContent = ticker.unit;

    if (!cursor) return;
    cursor.group.toggleAttribute("hidden", index == null);
    if (index == null) return;
    const x = geometry.x(index);
    cursor.vertical.setAttribute("x1", x);
    cursor.vertical.setAttribute("x2", x);
    cursor.dot.toggleAttribute("hidden", point.value == null);
    cursor.horizontal.toggleAttribute("hidden", point.value == null);
    if (point.value == null) return;
    const y = geometry.y(point.value);
    cursor.dot.setAttribute("cx", x);
    cursor.dot.setAttribute("cy", y);
    cursor.horizontal.setAttribute("y1", y);
    cursor.horizontal.setAttribute("y2", y);
  }

  function draw() {
    if (!width) return;
    const prices = points.map(({ value }) => value);
    const ticks = priceScale([...prices, ...trend].filter((value) => value != null));
    const low = ticks[0];
    const high = ticks.at(-1);
    const height = Math.round(Math.max(224, Math.min(width * 0.5, 380)));
    const left = Math.max(...ticks.map((tick) => axisNumber.format(tick).length)) * 7.5 + 9;
    const top = 12;
    const right = width - 7;
    const bottom = height - 30;
    const interval = (right - left) / Math.max(1, points.length - 1);
    const x = (index) => left + index * interval;
    const y = (value) => bottom - ((value - low) / (high - low)) * (bottom - top);
    geometry = { x, y, left, interval };
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);

    const contents = document.createDocumentFragment();
    for (const tick of ticks) {
      contents.append(
        svgElement("line", { class: "ticker-chart__grid", x1: left, x2: right, y1: y(tick), y2: y(tick) }),
        svgElement("text", { x: left - 7, y: y(tick), "dominant-baseline": "middle", "text-anchor": "end" }, axisNumber.format(tick)),
      );
    }

    const labelCount = width < 420 ? 3 : width < 620 ? 4 : 6;
    for (let label = 0; label < labelCount; label++) {
      const index = Math.round(label * (points.length - 1) / (labelCount - 1));
      const anchor = label === 0 ? "start" : label === labelCount - 1 ? "end" : "middle";
      contents.append(
        svgElement("line", { class: "ticker-chart__grid", x1: x(index), x2: x(index), y1: top, y2: bottom }),
        svgElement("text", { x: x(index), y: height - 8, "text-anchor": anchor }, formatTickerMonth(points[index].date)),
      );
    }

    prices.forEach((value, index) => {
      if (value != null) return;
      contents.append(svgElement("line", {
        class: "ticker-chart__gap",
        x1: x(index), x2: x(index), y1: top, y2: bottom,
      }));
    });

    contents.append(
      svgElement("path", { class: "ticker-chart__trend", d: linePath(trend, x, y) }),
      svgElement("path", { class: "ticker-chart__price", d: linePath(prices, x, y) }),
    );
    trend.forEach((value, index) => {
      if (value == null || trend[index - 1] != null || trend[index + 1] != null) return;
      contents.append(svgElement("circle", {
        class: "ticker-chart__trend-point", cx: x(index), cy: y(value), r: 3,
      }));
    });

    const latestIndex = points.findIndex(({ date }) => date === ticker.latest.date);
    if (latestIndex >= 0) {
      contents.append(svgElement("circle", {
        class: "ticker-chart__latest", cx: x(latestIndex), cy: y(ticker.latest.value), r: 3.5,
      }));
    }

    const group = svgElement("g", { class: "ticker-chart__cursor" });
    const vertical = svgElement("line", { y1: top, y2: bottom });
    const horizontal = svgElement("line", { x1: left, x2: right });
    const dot = svgElement("circle", { r: 4.5 });
    group.append(vertical, horizontal, dot);
    contents.append(group);
    cursor = { group, vertical, horizontal, dot };
    svg.replaceChildren(contents);
    inspect(currentIndex);
  }

  function measure() {
    const nextWidth = Math.floor(svg.getBoundingClientRect().width);
    if (nextWidth === width) return;
    width = nextWidth;
    draw();
  }

  function setRange(months) {
    range = months;
    points = ticker.points.slice(-range);
    trend = movingAverage(ticker.points).slice(-range);
    for (const button of ranges) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.months) === range));
    }
    const missing = points.filter(({ value }) => value == null).map(({ date }) => formatTickerMonth(date));
    notice.hidden = !missing.length;
    notice.textContent = missing.length ? "No reported price for " + missing.join(", ") + "." : "";
    plot.setAttribute(
      "aria-label",
      ticker.symbol + " monthly prices in " + ticker.unit + ". Use arrow keys, Home, and End to inspect prices.",
    );
    inspect(null);
    draw();
  }

  function inspectPointer(event) {
    if (!geometry) return;
    const bounds = svg.getBoundingClientRect();
    const offset = (event.clientX - bounds.left) * width / bounds.width - geometry.left;
    const index = Math.round(offset / geometry.interval);
    const clamped = Math.max(0, Math.min(points.length - 1, index));
    if (clamped !== currentIndex) inspect(clamped);
  }

  function update(nextTicker) {
    ticker = nextTicker;
    setRange(range);
  }

  for (const button of ranges) {
    button.addEventListener("click", () => setRange(Number(button.dataset.months)));
  }
  svg.addEventListener("pointerdown", inspectPointer);
  svg.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") inspectPointer(event);
  });
  svg.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch" && document.activeElement !== plot) inspect(null);
  });
  plot.addEventListener("focus", () => {
    if (currentIndex == null) inspect(points.length - 1);
  });
  plot.addEventListener("blur", () => inspect(null));
  plot.addEventListener("keydown", (event) => {
    const last = points.length - 1;
    const current = currentIndex ?? last;
    const indices = {
      ArrowLeft: Math.max(0, current - 1),
      ArrowRight: Math.min(last, current + 1),
      Home: 0,
      End: last,
      Escape: null,
    };
    if (!Object.hasOwn(indices, event.key)) return;
    event.preventDefault();
    inspect(indices[event.key]);
  });

  const observer = new ResizeObserver(measure);
  observer.observe(plot);
  update(initialTicker);
  measure();
  return { update };
}
