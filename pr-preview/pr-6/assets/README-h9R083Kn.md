# City coffee-shop prices (espresso + drip), retrieved 2026-11-30

Prep data for the Coffee Index page (Sip-Coder/Coffee-Index).

City menu prices are collected manually; last collected 2026-11-30.

This folder holds only `shops.csv`, `city-summary.csv` and this README. The working files, re-fetch check files, `overflow.tsv` and helper scripts mentioned below were kept in the prep workspace and are not in this repo.

## Files
- `shops.csv`: one row per shop: city, state, shop, website, price_url, espresso_price, espresso_size, drip_price, drip_size, chain_flag, verify, retrieved, in_stats, notes.
- `city-summary.csv`: 51 cities, covering all 50 states. Columns: shop count, shortfall vs 10, and n/mean/median/min/max for espresso and drip.
- `check-snap.json`, `check-rand.json`, `check-rand2.json`: re-fetch checks. `records.tsv` is the raw working file; `overflow.tsv` holds 3 verified shops beyond the 10-per-city cap (LA, Seattle) that are not in `shops.csv`.
- Helper scripts: `fetch.py` (curl), `render.py` / `render_slow.py` (headless Chromium), `toast.py` / `grab.py` (stealth headless Chrome for Toast and other JS storefronts), `check.py` / `spot2.py` (re-fetch checks), `add.py`, `build.py` (regenerates both CSVs from `records.tsv`).

## City list
- The 15 cities already on the page (from `src/main.js` on main) are kept: San Francisco and Los Angeles (both CA), New York, Seattle, Boston, Denver, Chicago, Miami, Austin, Phoenix, Atlanta, Nashville, Detroit, Kansas City and Omaha.
- One city was added for each of the other 36 states, normally the largest city.
- Exceptions: Hartford CT was used instead of Bridgeport, and Richmond VA instead of Virginia Beach. In both cases the capital has the bigger coffee scene. Salt Lake City, Little Rock and Charleston WV are both the largest city and the capital.

## Method
1. Candidates came from web searches for "<city> coffee shop menu espresso drip prices" and neighborhood variants.
2. Every price was read from the shop's own website, or from its own online-ordering page: a Toast, Square or Clover storefront, or a PDF menu hosted on its own domain.
3. Yelp, Google, DoorDash, Uber Eats, Seamless, SinglePlatform, selbymenu, menutoeat, checkle and similar aggregators were skipped.
4. Each page was fetched live on 2026-11-30, with curl or a headless Chromium render, and the espresso and drip prices were read from it.
5. A small set of rows from the first batch came from search-index snapshots, and their live re-fetch was blocked. 6 such rows were excluded in the first pass. In the second pass The Grind Coffeehouse (Omaha) and Mr. West (Seattle) loaded in stealth Chrome with the recorded prices and are now included. These 4 remain in `shops.csv` with `in_stats=no` and are excluded from all statistics:
   - Mazarine Coffee (SF)
   - Avalon Bakery (Detroit)
   - Corner Coffee (Miami)
   - MFG Coffee (Phoenix)
6. Shops with no visible prices were skipped. So were prices that couldn't be tied to an item without doubt, for example layouts where it was unclear whether the price came before or after the item name.
7. If a price wasn't captured, that field is left blank. Nothing was estimated.

## Second pass (2026-11-30)
- Toast storefronts return an empty JS shell to curl and often rendered blank in plain headless Chromium. `toast.py` uses the installed Chrome channel with automation flags hidden and waits until "$x.xx" prices appear; nearly every Toast page then loaded. Item/price pairings that were not clear in the compact view were re-read in context with `grab.py`.
- Extra searches ran for every city (e.g. "<city> coffee shop toasttab order espresso drip coffee", Square/Clover variants, roaster cafés, neighborhood names), thinnest cities first. Each candidate was checked against `records.tsv` to avoid duplicates; second locations of a brand already listed for a city were skipped.
- 140 rows have `verify = live fetch (headless Chrome render)`; these are mostly Toast storefronts (`order.toasttab.com`, `toast.app`, `*.toast.site`) plus a few own-domain ordering sites. The Toast pages are the shop's own ordering storefront; for most of them I did not separately confirm the link from a standalone shop website.
- Skipped in the second pass: suburbs outside the city (South Burlington, West Des Moines additions, Bon Air, Chesterfield, Miami Shores), a comedy club, a hotel café with Starbucks-style sizing, Land of a Thousand Hills / Citizens / Green Beans (multi-state brands), promo-only prices ($2 National Coffee Day drip), size-base prices such as "$1.00+" or "$1.50+" that are clearly add-on bases, and any page where the price could not be tied to the item (e.g. Boise Pie Co. puts the price before the item name).
- Cities were capped at 10; extra verified shops went to `overflow.tsv`.

## Choosing the price
- **Espresso:** the price of the base espresso item.
  - `espresso_size` records what the page says: single, double/doppio, a size in oz, or "unspecified".
  - When a page lists both single and double, the single (smaller) price is recorded and the double is noted.
- **Drip:** the 12 oz price when a 12 oz size is labelled.
  - Otherwise it's the one-size price, or the smallest size ("smallest of 3", "$X+"). This is noted in `drip_size`.

## Re-fetch checks
- **Snapshot re-verification:**
  - 41 first-batch rows were re-fetched.
  - 34 were confirmed live, either automatically or by a curl read.
  - 6 couldn't be re-fetched and are excluded from the stats.
- **Random spot-check (first pass):** 10 random rows were re-fetched (seed 20261130).
  - In all 10, the recorded espresso price and drip price both appear on the live page. Chronic Coffee has no drip value, so only its espresso was checked.
  - The check looks for the price on the page. Which item each price belongs to was decided by reading the page.
- **Random spot-check (second pass):** 10 random second-pass rows (seed 1130, `spot2.py`) were re-rendered with `toast.py`; all 10 showed the recorded espresso and drip prices next to the same items (`check-rand2.json`). A plain Chrome re-render without the stealth settings got a 266-character block page for all 10, which is why `toast.py` is the tool of record for Toast pages.

## Caveats
- **Coverage shortfall:** 310 shops pass the check across all 51 cities. 4 cities reached 10 (Los Angeles, San Francisco, Atlanta, Seattle); 47 are under 10. Thinnest: Burlington VT 2, Charleston WV 2, Anchorage 3, Cheyenne 3, then Hartford, Des Moines, Jackson, Billings, Newark and Fargo at 4. In those cities most shops post prices only on aggregators, Instagram or in-store boards, or their storefronts are not accepting online orders and show no menu (Mission Coffee AK, Central Cafe WY, Gather 22 IN, One Sixth AZ, The Nomad WI, Root Cafe AR).
- **Mixed espresso sizes:** across 282 espresso prices, 83 are explicitly double/doppio (median $3.50), 35 explicitly single (median $2.75), and 164 don't say (median $3.50). Means mix singles and doubles, so they are not an exact like-for-like "solo espresso" price.
- **"From" prices:** many Toast items show "$X+" (base price before size or milk options). These are recorded as the smallest size and labelled in `drip_size` / `espresso_size`.
- **Mixed drip sizes:** some are 8 oz, 10 oz, 16 oz or the smallest unlabelled size, not 12 oz. See `drip_size`.
- **Tax and surcharges:** all prices are menu prices before sales tax and tip, except Clarity Coffee OKC, whose page says prices include tax. Some shops add surcharges, for example Sawada Chicago adds 3.25%. Online-storefront prices can be slightly higher than in-store.
- **Chains:** no national chains are included. Local multi-unit groups are marked in `chain_flag`; small multi-state groups are flagged too (E+ROSE TN/GA, Two Hands, Dancing Goats/Batdorf & Bronson, Board and Brew, Madcap, Early Bird, City Brew).
- **Not all are coffee shops:** a few rows are bakeries, bagel/donut shops or restaurants with a café menu (noted in `notes`).
- **Metro, not city limits:** a few shops sit in the metro area rather than the city itself: Primary (La Vista), GROU (Coral Gables), Valley Coffee (Homewood), Blackberry Market (North Little Rock), PerKup Cafe (West Des Moines), Point Break and Dawn Patrol (James Island), Spiller Park Toco Hills (DeKalb County, Atlanta mailing address) and Cayo Esquivel (Miami 33155 mailing address). Each is noted in `notes`.
- **Outliers kept as published:**
  - Primary Coffee Omaha espresso, $1.00
  - Thieves Indianapolis espresso, $1.25
  - City Grind Anchorage doppio, $1.75
  - Blue Copper SLC flat $2 pricing
  - Kaimana Farm Cafe Honolulu espresso, $6.00
  - Breadbelly SF drip, $6.00

## Per-city counts and medians (in_stats rows)
| City | Shops | Espresso median | Drip median |
|---|---|---|---|
| Birmingham, AL | 5 | 3.50 | 3.35 |
| Anchorage, AK | 3 | 2.50 | 2.88 |
| Phoenix, AZ | 5 | 3.50 | 3.75 |
| Little Rock, AR | 5 | 3.50 | 3.00 |
| Los Angeles, CA | 10 | 3.88 | 4.50 |
| San Francisco, CA | 10 | 4.00 | 3.88 |
| Denver, CO | 6 | 4.00 | 3.98 |
| Hartford, CT | 4 | 3.25 | 2.75 |
| Wilmington, DE | 6 | 3.00 | 3.50 |
| Miami, FL | 6 | 3.85 | 4.00 |
| Atlanta, GA | 10 | 3.62 | 3.50 |
| Honolulu, HI | 5 | 4.50 | 5.00 |
| Boise, ID | 7 | 3.25 | 3.00 |
| Chicago, IL | 9 | 3.25 | 3.20 |
| Indianapolis, IN | 8 | 2.75 | 3.12 |
| Des Moines, IA | 4 | 3.23 | 3.30 |
| Wichita, KS | 5 | 3.25 | 3.50 |
| Louisville, KY | 5 | 3.00 | 3.50 |
| New Orleans, LA | 6 | 4.00 | 3.40 |
| Portland, ME | 7 | 3.50 | 3.50 |
| Baltimore, MD | 7 | 3.50 | 3.50 |
| Boston, MA | 8 | 3.50 | 3.25 |
| Detroit, MI | 7 | 3.00 | 3.12 |
| Minneapolis, MN | 7 | 3.62 | 3.25 |
| Jackson, MS | 4 | 2.55 | 2.75 |
| Kansas City, MO | 6 | 2.50 | 3.12 |
| Billings, MT | 4 | 2.60 | 2.58 |
| Omaha, NE | 6 | 3.37 | 2.70 |
| Las Vegas, NV | 6 | 3.75 | 3.25 |
| Manchester, NH | 5 | 2.88 | 2.82 |
| Newark, NJ | 4 | 2.95 | 3.50 |
| Albuquerque, NM | 5 | 4.25 | 4.50 |
| New York, NY | 7 | 3.50 | 3.25 |
| Charlotte, NC | 7 | 3.50 | 3.50 |
| Fargo, ND | 4 | 3.62 | 3.50 |
| Columbus, OH | 5 | 3.00 | 2.90 |
| Oklahoma City, OK | 6 | 3.50 | 4.00 |
| Portland, OR | 8 | 3.62 | 3.38 |
| Philadelphia, PA | 7 | 3.25 | 3.08 |
| Providence, RI | 5 | 3.00 | 3.85 |
| Charleston, SC | 7 | 3.00 | 4.00 |
| Sioux Falls, SD | 5 | 4.00 | 3.75 |
| Nashville, TN | 8 | 3.88 | 4.00 |
| Austin, TX | 8 | 3.88 | 3.50 |
| Salt Lake City, UT | 6 | 3.00 | 2.75 |
| Burlington, VT | 2 | 3.00 | 3.00 |
| Richmond, VA | 7 | 3.00 | 2.85 |
| Seattle, WA | 10 | 4.30 | 4.00 |
| Charleston, WV | 2 | 3.25 | 3.50 |
| Milwaukee, WI | 8 | 3.50 | 3.48 |
| Cheyenne, WY | 3 | 2.95 | 2.62 |

National: espresso n=282, mean $3.43, median $3.50; drip n=280, mean $3.46, median $3.50.
