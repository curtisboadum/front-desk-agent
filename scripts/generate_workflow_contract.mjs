#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const canonicalName = "01_contract/conversation.state.json";
const fragmentName = "workflows/contract.fragment.json";
const canonicalPath = join(root, canonicalName);
const fragmentPath = join(root, fragmentName);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readCanonical() {
  if (!existsSync(canonicalPath)) {
    fail(`missing ${canonicalName}`);
  }
  const text = readFileSync(canonicalPath, "utf8");
  try {
    JSON.parse(text);
  } catch {
    fail(`malformed ${canonicalName}`);
  }
  return text;
}

function main(argv) {
  const check = argv.includes("--check");
  const canonical = readCanonical();

  if (check) {
    if (!existsSync(fragmentPath)) {
      fail(`missing ${fragmentName}, run node scripts/generate_workflow_contract.mjs`);
    }
    if (readFileSync(fragmentPath, "utf8") !== canonical) {
      fail(`stale ${fragmentName}, run node scripts/generate_workflow_contract.mjs`);
    }
    console.log(`${fragmentName} matches ${canonicalName}`);
    return;
  }

  mkdirSync(dirname(fragmentPath), { recursive: true });
  writeFileSync(fragmentPath, canonical);
  console.log(`wrote ${fragmentName}`);
}

main(process.argv.slice(2));
