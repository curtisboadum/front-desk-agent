#!/usr/bin/env node
// Record the Front Desk Agent demo take at 1320x990, with UI actions scheduled
// against the ElevenLabs narration cue timeline.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const work = resolve(root, '.demo-work');
const captions = JSON.parse(readFileSync(resolve(root, 'docs/media/demo-captions.json'), 'utf8'));
const cues = captions.cues;
const FPS = 25;
const SIZE = { width: 1320, height: 990 };
const playwrightPath = process.env.FD_PLAYWRIGHT_MODULE ?? '';
if (!playwrightPath) { console.error('Set FD_PLAYWRIGHT_MODULE to a Playwright module path (media capture is a local tool, not a repo dependency).'); process.exit(1); }
const pw = await import(pathToFileURL(playwrightPath).href);
const { chromium } = pw;
const { createFrontDeskServer } = await import(pathToFileURL(resolve(root, 'src/server.ts')).href);

const cueTime = (text) => {
  const cue = cues.find((c) => c.caption.includes(text));
  if (!cue) throw new Error(`missing cue: ${text}`);
  return cue.startSeconds;
};
const cueStart = (exact) => {
  const cue = cues.find((c) => c.caption === exact);
  if (!cue) throw new Error(`missing exact cue: ${exact}`);
  return cue.startSeconds;
};
const sectionStart = (n) => cues.find((c) => c.section === n).startSeconds;
const evidenceFrame = Math.round(sectionStart(8) * FPS);

const takeDir = resolve(work, 'take');
rmSync(takeDir, { recursive: true, force: true });
mkdirSync(takeDir, { recursive: true });
const server = createFrontDeskServer({ seedDemo: true, port: 15950 });
const info = await server.listen(15950);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, locale: 'en-GB', reducedMotion: 'reduce', colorScheme: 'light', recordVideo: { dir: takeDir, size: SIZE } });
const page = await context.newPage();
const video = page.video();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const actions = [];

const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitText(selector, text, timeout = 10000) {
  await page.waitForFunction(({ selector, text }) => (document.querySelector(selector)?.textContent ?? '').includes(text), { selector, text }, { timeout });
}
let t0 = 0;
async function at(seconds, name, fn) {
  const target = t0 + seconds * 1000;
  const wait = target - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  const lateMs = Math.round((Date.now() - target) * 10) / 10;
  const row = { name, at: seconds, lateMs, startedAt: new Date().toISOString() };
  actions.push(row);
  if (lateMs > 400) console.warn(`timing warning: ${name} late ${lateMs} ms`);
  await fn();
  row.finishedAt = new Date().toISOString();
}

async function injectStage() {
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = `
      .wrap { padding-top: 32px; padding-bottom: 22px; }
      header.top { padding-bottom: 13px; }
      .notice { margin: 11px 0 16px; }
      footer { margin-top: 14px; }
      .fd-focus { outline: 3px solid #0f6b5c !important; outline-offset: 3px !important; box-shadow: 0 0 0 9px rgba(15,107,92,.16), 0 16px 34px rgba(15,107,92,.16) !important; border-radius: 12px; transition: box-shadow .25s ease, outline-color .25s ease; }
      #fd-cursor { position: fixed; left: 0; top: 0; width: 28px; height: 28px; z-index: 2147483646; pointer-events: none; opacity: 0; transition: transform .42s cubic-bezier(.2,.8,.2,1), opacity .2s ease; filter: drop-shadow(0 3px 5px rgba(0,0,0,.28)); }
      #fd-cursor svg { width: 28px; height: 28px; display: block; }
      #fd-scene-tag { position: fixed; left: 38px; bottom: 28px; z-index: 2147483645; background: rgba(23,33,29,.9); color: #fffaf0; font: 700 13px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif; letter-spacing: .11em; text-transform: uppercase; padding: 10px 14px; border-radius: 999px; opacity: 0; transition: opacity .25s ease; }
    `;
    document.head.appendChild(style);
    const cursor = document.createElement('div');
    cursor.id = 'fd-cursor';
    cursor.innerHTML = '<svg viewBox="0 0 28 28"><path d="M4 3L23 12.2l-8.3 2.1-3.9 7.9z" fill="#fffdf8" stroke="#17211d" stroke-width="2.2" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cursor);
    const tag = document.createElement('div');
    tag.id = 'fd-scene-tag';
    tag.textContent = 'Local test mode · synthetic data';
    document.body.appendChild(tag);
  });
}
async function focus(selector, showTag = '') {
  await page.evaluate(({ selector, showTag }) => {
    document.querySelectorAll('.fd-focus').forEach((el) => el.classList.remove('fd-focus'));
    const el = document.querySelector(selector);
    if (el) {
      el.classList.add('fd-focus');
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const tag = document.getElementById('fd-scene-tag');
    if (tag) { tag.textContent = showTag; tag.style.opacity = showTag ? '1' : '0'; }
  }, { selector, showTag });
}
async function moveCursor(selector) {
  await page.evaluate((selector) => {
    const el = document.querySelector(selector);
    const cursor = document.getElementById('fd-cursor');
    if (!el || !cursor) return;
    const r = el.getBoundingClientRect();
    const x = Math.max(18, Math.min(innerWidth - 18, r.left + r.width / 2));
    const y = Math.max(18, Math.min(innerHeight - 18, r.top + r.height / 2));
    cursor.style.opacity = '1';
    cursor.style.transform = `translate(${x - 4}px, ${y - 2}px)`;
  }, selector);
}
async function click(selector) {
  await page.locator(selector).click();
}

try {
  await page.goto(`${info.url}/demo/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await injectStage();
  await moveCursor('.brand h1');
  // Pre-roll marker at the frame corner; voice timeline t=0 starts after it disappears.
  await page.evaluate(() => {
    const marker = document.createElement('div');
    marker.id = '__t0_marker';
    marker.style.cssText = 'position:fixed;left:0;top:0;width:24px;height:24px;background:#ff00ff;z-index:2147483647';
    document.documentElement.appendChild(marker);
  });
  await page.waitForTimeout(650);
  await page.evaluate(() => document.getElementById('__t0_marker')?.remove());
  t0 = Date.now();

  // Section 1: the gap, the product, the test-mode boundary.
  await at(1.2, 'focus-brand', () => focus('.brand h1', 'Local test mode · synthetic data'));
  await at(9.05, 'focus-intro', () => focus('.brand', 'After-hours front desk'));
  await at(11.1, 'focus-notice', () => focus('.notice', 'Every value is synthetic'));
  await at(14.45, 'clear-intro-focus', () => focus('.layout', ''));

  // Section 2: request -> route -> slot -> book -> test inbox.
  const sec2 = sectionStart(2);
  await at(sec2 - 0.5, 'cursor-book-botox', () => moveCursor('[data-scenario="book-botox"]'));
  await at(sec2, 'click-book-botox', async () => { await click('[data-scenario="book-botox"]'); await waitText('#state-summary', 'SLOT_OFFERED'); });
  await at(19.1, 'focus-conversation', () => focus('.panel.chat', 'Request → service route → slots'));
  await at(cueStart('and offers only open') - 0.3, 'focus-slots', () => focus('#slots', 'Only available slots are offered'));
  const oneClick = cueStart('One click books');
  await at(oneClick - 0.5, 'cursor-book-slot', () => moveCursor('#slots button:not([disabled])'));
  await at(oneClick, 'click-book-slot', async () => { await page.locator('#slots button:not([disabled])').first().click(); await waitText('#state-summary', 'BOOKED'); });
  await at(26.3, 'focus-state-booked', () => focus('.panel.state', 'BOOKED · local state written'));
  await at(cueStart('The confirmation') - 0.2, 'focus-outbox-booked', () => focus('#outbox', 'Test inbox · no real phone'));

  // Section 3: one reminder.
  const remind = sectionStart(3);
  await at(remind - 0.55, 'cursor-tick-24h', () => moveCursor('#tick-24h'));
  await at(remind + 0.12, 'click-tick-24h', async () => { await click('#tick-24h'); await waitText('#outbox', 'REMINDER_24H'); });
  await at(remind + 1.0, 'focus-outbox-reminder', () => focus('#outbox', 'One reminder · deduplicated'));

  // Section 4: reschedule, cancel.
  const resched = cueStart('Rescheduling moves');
  await at(resched - 0.55, 'cursor-reschedule', () => moveCursor('#reschedule'));
  await at(resched + 0.1, 'click-reschedule', async () => { await click('#reschedule'); await waitText('#outbox', 'RESCHEDULE_CONFIRMED'); });
  await at(resched + 0.85, 'focus-state-rescheduled', () => focus('.panel.state', 'Rescheduled · old slot freed'));
  const cancelAt = cueStart('Cancelling frees the slot');
  await at(cancelAt - 0.8, 'cursor-cancel', () => moveCursor('#cancel'));
  await at(cancelAt - 0.1, 'click-cancel', async () => { await click('#cancel'); await waitText('#state-summary', 'CANCELLED'); });
  await at(cancelAt + 0.45, 'focus-state-cancelled', () => focus('.panel.state', 'Cancelled · reminders suppressed'));

  // Section 5: medical guardrail -> handoff.
  await at(sectionStart(5) - 0.5, 'new-conversation-medical', async () => { await click('#new-conversation'); await delay(450); });
  const medAt = cueStart('A medical question');
  await at(medAt - 0.5, 'cursor-medical', () => moveCursor('[data-scenario="medical"]'));
  await at(medAt + 0.08, 'click-medical', async () => { await click('[data-scenario="medical"]'); await waitText('#state-summary', 'HANDOFF_REQUIRED'); });
  await at(medAt + 1.2, 'focus-chat-medical', () => focus('.panel.chat', 'Medical question → no advice'));
  await at(cueStart('The guardrail stops') + 0.05, 'focus-state-handoff', () => focus('.panel.state', 'HANDOFF_REQUIRED'));
  await at(cueStart('a handoff ticket,') - 0.05, 'focus-handoff-ticket', () => focus('#handoffs', 'Handoff ticket created'));

  // Section 6: missed call -> one text-back.
  await at(sectionStart(6) - 0.75, 'new-conversation-missed', async () => { await page.selectOption('#missed-service', 'SKIN_CONSULT'); await click('#new-conversation'); await delay(450); });
  const missedAt = sectionStart(6);
  await at(missedAt - 0.45, 'cursor-missed-call', () => { moveCursor('#missed-call'); });
  await at(missedAt + 0.05, 'click-missed-call', async () => { await click('#missed-call'); await waitText('#outbox', 'MISSED_CALL_TEXTBACK'); });
  await at(missedAt + 0.85, 'focus-outbox-missed', () => focus('#outbox', 'Missed call → one text-back'));

  // Section 7: unclear twice -> clarify once -> person.
  await at(sectionStart(7) - 0.8, 'new-conversation-unknown', async () => { await click('#new-conversation'); await delay(450); });
  const unkAt = sectionStart(7);
  await at(unkAt - 0.45, 'cursor-unknown', () => moveCursor('[data-scenario="unknown"]'));
  await at(unkAt + 0.05, 'click-unknown', async () => { await click('[data-scenario="unknown"]'); await waitText('#handoffs', 'UNKNOWN_AFTER_TWO_TURNS'); });
  await at(unkAt + 0.7, 'focus-chat-unknown', () => focus('.panel.chat', 'Unclear twice → clarify once'));
  await at(cueStart('then a person takes') - 0.05, 'focus-handoff-unknown', () => focus('#handoffs', 'Then a person takes over'));

  // Keep the take rolling through the evidence cut point.
  const endAt = sectionStart(8) + 0.6;
  await at(endAt, 'finish-take', async () => { await delay(100); });
  if (errors.length) throw new Error(`browser errors: ${errors.join(' | ')}`);
  const webm = await video.path();
  await context.close();
  await browser.close();
  await server.close();
  const saved = resolve(takeDir, 'take.webm');
  copyFileSync(webm, saved);
  writeFileSync(resolve(takeDir, 'take.json'), JSON.stringify({ fps: FPS, size: SIZE, evidenceSection: 8, evidenceAtSeconds: sectionStart(8), evidenceFrame, captionsFile: 'docs/media/demo-captions.json', actions }, null, 2) + '\n');
  console.log(JSON.stringify({ ok: true, webm: saved, evidenceFrame, evidenceAtSeconds: sectionStart(8), actions: actions.length, lateMaxMs: Math.max(...actions.map((a) => Math.abs(a.lateMs))) }, null, 2));
} catch (error) {
  console.error(error);
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
  rmSync(takeDir, { recursive: true, force: true });
  process.exit(1);
}
