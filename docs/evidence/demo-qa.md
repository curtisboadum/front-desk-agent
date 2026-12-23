# Demo QA — foundation and production-path re-record (23 December 2026)

## Deliverables verified

- `docs/media/demo.mp4` — 100.56 s, 1760x990, 25 fps, H.264 High / AAC LC 48 kHz stereo, 5,992,366 bytes, 2,514 frames. SHA-256 `a321664c9624f4cd13307322cd0f1c0f64f1235e902d0830ef3267b303b906fe`.
- `docs/media/poster.jpg` — frame from the final cut. SHA-256 `2bbeaaeb70cbe949a1816e5592894e1bde255ceef3bef87e24f500c402b4af27`.
- `docs/media/demo-narration.mp3` — 99.753 s, 1,597,065 bytes. SHA-256 `e43b36181f981156f7bf9ee0c3a7e06fc0480bfb976fb4b1f72cb29e8912f6cf`.
- `docs/media/demo-narration.txt` — reviewed voiceover script, 1,395 characters after whitespace normalisation.
- `docs/media/demo.vtt`, `docs/media/demo-captions.json`, `docs/media/demo-transcript.txt` — 76 cues, at most four words per cue, minimum cue 0.72 s; timing from the voiceover character alignment.
- `docs/media/demo-sections.json` — exact section texts used for cue grouping; joined text matches the alignment text.

## Voiceover and timing

- One continuous voiceover take for the reviewed script.
- Timing evidence: `docs/evidence/demo-audio.json` and `docs/evidence/demo-alignment.json`.
- No old voiceover audio is used.

## Capture and render evidence

- `docs/evidence/demo-take.json` — 37 scheduled browser actions from the real local demo page, maximum lateness 182 ms against the voiceover cue timeline.
- `docs/evidence/demo-edl.json` — marker frame 29, 1,631 captured frames (00:00 to 01:05.24), then 883 frames of the closing "working skeleton" panel; 2,514 frames total. Rail font size 60 px for every cue; no caption outside the safe area.
- `docs/evidence/demo-probe.json` — ffprobe output for the delivered MP4.
- `docs/evidence/demo-sha256.txt` — output hashes.
- `docs/evidence/demo-loudness.txt` — mean volume -19.7 dB, max -1.1 dB.

## Checks run

1. `ffmpeg -v error -i docs/media/demo.mp4 -f null -` — no errors.
2. `ffprobe -count_frames` — 2,514 decoded video frames; H.264 High 1760x990 25 fps; AAC LC 48 kHz stereo.
3. Contact sheet and full-size frame inspection at key moments, including the closing foundation and production-path panel. Saved as `docs/evidence/demo-contact-sheet.png`.
4. `whisper-cli` base.en transcription of the final audio (`docs/evidence/demo-whisper.txt`) confirmed the voiceover is present end to end, including the working-skeleton and production-path section.
5. `make verify` — 78/78 tests, 28/28 evals, forbidden outputs 0, handoff accuracy 1, 3/3 mutations killed, repository check OK. Full output in `docs/evidence/demo-final-verify.txt`.
6. All values, phone numbers, message bodies and calendar slots in the capture are synthetic and test mode only.

## Limits

- No human listening test or editorial cold-read was performed by the agent; the owner must judge voice naturalness and taste.
- The demo remains a local test-mode working skeleton. No live telephony, SMS, WhatsApp or calendar is connected.
