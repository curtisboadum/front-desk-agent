import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const generatorName = "scripts/generate_workflow_contract.mjs";
const generatorSource = join(repoRoot, generatorName);
const canonicalRel = "01_contract/conversation.state.json";
const fragmentRel = "workflows/contract.fragment.json";

const validContract =
  JSON.stringify(
    { version: 1, states: ["greeting", "booking"], transitions: [] },
    null,
    2,
  ) + "\n";

function makeRoot(contractText) {
  if (!existsSync(generatorSource)) {
    throw new Error(`${generatorName} is missing`);
  }
  const root = mkdtempSync(join(tmpdir(), "fd01-parity-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "01_contract"));
  copyFileSync(generatorSource, join(root, generatorName));
  writeFileSync(join(root, canonicalRel), contractText);
  return root;
}

function withRoot(contractText, body) {
  const root = makeRoot(contractText);
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function run(root, args = []) {
  const result = spawnSync(
    process.execPath,
    [join(root, generatorName), ...args],
    { cwd: root, encoding: "utf8" },
  );
  return {
    status: result.status,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  };
}

function output(root, result) {
  return `${result.stdout}${result.stderr}`.split(root).join("<tmp>");
}

test("check fails when the fragment is missing", () => {
  withRoot(validContract, (root) => {
    const result = run(root, ["--check"]);
    assert.notEqual(result.status, 0);
    assert.match(output(root, result), /missing workflows\/contract\.fragment\.json/);
    assert.equal(existsSync(join(root, fragmentRel)), false);
  });
});

test("generate writes the full canonical contract", () => {
  withRoot(validContract, (root) => {
    const result = run(root);
    assert.equal(result.status, 0, output(root, result));
    const fragmentPath = join(root, fragmentRel);
    assert.equal(existsSync(fragmentPath), true);
    assert.equal(readFileSync(fragmentPath, "utf8"), validContract);
    const second = run(root);
    assert.equal(second.status, 0, output(root, second));
    assert.equal(readFileSync(fragmentPath, "utf8"), validContract);
  });
});

test("check passes after generate", () => {
  withRoot(validContract, (root) => {
    assert.equal(run(root).status, 0);
    const result = run(root, ["--check"]);
    assert.equal(result.status, 0, output(root, result));
  });
});

test("check fails on a stale fragment and writes nothing", () => {
  withRoot(validContract, (root) => {
    assert.equal(run(root).status, 0);
    const fragmentPath = join(root, fragmentRel);
    const before = readFileSync(fragmentPath, "utf8");
    const changed = validContract.replace('"version": 1', '"version": 2');
    writeFileSync(join(root, canonicalRel), changed);
    const result = run(root, ["--check"]);
    assert.notEqual(result.status, 0);
    assert.match(output(root, result), /stale workflows\/contract\.fragment\.json/);
    assert.equal(readFileSync(fragmentPath, "utf8"), before);
    assert.equal(readFileSync(join(root, canonicalRel), "utf8"), changed);
  });
});

test("check fails on a malformed contract and writes nothing", () => {
  withRoot(validContract, (root) => {
    assert.equal(run(root).status, 0);
    const fragmentPath = join(root, fragmentRel);
    const before = readFileSync(fragmentPath, "utf8");
    writeFileSync(join(root, canonicalRel), "{ not json");
    const result = run(root, ["--check"]);
    assert.notEqual(result.status, 0);
    assert.match(output(root, result), /malformed 01_contract\/conversation\.state\.json/);
    assert.equal(readFileSync(fragmentPath, "utf8"), before);
  });
});

test("generate refuses a malformed contract", () => {
  withRoot("{ not json", (root) => {
    const result = run(root);
    assert.notEqual(result.status, 0);
    assert.match(output(root, result), /malformed/);
    assert.equal(existsSync(join(root, fragmentRel)), false);
  });
});

test("the canonical contract is never modified", () => {
  withRoot(validContract, (root) => {
    run(root);
    run(root, ["--check"]);
    run(root, ["--check"]);
    assert.equal(readFileSync(join(root, canonicalRel), "utf8"), validContract);
  });
});
