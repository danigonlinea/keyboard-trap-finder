// DevTools panel: runs analysis via chrome.scripting on the inspected tab and uses
// chrome.devtools.inspectedWindow.eval to highlight selectors on the live page.

async function highlightInPage(selector) {
  const expr = `(() => {
    const parts = ${JSON.stringify(selector)}.split(' >>> ');
    let root = document, el = null;
    for (const part of parts) {
      try { el = root.querySelector(part); } catch (e) { return false; }
      if (!el) return false;
      root = el.shadowRoot || el;
    }
    const old = document.getElementById('__ktf-highlight-overlay');
    if (old) old.remove();
    el.scrollIntoView({block: 'center'});
    const r = el.getBoundingClientRect();
    const box = document.createElement('div');
    box.id = '__ktf-highlight-overlay';
    box.style.cssText = 'position:fixed;top:' + Math.max(0, r.top - 6) + 'px;left:' + Math.max(0, r.left - 6) + 'px;width:' + Math.max(12, r.width + 12) + 'px;height:' + Math.max(12, r.height + 12) + 'px;border:4px solid #ff2d55;border-radius:6px;z-index:2147483647;pointer-events:none;';
    document.documentElement.appendChild(box);
    setTimeout(() => box.remove(), 5000);
    try { el.focus({preventScroll: true}); } catch (e) {}
    return true;
  })()`;
  return new Promise((resolve) => {
    chrome.devtools.inspectedWindow.eval(expr, (result, err) => {
      resolve(!err && result === true);
    });
  });
}

async function runAnalyze() {
  const summary = document.getElementById('summary');
  summary.textContent = 'Analizando...';
  try {
    // Reuse the shared background-free runner with chrome.scripting on inspectedWindow tabId.
    const tabId = chrome.devtools.inspectedWindow.tabId;
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    const res = await chrome.tabs.sendMessage(tabId, { type: 'ktf:analyze' });
    if (!res || !res.ok) throw new Error((res && res.error) || 'Sin respuesta del content script');
    renderReport(res.report);
  } catch (err) {
    summary.textContent = `Error: ${err.message}`;
  }
}

function renderReport(report) {
  const summary = document.getElementById('summary');
  summary.className = '';
  summary.textContent = `${report.summary.total} hallazgos · ${report.tabbableCount} elementos tabulables · ${report.title || ''}`;
  const table = document.getElementById('table');
  table.hidden = false;
  const tbody = document.getElementById('rows');
  tbody.innerHTML = '';
  for (const f of report.findings) {
    const tr = document.createElement('tr');
    const tdSev = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `badge ${f.severity}`;
    badge.textContent = f.severity;
    tdSev.appendChild(badge);

    const tdCat = document.createElement('td');
    tdCat.textContent = f.categoryLabel || f.category;

    const tdWcag = document.createElement('td');
    tdWcag.textContent = f.wcag;

    const tdSel = document.createElement('td');
    tdSel.className = 'selector';
    tdSel.textContent = f.selector;

    const tdMsg = document.createElement('td');
    tdMsg.textContent = f.message;

    const tdBtn = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Inspeccionar';
    btn.addEventListener('click', async () => {
      const ok = await highlightInPage(f.selector);
      if (!ok) {
        // Fallback to inspectedWindow query by plain selector when shadow piercing fails.
        chrome.devtools.inspectedWindow.eval(
          `try { const el = document.querySelector(${JSON.stringify(f.selector)}); if (el) { el.scrollIntoView({block:'center'}); el.focus(); } } catch (e) {}`,
          () => {},
        );
      }
    });
    tdBtn.appendChild(btn);

    tr.append(tdSev, tdCat, tdWcag, tdSel, tdMsg, tdBtn);
    tbody.appendChild(tr);
  }
}

document.getElementById('analyze').addEventListener('click', runAnalyze);
