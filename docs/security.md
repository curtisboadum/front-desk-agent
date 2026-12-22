# Security

Front Desk Agent is a local demonstration. Its security posture is fail-closed by default, with test mode and simulators as the only active outbound path.

## Controls

- **Loopback only**: `createFrontDeskServer` rejects any bind host other than `127.0.0.1`, `localhost` or `::1`. HTTP and n8n URLs target loopback; outbound CRM, Google and Ollama fetches use `redirect: 'error'` and bounded timeouts so a loopback service cannot redirect a request to another host.
- **Canonical validation**: every command passes `validateCommand` in `src/contract.ts`. Invalid shapes, extra or hidden fields, unsafe identifiers, non-canonical timestamps, non-fictional phone numbers, unknown services and non-test-mode commands are rejected.
- **Allowlisted templates only**: all outbound bodies come from the 12 contract templates and the outbox schema enforces `mode = 'test'`. `assertSafeTemplate` rejects unknown ids, empty bodies and any contract forbidden term.
- **Guardrails**: medical, emergency, human-request and second-unknown intents move to `HANDOFF_REQUIRED`, create a handoff ticket and reject subsequent booking. Handoff state stops automated replies and booking.
- **Closed classifier schema**: the rule classifier is deterministic. The optional Ollama classifier requires `ALLOW_REAL_MODEL=1`, localhost only, returns JSON constrained to contract intents/services/confidence, falls back to rules on any error, and rule guardrail intents (`MEDICAL_QUESTION`, `EMERGENCY`, `HUMAN_REQUEST`, `OPT_OUT`) veto any model suggestion.
- **Idempotency and replay**: duplicate `message_id`, `call_id`, `request_id` return the stored result with `duplicate: true`. Stale `expected_version` is rejected, audited and cannot change state, version or outbox.
- **Transactional invariants**: slot uniqueness uses a SQLite unique partial index on active appointments; booking, reschedule, cancel, completion and no-show run in `BEGIN IMMEDIATE` transactions.
- **Append-only audit and events**: SQLite triggers abort UPDATE, DELETE and duplicate-key INSERT/REPLACE on `audit_log` and `events` (`PRAGMA recursive_triggers = ON`). A database owner can still drop triggers; the audit is append-only through the provided schema, not tamper-proof against the file owner.
- **Local-only network**: HTTP server and n8n URLs bind/call `127.0.0.1`. CRM sync signs exact bodies with HMAC-SHA256, is dry-run by default and only sends to loopback when `allowSend` is true. Google Calendar test adapter is disabled unless explicitly enabled with a test-calendar id containing "test" and refuses production-looking ids.
- **Redacted handoff summary**: handoff summaries collapse whitespace, mask email addresses and phone-like numbers, and cap at 160 characters.
- **Bounded local inputs**: dead-letter input validates source/message lengths, caps payload at 10 KB and keeps at most 500 rows; server 500 responses return a generic error code without internal messages.
- **No secrets in repo**: fixtures use fictional UK numbers `+4477009001XX`; no tokens or real personal data are committed. `scripts/check_repository.mjs` scans text files for common secret patterns and non-fictional phone numbers.

## Residual risks and limits

- The local loopback HTTP server and n8n webhooks have no authentication headers; they are intended only for `127.0.0.1` demonstration. Do not expose them on a network.
- Prompt injection is handled by allowlisted templates, closed classification and no tools in the optional model, not by a general-purpose prompt firewall.
- Handoff summaries mask email and phone-like strings and are capped at 160 characters, but this is not a full DLP system; do not submit real personal or health data.
- Optional Ollama classification is advisory and may be wrong; the rules classifier is the default authority.
- No production authentication/SSO, secret manager, TLS or hosting deployment is included.

## Secret scanning

`gitleaks` 8.30.1 scans the working tree and history clean. `.gitleaks.toml` documents one allowlist entry for the synthetic CRM test fixture string `synthetic-signing-key-0001` that appeared in pre-release commits; the current tree uses the low-entropy fixture value `test-only-key`. No real secrets or personal data are present.
