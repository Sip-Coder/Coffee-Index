import "./styles.css";
import { mountCoffeeTickers } from "./coffee-tickers.js";

const nationalAverage = 3.5;
const dripBenchmark = 3.69;

const markets = [
  {
    city: "San Francisco",
    state: "CA",
    region: "West",
    price: 4.65,
    rent: "very high",
    notes: "Dense cafe corridors and premium retail rents push the index well above baseline."
  },
  {
    city: "New York",
    state: "NY",
    region: "Northeast",
    price: 4.5,
    rent: "very high",
    notes: "High labor and lease costs make a solo espresso one of the priciest everyday rituals."
  },
  {
    city: "Seattle",
    state: "WA",
    region: "West",
    price: 4.35,
    rent: "high",
    notes: "Specialty coffee density keeps quality high, while wages and rents hold prices elevated."
  },
  {
    city: "Los Angeles",
    state: "CA",
    region: "West",
    price: 4.3,
    rent: "high",
    notes: "A large specialty scene and high operating costs lift the market above the national baseline."
  },
  {
    city: "Boston",
    state: "MA",
    region: "Northeast",
    price: 4.15,
    rent: "high",
    notes: "Compact urban demand and high storefront costs keep the index in the premium tier."
  },
  {
    city: "Denver",
    state: "CO",
    region: "Mountain",
    price: 3.95,
    rent: "medium-high",
    notes: "Strong independent coffee demand puts Denver above the national espresso baseline."
  },
  {
    city: "Chicago",
    state: "IL",
    region: "Midwest",
    price: 3.85,
    rent: "medium-high",
    notes: "Large-city costs and a deep cafe market keep prices moderately above baseline."
  },
  {
    city: "Miami",
    state: "FL",
    region: "South",
    price: 3.8,
    rent: "medium-high",
    notes: "Tourism, service labor, and premium neighborhoods pull the index higher."
  },
  {
    city: "Austin",
    state: "TX",
    region: "South",
    price: 3.75,
    rent: "medium-high",
    notes: "Rapid growth and a strong independent cafe culture keep prices slightly above baseline."
  },
  {
    city: "Phoenix",
    state: "AZ",
    region: "Southwest",
    price: 3.6,
    rent: "medium",
    notes: "A spread-out metro and mixed chain-independent market lands close to the baseline."
  },
  {
    city: "Atlanta",
    state: "GA",
    region: "South",
    price: 3.55,
    rent: "medium",
    notes: "Urban neighborhood cafes average just above the national estimate."
  },
  {
    city: "Nashville",
    state: "TN",
    region: "South",
    price: 3.45,
    rent: "medium",
    notes: "Growing cafe demand is balanced by lower average operating costs than coastal markets."
  },
  {
    city: "Detroit",
    state: "MI",
    region: "Midwest",
    price: 3.25,
    rent: "medium-low",
    notes: "Lower storefront costs keep the espresso index below the national baseline."
  },
  {
    city: "Kansas City",
    state: "MO",
    region: "Midwest",
    price: 3.15,
    rent: "medium-low",
    notes: "A competitive local market creates a lower-cost counter experience."
  },
  {
    city: "Omaha",
    state: "NE",
    region: "Midwest",
    price: 3.05,
    rent: "low",
    notes: "Lower rent and labor pressure place Omaha among the most affordable sampled markets."
  }
];

const formatMoney = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2
  }).format(value);

const formatIndex = (value) => Math.round((value / nationalAverage) * 100);

const averagePrice = (items) =>
  items.reduce((sum, item) => sum + item.price, 0) / Math.max(items.length, 1);

const sortedMarkets = [...markets].sort((a, b) => b.price - a.price);
const cheapest = sortedMarkets[sortedMarkets.length - 1];
const priciest = sortedMarkets[0];
const spread = priciest.price - cheapest.price;

const regionAverages = Object.values(
  markets.reduce((acc, item) => {
    acc[item.region] ??= { region: item.region, total: 0, count: 0 };
    acc[item.region].total += item.price;
    acc[item.region].count += 1;
    return acc;
  }, {})
)
  .map((item) => ({
    region: item.region,
    price: item.total / item.count,
    count: item.count
  }))
  .sort((a, b) => b.price - a.price);

const app = document.querySelector("#app");

app.innerHTML = `
  <main class="site-shell">
    <div id="coffee-tickers"></div>
    <section class="hero" id="espresso-index" aria-labelledby="hero-title">
      <div class="hero__copy">
        <p class="eyebrow">Coffee Index / United States</p>
        <h1 id="hero-title">What a solo espresso costs across the country.</h1>
        <p class="lede">
          A local-first Vite dashboard for comparing cafe espresso prices against a national
          single-shot baseline. The city prices are modeled estimates for demo use, anchored to
          current public coffee pricing context.
        </p>
        <div class="hero__actions" aria-label="Primary insights">
          <a class="button" href="#markets">Explore markets</a>
          <a class="button button--ghost" href="#methodology">See methodology</a>
        </div>
      </div>
      <div class="hero-card" aria-label="National espresso benchmark">
        <div class="cup-orbit" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
        </div>
        <p class="hero-card__label">National baseline</p>
        <strong>${formatMoney(nationalAverage)}</strong>
        <span>modeled average solo espresso</span>
      </div>
    </section>

    <section class="stats-grid" aria-label="Index summary">
      <article class="stat-card stat-card--ink">
        <span>Highest sampled market</span>
        <strong>${priciest.city}</strong>
        <p>${formatMoney(priciest.price)} per solo shot, index ${formatIndex(priciest.price)}</p>
      </article>
      <article class="stat-card">
        <span>Lowest sampled market</span>
        <strong>${cheapest.city}</strong>
        <p>${formatMoney(cheapest.price)} per solo shot, index ${formatIndex(cheapest.price)}</p>
      </article>
      <article class="stat-card">
        <span>Sample spread</span>
        <strong>${formatMoney(spread)}</strong>
        <p>Difference between the modeled high and low markets</p>
      </article>
      <article class="stat-card">
        <span>Regular coffee context</span>
        <strong>${formatMoney(dripBenchmark)}</strong>
        <p>Toast March 2026 median regular hot coffee benchmark</p>
      </article>
    </section>

    <section class="panel" id="markets">
      <div class="section-heading">
        <p class="eyebrow">Market Ranking</p>
        <h2>Coffee Index Ranking</h2>
        <p>
          Index value compares each city to the ${formatMoney(nationalAverage)}
          national espresso baseline. Baseline equals 100.
        </p>
      </div>
      <div class="toolbar" role="search">
        <label for="market-search">Search city, state, or region</label>
        <input id="market-search" type="search" placeholder="Try Seattle, TX, Midwest..." autocomplete="off" />
      </div>
      <div class="market-list" id="market-list"></div>
    </section>

    <section class="split-panel">
      <article class="panel panel--compact">
        <div class="section-heading">
          <p class="eyebrow">Regional Signal</p>
          <h2>Average by region</h2>
        </div>
        <div class="region-bars">
          ${regionAverages
            .map(
              (region) => `
                <div class="region-row">
                  <div>
                    <strong>${region.region}</strong>
                    <span>${region.count} sampled market${region.count === 1 ? "" : "s"}</span>
                  </div>
                  <div class="region-meter" aria-label="${region.region} average ${formatMoney(region.price)}">
                    <span style="width: ${Math.max(24, (region.price / priciest.price) * 100)}%"></span>
                  </div>
                  <b>${formatMoney(region.price)}</b>
                </div>
              `
            )
            .join("")}
        </div>
      </article>

      <article class="panel panel--compact roaster-note">
        <p class="eyebrow">Counter Economics</p>
        <h2>What moves the espresso tab?</h2>
        <p>
          A tiny cup carries a full shop model: green coffee, roast loss, barista labor, milk-adjacent
          menu pricing, rent, equipment, utilities, card fees, and local taxes. That is why espresso
          can feel cheap in volume and expensive at the register.
        </p>
        <div class="factor-grid" aria-label="Main price factors">
          <span>Rent</span>
          <span>Labor</span>
          <span>Bean cost</span>
          <span>Demand</span>
          <span>Taxes</span>
          <span>Equipment</span>
        </div>
      </article>
    </section>

    <section class="methodology" id="methodology">
      <p class="eyebrow">Methodology</p>
      <h2>Transparent by design</h2>
      <p>
        This first version ships with a static, modeled U.S. city sample so it works instantly on localhost.
        The national espresso anchor uses a current public cafe espresso estimate of ${formatMoney(nationalAverage)}
        for a single shot. The regular hot coffee benchmark uses Toast's March 2026 median of
        ${formatMoney(dripBenchmark)} as a broader cafe-price context point.
      </p>
      <div class="source-links">
        <a href="https://latestcost.com/average-coffee-price-cost/" target="_blank" rel="noreferrer">
          Espresso cafe estimate source
        </a>
        <a href="https://pos.toasttab.com/blog/data/coffee-prices" target="_blank" rel="noreferrer">
          Toast coffee price benchmark
        </a>
      </div>
    </section>
  </main>
`;

mountCoffeeTickers(document.querySelector("#coffee-tickers"));

const marketList = document.querySelector("#market-list");
const searchInput = document.querySelector("#market-search");

function renderMarkets(items) {
  if (!items.length) {
    marketList.innerHTML = `
      <div class="empty-state">
        <strong>No market found.</strong>
        <span>Try a broader city, state, or region search.</span>
      </div>
    `;
    return;
  }

  const maxPrice = Math.max(...markets.map((market) => market.price));
  marketList.innerHTML = items
    .map((market, index) => {
      const indexValue = formatIndex(market.price);
      const delta = market.price - nationalAverage;
      const deltaLabel =
        delta === 0 ? "at baseline" : `${delta > 0 ? "+" : ""}${formatMoney(delta)} vs baseline`;

      return `
        <article class="market-card" style="--delay: ${index * 45}ms">
          <div class="market-card__rank">${String(index + 1).padStart(2, "0")}</div>
          <div class="market-card__body">
            <div class="market-card__header">
              <div>
                <h3>${market.city}</h3>
                <p>${market.state} / ${market.region} / ${market.rent} operating-cost pressure</p>
              </div>
              <strong>${formatMoney(market.price)}</strong>
            </div>
            <div class="index-track" aria-label="${market.city} espresso index ${indexValue}">
              <span style="width: ${(market.price / maxPrice) * 100}%"></span>
            </div>
            <div class="market-card__footer">
              <span>Index ${indexValue}</span>
              <span>${deltaLabel}</span>
            </div>
            <p class="market-card__notes">${market.notes}</p>
          </div>
        </article>
      `;
    })
    .join("");
}

function filterMarkets() {
  const query = searchInput.value.trim().toLowerCase();
  const filtered = sortedMarkets.filter((market) =>
    [market.city, market.state, market.region, market.rent, market.notes]
      .join(" ")
      .toLowerCase()
      .includes(query)
  );
  renderMarkets(filtered);
}

searchInput.addEventListener("input", filterMarkets);
renderMarkets(sortedMarkets);
