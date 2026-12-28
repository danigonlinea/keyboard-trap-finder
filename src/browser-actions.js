export async function runAnalysisOnTab(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });
  const response = await chrome.tabs.sendMessage(tabId, { type: 'ktf:analyze' });
  if (!response || !response.ok) {
    throw new Error((response && response.error) || 'Content script did not return a report');
  }
  const report = response.report;
  await chrome.storage.local.set({ ktfLastReport: report });
  return report;
}

export async function highlightOnTab(tabId, selector) {
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'ktf:highlight', selector });
    if (res && res.ok) return true;
  } catch {
    // Fall back to DevTools inspectedWindow.eval if messaging is unavailable.
  }
  return false;
}
