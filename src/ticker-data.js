import series from "../data/tickers/series.json" with { type: "json" };
import metadata from "../data/tickers/sources.json" with { type: "json" };
import coverage from "../data/tickers/coverage.json" with { type: "json" };

export const [windowStart, windowEnd] = coverage.window;
export const unavailableRegions = metadata.regions_without_5yr_series;

const dollarsPerPound = "$/lb";
const board = [
  { symbol: "ICOX", name: "ICO Composite", unit: dollarsPerPound, displayScale: 0.01 },
  { symbol: "CMLD", name: "Colombian Milds", unit: dollarsPerPound, displayScale: 0.01, group: "Colombia, Kenya, Tanzania" },
  { symbol: "OMLD", name: "Other Milds", unit: dollarsPerPound, displayScale: 0.01, group: "e.g. Central America, Mexico, Peru, India" },
  { symbol: "BNAT", name: "Brazilian Naturals", unit: dollarsPerPound, displayScale: 0.01, group: "e.g. Brazil, Ethiopia" },
  { symbol: "ROBU", name: "Robustas", unit: dollarsPerPound, displayScale: 0.01, group: "e.g. Viet Nam, Uganda, Indonesia" },
  { symbol: "COL", name: "Colombia farm-gate", unit: "COP/125 kg dry parchment" },
  { symbol: "COLX", name: "Colombia Excelso export", unit: dollarsPerPound, displayScale: 0.01 },
  { symbol: "BRA-A", name: "Brazil Arabica", unit: "BRL/60 kg bag" },
  { symbol: "BRA-R", name: "Brazil Robusta (conilon)", unit: "BRL/60 kg bag" },
  { symbol: "USRT", name: "U.S. retail ground coffee", unit: dollarsPerPound },
];
const exchanges = [
  { symbol: "NYKC", name: "ICE New York Arabica", unit: dollarsPerPound, displayScale: 0.01 },
  { symbol: "LDRC", name: "ICE London Robusta", unit: dollarsPerPound, displayScale: 0.01 },
];
const metadataBySymbol = new Map(metadata.series.map((source) => [source.symbol, source]));

const monthNumber = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthDate = (number) => `${Math.floor(number / 12)}-${String(number % 12 + 1).padStart(2, "0")}`;
const firstMonth = monthNumber(windowStart);
const lastMonth = monthNumber(windowEnd);

const decimalValueFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeValueFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const percentFormat = new Intl.NumberFormat("en-US", {
  style: "percent",
  signDisplay: "exceptZero",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function formatTickerValue(value, ticker) {
  if (!Number.isFinite(value)) return "—";
  const formatter = ticker?.currency === "COP" ? wholeValueFormat : decimalValueFormat;
  return formatter.format(value * (ticker?.displayScale ?? 1));
}

export function formatTickerMonth(date) {
  return monthFormat.format(new Date(`${date}-01T00:00:00Z`));
}

export function formatTickerPercent(value) {
  return Number.isFinite(value) ? percentFormat.format(value / 100) : "—";
}

function percentChange(latest, base) {
  if (!Number.isFinite(latest) || !Number.isFinite(base) || base === 0) return null;
  return (latest / base - 1) * 100;
}

function citation(source) {
  return {
    publisher: source.publisher,
    dataset: source.dataset ?? source.name,
    url: source.landing,
    links: source.urls.map((entry) => {
      const [url, ...annotation] = entry.split(" ");
      return { url, label: annotation.join(" ").replace(/^\(|\)$/g, "") || "Source data" };
    }),
    unit: source.unit,
    currency: source.currency,
    retrieved: source.retrieved,
    status: source.status,
    lastChecked: source.last_checked ?? source.retrieved,
    error: source.error,
    window: metadata.window,
  };
}

function makeTicker({ symbol, name, unit, group, displayScale = 1 }) {
  const source = metadataBySymbol.get(symbol);
  const values = new Map(series[symbol].map(({ date, value }) => [date, value]));
  const latest = series[symbol].findLast(({ date, value }) => date <= windowEnd && Number.isFinite(value)) ?? null;
  const baseMonth = latest ? monthNumber(latest.date) - 60 : firstMonth;
  const change5yBaseDate = latest ? monthDate(baseMonth) : null;
  const timelineStart = Math.min(firstMonth, baseMonth);
  const points = Array.from({ length: lastMonth - timelineStart + 1 }, (_, index) => {
    const date = monthDate(timelineStart + index);
    return { date, value: values.get(date) ?? null };
  });
  const sourceCitation = citation(source);

  return {
    symbol,
    name,
    region: group ? `Market group · ${group}` : source.region,
    unit,
    displayScale,
    currency: source.currency,
    source: sourceCitation,
    points,
    latest,
    missingMonths: coverage.summary[symbol].missing,
    stale: source.status === "stale" || source.status === "error",
    lastChecked: sourceCitation.lastChecked,
    change5yBaseDate,
    change5y: percentChange(latest?.value, values.get(change5yBaseDate)),
  };
}

export const boardTickers = board.map(makeTicker);
export const exchangeTickers = exchanges.map(makeTicker);
export const dataAsOf = boardTickers.reduce(
  (date, { latest }) => latest && (!date || latest.date > date) ? latest.date : date,
  null,
);

const citations = new Map();
for (const { symbol, source } of [...boardTickers, ...exchangeTickers]) {
  const key = JSON.stringify(source);
  if (!citations.has(key)) citations.set(key, { ...source, symbols: [] });
  citations.get(key).symbols.push(symbol);
}

const worldBank = citation(metadataBySymbol.get("WBARA"));
export const sourceEntries = [
  ...citations.values(),
  {
    ...worldBank,
    dataset: "Historical Monthly Commodity Prices, coffee Arabica and Robusta",
    symbols: [],
    crossCheck: true,
  },
];
