import { runLiveWalk } from './analyzer.js';

(function initKeyboardTrapFinder() {
  if (window.__ktfContentLoaded) return;
  window.__ktfContentLoaded = true;

  function clearOverlay() {
    const existing = document.getElementById('__ktf-highlight-overlay');
    if (existing) existing.remove();
    const existingNote = document.getElementById('__ktf-highlight-label');
    if (existingNote) existingNote.remove();
  }

  function findBySelector(selector) {
    // Support our shadow-piercing ' >>> ' separator.
    const parts = selector.split(' >>> ');
    let root = document;
    let el = null;
    for (const part of parts) {
      try {
        el = root.querySelector(part);
      } catch {
        return null;
      }
      if (!el) return null;
      root = el.shadowRoot || el;
    }
    return el;
  }

  function highlightElement(selector) {
    clearOverlay();
    const el = findBySelector(selector);
    if (!el) return { ok: false, error: `Element not found: ${selector}` };
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const rect = el.getBoundingClientRect();
    const overlay = document.createElement('div');
    overlay.id = '__ktf-highlight-overlay';
    overlay.style.cssText = [
      'position:fixed',
      `top:${Math.max(0, rect.top - 6)}px`,
      `left:${Math.max(0, rect.left - 6)}px`,
      `width:${Math.max(12, rect.width + 12)}px`,
      `height:${Math.max(12, rect.height + 12)}px`,
      'border:4px solid #ff2d55',
      'border-radius:6px',
      'z-index:2147483647',
      'pointer-events:none',
      'box-shadow:0 0 0 3px rgba(255,45,85,0.3)',
    ].join(';');
    document.documentElement.appendChild(overlay);
    setTimeout(clearOverlay, 5000);
    try {
      el.focus({ preventScroll: true });
    } catch {
      // non-focusable target is fine, we just show the overlay
    }
    return { ok: true };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;
    if (msg.type === 'ktf:analyze') {
      try {
        const report = runLiveWalk(document, window);
        sendResponse({ ok: true, report });
      } catch (err) {
        sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
      }
      return true;
    }
    if (msg.type === 'ktf:highlight') {
      sendResponse(highlightElement(msg.selector));
      return true;
    }
    if (msg.type === 'ktf:clear-highlight') {
      clearOverlay();
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });
})();
