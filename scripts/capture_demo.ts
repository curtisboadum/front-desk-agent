import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createFrontDeskServer } from '../src/server.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const playwrightPath = process.env.FD_PLAYWRIGHT_MODULE ?? '';
if (!playwrightPath) {
  console.error('Set FD_PLAYWRIGHT_MODULE to a Playwright module path (media capture is a local tool, not a repo dependency).');
  process.exit(1);
}
const pw = await import(pathToFileURL(playwrightPath).href);
const { chromium } = pw;

const delay = (ms: number) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
const shotDir = join(ROOT, 'docs', 'media', 'screenshots');
mkdirSync(shotDir, { recursive: true });
const videoWork = mkdtempSync(join(tmpdir(), 'fd-video-'));
const server = createFrontDeskServer({ seedDemo: true, port: 15950 });
const info = await server.listen(15950);
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1280, height: 780 },
  recordVideo: { dir: videoWork, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const errors: string[] = [];
page.on('pageerror', (error: Error) => errors.push(error.message));
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text());
});

async function waitForText(selector: string, text: string, timeout = 10_000): Promise<void> {
  await page.waitForFunction(
    ({ selector, text }) => (document.querySelector(selector)?.textContent ?? '').includes(text),
    { selector, text },
    { timeout },
  );
}

async function shot(name: string, holdMs: number): Promise<void> {
  await delay(holdMs);
  await page.screenshot({ path: join(shotDir, `${name}.png`), fullPage: true });
}

try {
  await page.goto(`${info.url}/demo/`, { waitUntil: 'networkidle' });
  await shot('01-landing', 9000);

  await page.click('[data-scenario="book-botox"]');
  await waitForText('#state-summary', 'SLOT_OFFERED');
  await shot('02-slot-offered', 5000);

  await page.locator('#slots button:not([disabled])').first().click();
  await waitForText('#state-summary', 'BOOKED');
  await shot('03-booked', 6000);

  await page.click('#tick-24h');
  await waitForText('#outbox', 'REMINDER_24H');
  await shot('04-reminder', 5000);

  await page.click('#reschedule');
  await waitForText('#outbox', 'RESCHEDULE_CONFIRMED');
  await shot('05-reschedule', 5000);

  await page.click('#cancel');
  await waitForText('#state-summary', 'CANCELLED');
  await shot('06-cancelled', 5000);

  await page.click('#new-conversation');
  await delay(1200);
  await page.click('[data-scenario="medical"]');
  await waitForText('#state-summary', 'HANDOFF_REQUIRED');
  await shot('07-medical-handoff', 6000);

  await page.click('#new-conversation');
  await delay(1200);
  await page.selectOption('#missed-service', 'SKIN_CONSULT');
  await page.click('#missed-call');
  await waitForText('#outbox', 'MISSED_CALL_TEXTBACK');
  await shot('08-missed-call', 5000);

  await page.click('#new-conversation');
  await delay(1200);
  await page.click('[data-scenario="unknown"]');
  await waitForText('#handoffs', 'UNKNOWN_AFTER_TWO_TURNS');
  await shot('09-unknown-handoff', 6000);

  await delay(6000);
  if (errors.length > 0) throw new Error(`browser errors: ${errors.join(' | ')}`);
  const video = page.video();
  await context.close();
  const webmPath = await video.path();
  const outPath = process.env.FD_DEMO_WEBM ?? join(ROOT, 'docs', 'media', 'demo-raw.webm');
  copyFileSync(webmPath, outPath);
  console.log(`captured screenshots in ${shotDir}`);
  console.log(`captured video ${outPath}`);
} finally {
  await browser.close().catch(() => {});
  await server.close();
  rmSync(videoWork, { recursive: true, force: true });
}
