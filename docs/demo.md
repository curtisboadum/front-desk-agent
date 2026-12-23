# Demo and media

## Recorded run

Everything in the media is a real capture of the local demo page talking to the test-mode server with synthetic data and seeded slots.

- Video: `docs/media/demo.mp4` — 100.56 s, 1760x990, 25 fps, H.264 + AAC, 6.0 MB. The frame is a 1320x990 live browser capture plus a 440x990 caption rail; the closing panel shows what is built now and the areas that still need work before production.
- Poster: `docs/media/poster.jpg`.
- Narration text: `docs/media/demo-narration.txt`.
- Narration audio: `docs/media/demo-narration.mp3`. Timing evidence: `docs/evidence/demo-audio.json` and `docs/evidence/demo-alignment.json`.
- Captions: `docs/media/demo.vtt` and `docs/media/demo-captions.json` — 76 cues, at most four words per cue, timed from the voiceover character alignment. Transcript: `docs/media/demo-transcript.txt`.
- Screenshots: `docs/media/screenshots/01-landing.png` through `09-unknown-handoff.png`.
- Static replay: `docs/index.html` (labelled "Recorded replay", works offline, no external assets).

## Walkthrough script

The film follows the same test-mode path as the product, then turns to the foundation and production path:

1. The after-hours gap and the test-mode boundary.
2. A botox filler request → service route → open slots → `SLOT_OFFERED`.
3. Click Book → `BOOKED` with `BOOKING_CONFIRMED` in the test inbox.
4. Tick 24h before → one `REMINDER_24H`, state `REMINDER_SCHEDULED`.
5. Reschedule → `RESCHEDULE_CONFIRMED`, old slot freed.
6. Cancel → `CANCELLED`, reminders suppressed.
7. Medical question → `HANDOFF_REQUIRED`, handoff ticket, no booking or advice.
8. Missed call simulator → `COLLECTING`, one `MISSED_CALL_TEXTBACK`.
9. Unknown twice → `ASK_SERVICE` then `HANDOFF_REQUIRED` (`UNKNOWN_AFTER_TWO_TURNS`).
10. Closing panel: "A working skeleton, ready to extend." It lists what is built now (78 tests, 28/28 evals, 0 forbidden outputs, 3/3 mutations killed, state machine, SQLite transactions, n8n workflows, test-mode page) and what still needs work before production: live telephony/SMS/WhatsApp delivery, production calendar, operator sign-in and access control, hosted database with backups, privacy/DPIA and clinical governance, and load testing/monitoring/on-call ownership.

## Capture and render

1. `node scripts/build_demo_audio.mjs` generates the single-request voiceover, alignment and timing evidence. Pass `--force` only for an approved re-record; the script refuses to overwrite an existing take by default.
2. `node scripts/build_demo_captions.mjs` builds the caption cues, VTT and transcript from the voiceover alignment and `docs/media/demo-sections.json`.
3. `FD_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/record_demo.mjs` starts the server on 127.0.0.1:15950, drives the real local demo page in Playwright, schedules each click against the voiceover cue timeline, and writes `.demo-work/take/take.webm` with the action log in `take.json`. Playwright is a local capture harness only (supplied via `FD_PLAYWRIGHT_MODULE`) and is not a repository dependency.
4. `FD_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node scripts/render_demo.mjs` builds the caption rail panels and closing panel, composites them with the take and the voiceover MP3, and writes `docs/media/demo.mp4` plus `docs/media/poster.jpg`. It uses local Fraunces and Public Sans fonts under `docs/media/fonts/` (OFL licences included).

The repo's offline `make verify` does not need Playwright, ffmpeg or audio. The recording and verification details are in `docs/evidence/demo-qa.md`.

## Local live demo

`make demo`, then open http://127.0.0.1:15900/demo/. The page is served by the local controller and never calls outside loopback. Every message and slot is synthetic and outbound messages stay in the test inbox.
