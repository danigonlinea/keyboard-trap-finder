import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cssSelector,
  isSequentialTabbable,
  isHidden,
  getSequentialTabOrder,
  walkComposed,
  isMissingFocusIndicator,
  analyzeOrderJumps,
  findCycleTraps,
  analyzeDom,
  runLiveWalk,
} from '../src/analyzer.js';
import { reportToJson, reportToMarkdown } from '../src/report.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixtureHtml = readFileSync(resolve(here, 'fixtures/traps.html'), 'utf8');

function loadFixture() {
  const doc = document;
  doc.open();
  doc.write(fixtureHtml);
  doc.close();
  // happy-dom does not execute inline <script> written via document.write; wire the same
  // handlers defined in tests/fixtures/traps.html so unit tests exercise real listeners.
  if (!doc.body.dataset.handlersAttached) {
    const trapZone = doc.getElementById('trap-zone');
    const trapBtns = [doc.getElementById('trap-btn-a'), doc.getElementById('trap-btn-b')];
    trapZone.addEventListener('keydown', (ev) => {
      if (ev.key === 'Tab') {
        ev.preventDefault();
        const idx = trapBtns.indexOf(doc.activeElement);
        trapBtns[(idx + 1) % trapBtns.length].focus();
      }
    });
    const blurBtn = doc.getElementById('blur-on-focus');
    blurBtn.addEventListener('focus', () => blurBtn.blur());
    doc.body.dataset.handlersAttached = '1';
  }
  return doc;
}

describe('focusable discovery and tab order', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('respects tabindex positive ordering, tabindex=-1 exclusion, disabled and hidden', () => {
    document.body.innerHTML = `
      <button id="a">A</button>
      <button id="b" tabindex="2">B</button>
      <button id="c" tabindex="1">C</button>
      <button id="d" tabindex="-1">D</button>
      <button id="e" disabled>E</button>
      <button id="f" hidden>F</button>
      <input id="g" type="hidden" />
      <div id="h" contenteditable="true">H</div>
      <div id="i" tabindex="0" style="display:none">I</div>
    `;
    const order = getSequentialTabOrder(document, window).map((el) => el.id);
    expect(order).toEqual(['c', 'b', 'a', 'h']);
    expect(isSequentialTabbable(document.getElementById('d'), window)).toBe(false);
    expect(isHidden(document.getElementById('i'), window)).toBe(true);
  });

  it('walks open shadow DOM in composed order', () => {
    document.body.innerHTML = `<div id="host"></div><button id="after">After</button>`;
    const host = document.getElementById('host');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<button id="inner-btn">Inner</button>`;
    const allIds = walkComposed(document).map((e) => e.id || e.tagName).filter(Boolean);
    expect(allIds).toContain('inner-btn');
    const order = getSequentialTabOrder(document, window).map((el) => el.id);
    expect(order.indexOf('inner-btn')).toBeLessThan(order.indexOf('after'));
    expect(cssSelector(root.querySelector('#inner-btn'))).toContain('>>>');
  });
});

describe('pure detectors', () => {
  it('detects missing focus indicator from styles', () => {
    expect(
      isMissingFocusIndicator(
        { outlineStyle: 'none', outlineWidth: '0px', boxShadow: 'none' },
        { outlineStyle: 'none', outlineWidth: '0px', boxShadow: 'none' },
      ),
    ).toBe(true);
    expect(
      isMissingFocusIndicator(
        { outlineStyle: 'none', boxShadow: 'none' },
        { outlineStyle: 'none', boxShadow: '0 0 4px blue' },
      ),
    ).toBe(false);
  });

  it('detects positive tabindex and backward visual jumps in order', () => {
    const items = [
      { selector: '#p', tabindex: 4, rect: { top: 200, left: 0 } },
      { selector: '#n1', tabindex: null, rect: { top: 0, left: 0 } },
      { selector: '#n2', tabindex: null, rect: { top: 40, left: 0 } },
      { selector: '#n3', tabindex: null, rect: { top: -150, left: 0 } },
    ];
    const out = analyzeOrderJumps(items);
    expect(out.some((f) => f.selector === '#p')).toBe(true);
    expect(out.some((f) => f.selector === '#n3')).toBe(true);
  });

  it('detects cycle traps only when other tabbables exist', () => {
    const traj = ['#a', '#x', '#y', '#x', '#y', '#x', '#y'].map((selector) => ({ selector, defaultPrevented: true }));
    const traps = findCycleTraps(traj, 5);
    expect(traps.length).toBe(1);
    expect(traps[0].selectors).toEqual(['#x', '#y']);
    expect(traps[0].preventedDefault).toBe(true);
    // If there are only 2 tabbables total, wrapping around is normal.
    expect(findCycleTraps(traj, 2).length).toBe(0);
  });
});

describe('full fixture analysis (offline)', () => {
  it('finds all five categories in traps.html fixture', () => {
    loadFixture();
    const report = runLiveWalk(document, window, { maxSteps: 80 });
    const cats = report.findings.map((f) => f.category);
    expect(cats).toContain('trap');
    expect(cats).toContain('focus-lost');
    expect(cats).toContain('unreachable');
    expect(cats).toContain('order-jump');
    expect(cats).toContain('focus-indicator');

    const unreachable = report.findings.filter((f) => f.category === 'unreachable');
    expect(unreachable.some((f) => f.selector === '#unreachable-btn')).toBe(true);
    expect(unreachable.some((f) => f.selector === '#hidden-input')).toBe(false);

    const focusLost = report.findings.filter((f) => f.category === 'focus-lost');
    expect(focusLost.some((f) => f.selector === '#blur-on-focus')).toBe(true);

    const focusIndicator = report.findings.filter((f) => f.category === 'focus-indicator');
    expect(focusIndicator.length).toBeGreaterThanOrEqual(1);
    expect(focusIndicator.some((f) => f.selector === '#no-outline-btn')).toBe(true);
    expect(focusIndicator.some((f) => f.selector === '#btn-start')).toBe(false);

    const json = JSON.parse(reportToJson(report));
    expect(json.findings.length).toBe(report.findings.length);
    const md = reportToMarkdown(report);
    expect(md).toContain('Keyboard Trap Finder Report');
    expect(md).toContain('2.1.2');
  });

  it('static analyzeDom excludes hidden and negative tabindex from tab order', () => {
    loadFixture();
    const { tabOrder, findings } = analyzeDom(document, window);
    const ids = tabOrder.map((e) => e.id);
    expect(ids).not.toContain('unreachable-btn');
    expect(ids).not.toContain('hidden-input');
    expect(findings.some((f) => f.category === 'order-jump')).toBe(true);
  });
});
