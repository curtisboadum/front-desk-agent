# Demo QA — ElevenLabs re-record (23 December 2026)

## Deliverables verified

- `docs/media/demo.mp4` — 85.08 s, 1760x990, 25 fps, H.264 High / AAC LC 48 kHz stereo, 5,163,170 bytes, 2,127 frames. SHA-256 `76c5c78cb98726e078d01ddf6d322dd16f8f22b04ee39f7e3f4e326c8d64b8cf`.
- `docs/media/poster.jpg` — frame from the final cut at the booked state. SHA-256 `4b31d0d59c567917f6adb4814fe0d7a8ca69893b2611aa2131e631e639139ede`.
- `docs/media/demo-narration.mp3` — ElevenLabs `Curtis Clone`, 84.242 s, 1,348,797 bytes. SHA-256 `2ca6d6b9bb5ee3ebc980f336cdb129db8e8bf0f9d9ae343583872183cd416e25` (the API-returned MP3 recorded in `demo-audio.json`).
- `docs/media/demo-narration.txt` — reviewed narration script.
- `docs/media/demo.vtt`, `docs/media/demo-captions.json`, `docs/media/demo-transcript.txt` — 64 cues, at most four words per cue, minimum cue 0.72 s; timing from the ElevenLabs character alignment (maximum start offset -0.099 s after the readability adjustment).
- `docs/media/demo-sections.json` — exact section texts used for cue grouping; joined text matches the ElevenLabs alignment text.

## Narration provenance

- Voice: ElevenLabs `Curtis Clone`, voice ID `3BmJa2CD7Ot7CF2vo1Zy`, category professional, fine-tuned for `eleven_multilingual_v2`.
- Settings: stability 0.6, similarity boost 0.9, style 0.0, speaker boost true, speed 1.1.
- One continuous request for the 1,177-character reviewed script. The account guard in `scripts/build_demo_audio_elevenlabs.mjs` checked active status, voice identity, fine-tuning state, remaining credits and overage before calling TTS.
- Evidence files: `docs/evidence/demo-audio.json` and `docs/evidence/demo-alignment.json`.
- No macOS `say` narration and no old narration audio is used.

## Capture and render evidence

- `docs/evidence/demo-take.json` — 37 scheduled browser actions from the real local demo page, maximum lateness 191 ms against the narration cue timeline.
- `docs/evidence/demo-edl.json` — marker frame 29, 1,637 captured frames (00:00 to 01:05.48), then 490 frames of the closing evidence panel; 2,127 frames total. Rail font size 60 px for every cue; no caption outside the safe area.
- `docs/evidence/demo-probe.json` — ffprobe output for the delivered MP4.
- `docs/evidence/demo-sha256.txt` — output hashes.
- `docs/evidence/demo-loudness.txt` — mean volume -20.1 dB, max -1.4 dB.

## Checks run

1. `ffmpeg -v error -i docs/media/demo.mp4 -f null -` — no errors.
2. `ffprobe -count_frames` — 2,127 decoded video frames; H.264 High 1760x990 25 fps; AAC LC 48 kHz stereo.
3. Contact sheet and full-size frame inspection at key moments — booking, reminder, reschedule, cancellation, medical handoff, missed call, unknown handoff, evidence panel, rail captions. Saved as `docs/evidence/demo-contact-sheet.png`.
4. `whisper-cli` base.en transcription of the final audio (`docs/evidence/demo-whisper.txt`) confirmed the narration is present end to end. ASR-only variants such as "reads it" for "routes it" and "NATM" for "n8n" are transcription differences, not script changes; captions come from the ElevenLabs alignment.
5. `make verify` — 78/78 tests, 28/28 evals, forbidden outputs 0, handoff accuracy 1, 3/3 mutations killed, repository check OK. Full output in `docs/evidence/demo-final-verify.txt`.
6. All values, phone numbers, message bodies and calendar slots in the capture are synthetic and test mode only.

## Limits

- No human listening test or editorial cold-read was performed by the agent; the owner must judge voice naturalness and taste.
- The demo remains a local test-mode portfolio piece. No live telephony, SMS, WhatsApp or calendar is connected.
