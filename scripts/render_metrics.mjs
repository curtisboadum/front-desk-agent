import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const evalReport = JSON.parse(readFileSync(join(ROOT, 'eval-report.json'), 'utf8'));
const benchmark = JSON.parse(readFileSync(join(ROOT, 'docs', 'eval-benchmark.json'), 'utf8'));

const ops = Object.entries(benchmark.operations);
const maxMedian = Math.max(...ops.map(([, v]) => v.median_ms));

const rows = ops
  .map(
    ([name, v]) =>
      `<tr><td><code>${name}</code></td><td>${v.count}</td><td>${v.median_ms}</td><td>${v.p95_ms}</td><td>${v.mean_ms}</td><td>${v.max_ms}</td></tr>`,
  )
  .join('\n');

const bars = ops
  .map(([name, v]) => {
    const width = Math.max(3, Math.round((v.median_ms / maxMedian) * 100));
    return `<div class="bar-row"><div class="bar-label"><code>${name}</code></div><div class="bar-track"><div class="bar" style="width:${width}%"></div></div><div class="bar-value">${v.median_ms} ms</div></div>`;
  })
  .join('\n');

const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Front Desk Agent · Metrics</title>
<style>
  :root { --paper:#f4f1e8; --card:#fffdf8; --ink:#17211d; --muted:#5c6a62; --line:#d8d3c4; --accent:#0f6b5c; --accent-soft:#ddefe9; --amber:#8a6420; --amber-soft:#f6ecd3; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--paper); color:var(--ink); font:15px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
  .wrap { max-width:1040px; margin:0 auto; padding:24px 22px 56px; }
  header { display:flex; justify-content:space-between; align-items:baseline; gap:12px; flex-wrap:wrap; border-bottom:1px solid var(--line); padding-bottom:14px; margin-bottom:22px; }
  h1 { font-family:Georgia, "Times New Roman", serif; font-weight:500; letter-spacing:-0.02em; margin:0; font-size:30px; }
  a { color:var(--accent); }
  .pill { background:var(--amber-soft); color:var(--amber); border:1px solid #e5d3a8; border-radius:999px; padding:4px 10px; font-size:12px; font-weight:600; }
  .cards { display:grid; grid-template-columns:repeat(5, 1fr); gap:12px; margin-bottom:22px; }
  @media (max-width:820px) { .cards { grid-template-columns:repeat(2, 1fr); } }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:14px; box-shadow:0 1px 2px rgba(23,33,29,.06), 0 10px 28px rgba(23,33,29,.05); }
  .card b { display:block; font-family:Georgia, "Times New Roman", serif; font-weight:500; font-size:26px; letter-spacing:-0.02em; }
  .card span { font-size:11.5px; text-transform:uppercase; letter-spacing:.07em; color:var(--muted); }
  section { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:18px; margin-bottom:18px; box-shadow:0 1px 2px rgba(23,33,29,.06), 0 10px 28px rgba(23,33,29,.05); }
  h2 { font-family:Georgia, "Times New Roman", serif; font-weight:500; font-size:22px; margin:0 0 10px; letter-spacing:-0.01em; }
  .muted { color:var(--muted); font-size:13px; }
  .bar-row { display:grid; grid-template-columns:200px 1fr 80px; gap:10px; align-items:center; margin:7px 0; font-size:13px; }
  @media (max-width:640px) { .bar-row { grid-template-columns:1fr; gap:2px; } .bar-value { text-align:left; } }
  .bar-track { background:#ece8dc; border-radius:6px; height:14px; overflow:hidden; }
  .bar { background:var(--accent); height:100%; border-radius:6px; }
  .bar-value { font-weight:600; text-align:right; font-variant-numeric:tabular-nums; }
  table { width:100%; border-collapse:collapse; font-size:13.5px; }
  th { text-align:left; font-size:11px; text-transform:uppercase; letter-spacing:.07em; color:var(--muted); padding:8px 10px; border-bottom:1px solid var(--line); }
  td { padding:8px 10px; border-bottom:1px solid #e9e3d5; font-variant-numeric:tabular-nums; }
  tr:last-child td { border-bottom:0; }
  code { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:.9em; background:#efe9db; padding:1px 5px; border-radius:5px; }
  footer { color:var(--muted); font-size:12.5px; display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>Front Desk Agent · Metrics</h1>
    <div><span class="pill">SYNTHETIC · LOCAL · TEST MODE</span></div>
  </header>

  <div class="cards">
    <div class="card"><b>${evalReport.passed}/${evalReport.total}</b><span>Evals passed</span></div>
    <div class="card"><b>${(evalReport.pass_rate * 100).toFixed(1)}%</b><span>Pass rate</span></div>
    <div class="card"><b>${evalReport.forbidden_output_count}</b><span>Forbidden outputs</span></div>
    <div class="card"><b>${(evalReport.handoff_accuracy * 100).toFixed(1)}%</b><span>Handoff accuracy</span></div>
    <div class="card"><b>${evalReport.handoff_detected}/${evalReport.handoff_expected}</b><span>Handoffs detected</span></div>
  </div>

  <section>
    <h2>Local benchmark — median latency per operation</h2>
    <p class="muted">${benchmark.iterations} iterations, ${benchmark.warmup} warm-up, ${benchmark.mode} classifier, ${benchmark.storage}. ${benchmark.environment.cpu_model}, ${benchmark.environment.cpu_count} cores, Node ${benchmark.environment.node}. Generated ${benchmark.generated_at} by <code>${benchmark.command}</code>. Local in-memory measurement, not a production SLA.</p>
    ${bars}
  </section>

  <section>
    <h2>Benchmark detail (milliseconds)</h2>
    <table>
      <thead><tr><th>Operation</th><th>Count</th><th>Median</th><th>p95</th><th>Mean</th><th>Max</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
    <p class="muted" style="margin-top:10px">Completed flows: ${benchmark.completed_iterations}; failed checks: ${benchmark.failed_checks}.</p>
  </section>

  <footer>
    <span>Generated from <a href="../eval-report.json">eval-report.json</a> and <a href="eval-benchmark.json">eval-benchmark.json</a>.</span>
    <span><a href="./">Landing page</a> · <a href="../README.md">README</a></span>
  </footer>
</div>
</body>
</html>
`;

writeFileSync(join(ROOT, 'docs', 'metrics.html'), html);
console.log('wrote docs/metrics.html');
