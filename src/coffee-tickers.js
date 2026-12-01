import "./coffee-tickers.css";
import { createPriceChart, createSparkline } from "./ticker-chart.js";
import { menuFreshnessDays } from "./freshness.js";
import { cityShopDownloads, lastCityMenuCollection, modeledCitySources, modeledCityTickers } from "./modeled-city-data.js";
import {
  boardTickers,
  dataAsOf,
  exchangeTickers,
  formatTickerMonth as formatMonth,
  formatTickerPercent,
  formatTickerValue as formatValue,
  sourceEntries,
  unavailableRegions
} from "./ticker-data.js";

const featuredSymbols = ["ICOX", "ROBU", "USRT", "BRA-A", "NYKC"];
const observed = [...boardTickers, ...exchangeTickers];
const retail = boardTickers.find(({ symbol }) => symbol === "USRT");
const compareCities = (first, second) =>
  first.name.localeCompare(second.name, "en-US") || first.state.localeCompare(second.state, "en-US");

// Use the sourced, cent-rounded menu median shown in the row.
const headlinePrice = (ticker) => ticker.latestDisplayValue ?? ticker.latest.value;

function compareCityPrices(first, second, descending) {
  const a = headlinePrice(first);
  const b = headlinePrice(second);
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : compareCities(first, second);
  if (!Number.isFinite(b)) return -1;
  return (descending ? b - a : a - b) || compareCities(first, second);
}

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

function link(url, label) {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;
}

function changeLabel(change) {
  return change === null ? "N/A" : formatTickerPercent(change);
}

function staleLabel(ticker) {
  return ticker.stale
    ? `<span class="tickers__stale">${ticker.modeled ? "Stale menu prices" : "Stale data"}</span>`
    : "";
}

function dateLabel(date) {
  const value = escapeHtml(date);
  return `<time datetime="${value}">${value}</time>`;
}

function shopLinks(shops) {
  return shops.map(({ url, name, includedInStats }) => `
    <li>${link(url, name)}${includedInStats ? "" : '<span class="tickers__meta">Excluded from medians</span>'}</li>
  `).join("");
}

function tickerRow(ticker, detailId) {
  return `
    <tr role="row" data-board-symbol="${ticker.symbol}">
      <th scope="row" role="rowheader">
        <button class="tickers__pick" type="button" data-symbol="${ticker.symbol}"
          aria-controls="${detailId}" aria-pressed="false">
          <span class="tickers__symbol">${ticker.symbol}</span>
          <span class="tickers__label">${escapeHtml(ticker.name)}${ticker.modeled ? `, ${ticker.state}` : ""}</span>
          ${ticker.modeled ? `
            <span class="tickers__modeled">Modeled estimate</span>
            <span class="tickers__meta">n = ${ticker.shopCount} shops</span>
            ${ticker.shopCount < 5 ? '<span class="tickers__low-sample">Low sample</span>' : ""}
          ` : ""}
          ${ticker.region.startsWith("Market group") ? '<span class="tickers__meta">ICO market group</span>' : ""}
        </button>
      </th>
      <td role="cell" class="tickers__quote">
        <strong class="tickers__number">${formatValue(headlinePrice(ticker), ticker)}</strong>
        <span class="tickers__meta">${ticker.modeled ? "Espresso · " : ""}${escapeHtml(ticker.unit)}</span>
        ${ticker.modeled ? `<span class="tickers__drip-quote">Drip ${formatValue(ticker.secondary.latestDisplayValue, ticker)} ${escapeHtml(ticker.unit)}</span>` : ""}
        ${ticker.modeled
          ? `<span class="tickers__meta tickers__menu-date">Menu prices collected ${dateLabel(ticker.snapshotDate)}</span>`
          : `<time class="tickers__meta" datetime="${ticker.latest.date}">${formatMonth(ticker.latest.date)}</time>`}
        ${staleLabel(ticker)}
      </td>
      ${ticker.modeled ? "" : `<td role="cell" class="tickers__moves">
        <span class="tickers__move tickers__${direction(ticker.change5y)}">
          <span class="tickers__mobile-label">5Y </span>${changeLabel(ticker.change5y)}
        </span>
      </td>`}
      <td role="cell" class="tickers__spark" data-spark="${ticker.symbol}"></td>
    </tr>
  `;
}

function sourceItem(source) {
  return `
    <li class="tickers__source">
      <p class="tickers__source-symbols">${escapeHtml(source.symbols.join(" · ") || "Cross-check")}</p>
      <h4>${escapeHtml(source.publisher)}</h4>
      <p>${escapeHtml(source.dataset)}</p>
      <p class="tickers__meta">${escapeHtml(source.unit)} · ${escapeHtml(source.currency)} ·
        Retrieved <time datetime="${source.retrieved}">${escapeHtml(source.retrieved)}</time></p>
      ${["stale", "error"].includes(source.status)
        ? `<p class="tickers__meta">Last refresh check failed${source.lastChecked ? ` on ${dateLabel(source.lastChecked)}` : ""}: ${escapeHtml(source.publisher)}</p>`
        : ""}
      <div class="tickers__source-links">
        ${link(source.url, "Publisher page")}
        ${source.links.map(({ url, label }) => link(url, label)).join("")}
      </div>
    </li>
  `;
}

function renderCitySources() {
  const cities = [...modeledCityTickers].sort(compareCities);

  return `
    <section class="tickers__city-sources" aria-labelledby="city-shop-sources-title">
      <h3 id="city-shop-sources-title">City shop menus</h3>
      <p class="tickers__meta">City menu prices are collected manually; last collected ${dateLabel(lastCityMenuCollection)}.</p>
      <ul class="tickers__source-grid" role="list">
        ${cities.map((ticker) => `
          <li class="tickers__city-source">
            <details>
              <summary>${escapeHtml(ticker.name)}, ${ticker.state}</summary>
              <ul class="tickers__city-source-list">${shopLinks(ticker.allShopSources)}</ul>
            </details>
          </li>
        `).join("")}
      </ul>
    </section>
  `;
}

function renderCitySort() {
  return `
    <div class="tickers__city-sort">
      <label for="city-sort">Sort cities</label>
      <select id="city-sort" aria-controls="city-board-rows" aria-describedby="city-sort-description">
        <option value="default">Default order</option>
        <option value="az">Town name (A–Z)</option>
        <option value="high">Price high to low</option>
        <option value="low">Price low to high</option>
      </select>
      <p class="tickers__meta" id="city-sort-description">Price uses the displayed espresso price ($/cup).</p>
    </div>
  `;
}

function renderTerminal(id, title, rows, exchange = []) {
  const detailId = `${id}-detail`;
  const city = rows[0].modeled;
  return `
    <div class="tickers__terminal" data-terminal="${id}">
      <section class="tickers__panel tickers__detail" id="${detailId}" aria-labelledby="${id}-name">
        <div class="tickers__detail-head" aria-live="polite" aria-atomic="true">
          <span class="tickers__symbol" data-detail-symbol></span>
          ${city ? '<span class="tickers__modeled">Modeled estimate</span>' : ""}
          <h3 class="tickers__detail-name" id="${id}-name" tabindex="-1"></h3>
          <p class="tickers__region" data-detail-region></p>
          ${city ? '<p class="tickers__meta tickers__menu-date">Menu prices collected <time data-detail-menu-date></time></p>' : ""}
        </div>
        <div data-price-chart></div>
        <p class="tickers__stale" data-detail-stale hidden>${city ? "Stale menu prices" : "Stale data · Last reported price shown"}</p>
        <p class="tickers__chart-source">${city ? "Index used in model" : "Source"}
          <a data-chart-source target="_blank" rel="noreferrer"></a></p>
        ${city ? `<details class="tickers__shop-sources">
          <summary>Shop menus <span data-shop-count></span></summary>
          <ul class="tickers__shop-list" data-shop-sources></ul>
        </details>` : ""}
      </section>

      <section class="tickers__panel tickers__board${city ? " tickers__city-board" : ""}" id="${id}" aria-labelledby="${id}-title">
        <div class="tickers__board-head">
          <h3 id="${id}-title">${title}</h3>
          ${city ? renderCitySort() : ""}
        </div>
        <table role="table" aria-labelledby="${id}-title">
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">${city ? "Town" : "Symbol"}</th>
              <th scope="col" role="columnheader">${city ? "Espresso price" : "Latest"}</th>
              ${city ? "" : '<th scope="col" role="columnheader">5Y change</th>'}
              <th scope="col" role="columnheader">${city ? "Modeled trend" : "Trend"}</th>
            </tr>
          </thead>
          <tbody role="rowgroup"${city ? ' id="city-board-rows"' : ""}>${rows.map((ticker) => tickerRow(ticker, detailId)).join("")}</tbody>
          ${exchange.length ? `<tbody role="rowgroup" aria-label="Exchange futures references">
            <tr class="tickers__exchange" role="row"><th role="rowheader" scope="rowgroup" colspan="4">Exchange</th></tr>
            ${exchange.map((ticker) => tickerRow(ticker, detailId)).join("")}
          </tbody>` : ""}
        </table>
      </section>
    </div>
  `;
}

function renderNationalAverage() {
  return `
    <section class="tickers__national" aria-labelledby="us-national-title">
      <h2 id="us-national-title">US national average</h2>
      <p class="tickers__national-type">Retail ground coffee</p>
      <div class="tickers__national-quote">
        <strong>$${formatValue(retail.latest.value, retail)}</strong><span>/lb</span>
      </div>
      <p class="tickers__national-change">
        <time datetime="${retail.latest.date}">${formatMonth(retail.latest.date)}</time>
        <span class="tickers__${direction(retail.change5y)}">${changeLabel(retail.change5y)} 5Y</span>
        ${staleLabel(retail)}
      </p>
      <p class="tickers__national-source">${link(retail.source.url, "BLS series APU0000717311")}</p>
    </section>
  `;
}

export function mountCoffeeTickers(root) {
  root.innerHTML = `
    <div class="tickers">
      <nav class="tickers__nav" aria-label="Coffee Index sections">
        <a class="tickers__brand" href="#coffee-tickers">Coffee Index</a>
        <a class="tickers__nav-link" href="#ticker-board">Tickers</a>
        <a class="tickers__nav-link" href="#modeled-cities">U.S. cities</a>
        <a class="tickers__nav-link" href="#ticker-sources">Sources</a>
      </nav>

      <header class="tickers__heading">
        <div>
          <h1 id="coffee-tickers-title">Coffee Tickers</h1>
          <p>Monthly coffee prices by origin, market group and exchange.</p>
          <p class="tickers__window">Data as of <time datetime="${dataAsOf}">${formatMonth(dataAsOf)}</time></p>
        </div>
        ${renderNationalAverage()}
      </header>

      <div class="tickers__tape" role="group" aria-label="Featured tickers">
        ${featuredSymbols.map((symbol) => {
          const ticker = observed.find((entry) => entry.symbol === symbol);
          return `
            <button class="tickers__tape-item" type="button" data-symbol="${symbol}"
              aria-controls="ticker-board-detail" aria-pressed="false">
              <span class="tickers__symbol">${symbol}</span>
              <span class="tickers__tape-price">${formatValue(ticker.latest.value, ticker)}
                <span class="tickers__tape-unit">${escapeHtml(ticker.unit)}</span></span>
            </button>
          `;
        }).join("")}
      </div>

      ${renderTerminal("ticker-board", "Ticker board", boardTickers, exchangeTickers)}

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

      <details class="tickers__panel tickers__sources" id="ticker-sources" open>
        <summary>Sources</summary>
        <ul class="tickers__source-grid" role="list">${sourceEntries.map(sourceItem).join("")}</ul>
        ${renderCitySources()}
      </details>

      <section class="tickers__cities" id="modeled-cities" aria-labelledby="modeled-cities-title">
        <header class="tickers__city-heading">
          <h2 id="modeled-cities-title">US cities: modeled estimates</h2>
          <p>The latest point uses the median menu price for each drink from verified shops with a price
            for that drink. We use medians because samples are small and drink sizes vary. Espresso sizes
            include single, double and unspecified, so the city medians are only approximate comparisons.</p>
          <p>Earlier points scale each menu median by the BLS retail coffee price for that month divided by
            the latest BLS price available for the collection month. Cafe prices stay in dollars per cup, and
            missing months in the BLS series stay blank.</p>
          <p>Menu prices are marked stale when the collection date is more than ${menuFreshnessDays} days old.</p>
          <div class="tickers__city-downloads">
            <a href="${escapeHtml(cityShopDownloads.shops)}" download="shops.csv">Download shop prices (CSV)</a>
            <a href="${escapeHtml(cityShopDownloads.summary)}" download="city-summary.csv">City summary (CSV)</a>
            <a href="${escapeHtml(cityShopDownloads.methodology)}" download="city-shop-methodology.md">Collection notes</a>
          </div>
        </header>
        ${renderTerminal("city-board", "City cafe prices", modeledCityTickers)}
        <section class="tickers__panel tickers__sources" aria-labelledby="city-context-title">
          <h3 id="city-context-title">Cafe price references</h3>
          <p>These references provide broader cafe price context.</p>
          <ul class="tickers__source-grid" role="list">
            ${modeledCitySources.map((source) => `<li class="tickers__source"><h4>${escapeHtml(source.publisher)}</h4>
              <p>${link(source.url, source.dataset)}</p></li>`).join("")}
          </ul>
        </section>
      </section>
    </div>
  `;

  connectTerminal(root.querySelector('[data-terminal="ticker-board"]'), observed, root.querySelector(".tickers__tape"));
  connectTerminal(root.querySelector('[data-terminal="city-board"]'), modeledCityTickers);
  connectCitySort(root.querySelector("#city-board"));
}

function connectCitySort(board) {
  const control = board.querySelector("#city-sort");
  const body = board.querySelector("#city-board-rows");
  const [townHeader, priceHeader] = board.querySelectorAll("thead th");
  const rows = new Map([...body.rows].map((row) => [row.dataset.boardSymbol, row]));

  function reorder(order) {
    const cities = [...modeledCityTickers];
    if (order === "az") cities.sort(compareCities);
    if (order === "high" || order === "low") {
      cities.sort((first, second) => compareCityPrices(first, second, order === "high"));
    }

    // Keep the existing rows, sparklines and selected chart.
    body.append(...cities.map(({ symbol }) => rows.get(symbol)));
    townHeader.removeAttribute("aria-sort");
    priceHeader.removeAttribute("aria-sort");
    if (order === "az") townHeader.setAttribute("aria-sort", "ascending");
    if (order === "high") priceHeader.setAttribute("aria-sort", "descending");
    if (order === "low") priceHeader.setAttribute("aria-sort", "ascending");
  }

  const initial = new URLSearchParams(location.search).get("sort");
  if (["az", "high", "low"].includes(initial)) {
    control.value = initial;
    reorder(initial);
  }

  control.addEventListener("change", () => {
    reorder(control.value);
    const url = new URL(location.href);
    if (control.value === "default") url.searchParams.delete("sort");
    else url.searchParams.set("sort", control.value);
    try {
      history.replaceState(history.state, "", url);
    } catch (error) {
      // An embedded document may be unable to change its URL.
      if (error.name !== "SecurityError") throw error;
    }
  });
}

function connectTerminal(terminal, tickers, tape) {
  const tickerBySymbol = new Map(tickers.map((ticker) => [ticker.symbol, ticker]));
  const detail = terminal.querySelector(".tickers__detail");
  const detailHeading = detail.querySelector(".tickers__detail-name");
  const detailSymbol = detail.querySelector("[data-detail-symbol]");
  const detailRegion = detail.querySelector("[data-detail-region]");
  const menuDate = detail.querySelector("[data-detail-menu-date]");
  const detailStale = detail.querySelector("[data-detail-stale]");
  const chartSource = detail.querySelector("[data-chart-source]");
  const shopSources = detail.querySelector("[data-shop-sources]");
  const shopCount = detail.querySelector("[data-shop-count]");
  const chart = createPriceChart(detail.querySelector("[data-price-chart]"), tickers[0]);
  const symbolButtons = [...terminal.querySelectorAll("button[data-symbol]"), ...(tape?.querySelectorAll("button") ?? [])];
  const boardRows = terminal.querySelectorAll("[data-board-symbol]");
  const stacked = matchMedia("(max-width: 1040px)");
  let selected;

  function selectTicker(ticker) {
    if (ticker === selected) return;

    detailSymbol.textContent = ticker.symbol;
    detailHeading.textContent = ticker.name;
    detailRegion.textContent = ticker.region;
    detailStale.hidden = !ticker.stale;
    if (menuDate) menuDate.textContent = menuDate.dateTime = ticker.snapshotDate;
    chartSource.textContent = ticker.source.publisher;
    chartSource.href = ticker.source.url;
    if (shopSources) {
      shopCount.textContent = `(${ticker.shopCount})`;
      shopSources.innerHTML = shopLinks(ticker.shopSources);
    }
    if (selected) chart.update(ticker);
    selected = ticker;

    for (const button of symbolButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.symbol === ticker.symbol));
    }
    for (const row of boardRows) {
      row.classList.toggle("is-selected", row.dataset.boardSymbol === ticker.symbol);
    }
  }

  for (const container of terminal.querySelectorAll("[data-spark]")) {
    const ticker = tickerBySymbol.get(container.dataset.spark);
    container.append(createSparkline(ticker.points, direction(ticker.change5y)));
  }
  for (const button of symbolButtons) {
    button.addEventListener("click", () => {
      selectTicker(tickerBySymbol.get(button.dataset.symbol));
      if (stacked.matches && button.classList.contains("tickers__pick")) {
        detailHeading.focus({ preventScroll: true });
        detail.scrollIntoView({ block: "start" });
      }
    });
  }
  selectTicker(tickers[0]);
}
