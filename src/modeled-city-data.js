import shopsCsv from "../data/city-shops/shops.csv?raw";
import summaryCsv from "../data/city-shops/city-summary.csv?raw";
import shopsDownload from "../data/city-shops/shops.csv?url&no-inline";
import summaryDownload from "../data/city-shops/city-summary.csv?url&no-inline";
import methodologyDownload from "../data/city-shops/README.md?url&no-inline";
import { boardTickers } from "./ticker-data.js";
import { isMenuStale, monthNumber } from "./freshness.js";

export const cityShopDownloads = {
  shops: shopsDownload,
  summary: summaryDownload,
  methodology: methodologyDownload,
};

const symbolsByState = {
  AK: "ANC", AL: "BHM", AR: "LIT", AZ: "PHX", CO: "DEN", CT: "HFD", DE: "ILG",
  FL: "MIA", GA: "ATL", HI: "HNL", IA: "DSM", ID: "BOI", IL: "CHI", IN: "IND",
  KS: "ICT", KY: "LOU", LA: "NOLA", MA: "BOS", MD: "BWI", ME: "PWM", MI: "DET",
  MN: "MSP", MO: "KC", MS: "JAN", MT: "BIL", NC: "CLT", ND: "FAR", NE: "OMA",
  NH: "MHT", NJ: "EWR", NM: "ABQ", NV: "LAS", NY: "NYC", OH: "CMH", OK: "OKC",
  OR: "PDX", PA: "PHL", RI: "PVD", SC: "CHS", SD: "FSD", TN: "NSH", TX: "AUS",
  UT: "SLC", VA: "RIC", VT: "BTV", WA: "SEA", WI: "MKE", WV: "CRW", WY: "CYS",
};
const californiaSymbols = { "Los Angeles": "LAX", "San Francisco": "SFO" };

const retail = boardTickers.find(({ symbol }) => symbol === "USRT");
const retailValues = new Map(retail.points.map(({ date, value }) => [date, value]));
const monthDate = (month) => `${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}`;
const cityKey = ({ city, state }) => `${city}, ${state}`;

function parseCsv(csv) {
  const text = csv.endsWith("\n") ? csv : `${csv}\n`;
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n)/gy;
  const rows = [];
  let row = [];
  while (field.lastIndex < text.length) {
    const match = field.exec(text);
    if (!match) throw new Error("Invalid city coffee dataset CSV.");
    const [, quoted, plain, separator] = match;
    row.push(quoted === undefined ? plain : quoted.replaceAll('""', '"'));
    if (separator !== ",") {
      rows.push(row);
      row = [];
    }
  }
  const [headers, ...records] = rows;
  return records.map((record) => {
    if (record.length !== headers.length) throw new Error("Invalid column count in city coffee dataset.");
    return Object.fromEntries(headers.map((header, index) => [header, record[index]]));
  });
}

const priceValue = (value) => value === "" ? null : Number(value);
const shopsByCity = new Map();
for (const row of parseCsv(shopsCsv)) {
  const city = cityKey(row);
  if (!shopsByCity.has(city)) shopsByCity.set(city, []);
  shopsByCity.get(city).push({
    name: row.shop,
    url: row.price_url,
    espressoPrice: priceValue(row.espresso_price),
    espressoSize: row.espresso_size,
    dripPrice: priceValue(row.drip_price),
    dripSize: row.drip_size,
    retrieved: row.retrieved,
    chainFlag: row.chain_flag,
    notes: row.notes,
    includedInStats: row.in_stats === "yes",
  });
}

function buildDrink(summary, drink, shops, date, factors) {
  const priceKey = `${drink}Price`;
  const shopSources = shops.filter((shop) => Number.isFinite(shop[priceKey]));
  const prices = shopSources.map((shop) => shop[priceKey]).sort((a, b) => a - b);
  const sampleSize = prices.length;
  const price = sampleSize
    ? (prices[Math.floor((sampleSize - 1) / 2)] + prices[Math.floor(sampleSize / 2)]) / 2
    : null;
  const displayValue = priceValue(summary[`${drink}_median`]);
  // The source summary rounds to cents. Keep the unrounded shop median for the model.
  if (sampleSize !== Number(summary[`${drink}_n`]) || (price === null
    ? displayValue !== null
    : !Number.isFinite(displayValue) || Math.abs(price - displayValue) > 0.005000001)) {
    throw new Error(`City shop prices disagree with the ${drink} summary for ${cityKey(summary)}.`);
  }

  const points = factors.map(({ date, factor }) => ({
    date,
    value: price === null || factor === null ? null : factor * price,
  }));
  const latest = { date, value: price, displayValue, observed: true };
  points.push(latest);
  return {
    anchor: { price, shopSources },
    latest,
    latestDisplayValue: displayValue,
    points,
    sampleSize,
  };
}

export const modeledCityTickers = parseCsv(summaryCsv).map((summary) => {
  const { city, state } = summary;
  const allShopSources = shopsByCity.get(cityKey(summary)) ?? [];
  const shopSources = allShopSources.filter(({ includedInStats }) => includedInStats);
  const shopCount = new Set(shopSources.map(({ name }) => name)).size;
  if (shopCount !== Number(summary.shops_verified) || shopCount !== shopSources.length || shopCount === 0) {
    throw new Error(`City shop records disagree with the summary for ${cityKey(summary)}.`);
  }
  const snapshotDate = shopSources.map(({ retrieved }) => retrieved).sort().at(-1);
  const date = snapshotDate.slice(0, 7);
  const baseMonth = monthNumber(date) - 60;
  const proxy = retail.points.findLast((point) => point.date <= date && Number.isFinite(point.value) && point.value > 0);
  const factors = Array.from({ length: 60 }, (_, index) => {
    const date = monthDate(baseMonth + index);
    const value = retailValues.get(date);
    return { date, factor: proxy && Number.isFinite(value) ? value / proxy.value : null };
  });
  const espresso = buildDrink(summary, "espresso", shopSources, date, factors);
  const drip = buildDrink(summary, "drip", shopSources, date, factors);

  return {
    ...espresso,
    symbol: state === "CA" ? californiaSymbols[city] : symbolsByState[state],
    name: city,
    city,
    state,
    region: state,
    modeled: true,
    unit: "$/cup",
    currency: "USD",
    source: retail.source,
    secondary: drip,
    shopCount,
    shopSources,
    allShopSources,
    lowSample: shopCount < 5,
    snapshotDate,
    staleBlsHistoryThrough: retail.stale ? proxy?.date : undefined,
    missingMonths: factors.filter(({ factor }) => factor === null).map(({ date }) => date),
    stale: isMenuStale(snapshotDate),
  };
});

export const lastCityMenuCollection = modeledCityTickers.reduce(
  (date, { snapshotDate }) => snapshotDate > date ? snapshotDate : date,
  "",
);

export const modeledCitySources = [
  {
    publisher: "LatestCost",
    dataset: "Average Coffee Price and Cost",
    url: "https://latestcost.com/average-coffee-price-cost/",
    unit: "USD/shot",
    currency: "USD",
    note: "General café espresso pricing context.",
  },
  {
    publisher: "Toast",
    dataset: "Coffee Prices",
    url: "https://pos.toasttab.com/blog/data/coffee-prices",
    unit: "USD/cup",
    currency: "USD",
    note: "March 2026 median regular hot coffee price for broader café pricing context.",
  },
];
