#!/usr/bin/env node
// Build <=4-word caption cues from the ElevenLabs character alignment and the
// section texts. No caption text is timed by a separate ASR pass.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const aligned = JSON.parse(readFileSync(resolve(root, 'docs/evidence/demo-alignment.json'), 'utf8'));
const audioEvidence = JSON.parse(readFileSync(resolve(root, 'docs/evidence/demo-audio.json'), 'utf8'));
const sections = JSON.parse(readFileSync(resolve(root, 'docs/media/demo-sections.json'), 'utf8'));
const x = aligned.alignment;
const s = x.characters.join('');
const FPS = 25;
const tailSeconds = 0.8;
const audioDuration = Number(audioEvidence.file.durationSeconds);
const N = Math.ceil((audioDuration + tailSeconds) * FPS);

function groupText(text) {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const cues = [];
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).filter(Boolean);
    let i = 0;
    while (i < words.length) {
      let take = 0;
      while (take < Math.min(4, words.length - i)) {
        const candidate = words.slice(i, i + take + 1).join(' ');
        if (take > 0 && candidate.length > 25) break;
        take += 1;
      }
      take = Math.max(1, take);
      if (take > 1 && (words.length - i) > take) {
        for (let k = take; k >= 2; k -= 1) {
          const last = words[i + k - 1].replace(/[”"')]$/, '');
          if (!/^(and|or|but|to|of|the|a|an|in|on|for|with|at|by|from|that|which|is|are|as)$/i.test(last)) { take = k; break; }
        }
      }
      cues.push(words.slice(i, i + take).join(' '));
      i += take;
    }
  }
  return cues;
}

const joined = sections.map((sec) => sec.text.trim().replace(/\s+/g, ' ')).join(' ');
if (joined !== s) throw new Error('section texts do not match the ElevenLabs alignment text');
const cues = [];
let q = 0;
for (const sec of sections) {
  for (const part of groupText(sec.text.trim().replace(/\s+/g, ' '))) {
    const st = x.character_start_times_seconds[q];
    const en = x.character_end_times_seconds[q + part.length - 1];
    if (part !== s.slice(q, q + part.length)) throw new Error(`cue out of alignment: ${part}`);
    q += part.length + 1;
    const words = part.split(/\s+/);
    if (words.length > 4) throw new Error(`caption exceeds four words: ${part}`);
    cues.push({ t0: Number(st.toFixed(3)), t1: Number(en.toFixed(3)), group: sec.section, section: sec.section, caption: part, start: Math.max(0, Math.round(st * FPS) - 2), words: words.length });
  }
}
const mins = cues.map((cue) => Math.max(18, Math.min(27, Math.round(((cue.caption.length + 1) * FPS) / 22.5))));
for (let sweep = 0; sweep < 26; sweep += 1) {
  for (let i = 0; i < cues.length - 1; i += 1) {
    const a = cues[i]; const b = cues[i + 1];
    const late = mins[i] - (b.start - a.start);
    if (late > 0) {
      const gap = i ? Math.max(0, a.start - cues[i - 1].start - mins[i - 1]) : 0;
      const shift = Math.min(gap, Math.ceil(late * 0.5));
      a.start -= shift; b.start += late - shift;
    }
  }
}
for (let j = 0; j < cues.length; j += 1) {
  const c = cues[j];
  c.end = j + 1 < cues.length ? cues[j + 1].start : N - 8;
  if (!(c.end > c.start)) throw new Error(`invalid cue duration: ${c.caption}`);
  c.startSeconds = Number((c.start / FPS).toFixed(3));
  c.endSeconds = Number((c.end / FPS).toFixed(3));
}
const offsets = cues.map((c) => ({ offset: Number((c.start / FPS - c.t0).toFixed(3)), caption: c.caption }));
const maxOffset = offsets.reduce((best, row) => (Math.abs(row.offset) > Math.abs(best.offset) ? row : best), offsets[0]);
const minDuration = Math.min(...cues.map((c) => c.end - c.start)) / FPS;
const map = { fps: FPS, audioDuration, tailSeconds, frames: N, durationSeconds: N / FPS, cues, minDurationSeconds: Number(minDuration.toFixed(2)), maxOffset };
writeFileSync(resolve(root, 'docs/media/demo-captions.json'), JSON.stringify(map, null, 2) + '\n');

function stamp(frame) {
  const totalMs = frame * 40;
  const minutes = Math.floor(totalMs / 60000);
  const rest = totalMs - minutes * 60000;
  const seconds = Math.floor(rest / 1000);
  const millis = rest % 1000;
  return `00:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
const vtt = ['WEBVTT', ''];
for (const c of cues) vtt.push(stamp(c.start) + ' --> ' + stamp(c.end), c.caption, '');
writeFileSync(resolve(root, 'docs/media/demo.vtt'), vtt.join('\n'));

const transcript = ['Front Desk Agent demo: transcript', '', 'Curtis Clone narration (ElevenLabs). Local test mode. Synthetic data only.', ''];
let lastGroup = 0;
for (const c of cues) {
  if (c.group !== lastGroup) {
    if (lastGroup) transcript.push('');
    transcript.push(`[${stamp(c.start).slice(3, 8)}]`);
    lastGroup = c.group;
  }
  transcript.push(`  ${c.caption}`);
}
writeFileSync(resolve(root, 'docs/media/demo-transcript.txt'), transcript.join('\n') + '\n');
console.log(JSON.stringify({ frames: N, durationSeconds: N / FPS, cues: cues.length, maxWords: Math.max(...cues.map((c) => c.words)), minDurationSeconds: map.minDurationSeconds, maxOffset }, null, 2));
