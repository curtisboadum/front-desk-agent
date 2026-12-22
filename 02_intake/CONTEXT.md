# 02_intake

## Inputs

Synthetic chat, SMS and WhatsApp messages and missed-call events. Every command must carry `test_mode: true` and a strict UTC timestamp.

## Process

FD-01 fixes the contract envelope and validation boundary in `src/contract.ts`. Runtime intake will normalise text and reserved fictional phone numbers, reject hidden fields and unsafe identifiers, dedupe `message_id` and `call_id`, and keep outbound replies in test mode. Stale message versions must not overwrite newer conversation state. Duplicate deliveries return the original result.

## Outputs

Validated inbound and missed-call commands, idempotency records and redacted contact normalisation. The runtime and adapter modules arrive in later tasks.

## Check

The contract-level checks and fixture expectations are in `tests/contract.test.ts` and `fixtures/`. Runtime duplicate, out-of-order and missed-call tests belong to FD-02 and FD-04.
