// Pure analysis logic (no chrome.* APIs, DOM-only) so it runs in browsers and vitest/happy-dom.

export const CATEGORIES = {
  TRAP: { id: 'trap', label: 'Keyboard trap', wcag: '2.1.2 No Keyboard Trap', severity: 'critical' },
  FOCUS_LOST: { id: 'focus-lost', label: 'Focus lost', wcag: '2.4.3 Focus Order', severity: 'serious' },
  UNREACHABLE: { id: 'unreachable', label: 'Unreachable by keyboard', wcag: '2.1.1 Keyboard', severity: 'serious' },
  ORDER_JUMP: { id: 'order-jump', label: 'Tab order jump', wcag: '2.4.3 Focus Order', severity: 'moderate' },
  FOCUS_INDICATOR: {
    id: 'focus-indicator',
    label: 'Missing focus indicator',
    wcag: '2.4.7 Focus Visible',
    severity: 'moderate',
  },
};

const NATIVE_TAGS = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'IFRAME']);

function simpleEscape(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

export function cssSelector(el) {
  if (!el || el.nodeType !== 1) return 'unknown';

  // Shadow DOM boundary: prefix with host selector separated by ' >>> '.
  const root = el.getRootNode ? el.getRootNode() : null;
  if (root && root.host && root.nodeType === 11) {
    return `${cssSelector(root.host)} >>> ${cssSelectorInLightTree(el)}`;
  }
  return cssSelectorInLightTree(el);
}

function cssSelectorInLightTree(el) {
  if (el.id) return `#${simpleEscape(el.id)}`;

  const parts = [];
  let cur = el;
  while (cur && cur.nodeType === 1 && cur.tagName !== 'HTML') {
    const tag = cur.tagName.toLowerCase();
    if (cur.id) {
      parts.unshift(`#${simpleEscape(cur.id)}`);
      return parts.join(' > ');
    }
    let part = tag;
    const parent = cur.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
      if (siblings.length > 1) {
        part += `:nth-of-type(${siblings.indexOf(cur) + 1})`;
      }
    }
    parts.unshift(part);
    cur = parent;
  }
  parts.unshift('html');
  return parts.join(' > ');
}

function safeComputedStyle(el, win) {
  try {
    return (win && win.getComputedStyle ? win.getComputedStyle(el) : getComputedStyle(el)) || {};
  } catch {
    return {};
  }
}

export function isHidden(el, win) {
  if (!el || el.nodeType !== 1) return true;
  if (el.tagName === 'INPUT' && String(el.getAttribute('type') || '').toLowerCase() === 'hidden') return true;
  let cur = el;
  while (cur && cur.nodeType === 1 && cur.tagName !== 'HTML') {
    if (cur.hasAttribute('hidden') || cur.getAttribute('aria-hidden') === 'true') return true;
    const style = safeComputedStyle(cur, win);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
    cur = cur.parentElement || (cur.getRootNode && cur.getRootNode().host) || null;
  }
  return false;
}

export function isDisabled(el) {
  if (el.hasAttribute && el.hasAttribute('disabled')) return true;
  if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') return true;
  return false;
}

export function isNativeInteractive(el) {
  if (!el || el.nodeType !== 1) return false;
  if (NATIVE_TAGS.has(el.tagName)) return true;
  if ((el.tagName === 'A' || el.tagName === 'AREA') && el.hasAttribute('href')) return true;
  if (el.tagName === 'SUMMARY') return true;
  if ((el.tagName === 'AUDIO' || el.tagName === 'VIDEO') && el.hasAttribute('controls')) return true;
  if (el.hasAttribute('contenteditable') && el.getAttribute('contenteditable') !== 'false') return true;
  const role = el.getAttribute('role');
  return ['button', 'link', 'textbox', 'checkbox', 'combobox', 'menuitem', 'tab'].includes(role || '');
}

export function explicitTabIndex(el) {
  if (!el.hasAttribute || !el.hasAttribute('tabindex')) return null;
  const raw = String(el.getAttribute('tabindex')).trim();
  if (!/^-?\d+$/.test(raw)) return null;
  return Number.parseInt(raw, 10);
}

export function isProgrammaticallyFocusable(el) {
  if (!el || el.nodeType !== 1 || isDisabled(el)) return false;
  const ti = explicitTabIndex(el);
  if (ti !== null) return true;
  return isNativeInteractive(el);
}

export function isSequentialTabbable(el, win) {
  if (!isProgrammaticallyFocusable(el, win)) return false;
  if (isHidden(el, win)) return false;
  const ti = explicitTabIndex(el);
  if (ti !== null && ti < 0) return false;
  return true;
}

// Composed tree walk: visits open shadow root children right after their host.
export function walkComposed(root) {
  const out = [];
  function visit(node) {
    if (!node || node.nodeType !== 1) return;
    out.push(node);
    if (node.shadowRoot) {
      for (const child of node.shadowRoot.children) visit(child);
    }
    for (const child of node.children || []) visit(child);
  }
  if (root.nodeType === 9 || root.nodeType === 11) {
    for (const child of root.children || []) visit(child);
  } else {
    visit(root);
  }
  return out;
}

export function getSequentialTabOrder(doc, win) {
  const all = walkComposed(doc.documentElement || doc);
  const withOrder = [];
  all.forEach((el, domIndex) => {
    if (!isSequentialTabbable(el, win)) return;
    const ti = explicitTabIndex(el);
    const priority = ti !== null && ti > 0 ? 1 : 2;
    const tabindexVal = ti !== null && ti > 0 ? ti : 0;
    withOrder.push({ el, domIndex, priority, tabindexVal });
  });
  withOrder.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.priority === 1 && a.tabindexVal !== b.tabindexVal) return a.tabindexVal - b.tabindexVal;
    return a.domIndex - b.domIndex;
  });
  return withOrder.map((entry) => entry.el);
}

export function isMissingFocusIndicator(before, after) {
  const suppressed = (s) =>
    !s ||
    s.outlineStyle === 'none' ||
    s.outlineWidth === '0px' ||
    s.outlineStyle === undefined;
  const beforeSuppressed = suppressed(before);
  const afterSuppressed = suppressed(after);
  if (beforeSuppressed && afterSuppressed) {
    const shadow = after && after.boxShadow ? after.boxShadow : 'none';
    return shadow === 'none' || shadow === '';
  }
  return false;
}

export function analyzeOrderJumps(items) {
  // items: [{selector, tabindex, rect: {top, left}}]
  const findings = [];
  for (const item of items) {
    if (item.tabindex !== null && item.tabindex > 0) {
      findings.push({
        category: CATEGORIES.ORDER_JUMP.id,
        categoryLabel: CATEGORIES.ORDER_JUMP.label,
        selector: item.selector,
        wcag: CATEGORIES.ORDER_JUMP.wcag,
        severity: CATEGORIES.ORDER_JUMP.severity,
        message: `Positive tabindex="${item.tabindex}" overrides natural DOM/visual tab order`,
      });
    }
  }
  // Geometric backwards jumps in effective tab order (ignoring positive tabindex entries already flagged).
  let prev = null;
  for (const item of items) {
    if (item.tabindex !== null && item.tabindex > 0) continue;
    if (prev && item.rect && prev.rect && typeof item.rect.top === 'number' && typeof prev.rect.top === 'number') {
      const dy = item.rect.top - prev.rect.top;
      const dx = Math.abs(item.rect.left - prev.rect.left);
      if (dy < -120 && dx < 400) {
        findings.push({
          category: CATEGORIES.ORDER_JUMP.id,
          categoryLabel: CATEGORIES.ORDER_JUMP.label,
          selector: item.selector,
          wcag: CATEGORIES.ORDER_JUMP.wcag,
          severity: CATEGORIES.ORDER_JUMP.severity,
          message: `Focus jumps visually backwards from ${prev.selector} (${Math.round(-dy)}px upwards)`,
        });
      }
    }
    prev = item;
  }
  return findings;
}

export function findCycleTraps(trajectory, totalTabbables) {
  // trajectory: array of {selector, defaultPrevented} or plain strings
  const seq = trajectory.map((entry) => (typeof entry === 'string' ? entry : entry.selector));
  const traps = [];
  for (let period = 1; period <= 4; period++) {
    if (seq.length < period * 3) continue;
    const cycle = seq.slice(seq.length - period * 3, seq.length - period * 2);
    const nextBlock = seq.slice(seq.length - period * 2, seq.length - period);
    const lastBlock = seq.slice(seq.length - period);
    const matches = cycle.join('|') === nextBlock.join('|') && cycle.join('|') === lastBlock.join('|');
    if (matches) {
      const cycleSet = new Set(cycle);
      // A small repeating cycle that leaves other tabbables unreachable is a trap.
      if (cycleSet.size <= 4 && cycleSet.size < totalTabbables) {
        const blockers = trajectory.slice(-period * 3).some((e) => typeof e !== 'string' && e.defaultPrevented);
        traps.push({
          selectors: [...cycleSet],
          period: cycle.length,
          preventedDefault: blockers,
        });
      }
      break;
    }
  }
  return traps;
}

export function makeFinding(categoryKey, selector, message, extra = {}) {
  const cat = CATEGORIES[categoryKey];
  return {
    category: cat.id,
    categoryLabel: cat.label,
    selector,
    wcag: cat.wcag,
    severity: cat.severity,
    message,
    ...extra,
  };
}

export function summarizeFindings(findings) {
  const byCategory = {};
  const bySeverity = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const f of findings) {
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
    bySeverity[f.severity] = (bySeverity[f.severity] || 0) + 1;
  }
  return { total: findings.length, byCategory, bySeverity };
}

export function analyzeDom(doc, win) {
  const all = walkComposed(doc.documentElement || doc);
  const findings = [];
  const seen = new Set();
  const push = (f) => {
    const key = `${f.category}|${f.selector}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(f);
  };

  // 1. Unreachable: interactive elements excluded from sequential Tab order via negative tabindex.
  for (const el of all) {
    const ti = explicitTabIndex(el);
    if (ti !== null && ti < 0 && !isHidden(el, win) && !isDisabled(el) && isNativeInteractive(el)) {
      push(
        makeFinding(
          'UNREACHABLE',
          cssSelector(el),
          `Interactive element has tabindex="${ti}": focusable by click/script but unreachable with Tab`,
        ),
      );
    }
  }

  const tabOrder = getSequentialTabOrder(doc, win);

  // 2. Order jumps (positive tabindex and visual backwards jumps).
  const orderItems = tabOrder.map((el) => {
    let rect = { top: 0, left: 0 };
    try {
      const r = el.getBoundingClientRect();
      rect = { top: r.top, left: r.left };
    } catch {
      // keep default rect in non-layout DOMs
    }
    return { selector: cssSelector(el), tabindex: explicitTabIndex(el), rect };
  });
  for (const f of analyzeOrderJumps(orderItems)) push(f);

  // Note: missing focus indicator is measured in runLiveWalk() while elements are actually focused,
  // because browsers (Chrome UA) only apply outline-style: auto in :focus-visible.

  return { tabOrder, findings };
}

// Runs the browser-like Tab simulation with real keydown events + focus measurements.
export function runLiveWalk(doc, win, options = {}) {
  const { tabOrder, findings: staticFindings } = analyzeDom(doc, win);
  const findings = [...staticFindings];
  const seen = new Set(findings.map((f) => `${f.category}|${f.selector}`));
  const push = (f) => {
    const key = `${f.category}|${f.selector}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(f);
  };

  const maxSteps = options.maxSteps || Math.min(Math.max(tabOrder.length * 4, 40), 200);
  const prevActive = doc.activeElement;
  const trajectory = [];
  let lostFocusCount = 0;

  const focusIndicatorChecks = Math.min(tabOrder.length, 60);
  for (let i = 0; i < focusIndicatorChecks; i++) {
    const el = tabOrder[i];
    let before = safeComputedStyle(el, win);
    before = { outlineStyle: before.outlineStyle, outlineWidth: before.outlineWidth, boxShadow: before.boxShadow };
    try {
      el.focus();
    } catch {
      continue;
    }
    const after = safeComputedStyle(el, win);
    const afterInfo = {
      outlineStyle: after.outlineStyle,
      outlineWidth: after.outlineWidth,
      boxShadow: after.boxShadow,
    };
    const focusedOutlineNone =
      afterInfo.outlineStyle === 'none' || afterInfo.outlineWidth === '0px';
    const noShadow = !afterInfo.boxShadow || afterInfo.boxShadow === 'none';
    const explicitOutlineReset = isMissingFocusIndicator(before, afterInfo);
    if ((focusedOutlineNone && noShadow) || explicitOutlineReset) {
      push(
        makeFinding(
          'FOCUS_INDICATOR',
          cssSelector(el),
          'Element is focused with no visible focus outline (outline: none/0px) and no box-shadow substitute',
        ),
      );
    }
  }

  let current = null;
  let lastTargetSelector = 'body';
  let lastTabOrderIndex = -1;
  if (tabOrder.length > 0) {
    current = tabOrder[0];
    lastTabOrderIndex = 0;
    lastTargetSelector = cssSelector(current);
    current.focus();
  }

  for (let step = 0; step < maxSteps; step++) {
    const active = doc.activeElement;
    const idxBeforeEvent = active ? tabOrder.indexOf(active) : -1;
    if (idxBeforeEvent >= 0) lastTabOrderIndex = idxBeforeEvent;
    let prevented = false;
    try {
      const evt = new KeyboardEvent('keydown', {
        key: 'Tab',
        code: 'Tab',
        bubbles: true,
        cancelable: true,
        view: win,
      });
      prevented = !(active || doc.body).dispatchEvent(evt) || evt.defaultPrevented;
    } catch {
      prevented = false;
    }

    const afterEventActive = doc.activeElement;
    const afterEventIdx = afterEventActive ? tabOrder.indexOf(afterEventActive) : -1;
    if (afterEventIdx >= 0) lastTabOrderIndex = afterEventIdx;
    if (!prevented && tabOrder.length > 0) {
      // Simulate default browser sequential focus movement (continues from sequential starting point if body).
      const nextIdx = (lastTabOrderIndex + 1) % tabOrder.length;
      lastTabOrderIndex = nextIdx;
      lastTargetSelector = cssSelector(tabOrder[nextIdx]);
      tabOrder[nextIdx].focus();
    }

    const nowActive = doc.activeElement;
    const isBody = nowActive === doc.body || nowActive === doc.documentElement;
    trajectory.push({
      selector: nowActive ? cssSelector(nowActive) : 'body',
      defaultPrevented: prevented,
      isBody,
    });

    if (isBody) {
      lostFocusCount += 1;
      if (lostFocusCount <= 2 && tabOrder.length > 3) {
        push(
          makeFinding(
            'FOCUS_LOST',
            lastTargetSelector,
            'Focus drops to <body> right after focusing this element (element blurs itself or removes focus)',
            { fromElement: lastTargetSelector },
          ),
        );
      }
    }

    // Detect repeated prevented Tab loops quickly so we do not waste steps inside a trap.
    if (step >= 11 && trajectory.slice(-12).some((t) => t.defaultPrevented)) {
      if (findCycleTraps(trajectory, tabOrder.length).length > 0) break;
    }
  }

  const traps = findCycleTraps(trajectory, Math.max(tabOrder.length, 1));
  for (const trap of traps) {
    const label = trap.selectors.join(' , ');
    push(
      makeFinding(
        'TRAP',
        trap.selectors[0],
        `Keyboard focus is trapped cycling among ${trap.selectors.length} element(s) (${label}); Tab never reaches other focusable elements` +
          (trap.preventedDefault ? ' (Tab keydown preventDefault detected)' : ''),
        { cycle: trap.selectors },
      ),
    );
  }

  if (prevActive && typeof prevActive.focus === 'function') {
    try {
      prevActive.focus();
    } catch {
      // ignore restore errors
    }
  }

  // Merge trap-associated unreachable checks for elements outside trap? Keep concise summary.
  return {
    url: (win && win.location && win.location.href) || doc.URL || '',
    title: doc.title || '',
    generatedAt: new Date().toISOString(),
    tabbableCount: tabOrder.length,
    stepsSimulated: trajectory.length,
    findings,
    summary: summarizeFindings(findings),
  };
}
