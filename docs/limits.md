# Limits and unverified capabilities

Front Desk Agent is a working skeleton and test-mode foundation. The rules and local workflow are built; the items below still stand between this repository and a live production service.

- **No live channels**: no live telephony, SMS, WhatsApp, Respond.io or GoHighLevel integration. Messaging and telephony are simulators/test inbox only; every outbox message is mode `test`.
- **No real data**: no real patient, customer or clinical data; synthetic fictional UK numbers only. No EMR, diagnosis, treatment or clinical advice is offered.
- **No production calendar**: the default calendar is a local SQLite simulator. The optional Google Calendar test adapter is disabled by default, requires `ALLOW_GOOGLE_TEST_CALENDAR=1` plus a test calendar id and token, and no live Google run is claimed.
- **Optional Ollama classifier**: off by default. The local `qwen3:4b` smoke took 16–24 s per call and misclassified one of three samples ("human receptionist" returned `CANCEL`/`HVAC` as valid closed-schema JSON). The model is advisory only; the rule classifier stays authoritative and the model path falls back to rules.
- **No human usability study or human cold-read**: no human reviewer was available. The recorded walkthrough, demo video and docs are the substitute.
- **Latency numbers are local**: the 200-iteration benchmark uses in-memory SQLite on an Apple M4 Pro and rules classification. It is not a production SLA and excludes network, model inference and hosting.
- **n8n is loopback-only**: the smoke uses pinned `n8n@2.50.17` with diagnostics and templates disabled on loopback ports. No hosted deployment, auth or scaling claim.
- **Simplified conversation grammar**: rule classification covers the documented services and intents with keyword patterns; it does not claim general natural-language understanding.
- **No Arabic or multilingual clinical review**, no voice/LiveKit, no production authentication/SSO.
- **Time edges**: tests cover the documented 24h/2h boundaries, month-end/year-boundary appointments and both Europe/London DST transition dates in UTC (`tests/time-edges.test.ts`). Other display timezones and broader locale formatting are not evaluated.

Anything labelled real, simulated or unverified in README and EVIDENCE.md follows these boundaries.
