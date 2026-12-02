const assert = require('node:assert/strict');
const { mkdtemp, rm, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { chromium } = require(process.env.SMART_DOWNLOADER_PLAYWRIGHT || 'playwright');

async function run() {
  const profile = await mkdtemp(join(tmpdir(), 'smart-downloader-test-'));
  const extension = resolve(__dirname, '../extension');
  let browser;
  try {
    browser = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      executablePath: process.env.SMART_DOWNLOADER_CHROMIUM,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    const worker = browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker');
    const origin = `chrome-extension://${new URL(worker.url()).hostname}`;
    const page = browser.pages()[0];
    const popup = await browser.newPage();
    // Defaults to NASA's Apollo 11 archival footage.
    const videoId = process.env.SMART_DOWNLOADER_TEST_VIDEO || 'w4wx_3XOrns';
    assert.match(videoId, /^[\w-]{11}$/);
    const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const livePage = process.argv.includes('--live-page');
    const thumbnail = process.argv.includes('--thumbnail');
    if (!livePage) {
      await page.route('https://www.youtube.com/**', (route) => route.fulfill({
        contentType: 'text/html',
        body: `<title>YouTube test video</title><ytd-watch-metadata><div id="top-level-buttons-computed"></div></ytd-watch-metadata><div style="width:300px"><a href="/watch?v=${videoId}"><img alt="Video thumbnail" width="300" height="168"></a></div>`,
      }));
    }
    await popup.goto(`${origin}/popup.html`);
    await popup.getByRole('heading', { name: 'Ready to download' }).waitFor();
    const states = [];
    await popup.exposeFunction('recordDownloadState', (state) => states.push(state));
    await popup.evaluate(() => {
      const heading = document.querySelector('#heading');
      new MutationObserver(() => window.recordDownloadState(heading.dataset.state))
        .observe(heading, { attributes: true, attributeFilter: ['data-state'] });
    });
    const feedUrl = livePage
      ? 'https://www.youtube.com/results?search_query=NASA+Apollo+11+One+Small+Step+on+the+Moon+for+All+Mankind'
      : 'https://www.youtube.com/feed/subscriptions';
    await page.goto(livePage && !thumbnail ? videoUrl : feedUrl, { waitUntil: 'domcontentloaded' });
    const button = page.locator('#smart-downloader-button');
    if (!livePage && !thumbnail) {
      await button.waitFor({ state: 'detached' });
      await page.evaluate((id) => {
        history.pushState({}, '', `/shorts/${id}`);
        dispatchEvent(new Event('yt-navigate-finish'));
      }, videoId);
      await button.waitFor();
      assert.equal(await page.locator('#smart-downloader-button.smart-downloader-floating').count(), 1);
      await page.evaluate((id) => {
        history.pushState({}, '', `/watch?v=${id}`);
        dispatchEvent(new Event('yt-navigate-finish'));
      }, videoId);
      await page.locator('#top-level-buttons-computed #smart-downloader-button').waitFor();
    }

    await page.bringToFront();
    if (thumbnail) {
      await page.locator(`a[href*="${videoId}"] ~ .smart-downloader-thumbnail`).first().click();
      assert.equal(page.url(), feedUrl);
    } else {
      await button.click();
    }
    const quality = page.getByLabel('Video quality', { exact: true });
    assert.equal(await quality.inputValue(), 'best');
    const selected = process.env.SMART_DOWNLOADER_TEST_QUALITY;
    if (selected) {
      await quality.selectOption(selected, { timeout: 60_000 });
    }
    await page.getByRole('button', { name: 'Save MP4', exact: true }).click();
    await popup.locator('#heading[data-state]').waitFor({ timeout: 10_000 }).catch(async (error) => {
      const notice = await page.locator('#smart-downloader-notice').textContent({ timeout: 1000 }).catch(() => '');
      throw new Error(notice || 'No download progress appeared.', { cause: error });
    });
    const terminal = popup.locator('#heading[data-state="complete"], #heading[data-state="error"]');
    await terminal.waitFor({ timeout: 180_000 });
    const state = await terminal.getAttribute('data-state');
    const detail = await popup.locator('#detail').textContent();
    assert.equal(state, 'complete', detail);
    if (selected) assert.ok(detail.endsWith(` [${selected}p].mp4`), detail);
    assert.ok(states.includes('starting'), states.join(', '));
    assert.ok((await stat(detail)).size > 0);
    await popup.reload();
    await popup.getByRole('heading', { name: 'Saved to your computer' }).waitFor();
    process.stdout.write(`Observed ${[...new Set(states)].join(', ')}. Saved ${detail}\n`);
  } finally {
    await browser?.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
