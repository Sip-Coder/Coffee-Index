import "./coffee-tickers.css";
import { createPriceChart, createSparkline } from "./ticker-chart.js";
import {
  boardTickers,
  exchangeTickers,
  formatTickerMonth as formatMonth,
  formatTickerPercent,
  formatTickerValue as formatValue,
  sourceEntries,
  unavailableRegions,
  windowEnd,
  windowStart
} from "./ticker-data.js";

const tickers = [...boardTickers, ...exchangeTickers];
const tickerBySymbol = new Map(tickers.map((ticker) => [ticker.symbol, ticker]));
const tapeSymbols = ["ICOX", "ROBU", "USRT", "BRA-A", "NYKC"];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function direction(change) {
  if (change > 0) return "up";
  if (change < 0) return "down";
  return "flat";
}

function changeLabel(change) {
  return change === null ? "N/A" : formatTickerPercent(change);
}

function quote(ticker) {
  return `
    <strong class="tickers__number">${formatValue(ticker.latest.value)}</strong>
    <span class="tickers__meta">${escapeHtml(ticker.unit)}</span>
    <time class="tickers__meta" datetime="${ticker.latest.date}">${formatMonth(ticker.latest.date)}</time>
  `;
}

function tickerRow(ticker) {
  return `
    <tr role="row" data-board-symbol="${ticker.symbol}">
      <th scope="row" role="rowheader">
        <button class="tickers__pick" type="button" data-symbol="${ticker.symbol}"
          aria-controls="coffee-ticker-detail" aria-pressed="false">
          <span class="tickers__symbol">${ticker.symbol}</span>
          <span class="tickers__label">${escapeHtml(ticker.name)}</span>
          ${ticker.region.startsWith("Market group") ? '<span class="tickers__meta">ICO market group</span>' : ""}
        </button>
      </th>
      <td role="cell" class="tickers__quote">${quote(ticker)}</td>
      <td role="cell" class="tickers__moves">
        <span class="tickers__move tickers__${direction(ticker.change5y)}">
          <span class="tickers__mobile-label">5Y </span>${changeLabel(ticker.change5y)}
        </span>
        <span class="tickers__move tickers__${direction(ticker.windowChange)}">
          <span class="tickers__mobile-label">Window </span>${changeLabel(ticker.windowChange)}
        </span>
      </td>
      <td role="cell" class="tickers__spark" data-spark="${ticker.symbol}"></td>
    </tr>
  `;
}

function sourceItem(source) {
  const link = (url, label) => `
    <a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;

  return `
    <li class="tickers__source">
      <p class="tickers__source-symbols">${escapeHtml(source.symbols.join(" · ") || "Cross-check")}</p>
      <h4>${escapeHtml(source.publisher)}</h4>
      <p>${escapeHtml(source.dataset)}</p>
      <p class="tickers__meta">${escapeHtml(source.unit)} · ${escapeHtml(source.currency)} ·
        Retrieved <time datetime="${source.retrieved}">${escapeHtml(source.retrieved)}</time></p>
      <div class="tickers__source-links">
        ${link(source.url, "Publisher page")}
        ${source.links.map(({ url, label }) => link(url, label)).join("")}
      </div>
    </li>
  `;
}

export function mountCoffeeTickers(root) {
  const first = boardTickers[0];

  root.innerHTML = `
    <section class="tickers" aria-labelledby="coffee-tickers-title">
      <nav class="tickers__nav" aria-label="Coffee Index sections">
        <a class="tickers__brand" href="#coffee-tickers">Coffee Index</a>
        <a class="tickers__nav-link" href="#ticker-board">Ticker board</a>
        <a class="tickers__nav-link" href="#espresso-index">Espresso index</a>
      </nav>

      <header class="tickers__heading">
        <div>
          <h2 id="coffee-tickers-title">Coffee Tickers</h2>
          <p>Monthly coffee prices by origin, market group and exchange.</p>
        </div>
        <p class="tickers__window">${formatMonth(windowStart)} <span aria-hidden="true">—</span>
          <span class="tickers__visually-hidden">through</span> ${formatMonth(windowEnd)}</p>
      </header>

      <div class="tickers__tape" role="group" aria-label="Featured tickers">
        ${tapeSymbols.map((symbol) => {
          const ticker = tickerBySymbol.get(symbol);
          return `
            <button class="tickers__tape-item" type="button" data-symbol="${symbol}"
              aria-controls="coffee-ticker-detail" aria-pressed="false">
              <span class="tickers__symbol">${symbol}</span>
              <span class="tickers__tape-price">${formatValue(ticker.latest.value)}
                <span class="tickers__tape-unit">${escapeHtml(ticker.unit)}</span></span>
            </button>
          `;
        }).join("")}
      </div>

      <div class="tickers__terminal">
        <section class="tickers__panel tickers__detail" id="coffee-ticker-detail" aria-labelledby="coffee-ticker-name">
          <header class="tickers__detail-head">
            <div class="tickers__detail-title" aria-live="polite" aria-atomic="true">
              <span class="tickers__symbol" data-detail-symbol></span>
              <h3 id="coffee-ticker-name" tabindex="-1"></h3>
              <p class="tickers__region" data-detail-region></p>
            </div>
          </header>
          <div data-price-chart></div>
          <p class="tickers__chart-source">Source <a data-chart-source target="_blank" rel="noreferrer"></a></p>
        </section>

        <section class="tickers__panel tickers__board" id="ticker-board" aria-labelledby="ticker-board-title">
          <div class="tickers__board-head">
            <h3 id="ticker-board-title">Ticker board</h3>
            <p id="ticker-change-note">
              5Y needs a price 60 months earlier. The ${formatMonth(first.change5yBaseDate)} price is unavailable.
              Window change uses ${formatMonth(windowStart)} to ${formatMonth(windowEnd)}.
            </p>
          </div>
          <table role="table" aria-labelledby="ticker-board-title" aria-describedby="ticker-change-note">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Symbol</th>
                <th scope="col" role="columnheader">Latest</th>
                <th scope="col" role="columnheader">5Y / Window</th>
                <th scope="col" role="columnheader">Trend</th>
              </tr>
            </thead>
            <tbody role="rowgroup">${boardTickers.map(tickerRow).join("")}</tbody>
            <tbody role="rowgroup" aria-label="Exchange futures references">
              <tr class="tickers__exchange" role="row"><th role="rowheader" scope="rowgroup" colspan="4">Exchange</th></tr>
              ${exchangeTickers.map(tickerRow).join("")}
            </tbody>
          </table>
        </section>
      </div>

      <section class="tickers__panel tickers__coverage" aria-labelledby="ticker-coverage-title">
        <h3 id="ticker-coverage-title">Regional coverage</h3>
        <ul class="tickers__coverage-grid" role="list">
          ${unavailableRegions.map(({ region, reason }) => `
            <li>
              <h4>${escapeHtml(region)}</h4>
              <p class="tickers__coverage-status">No 5-year series available</p>
              <p>${escapeHtml(reason)}</p>
            </li>
          `).join("")}
        </ul>
      </section>

      <details class="tickers__panel tickers__sources">
        <summary>Sources</summary>
        <ul class="tickers__source-grid" role="list">${sourceEntries.map(sourceItem).join("")}</ul>
      </details>
    </section>
  `;

  let selected;
  const chart = createPriceChart(root.querySelector("[data-price-chart]"), first);
  const detailHeading = root.querySelector("#coffee-ticker-name");
  const detailSymbol = root.querySelector("[data-detail-symbol]");
  const detailRegion = root.querySelector("[data-detail-region]");
  const chartSource = root.querySelector("[data-chart-source]");
  const symbolButtons = root.querySelectorAll("button[data-symbol]");
  const boardRows = root.querySelectorAll("[data-board-symbol]");
  const stacked = matchMedia("(max-width: 1040px)");

  function selectTicker(ticker) {
    if (ticker === selected) return;

    detailSymbol.textContent = ticker.symbol;
    detailHeading.textContent = ticker.name;
    detailRegion.textContent = ticker.region;
    chartSource.textContent = ticker.source.publisher;
    chartSource.href = ticker.source.url;
    if (selected) chart.update(ticker);
    selected = ticker;

    for (const button of symbolButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.symbol === ticker.symbol));
    }
    for (const row of boardRows) {
      row.classList.toggle("is-selected", row.dataset.boardSymbol === ticker.symbol);
    }
  }

  for (const container of root.querySelectorAll("[data-spark]")) {
    const ticker = tickerBySymbol.get(container.dataset.spark);
    container.append(createSparkline(ticker.points, direction(ticker.change5y ?? ticker.windowChange)));
  }
  for (const button of symbolButtons) {
    button.addEventListener("click", () => {
      selectTicker(tickerBySymbol.get(button.dataset.symbol));
      if (stacked.matches && button.classList.contains("tickers__pick")) {
        detailHeading.focus({ preventScroll: true });
        root.querySelector("#coffee-ticker-detail").scrollIntoView({ block: "start" });
      }
    });
  }
  selectTicker(first);
}
