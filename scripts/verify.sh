#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Offline only. Nothing here reaches the network.
node --test tests/*.test.ts
node scripts/generate_workflow_contract.mjs --check
