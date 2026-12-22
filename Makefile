SHELL := /bin/bash

.PHONY: verify contract workflow-check

verify:
	bash scripts/verify.sh

contract:
	node --test tests/contract.test.ts

workflow-check:
	node scripts/generate_workflow_contract.mjs --check
