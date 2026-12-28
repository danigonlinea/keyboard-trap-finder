export function reportToJson(report) {
  return JSON.stringify(report, null, 2);
}

function escapeCell(text) {
  return String(text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

export function reportToMarkdown(report) {
  const lines = [];
  lines.push('# Keyboard Trap Finder Report');
  lines.push('');
  lines.push(`- **Page:** ${report.title || '(untitled)'} (${report.url || 'unknown URL'})`);
  lines.push(`- **Generated:** ${report.generatedAt || ''}`);
  lines.push(`- **Tabbable elements:** ${report.tabbableCount}`);
  lines.push(`- **Total findings:** ${report.summary?.total ?? report.findings.length}`);
  lines.push(`- **By severity:** critical=${report.summary?.bySeverity?.critical ?? 0}, serious=${report.summary?.bySeverity?.serious ?? 0}, moderate=${report.summary?.bySeverity?.moderate ?? 0}`);
  lines.push('');
  lines.push('| Severity | Category | WCAG | Selector | Description |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const f of report.findings) {
    lines.push(`| ${escapeCell(f.severity)} | ${escapeCell(f.categoryLabel || f.category)} | ${escapeCell(f.wcag)} | \`${escapeCell(f.selector)}\` | ${escapeCell(f.message)} |`);
  }
  if (report.findings.length === 0) {
    lines.push('| - | None | - | - | No issues detected in simulated traversal. |');
  }
  lines.push('');
  return lines.join('\n');
}

export function downloadText(filename, text, mimeType) {
  const href = `data:${mimeType};charset=utf-8,${encodeURIComponent(text)}`;
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
