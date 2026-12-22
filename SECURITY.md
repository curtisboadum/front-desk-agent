# Security

This repository is a local-first, test-mode demonstration. Do not use it with real patient, customer or health data.

- Every inbound command is validated by `src/contract.ts` against the canonical contract; invalid shapes, unknown fields, unsafe identifiers, non-canonical timestamps and non-fictional phone numbers are rejected.
- Outbound messages use allowlisted templates only and are scanned against the contract forbidden terms. Every outbox row is `mode: test`.
- Medical, emergency, human-request and second-unknown intents move to `HANDOFF_REQUIRED`; booking and automated replies stop. Handoff tickets are retained if notification delivery fails and can be retried.
- SQLite transactions and a unique partial index enforce slot uniqueness; booking, reschedule, cancel, completion and no-show roll back on conflict.
- Stale `expected_version` and duplicate ids fail closed; `audit_log` and `events` reject UPDATE/DELETE via triggers.
- The HTTP server and n8n workflow URLs are loopback-only and unauthenticated for local demonstration; do not expose them to a network.
- Google Calendar test adapter is disabled by default and requires explicit opt-in, a token and a calendar id containing "test"; production-looking ids are refused.
- CRM sync uses HMAC-SHA256 over exact bodies, is dry-run by default and only posts to loopback when explicitly enabled.
- The optional Ollama classifier requires `ALLOW_REAL_MODEL=1`, localhost only, a closed JSON schema and falls back to the rule classifier on any error.

See `docs/security.md` for controls and residual risks, and `docs/limits.md` for what is unverified or absent. Report security concerns through the repository issue tracker; do not include secrets or personal data.
