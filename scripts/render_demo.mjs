#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const work = resolve(root, '.demo-work');
const FPS = 25;
const playwrightPath = process.env.FD_PLAYWRIGHT_MODULE ?? '';
if (!playwrightPath) { console.error('Set FD_PLAYWRIGHT_MODULE to a Playwright module path.'); process.exit(1); }
const pw = await import(pathToFileURL(playwrightPath).href);
const { chromium } = pw;
const map = JSON.parse(readFileSync(resolve(root, 'docs/media/demo-captions.json'), 'utf8'));
const cues = map.cues;
const N = map.frames;
const take = JSON.parse(readFileSync(resolve(work, 'take/take.json'), 'utf8'));
const takePath = resolve(work, 'take/take.webm');
const audioPath = resolve(root, 'docs/media/demo-narration.mp3');
const renderDir = resolve(work, 'render');
const finalVideo = resolve(root, 'docs/media/demo.mp4');
const finalPoster = resolve(root, 'docs/media/poster.jpg');
rmSync(renderDir, { recursive: true, force: true });
mkdirSync(join(renderDir, 'rail/panels'), { recursive: true });
mkdirSync(join(renderDir, 'panels'), { recursive: true });

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, ...options });
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}
function dataUrl(path, mime) { return `data:${mime};base64,${readFileSync(path).toString('base64')}`; }
function markerFrame(path) {
  const result = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'crop=8:8:0:0,format=rgb24', '-frames:v', '120', '-f', 'rawvideo', '-'], { maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr.toString());
  const bytes = result.stdout; const count = Math.floor(bytes.length / 192); const magenta = [];
  for (let i = 0; i < count; i += 1) { const o = i * 192; if (bytes[o] > 200 && bytes[o + 1] < 80 && bytes[o + 2] > 200) magenta.push(i); }
  if (magenta.length < 3) throw new Error('take start marker not found');
  return magenta.at(-1) + 1;
}

const t0Frame = markerFrame(takePath);
const evidenceFrame = take.evidenceFrame;
const sourceFrames = evidenceFrame;
if (t0Frame + sourceFrames > 1700) throw new Error('take is too short');
const fontFraunces = dataUrl(resolve(root, 'docs/media/fonts/fraunces.woff2'), 'font/woff2');
const fontSans = dataUrl(resolve(root, 'docs/media/fonts/public-sans.woff2'), 'font/woff2');

const browser = await chromium.launch();
try {
  // Evidence panel (after narration turns to what sits behind the page).
  const evidenceHtml = readFileSync(resolve(root, 'scripts/demo_evidence.html'), 'utf8').replace('__FONT_FRAUNCES__', fontFraunces).replace('__FONT_SANS__', fontSans);
  const panelPage = await browser.newPage({ viewport: { width: 1320, height: 990 }, deviceScaleFactor: 1 });
  await panelPage.setContent(evidenceHtml, { waitUntil: 'load' });
  await panelPage.evaluate(() => document.fonts.ready);
  const evSize = await panelPage.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  if (evSize.w !== 1320 || evSize.h !== 990) throw new Error(`evidence panel overflow ${JSON.stringify(evSize)}`);
  await panelPage.screenshot({ path: join(renderDir, 'panels/evidence.png') });
  await panelPage.close();

  // Caption rail panels.
  const railTemplate = readFileSync(resolve(root, 'scripts/demo_rail.html.tpl'), 'utf8').replace('__FONT_FRAUNCES__', fontFraunces).replace('__FONT_SANS__', fontSans);
  const railPage = await browser.newPage({ viewport: { width: 440, height: 990 }, deviceScaleFactor: 1 });
  await railPage.setContent(railTemplate, { waitUntil: 'load' });
  await railPage.evaluate(() => document.fonts.ready);
  const items = cues.map((cue) => ({ index: 0, caption: cue.caption, section: cue.section, closing: cue.section === 8, start: cue.start, end: cue.end }));
  items.push({ index: items.length, caption: '', section: 8, closing: true, start: cues.at(-1).end, end: N });
  const concat = ['ffconcat version 1.0'];
  const log = [];
  for (const [i, item] of items.entries()) {
    await railPage.evaluate((data) => window.renderRail(data), item);
    const measured = await railPage.evaluate(() => window.measureRail());
    if (measured.caption !== item.caption) throw new Error(`rail caption mismatch ${i}`);
    if (measured.width !== 440 || measured.height !== 990) throw new Error(`rail overflow ${i}: ${JSON.stringify(measured)}`);
    if (measured.capRect.left < 28 || measured.capRect.right > 412 || measured.capRect.top < 300 || measured.capRect.bottom > 700) throw new Error(`caption outside safe area: ${item.caption} (${JSON.stringify(measured)})`);
    const name = `panels/${String(i).padStart(3, '0')}.png`;
    await railPage.screenshot({ path: join(renderDir, 'rail', name) });
    concat.push(`file ${name}`, `duration ${((item.end - item.start) / FPS).toFixed(3)}`);
    log.push({ ...item, png: name, fontSize: measured.fontSize, capRect: measured.capRect });
  }
  concat.push(`file panels/${String(items.length - 1).padStart(3, '0')}.png`);
  writeFileSync(join(renderDir, 'rail/captions.ffconcat'), concat.join('\n') + '\n');
  writeFileSync(join(renderDir, 'rail/rail-map.json'), JSON.stringify({ fps: FPS, frames: N, items: log }, null, 2) + '\n');
  await railPage.close();

  const args = ['-y', '-v', 'error', '-i', takePath];
  const evidenceFrames = N - evidenceFrame;
  args.push('-loop', '1', '-framerate', String(FPS), '-i', join(renderDir, 'panels/evidence.png'));
  const railIndex = 2;
  args.push('-f', 'concat', '-safe', '0', '-i', join(renderDir, 'rail/captions.ffconcat'));
  const audioIndex = 3;
  args.push('-i', audioPath);
  const filters = [];
  filters.push(`[0:v]trim=start_frame=${t0Frame}:end_frame=${t0Frame + sourceFrames},settb=1/25,setpts=N,fps=${FPS},scale=1320:990,setsar=1,format=yuv420p[v0]`);
  filters.push(`[1:v]trim=end_frame=${evidenceFrames},settb=1/25,setpts=N,fps=${FPS},scale=1320:990,setsar=1,format=yuv420p[v1]`);
  filters.push('[v0][v1]concat=n=2:v=1:a=0,trim=end_frame=' + N + ',setpts=PTS-STARTPTS[visual]');
  filters.push(`[${railIndex}:v]fps=${FPS},scale=440:990,setsar=1,format=yuv420p[rail]`);
  filters.push('[visual][rail]hstack=inputs=2:shortest=1,format=yuv420p[v]');
  args.push('-filter_complex', filters.join(';'), '-map', '[v]', '-map', `${audioIndex}:a:0`, '-af', 'apad=pad_dur=0.9,volume=3.5dB', '-t', (N / FPS).toFixed(3), '-r', String(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', '-metadata', 'title=Front Desk Agent — local test-mode demo', '-metadata', 'comment=Curtis Clone narration (ElevenLabs, eleven_multilingual_v2). 1320x990 local capture plus 440x990 caption rail. Synthetic test mode only.', finalVideo);
  run('ffmpeg', args);
  // Extract poster frame from the final film.
  const posterAt = cueTimeCheck('One click books').toFixed(2);
  run('ffmpeg', ['-y', '-v', 'error', '-ss', (Number(posterAt) + 3.9).toFixed(2), '-i', finalVideo, '-frames:v', '1', '-q:v', '2', finalPoster]);
  const hash = createHash('sha256').update(readFileSync(finalVideo)).digest('hex');
  writeFileSync(join(renderDir, 'edl.json'), JSON.stringify({ fps: FPS, frames: N, t0Frame, sourceFrames, evidenceFrame, evidenceFrames, t0: t0Frame / FPS, videoSha256: hash, railFonts: [...new Set(log.map((r) => r.fontSize))] }, null, 2) + '\n');
  const finalInfo = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate', '-of', 'json', finalVideo]);
  console.log(JSON.stringify({ ok: true, video: finalVideo, poster: finalPoster, frames: N, durationSeconds: N / FPS, t0Frame, evidenceFrame, railFonts: [...new Set(log.map((r) => r.fontSize))], sha256: hash, probe: JSON.parse(finalInfo) }, null, 2));
} finally {
  await browser.close();
}

function cueTimeCheck(caption) {
  const found = cues.find((c) => c.caption === caption);
  if (!found) throw new Error(`missing poster cue: ${caption}`);
  return found.startSeconds;
}
