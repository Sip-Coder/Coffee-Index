# Coffee Tickers dataset

Real monthly coffee price series for the Coffee Index "region as a stock ticker" feature.
Window: 2021-10 to 2026-10 (61 months, so a true 60-month change is possible; latest month published by every source as of 2026-11-29).

Nothing here is invented or interpolated. If a source skipped a month, the row is missing; the chart must show a gap.

## Files
- `series/<SYMBOL>.csv`: tidy `date,value` (date = `YYYY-MM`, value in the unit listed below)
- `series.json`: the same data, `{SYMBOL: [{date, value}, ...]}`
- `sources.json`: per series, publisher, exact download URL(s), unit, currency, frequency, retrieval date, transform. Also lists regions with no 5-year series.
- `coverage.json`: months present/missing per series, which ICO report each ICO month came from, CEPEA trading-day counts.

## Tickers
| Symbol | What | Unit | Source |
|---|---|---|---|
| ICOX | ICO Composite Indicator (world) | US¢/lb | ICO Coffee Market Report |
| CMLD | Colombian Milds group (Colombia, Kenya, Tanzania) | US¢/lb | ICO |
| OMLD | Other Milds group (e.g. Central America, Mexico, Peru, India) | US¢/lb | ICO |
| BNAT | Brazilian Naturals group (e.g. Brazil, Ethiopia) | US¢/lb | ICO |
| ROBU | Robustas group (e.g. Viet Nam, Uganda, Indonesia) | US¢/lb | ICO |
| NYKC | ICE NY Arabica futures, 2nd/3rd position avg (reference) | US¢/lb | ICO |
| LDRC | ICE London Robusta futures, 2nd/3rd position avg (reference) | US¢/lb | ICO |
| COL | Colombia internal reference price, dry parchment | COP per 125 kg | FNC |
| COLX | Colombia ex-dock Excelso | US¢/lb | FNC |
| BRA-A | Brazil Arabica indicator (monthly mean of daily) | BRL per 60 kg bag | CEPEA/ESALQ |
| BRA-R | Brazil Robusta/conilon indicator (monthly mean of daily) | BRL per 60 kg bag | CEPEA/ESALQ |
| USRT | US retail ground coffee, city average | USD/lb | BLS APU0000717311 (2025-10 not published) |
| WBARA, WBROB | World Bank Pink Sheet Arabica/Robusta, cross-check only | USD/kg | World Bank |

`BRA-AUSD.csv` and `BRA-RUSD.csv` are the CEPEA US$ per 60 kg versions.

## Regions with no 5-year series
Viet Nam, Ethiopia, Kenya, Uganda, Indonesia, Central America, Peru and India have no free direct-download national monthly series we could verify; they appear only through their ICO group. The app's existing US regions also lack one: BLS regional ground-coffee prices cover Northeast 0/61, Midwest 18/61, South 42/61, West 31/61 months, and nothing exists for Mountain, Southwest or the 15 cities. The page should say "No 5-year series available" for these rather than filling them.

## Required citation on the page
ICO Coffee Market Report (monthly); Federación Nacional de Cafeteros de Colombia; CEPEA/ESALQ-USP; U.S. Bureau of Labor Statistics; World Bank Commodity Price Data (Pink Sheet). Link each to the URLs in `sources.json`.

## Spot checks (done 2026-11-29)
- ICO CMR Oct 2026 Table 1, Oct-26: Composite 261.26, Colombian Milds 357.85, Robustas 164.19 = ICOX/CMLD/ROBU 2026-10.
- ICO CMR Oct 2022 Table 1, Nov-21: Composite 195.17 = ICOX 2021-11.
- World Bank Arabica Oct 2026 7.40 $/kg = 335.7 ¢/lb vs ICO Other Milds 334.99 (same indicator basis).
- FNC internal price Oct 2026 2,120,032 COP; FNC ex-dock 358.14 ¢/lb vs ICO Colombian Milds 357.85.
- ICO CMR Oct 2021 Table 1, Oct-21: Composite 181.57, Colombian Milds 258.87, Robustas 105.24 = ICOX/CMLD/ROBU 2021-10.
- 5-year change 2021-10 to 2026-10: ICOX +43.9%, CMLD +38.2%, OMLD +39.0%, BNAT +47.3%, ROBU +56.0%, COL +18.8%, COLX +39.3%, BRA-A +29.8%, BRA-R +20.9%, USRT +92.7%, NYKC +38.4%, LDRC +58.3%.
