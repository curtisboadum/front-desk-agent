# Changelog

All notable changes to this project are recorded here.

## Unreleased

### Added

- Repository scaffold with `Makefile`, `scripts/verify.sh` and the CI workflow.
- `scripts/generate_workflow_contract.mjs` to copy the canonical contract into `workflows/contract.fragment.json` and to check parity.
- `tests/contract-parity.test.ts` with isolated temporary fixtures.
- Root docs `AGENTS.md`, `CONTEXT.md`, `README.md`, `SECURITY.md` and `EVIDENCE.md`.
- Canonical `01_contract/conversation.state.json`, `src/contract.ts`, valid and invalid fixtures, and contract tests.
- Stage contexts for `01_contract` through `05_followup` and the generated `workflows/contract.fragment.json`.
