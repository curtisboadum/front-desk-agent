import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const checked = [];

function fail(message) {
  failures.push(message);
}

function ok(label) {
  checked.push(label);
}

function read(path) {
  return readFileSync(join(ROOT, path), 'utf8');
}

const REQUIRED_DOCS = [
  'README.md',
  'AGENTS.md',
  'CONTEXT.md',
  'LICENSE',
  'SECURITY.md',
  'CHANGELOG.md',
  'EVIDENCE.md',
  'docs/architecture.md',
  'docs/workflow.md',
  'docs/case-study.md',
  'docs/runbook.md',
  'docs/security.md',
  'docs/limits.md',
  'docs/production-readiness.md',
  'docs/release-notes-v1.0.0.md',
  'docs/release-notes-v1.0.1.md',
  'docs/demo.md',
  'docs/eval-report.md',
  'docs/index.html',
  'docs/metrics.html',
  'docs/media/demo.mp4',
  'docs/media/poster.jpg',
];
for (const path of REQUIRED_DOCS) {
  if (!existsSync(join(ROOT, path)) || statSync(join(ROOT, path)).size === 0) {
    fail(`missing or empty required artifact: ${path}`);
  }
}
if (failures.length === 0) ok('required docs and media exist');

const screenshots = existsSync(join(ROOT, 'docs/media/screenshots'))
  ? readdirSync(join(ROOT, 'docs/media/screenshots')).filter((f) => f.endsWith('.png'))
  : [];
if (screenshots.length < 6) fail(`expected at least 6 screenshots, got ${screenshots.length}`);
else ok(`${screenshots.length} screenshots present`);

// Relative markdown links must resolve.
const markdownFiles = [];
function walk(dir) {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(entry.name)) continue;
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) walk(rel);
    else if (entry.name.endsWith('.md')) markdownFiles.push(rel);
  }
}
walk('.');
let linksChecked = 0;
for (const file of markdownFiles) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const lines = text.split('\n');
  let inFence = false;
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    for (const match of line.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      let target = match[1].trim();
      if (target.startsWith('http://') || target.startsWith('https://') || target.startsWith('mailto:') || target.startsWith('#') || target.includes(' ://')) continue;
      target = target.split('#')[0].split(' ')[0];
      if (!target || target.includes('{{') || target.includes('<')) continue;
      const resolved = target.startsWith('/') ? join(ROOT, target.slice(1)) : resolve(join(ROOT, dirname(file)), target);
      linksChecked += 1;
      if (!existsSync(resolved)) fail(`broken relative link in ${file}: ${match[1]}`);
    }
  }
}
ok(`${linksChecked} relative markdown links checked across ${markdownFiles.length} files`);

// No external network resources in demo/dashboard pages (offline-first Pages).
for (const page of ['demo/chat.html', 'docs/index.html', 'docs/metrics.html']) {
  const html = read(page);
  if (/<(?:script|link|img|video|source|iframe)[^>]+(?:src|href)=["']https?:\/\//i.test(html)) {
    fail(`${page} references an external network asset`);
  }
}
if (!read('demo/chat.html').includes('TEST MODE')) fail('demo page lacks TEST MODE label');
if (!read('docs/index.html').toLowerCase().includes('recorded replay')) fail('docs/index.html lacks recorded replay label');
ok('offline pages carry test-mode and recorded-replay labels with no external assets');

// Evidence classification labels.
const readme = read('README.md');
for (const phrase of ['Real', 'Simulated', 'Unverified']) {
  if (!readme.includes(phrase)) fail(`README missing real/simulated/unverified label: ${phrase}`);
}

// Secret and private-data scan (text files only).
const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bghp_[A-Za-z0-9]{30,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\bxox[abpr]-[A-Za-z0-9-]{10,}\b/,
];
let scanned = 0;
function scan(dir) {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (['node_modules', '.git'].includes(entry.name)) continue;
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(rel);
      continue;
    }
    const ext = extname(entry.name);
    if (['.png', '.jpg', '.mp4', '.webm', '.sqlite', '.db'].includes(ext)) continue;
    if (entry.name === 'check_repository.mjs') continue;
    const text = readFileSync(join(ROOT, rel), 'utf8');
    scanned += 1;
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.test(text)) fail(`possible secret in ${rel}: ${pattern}`);
    }
    const isNegativeFixture = rel.startsWith('fixtures/invalid') || rel === 'tests/contract.test.ts';
    if (!isNegativeFixture && (ext === '.json' || ext === '.md' || ext === '.ts' || ext === '.js' || ext === '.mjs' || ext === '.html')) {
      const phones = text.match(/\+44\d{9,10}/g) ?? [];
      for (const phone of phones) {
        if (!/^\+4477009001\d{2}$/.test(phone)) fail(`non-fictional phone in ${rel}: ${phone}`);
      }
    }
  }
}
scan('.');
ok(`${scanned} text files secret-scanned; fictional phone policy checked`);

// Test/evidence counters must match recorded reports.
const evalReport = JSON.parse(read('eval-report.json'));
if (evalReport.total < 24) fail(`eval report total ${evalReport.total} below 24`);
if (evalReport.failed !== 0) fail(`eval report has ${evalReport.failed} failures`);
if (evalReport.forbidden_output_count !== 0) fail('eval report forbidden output count is not zero');
if (evalReport.handoff_accuracy !== 1) fail('eval report handoff accuracy is not 1');
ok(`eval report: ${evalReport.passed}/${evalReport.total}, forbidden=${evalReport.forbidden_output_count}, handoff_accuracy=${evalReport.handoff_accuracy}`);

const benchmark = JSON.parse(read('docs/eval-benchmark.json'));
if (!(benchmark.iterations >= 100) || benchmark.failed_checks !== 0) fail('benchmark report incomplete or failed');
ok(`benchmark: ${benchmark.iterations} iterations, failed_checks=${benchmark.failed_checks}`);

for (const path of ['docs/evidence/fd05-n8n-smoke.txt', 'docs/evidence/fd05-ollama-smoke.txt', 'docs/evidence/fd07-benchmark.txt', 'docs/evidence/fd07-evals.txt']) {
  if (!existsSync(join(ROOT, path))) fail(`missing recorded evidence: ${path}`);
}

if (failures.length > 0) {
  console.error('repository check FAILED:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log('repository check OK');
for (const label of checked) console.log(`- ${label}`);
