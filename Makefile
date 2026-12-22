SHELL := /bin/bash

.PHONY: verify contract workflow-check evals benchmark mutate smoke-ollama smoke-n8n demo

verify:
	bash scripts/verify.sh

contract:
	node --test tests/contract.test.ts

workflow-check:
	node scripts/generate_workflow_contract.mjs --check

evals:
	node evals/run_evals.ts --write

benchmark:
	node scripts/benchmark.ts

mutate:
	node scripts/mutation_check.ts

smoke-ollama:
	ALLOW_REAL_MODEL=1 node scripts/smoke_ollama.ts

smoke-n8n:
	bash scripts/n8n_smoke.sh

demo:
	node src/server.ts
