# Demo and media

## Recorded run

Everything in the media is a real capture of the local demo page talking to the test-mode server with synthetic data and seeded slots.

- Video: `docs/media/demo.mp4` — 68.3 s, 1280x720, 25 fps, H.264 + AAC, 2.9 MB.
- Poster: `docs/media/poster.jpg`.
- Narration text: `docs/media/demo-narration.txt` (macOS `say`, voice Daniel, rate 194).
- Screenshots: `docs/media/screenshots/01-landing.png` through `09-unknown-handoff.png`.
- Static replay: `docs/index.html` (labelled "Recorded replay", works offline, no external assets).

## Walkthrough script

1. Landing page with test-mode banner and seeded slots.
2. Book botox filler → `SLOT_OFFERED` with `OFFER_SLOTS`.
3. Click Book → `BOOKED` with `BOOKING_CONFIRMED` and scheduled reminders.
4. Tick 24h before → one `REMINDER_24H`, state `REMINDER_SCHEDULED`.
5. Reschedule → `RESCHEDULE_CONFIRMED`, old slot freed.
6. Cancel → `CANCELLED`, reminders suppressed.
7. Medical question → `HANDOFF_REQUIRED`, handoff ticket, `HANDOFF_ACK`, no booking.
8. Missed call simulator → `COLLECTING`, one `MISSED_CALL_TEXTBACK`.
9. Unknown twice → `ASK_SERVICE` then `HANDOFF_REQUIRED` (`UNKNOWN_AFTER_TWO_TURNS`).

## Capture method

`scripts/capture_demo.ts` starts the server on 127.0.0.1:15950, drives the demo page with a local Playwright browser, records WebM video and full-page PNG screenshots, then stops. Playwright is a local capture harness only (supplied via `FD_PLAYWRIGHT_MODULE`) and is not a repository dependency. `ffmpeg` muxed the recording with the `say` narration to H.264/AAC MP4. The repo's offline `make verify` does not need Playwright, ffmpeg or audio.

## Local live demo

`make demo`, then open http://127.0.0.1:15900/demo/. The page is served by the local controller and never calls outside loopback. Every message and slot is synthetic and outbound messages stay in the test inbox.
