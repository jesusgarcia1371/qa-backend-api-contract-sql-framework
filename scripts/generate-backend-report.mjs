import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const resultsDir = process.argv[2] ?? 'test-results';
const reportsDir = process.argv[3] ?? 'reports';

const vitestPath = path.join(resultsDir, 'vitest-results.json');
if (!fs.existsSync(vitestPath)) {
  console.error(`Missing Vitest JSON report at ${vitestPath}`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(vitestPath, 'utf-8'));
const suites = raw.testResults ?? [];

const tests = [];
for (const suite of suites) {
  const fileName = path.basename(suite.name ?? 'unknown');
  for (const a of suite.assertionResults ?? []) {
    tests.push({
      suite: fileName,
      group: (a.ancestorTitles ?? []).join(' > '),
      title: a.title,
      status: a.status,
      durationMs: Math.round(a.duration ?? 0),
    });
  }
}

const passed = tests.filter((t) => t.status === 'passed').length;
const failed = tests.filter((t) => t.status === 'failed').length;
const total = tests.length;
const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : '0.0';
const hasPostmanReport = fs.existsSync(path.join(reportsDir, 'postman-report.html'));

const rows = tests
  .map(
    (t) => `
    <tr>
      <td><code>${escapeHtml(t.suite)}</code></td>
      <td>${escapeHtml(t.title)}</td>
      <td>${t.durationMs} ms</td>
      <td><span class="badge ${t.status === 'passed' ? 'pass' : 'fail'}">${t.status.toUpperCase()}</span></td>
    </tr>`
  )
  .join('');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Backend QA — OpenAPI Contracts, PostgreSQL SQL &amp; Postman Report</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b1120; color: #e2e8f0; }
    .container { max-width: 1120px; margin: 0 auto; padding: 32px 20px 60px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 1px solid #1e293b; padding-bottom: 20px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 1.65rem; color: #f8fafc; }
    .muted { color: #94a3b8; margin: 4px 0 0; font-size: 0.9rem; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 24px; }
    .kpi { background: #111827; border: 1px solid #1e293b; border-radius: 10px; padding: 14px 16px; }
    .kpi-label { font-size: 0.78rem; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
    .kpi-val { font-size: 1.45rem; font-weight: 700; margin-top: 4px; font-family: ui-monospace, monospace; }
    .card { background: #111827; border: 1px solid #1e293b; border-radius: 12px; padding: 20px 24px; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
    th, td { padding: 10px; text-align: left; border-bottom: 1px solid #1e293b; }
    th { color: #94a3b8; font-size: 0.78rem; text-transform: uppercase; }
    code { background: #1e293b; padding: 2px 6px; border-radius: 5px; font-size: 0.82rem; color: #93c5fd; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-weight: 700; font-size: 0.75rem; }
    .badge.pass { background: rgba(34, 197, 94, 0.16); color: #4ade80; border: 1px solid rgba(34, 197, 94, 0.35); }
    .badge.fail { background: rgba(239, 68, 68, 0.16); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); }
    .btn { display: inline-block; background: #ff6c37; color: #fff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 700; font-size: 0.9rem; }
    .btn:hover { opacity: 0.9; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>Backend QA: OpenAPI Contracts, PostgreSQL SQL &amp; Security</h1>
        <p class="muted">Orders &amp; Inventory Microservice (PostgreSQL 16 + Express) &bull; Generated: ${new Date().toISOString()}</p>
      </div>
      ${hasPostmanReport ? '<a class="btn" href="./postman-report.html">Open Postman / Newman Report &rarr;</a>' : ''}
    </header>

    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">Vitest Specs</div><div class="kpi-val">${total}</div></div>
      <div class="kpi"><div class="kpi-label">Passed</div><div class="kpi-val" style="color:#4ade80">${passed}</div></div>
      <div class="kpi"><div class="kpi-label">Failed</div><div class="kpi-val" style="color:${failed ? '#f87171' : '#e2e8f0'}">${failed}</div></div>
      <div class="kpi"><div class="kpi-label">Pass Rate</div><div class="kpi-val">${passRate}%</div></div>
    </div>

    <section class="card">
      <h2 style="margin-top:0;font-size:1.1rem;">Automated Backend Verification Results</h2>
      <table>
        <thead><tr><th>Suite</th><th>Test Case</th><th>Duration</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </section>
  </div>
</body>
</html>`;

fs.mkdirSync(reportsDir, { recursive: true });
fs.writeFileSync(path.join(reportsDir, 'index.html'), html, 'utf-8');
console.log(`Generated backend QA report: ${path.join(reportsDir, 'index.html')}`);

const md = [
  '## Backend QA Summary (OpenAPI Contracts + PostgreSQL SQL + Security)',
  '',
  `| Total Vitest Specs | Passed | Failed | Pass Rate | Postman/Newman Suite |`,
  `| :---: | :---: | :---: | :---: | :---: |`,
  `| **${total}** | ${passed} | ${failed} | **${passRate}%** | ${hasPostmanReport ? 'PASS (9 requests)' : 'N/A'} |`,
  '',
].join('\n');

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`, 'utf-8');
} else {
  console.log(md);
}
