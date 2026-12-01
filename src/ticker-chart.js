import { formatTickerMonth, formatTickerValue } from "./ticker-data.js";
import "./ticker-chart.css";

const SVG_NS = "http://www.w3.org/2000/svg";
const RANGE_MONTHS = [12, 36, 60];
const TREND_MONTHS = 12;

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

function priceScale(values, minimumStep) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = max - min || Math.abs(max) * 0.1 || 1;
  const approximateStep = Math.max(width / 4, minimumStep);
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

function rangeBounds(points, months, secondaryPoints = []) {
  const lastValue = ({ value }) => value != null;
  const end = Math.max(points.findLastIndex(lastValue), secondaryPoints.findLastIndex(lastValue)) + 1;
  // An elapsed month range includes the observation at both ends.
  return [Math.max(0, end - months - 1), end];
}

export function createSparkline(points, direction) {
  const svg = svgElement("svg", {
    class: "ticker-sparkline",
    "data-direction": direction,
    viewBox: "0 0 100 30",
    "aria-hidden": "true",
    focusable: "false",
  });
  const values = points.slice(...rangeBounds(points, RANGE_MONTHS.at(-1))).map(({ value }) => value);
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
        <div class="ticker-chart__month">
          <time></time>
          <small data-point-kind hidden></small>
        </div>
        <div class="ticker-chart__quotes">
          <div class="ticker-chart__quote" data-price-quote>
            <small data-primary-label hidden>Espresso</small>
            <strong></strong>
            <span></span>
          </div>
          <div class="ticker-chart__quote ticker-chart__quote--secondary" data-price-quote hidden>
            <small>Drip</small>
            <strong></strong>
            <span></span>
          </div>
        </div>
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
      <span data-series-legend></span>
      <span data-secondary-legend></span>
      <span data-observed-legend hidden>Observed shop medians</span>
    </div>
    <p class="ticker-chart__history-note" data-history-note hidden>History uses BLS through <time></time></p>
    <div class="ticker-chart__plot" role="group" tabindex="0"></div>
    <p class="ticker-chart__notice" hidden></p>
  `;

  const ranges = [...container.querySelectorAll("[data-months]")];
  const rangeGroup = container.querySelector(".ticker-chart__ranges");
  const dateReadout = container.querySelector("time");
  const pointKind = container.querySelector("[data-point-kind]");
  const primaryLabel = container.querySelector("[data-primary-label]");
  const quotes = [...container.querySelectorAll("[data-price-quote]")].map((element) => ({
    element,
    value: element.querySelector("strong"),
    unit: element.querySelector("span"),
  }));
  const legend = container.querySelector(".ticker-chart__legend");
  const seriesLegend = container.querySelector("[data-series-legend]");
  const secondaryLegend = container.querySelector("[data-secondary-legend]");
  const observedLegend = container.querySelector("[data-observed-legend]");
  const historyNote = container.querySelector("[data-history-note]");
  const historyDate = historyNote.querySelector("time");
  const plot = container.querySelector(".ticker-chart__plot");
  const notice = container.querySelector(".ticker-chart__notice");
  const svg = svgElement("svg", { "aria-hidden": "true", focusable: "false" });
  plot.append(svg);

  let ticker;
  let range = RANGE_MONTHS.at(-1);
  let points;
  let cityDrip;
  let trend;
  let width = 0;
  let currentIndex = null;
  let geometry;
  let cursor;

  function inspect(index) {
    currentIndex = index;
    const position = index ?? points.length - 1;
    const selected = [points[position], cityDrip[position]];
    const [espresso, drip] = selected;
    const date = espresso?.date ?? drip?.date;
    dateReadout.hidden = !date;
    dateReadout.dateTime = date ?? "";
    dateReadout.textContent = date ? formatTickerMonth(date) : "";
    if (ticker.secondary) {
      const hasPrice = selected.some((point) => point?.value != null);
      const observed = selected.some((point) => point?.value != null && point.observed);
      pointKind.textContent = observed ? "Observed shop medians" : "Modeled estimates";
      pointKind.hidden = !hasPrice;
    }
    [ticker, ticker.secondary].forEach((series, seriesIndex) => {
      if (!series) return;
      const quote = quotes[seriesIndex];
      const point = selected[seriesIndex];
      const value = point?.displayValue ?? point?.value;
      const missing = ticker.secondary && series.latest?.value == null ? "No shop sample"
        : ticker.modeled ? "No modeled estimate" : "No reported price";
      quote.value.textContent = value == null ? missing : formatTickerValue(value, ticker);
      quote.value.toggleAttribute("data-missing", value == null);
      quote.unit.textContent = ticker.unit;
      quote.unit.hidden = !!ticker.secondary && value == null;
    });

    if (!cursor) return;
    cursor.group.toggleAttribute("hidden", index == null);
    if (index == null) return;
    const x = geometry.x(index);
    cursor.vertical.setAttribute("x1", x);
    cursor.vertical.setAttribute("x2", x);
    cursor.series.forEach(({ dot, horizontal }, seriesIndex) => {
      const value = selected[seriesIndex]?.value;
      dot.toggleAttribute("hidden", value == null);
      horizontal.toggleAttribute("hidden", value == null);
      if (value == null) return;
      const y = geometry.y(value);
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", y);
      horizontal.setAttribute("y1", y);
      horizontal.setAttribute("y2", y);
    });
  }

  function draw() {
    if (!width || !points.length) return;
    const prices = points.map(({ value }) => value);
    const dripPrices = cityDrip.map(({ value }) => value);
    const displayIncrement = ticker.currency === "COP" ? 1 : 0.01;
    const minimumStep = displayIncrement / (ticker.displayScale ?? 1);
    const values = [...prices, ...dripPrices, ...trend].filter((value) => value != null);
    const ticks = priceScale(values, minimumStep);
    const labels = ticks.map((tick) => formatTickerValue(tick, ticker));
    const low = ticks[0];
    const high = ticks.at(-1);
    const height = Math.round(Math.max(224, Math.min(width * 0.5, 380)));
    const left = Math.max(...labels.map((label) => label.length)) * 7.5 + 9;
    const top = 12;
    const right = width - 7;
    const bottom = height - 30;
    const interval = (right - left) / Math.max(1, points.length - 1);
    const x = (index) => left + index * interval;
    const y = (value) => bottom - ((value - low) / (high - low)) * (bottom - top);
    geometry = { x, y, left, interval };
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);

    const contents = document.createDocumentFragment();
    ticks.forEach((tick, index) => {
      contents.append(
        svgElement("line", { class: "ticker-chart__grid", x1: left, x2: right, y1: y(tick), y2: y(tick) }),
        svgElement("text", { x: left - 7, y: y(tick), "dominant-baseline": "middle", "text-anchor": "end" }, labels[index]),
      );
    });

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
      if (value != null || dripPrices[index] != null) return;
      contents.append(svgElement("line", {
        class: "ticker-chart__gap",
        x1: x(index), x2: x(index), y1: top, y2: bottom,
      }));
    });

    const history = (series) => series.map(({ value, observed }) => observed ? null : value);
    if (!ticker.secondary) {
      contents.append(svgElement("path", { class: "ticker-chart__trend", d: linePath(trend, x, y) }));
    }
    contents.append(svgElement("path", { class: "ticker-chart__price", d: linePath(history(points), x, y) }));
    if (ticker.secondary) {
      contents.append(svgElement("path", {
        class: "ticker-chart__secondary-price",
        d: linePath(history(cityDrip), x, y),
      }));
    }
    trend.forEach((value, index) => {
      if (value == null || trend[index - 1] != null || trend[index + 1] != null) return;
      contents.append(svgElement("circle", {
        class: "ticker-chart__trend-point", cx: x(index), cy: y(value), r: 3,
      }));
    });

    [ticker.latest, ticker.secondary?.latest].forEach((latest, seriesIndex) => {
      const latestIndex = latest?.value == null ? -1 : points.findIndex(({ date }) => date === latest.date);
      if (latestIndex < 0) return;
      contents.append(svgElement("circle", {
        class: "ticker-chart__latest",
        "data-secondary": seriesIndex === 1,
        cx: x(latestIndex),
        cy: y(latest.value),
        r: seriesIndex === 1 ? 5.5 : latest.observed ? 4.25 : 3.5,
      }));
    });

    const group = svgElement("g", { class: "ticker-chart__cursor" });
    const vertical = svgElement("line", { y1: top, y2: bottom });
    const cursorSeries = [false, ...(ticker.secondary ? [true] : [])].map((secondary) => ({
      horizontal: svgElement("line", { x1: left, x2: right, "data-secondary": secondary }),
      dot: svgElement("circle", { r: secondary ? 6 : 4.5, "data-secondary": secondary }),
    }));
    group.append(vertical);
    for (const { horizontal, dot } of cursorSeries) group.append(horizontal, dot);
    contents.append(group);
    cursor = { group, vertical, series: cursorSeries };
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
    const dual = !!ticker.secondary;
    const bounds = rangeBounds(ticker.points, range, ticker.secondary?.points);
    points = ticker.points.slice(...bounds);
    cityDrip = ticker.secondary?.points.slice(...bounds) ?? [];
    trend = dual ? [] : movingAverage(ticker.points).slice(...bounds);
    for (const button of ranges) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.months) === range));
    }
    const missing = points.filter(({ value }, index) => value == null && cityDrip[index]?.value == null)
      .map(({ date }) => formatTickerMonth(date));
    const seriesType = dual ? "espresso and drip prices" : ticker.modeled ? "modeled monthly prices" : "monthly prices";
    const missingPrice = ticker.modeled ? "No modeled estimate for " : "No reported price for ";
    const noData = !points.length;
    container.classList.toggle("ticker-chart--dual", dual);
    primaryLabel.hidden = !dual;
    quotes[1].element.hidden = !dual;
    pointKind.hidden = !dual;
    rangeGroup.hidden = noData;
    plot.hidden = noData;
    legend.hidden = noData;
    seriesLegend.textContent = dual ? "Modeled espresso" : ticker.modeled ? "Monthly estimate" : "Monthly price";
    seriesLegend.hidden = ticker.latest?.value == null;
    secondaryLegend.textContent = dual ? "Modeled drip" : "12-month moving average";
    secondaryLegend.hidden = dual && ticker.secondary.latest?.value == null;
    observedLegend.hidden = !dual;
    notice.hidden = !missing.length && !noData;
    notice.textContent = noData ? "No prices available for this chart."
      : missing.length ? missingPrice + missing.join(", ") + "." : "";
    plot.setAttribute(
      "aria-label",
      ticker.symbol + " " + seriesType + " in " + ticker.unit + ". Use arrow keys, Home, and End to inspect prices.",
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
    const historyMonth = ticker.staleBlsHistoryThrough;
    historyNote.hidden = !historyMonth;
    historyDate.dateTime = historyMonth ?? "";
    historyDate.textContent = historyMonth ? formatTickerMonth(historyMonth) : "";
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
