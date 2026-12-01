const assert = require('node:assert/strict');
const { mkdir } = require('node:fs/promises');
const { chromium, devices } = require('playwright');

const base = process.argv[2];
const output = process.argv[3];

async function ready(target) {
  await target.getByRole('heading', { name: 'Coffee Tickers', exact: true }).waitFor();
  await target.locator('html').evaluate((element) => element.ownerDocument.fonts.ready);
}

async function checkWidth(target, expected) {
  const [width, scrollWidth] = await target.locator('html').evaluate((element) => [element.clientWidth, element.scrollWidth]);
  assert.equal(width, expected);
  assert.equal(scrollWidth, expected);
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

    const phone = await browser.newPage({ ...devices['Pixel 7'], viewport: { width: 390, height: 1360 },
      deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await phone.goto(`${base}#modeled-cities`);
    await ready(phone);
    await checkWidth(phone, 390);
    await phone.locator('#modeled-cities').evaluate((element) => element.scrollIntoView());
    await phone.screenshot({ path: `${output}/coffee-tickers-phone-390.png` });

    const embedded = await browser.newPage({ viewport: { width: 320, height: 1320 }, reducedMotion: 'reduce' });
    await embedded.setContent('<body style="margin:0"><iframe sandbox="allow-scripts allow-same-origin" title="Coffee Index" style="display:block;width:320px;height:1320px;border:0"></iframe></body>');
    await embedded.locator('iframe').evaluate((iframe, url) => { iframe.src = url; }, base);
    const frame = embedded.frameLocator('iframe');
    await ready(frame);
    await checkWidth(frame, 320);
    await frame.locator('.tickers__tape [data-symbol="USRT"]').click();
    await frame.getByText('No reported price for Oct 2025.').waitFor();
    const shopDirectory = frame.getByRole('region', { name: 'City shop menus' });
    await shopDirectory.getByText('Anchorage, AK', { exact: true }).click();
    await shopDirectory.getByRole('link', { name: 'City Grind Cafe' }).waitFor();
    await checkWidth(frame, 320);
    await shopDirectory.evaluate((element) => element.scrollIntoView());
    await embedded.screenshot({ path: `${output}/coffee-tickers-iframe-320.png` });
  } finally {
    await browser.close();
  }
}

capture().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
