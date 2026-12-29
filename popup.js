import { runAnalysisOnTab } from './src/browser-actions.js';
import { reportToJson, reportToMarkdown, downloadText } from './src/report.js';

let currentReport = null;

async function getActiveTabId() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tabs || !tabs[0] || tabs[0].id === undefined) {
    throw new Error('No active tab found. Click the extension icon on a normal http(s) page.');
  }
  return tabs[0].id;
}

function render(report) {
  currentReport = report;
  document.getElementById('results').hidden = false;
  document.getElementById('stat-total').textContent = String(report.summary.total);
  document.getElementById('stat-critical').textContent = String(report.summary.bySeverity.critical);
  document.getElementById('stat-tabbables').textContent = String(report.tabbableCount);

  const list = document.getElementById('findings');
  list.innerHTML = '';
  for (const f of report.findings.slice(0, 25)) {
    const li = document.createElement('li');
    const badge = document.createElement('span');
    badge.className = `badge ${f.severity}`;
    badge.textContent = f.severity.toUpperCase();
    const label = document.createElement('strong');
    label.textContent = `${f.categoryLabel} (${f.wcag})`;
    const sel = document.createElement('div');
    sel.className = 'selector';
    sel.textContent = f.selector;
    const msg = document.createElement('div');
    msg.textContent = f.message;
    li.append(badge, label, sel, msg);
    list.appendChild(li);
  }
  document.getElementById('status').textContent = `${report.findings.length} finding(s) on ${report.title || 'this page'}.`;
}

document.getElementById('analyze').addEventListener('click', async () => {
  const status = document.getElementById('status');
  status.textContent = 'Simulating keyboard Tab traversal...';
  try {
    const tabId = await getActiveTabId();
    const report = await runAnalysisOnTab(tabId);
    render(report);
  } catch (err) {
    status.className = 'err';
    status.textContent = `Analysis failed: ${err.message}`;
  }
});

document.getElementById('export-json').addEventListener('click', () => {
  if (!currentReport) return;
  downloadText('keyboard-trap-report.json', reportToJson(currentReport), 'application/json');
});

document.getElementById('export-md').addEventListener('click', () => {
  if (!currentReport) return;
  downloadText('keyboard-trap-report.md', reportToMarkdown(currentReport), 'text/markdown');
});

chrome.storage.local.get('ktfLastReport').then((data) => {
  if (data && data.ktfLastReport) render(data.ktfLastReport);
});
