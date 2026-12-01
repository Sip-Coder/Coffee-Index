const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const { chromium, devices } = require('playwright');

const base = process.argv[2];
const output = process.argv[3];
const comparisonBase = process.argv[4];

async function ready(target) {
  await target.getByRole('heading', { name: 'Coffee Tickers', exact: true }).waitFor();
  await target.locator('html').evaluate((element) => element.ownerDocument.fonts.ready);
}

async function checkWidth(target, expected) {
  const [width, scrollWidth] = await target.locator('html').evaluate((element) => [element.clientWidth, element.scrollWidth]);
  assert.equal(width, expected);
  assert.equal(scrollWidth, expected);
}

async function captureFreshness(page, url, phase, width) {
  await page.goto(url);
  await ready(page);
  await checkWidth(page, width);
  for (const [subject, boardId, symbol] of [
    ['city', 'city-board', 'BHM'],
    ['usrt', 'ticker-board', 'USRT'],
  ]) {
    const board = page.locator(`#${boardId}`);
    const row = board.locator(`[data-board-symbol="${symbol}"]`);
    await row.getByRole('button').click();
    const subjectElement = subject === 'city' ? page.locator('#city-board-detail') : row;
    await subjectElement.evaluate((element) => {
      window.scrollTo({ top: window.scrollY + element.getBoundingClientRect().top - 16, behavior: 'instant' });
    });
    const bounds = await subjectElement.boundingBox();
    assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height, `${symbol} must fit in the captured frame`);
    const rowBounds = await row.boundingBox();
    assert.ok(rowBounds.y >= 0 && rowBounds.y + rowBounds.height <= page.viewportSize().height,
      `${symbol} row must fit in the captured frame`);
    await page.screenshot({ path: `${output}/stale-${phase}-${subject}-${width}.png` });
  }
}

async function checkCitySort(target, width, screenshots) {
  const board = target.getByRole('region', { name: 'City cafe prices' });
  const select = board.getByRole('combobox', { name: 'Sort cities' });
  const description = await board.locator('#city-sort-description').textContent();
  assert.match(description, /espresso price \(\$\/cup\)/);
  const size = await select.boundingBox();
  assert.ok(size.width >= 44 && size.height >= 44, 'The sort control must be at least 44 × 44 CSS pixels');
  const hasOverlappingText = await board.locator('[data-board-symbol]').evaluateAll((rows) =>
    rows.some((row) => {
      const town = row.querySelector('.tickers__label');
      const range = document.createRange();
      range.selectNodeContents(town);
      return range.getBoundingClientRect().right > row.querySelector('.tickers__quote').getBoundingClientRect().left;
    }));
  assert.equal(hasOverlappingText, false, 'Town names must fit beside their quotes');

  const readRows = () => board.locator('[data-board-symbol]').evaluateAll((rows) =>
    rows.map((row) => {
      const text = row.querySelector('.tickers__number').textContent;
      return {
        symbol: row.dataset.boardSymbol,
        town: row.querySelector('.tickers__label').textContent,
        price: text === '—' ? null : Number(text.replaceAll(',', '')),
        lowSample: Boolean(row.querySelector('.tickers__low-sample')),
        selected: row.querySelector('.tickers__pick').getAttribute('aria-pressed'),
      };
    }));
  assert.equal(await select.inputValue(), 'default');
  const original = await readRows();
  assert.ok(original.some(({ lowSample }) => lowSample), 'Expected low-sample cities in the preview');
  const byTown = (a, b) => a.town.localeCompare(b.town, 'en-US');
  const byPrice = (a, b, direction) => {
    if (a.price === null || b.price === null) {
      return Number(a.price === null) - Number(b.price === null) || byTown(a, b);
    }
    return direction * (a.price - b.price) || byTown(a, b);
  };
  for (const [order, compare, header, state] of [
    ['az', byTown, 'Town', 'ascending'],
    ['high', (a, b) => byPrice(a, b, -1), 'Espresso price', 'descending'],
    ['low', (a, b) => byPrice(a, b, 1), 'Espresso price', 'ascending'],
  ]) {
    // Native select navigation should change the order and keep keyboard focus.
    await select.press('ArrowDown');
    assert.equal(await select.inputValue(), order);
    assert.equal(await select.evaluate((element) => element === document.activeElement), true);
    assert.deepEqual(await readRows(), [...original].sort(compare));
    assert.equal(await board.getByRole('columnheader', { name: header, exact: true }).getAttribute('aria-sort'), state);
    assert.equal(await board.locator('[aria-sort]').count(), 1);
    await checkWidth(target, width);
    if (screenshots) {
      await board.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await target.screenshot({ path: `${screenshots}/city-sort-${order}-${width}.png` });
    }
  }
  await select.selectOption('default');
  assert.deepEqual(await readRows(), original);
  assert.equal(await board.locator('[aria-sort]').count(), 0);
}

async function capture() {
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.PREVIEW_CHROMIUM });
  try {
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 1680 }, reducedMotion: 'reduce' });
    await desktop.goto(base);
    await ready(desktop);
    await checkWidth(desktop, 1440);
    await desktop.screenshot({ path: `${output}/coffee-tickers-desktop-1440.png` });
    await checkCitySort(desktop, 1440, output);

    const phone = await browser.newPage({ ...devices['Pixel 7'], viewport: { width: 390, height: 1360 },
      deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await phone.goto(`${base}#modeled-cities`);
    await ready(phone);
    await checkWidth(phone, 390);
    await phone.locator('#modeled-cities').evaluate((element) => element.scrollIntoView());
    await phone.screenshot({ path: `${output}/coffee-tickers-phone-390.png` });
    await checkCitySort(phone, 390, output);

    const tablet = await browser.newPage({ viewport: { width: 768, height: 1160 }, hasTouch: true,
      deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await tablet.goto(base);
    await ready(tablet);
    await checkCitySort(tablet, 768, output);

    const embedded = await browser.newPage({ viewport: { width: 320, height: 1320 }, reducedMotion: 'reduce' });
    await embedded.setContent('<body style="margin:0"><iframe sandbox="allow-scripts allow-same-origin" title="Coffee Index" style="display:block;width:320px;height:1320px;border:0"></iframe></body>');
    await embedded.locator('iframe').evaluate((iframe, url) => { iframe.src = url; }, base);
    const frame = embedded.frameLocator('iframe');
    await ready(frame);
    await checkWidth(frame, 320);
    await checkCitySort(frame, 320);
    await frame.locator('.tickers__tape [data-symbol="USRT"]').click();
    await frame.getByText('No reported price for Oct 2025.').waitFor();
    const shopDirectory = frame.getByRole('region', { name: 'City shop menus' });
    await shopDirectory.getByText('Anchorage, AK', { exact: true }).click();
    await shopDirectory.getByRole('link', { name: 'City Grind Cafe' }).waitFor();
    await checkWidth(frame, 320);
    await shopDirectory.evaluate((element) => element.scrollIntoView());
    await embedded.screenshot({ path: `${output}/coffee-tickers-iframe-320.png` });
    if (comparisonBase) {
      for (const [page, width, height] of [[phone, 390, 1200], [desktop, 1440, 900]]) {
        await page.setViewportSize({ width, height });
        await captureFreshness(page, comparisonBase, 'before', width);
        await captureFreshness(page, base, 'after', width);
      }
    }
  } finally {
    await browser.close();
  }
}

capture().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
