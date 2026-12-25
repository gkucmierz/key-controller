import './style.css';
import { tracker } from '@gkucmierz/analytics';
import {
  getGlobalKeyController,
  createTriStateKey,
  TRI_STATE,
  isEditableTextTarget,
  isNativeControlConflict
} from '../src/index.js';
import { DICT } from './locales.js';

// Pre-mount synchronous theme & favicon init (Zero-FOUC)
const STORAGE_THEME = 'KC_theme';
const STORAGE_LANG = 'KC_lang';

const state = {
  dark: globalThis.localStorage?.getItem(STORAGE_THEME) !== 'light',
  lang: globalThis.localStorage?.getItem(STORAGE_LANG) === 'en' ? 'en' : 'pl',
  showHelp: globalThis.location?.hash === '#help',
  route: globalThis.location?.pathname || '/',
  spaceTriggers: 0,
  buttonClicks: 0,
  switchChecked: true,
  localScopeActive: true,
  localCardIdx: 0,
  fuelIdx: 0,
  rangeIdx: 1,
  currencyIdx: 0,
  unitIdx: 0,
  gridOverlay: false,
  fsmState: TRI_STATE.IDLE,
  fsmReason: 'init',
  copiedInstall: false,
  copiedSnippet: false,
  heldDisplay: new Set(),
  logs: []
};

const FUELS = ['PB95', 'ON', 'LPG', 'EV'];
const RANGES = ['7D', '30D', '90D', '1Y', 'ALL'];
const CURRENCIES = ['PLN', 'EUR', 'USD', 'CHF'];
const UNITS = ['L', 'gal', 'kWh'];
const LOCAL_CARDS = ['A', 'B', 'C', 'D'];

const applyTheme = (instant = false) => {
  const root = document.documentElement;
  if (instant) {
    root.classList.add('theme-switching');
  }
  const mode = state.dark ? 'dark' : 'light';
  root.setAttribute('data-theme', mode);
  root.classList.toggle('theme-light', !state.dark);
  root.style.colorScheme = mode;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', state.dark ? '#111214' : '#f7f6f2');
  const svgIcon = document.querySelector('link[rel="icon"][type="image/svg+xml"]');
  if (svgIcon) {
    svgIcon.setAttribute('href', state.dark ? '/key-controller-dark.svg' : '/key-controller-light.svg');
  }
  if (instant) {
    void root.offsetHeight;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('theme-switching')));
  }
};

document.documentElement.classList.add('preload');
applyTheme(false);

tracker.init('key-controller', 'https://analytics.7u.pl');

const t = () => DICT[state.lang] || DICT.pl;

const escHtml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const pushLog = (key, targetLabel, decision, kind, action) => {
  state.logs.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    key,
    targetLabel,
    decision,
    kind,
    action
  });
  if (state.logs.length > 8) state.logs.length = 8;
};

const describeTarget = (el) => {
  if (!el || !el.tagName) return 'BODY';
  const tag = String(el.tagName).toUpperCase();
  const type = tag === 'INPUT' ? `[${el.type || 'text'}]` : '';
  const role = el.getAttribute?.('role');
  return role ? `${tag}[role=${role}]` : `${tag}${type}`;
};

const navigateTo = (pathname, sectionId = null) => {
  state.route = pathname;
  const hash = state.showHelp ? '#help' : '';
  if (globalThis.history?.pushState) {
    globalThis.history.pushState({}, '', `${pathname}${hash}`);
  }
  render();
  if (sectionId) {
    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  } else if (pathname === '/') {
    globalThis.scrollTo?.({ top: 0, behavior: 'auto' });
  }
};

const openHelp = () => {
  state.showHelp = true;
  if (globalThis.location?.hash !== '#help') {
    globalThis.history?.replaceState?.({}, '', `${state.route || '/'}#help`);
  }
  render();
};

const closeHelp = () => {
  state.showHelp = false;
  if (globalThis.location?.hash === '#help') {
    globalThis.history?.replaceState?.({}, '', state.route || '/');
  }
  render();
};

const toggleTheme = () => {
  state.dark = !state.dark;
  globalThis.localStorage?.setItem(STORAGE_THEME, state.dark ? 'dark' : 'light');
  applyTheme(true);
  render();
};

const toggleLang = () => {
  state.lang = state.lang === 'pl' ? 'en' : 'pl';
  globalThis.localStorage?.setItem(STORAGE_LANG, state.lang);
  document.documentElement.setAttribute('lang', state.lang);
  render();
};

const QUICKSTART_SNIPPET = `import { getGlobalKeyController, createTriStateKey } from '@gkucmierz/key-controller';

const keys = getGlobalKeyController();

// 1. Focus-aware primary action (yields to focused buttons, inputs & ARIA controls)
keys.on('Space', () => rollDice());

// 2. Held-key chords & automatic collision suppression (ignoreUsedKeyModifiers)
keys.bindAll({
  ArrowLeft: () => cycleFuel(-1),
  ArrowRight: () => cycleFuel(1),
  'Shift+ArrowLeft': () => cycleRange(-1),
  'Shift+ArrowRight': () => cycleRange(1),
  c: () => cycleCurrency(1),
  'C+ArrowLeft': () => cycleCurrency(-1),
  'C+ArrowRight': () => cycleCurrency(1)
});

// 3. Multi-key command sequence (suppresses colliding G / R / I / D shortcuts)
keys.onSequence('/grid', () => toggleGridOverlay(), { timeoutMs: 2000 });

// 4. Deterministic Tri-State FSM: IDLE (0) -> HOLD (1) -> LATCH (2)
const boost = createTriStateKey({ key: 'Shift', onChange: (s) => setBoost(s) });`;

const JS_KEYWORDS = new Set(['import', 'from', 'const', 'let', 'var', 'return', 'function', 'true', 'false', 'null']);

const highlightJs = (code) => {
  const tokenRe = /(\/\/[^\n]*|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*(?=\s*\()|[A-Za-z_$][\w$]*(?=\s*:)|\b[A-Za-z_$][\w$]*\b|=>)/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = tokenRe.exec(code)) !== null) {
    if (m.index > last) out += escHtml(code.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok.startsWith('//')) cls = 'kc-syn-comment';
    else if (tok.startsWith("'")) cls = 'kc-syn-string';
    else if (tok === '=>' || JS_KEYWORDS.has(tok)) cls = 'kc-syn-keyword';
    else if (/^\d/.test(tok)) cls = 'kc-syn-number';
    else if (code.slice(tokenRe.lastIndex).match(/^\s*\(/)) cls = 'kc-syn-fn';
    else if (code.slice(tokenRe.lastIndex).match(/^\s*:/)) cls = 'kc-syn-prop';
    out += cls ? `<span class="${cls}">${escHtml(tok)}</span>` : escHtml(tok);
    last = tokenRe.lastIndex;
  }
  if (last < code.length) out += escHtml(code.slice(last));
  return out;
};

const API_ROWS = [
  ['getGlobalKeyController()', 'Singleton', 'Shared Symbol.for() controller across components and bundles with LIFO bubbling'],
  ['createKeyController(opts)', 'Factory', 'Isolated instance with optional custom target and injectable now() clock'],
  ['on(combo, fn, opts)', 'Binding', 'Supports Space, Shift+ArrowLeft, held chords C+ArrowRight, enabled(), allowInInput'],
  ['onSequence(seq, fn, opts)', 'Sequence', 'Multi-key command buffer (e.g. "/grid") suppressing single-key collisions'],
  ['bindAll(map, opts)', 'Batch', 'Registers a dictionary of shortcuts and returns one combined unsubscribe fn'],
  ['createTriStateKey(opts)', 'FSM', 'Zero-DOM 3-state machine: IDLE (0) -> HOLD (1) -> LATCH (2) with clean step-down'],
  ['isEditableTextTarget(el)', 'Guard', 'True only on text/search/number inputs, textarea, select, contenteditable'],
  ['isKeyAcceptedByEditableTarget(el, e)', 'Guard', 'Detects format-restricted inputs (type="number", pattern, inputmode) so rejected keys like Space bubble up'],
  ['isNativeControlConflict(el, k)', 'Guard', 'Protects Space/Enter on buttons, links, switches, options, and nested children']
];

const EXTERNAL_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;

const appEl = document.getElementById('app');

function render() {
  const L = t();
  const activeNav = state.route;
  const preserveInput = document.activeElement?.id === 'kc-text-sandbox';
  const prevInputVal = document.getElementById('kc-text-sandbox')?.value ?? '';
  const prevSelStart = preserveInput ? document.activeElement.selectionStart : null;
  const prevSelEnd = preserveInput ? document.activeElement.selectionEnd : null;

  appEl.innerHTML = `
    <header class="kc-header">
      <div class="kc-header-inner">
        <a href="/" class="kc-brand" data-nav="/">
          <img src="${state.dark ? '/key-controller-dark.svg' : '/key-controller-light.svg'}" alt="Key Controller" />
          <span>${escHtml(L.brand)}</span>
        </a>
        <nav class="kc-nav" aria-label="Main navigation">
          <a href="/sandbox" class="kc-nav-link ${activeNav === '/sandbox' || activeNav === '/' ? 'is-active' : ''}" data-nav="/sandbox" data-sec="sec-focus">${escHtml(L.navPlayground)}</a>
          <a href="/chords" class="kc-nav-link ${activeNav === '/chords' ? 'is-active' : ''}" data-nav="/chords" data-sec="sec-chords">${escHtml(L.navChords)}</a>
          <a href="/tri-state" class="kc-nav-link ${activeNav === '/tri-state' ? 'is-active' : ''}" data-nav="/tri-state" data-sec="sec-fsm">${escHtml(L.navTriState)}</a>
          <a href="/api" class="kc-nav-link ${activeNav === '/api' ? 'is-active' : ''}" data-nav="/api" data-sec="sec-api">${escHtml(L.navApi)}</a>
          <button type="button" class="kc-util-btn kc-util-icon" id="kc-lang-btn" aria-label="${escHtml(L.shortcutLang)}">${state.lang.toUpperCase()}</button>
          <button type="button" class="kc-util-btn kc-util-icon" id="kc-theme-btn" aria-label="${escHtml(L.shortcutTheme)}">
            ${
              state.dark
                ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>'
                : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
            }
          </button>
          <button type="button" class="kc-util-btn kc-util-icon" id="kc-help-btn" aria-label="${escHtml(L.shortcutHelp)}">?</button>
        </nav>
      </div>
    </header>

    <main class="kc-main">
      <section class="kc-hero">
        <div class="kc-hero-top">
          <span class="kc-badge mono">${escHtml(L.npmBadge)}</span>
          <div class="kc-stat-pills">
            <span class="kc-stat-pill">${escHtml(L.statZeroDeps)}</span>
            <span class="kc-stat-pill">${escHtml(L.statBubbling)}</span>
            <span class="kc-stat-pill">${escHtml(L.statFocusGuard)}</span>
            <span class="kc-stat-pill">${escHtml(L.statFsm)}</span>
          </div>
        </div>
        <h1>${escHtml(L.heroTitle)}</h1>
        <p class="kc-hero-lead">${escHtml(L.heroLead)}</p>
        <div class="kc-install-row">
          <div class="kc-install-cmd mono">
            <span>npm i @gkucmierz/key-controller</span>
            <button type="button" class="kc-btn kc-btn-fixed" id="kc-copy-install">
              <span class="kc-btn-sizer" aria-hidden="true">${escHtml(L.installCopy)}</span>
              <span class="kc-btn-sizer" aria-hidden="true">${escHtml(L.installCopied)}</span>
              <span>${escHtml(state.copiedInstall ? L.installCopied : L.installCopy)}</span>
            </button>
          </div>
          <div class="kc-keystrip" aria-label="Active keys">
            ${['Space', 'Shift', 'C', 'U', '←', '→', 'L', 'T', '?']
              .map(
                (k) =>
                  `<kbd class="kc-kbd ${state.heldDisplay.has(k) ? 'is-live' : ''}">${escHtml(k)}</kbd>`
              )
              .join('')}
          </div>
        </div>
      </section>

      <section class="kc-card" id="sec-inspector">
        <div class="kc-card-head">
          <h2>${escHtml(L.inspectorTitle)}</h2>
          <button type="button" class="kc-btn" id="kc-clear-log">${escHtml(L.inspectorClear)}</button>
        </div>
        <p class="kc-card-lead">${escHtml(L.inspectorHint)}</p>
        <div class="kc-table-wrap">
          <table class="kc-table">
            <thead>
              <tr>
                <th>${escHtml(L.colKey)}</th>
                <th>${escHtml(L.colTarget)}</th>
                <th>${escHtml(L.colDecision)}</th>
                <th>${escHtml(L.colAction)}</th>
              </tr>
            </thead>
            <tbody>
              ${
                state.logs.length === 0
                  ? `<tr><td colspan="4" style="color: var(--kc-muted); text-align: center; padding: 14px;">${escHtml(L.inspectorEmpty)}</td></tr>`
                  : state.logs
                      .map(
                        (row) => `
                        <tr>
                          <td><span class="kc-cell-inner"><kbd class="kc-kbd">${escHtml(row.key)}</kbd></span></td>
                          <td><span class="kc-cell-inner mono">${escHtml(row.targetLabel)}</span></td>
                          <td><span class="kc-cell-inner"><span class="kc-decision is-${row.kind}">${escHtml(row.decision)}</span></span></td>
                          <td><span class="kc-cell-inner">${escHtml(row.action)}</span></td>
                        </tr>`
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="kc-card" id="sec-focus">
        <div class="kc-card-head">
          <h2>${escHtml(L.focusTitle)}</h2>
          <button type="button" class="kc-btn" id="kc-blur-stage">${escHtml(L.focusCanvasBtn)}</button>
        </div>
        <p class="kc-card-lead">${escHtml(L.focusLead)}</p>
        <div class="kc-grid-2">
          <div class="kc-panel">
            <span class="kc-panel-label">${escHtml(L.focusActionLabel)}</span>
            <div class="kc-big-val mono">${escHtml(L.focusActionValue)}: ${state.spaceTriggers} ${escHtml(L.focusActionCount)}</div>
            <button type="button" class="kc-btn is-primary" id="kc-test-button">
              ${escHtml(L.focusTestBtn)} (${state.buttonClicks} ${escHtml(L.focusTestBtnClicks)})
            </button>
            <label class="kc-switch-label">
              <input type="checkbox" id="kc-test-checkbox" ${state.switchChecked ? 'checked' : ''} />
              <span>${escHtml(L.focusSwitchLabel)}</span>
            </label>
            <input
              type="text"
              id="kc-text-sandbox"
              class="kc-input"
              value="${escHtml(prevInputVal)}"
              placeholder="${escHtml(L.focusInputPlaceholder)}"
            />
          </div>

          <div class="kc-panel ${state.localScopeActive ? 'is-active-scope' : ''}">
            <div class="kc-card-head">
              <span class="kc-panel-label">${escHtml(L.focusInnerLabel)}</span>
              <button type="button" class="kc-btn kc-btn-fixed ${state.localScopeActive ? 'is-primary' : ''}" id="kc-toggle-local">
                <span class="kc-btn-sizer" aria-hidden="true">${escHtml(L.focusInnerToggleOn)}</span>
                <span class="kc-btn-sizer" aria-hidden="true">${escHtml(L.focusInnerToggleOff)}</span>
                <span>${escHtml(state.localScopeActive ? L.focusInnerToggleOn : L.focusInnerToggleOff)}</span>
              </button>
            </div>
            <p class="kc-card-lead">${escHtml(L.focusInnerHint)}</p>
            <span class="kc-panel-label">${escHtml(L.focusInnerCard)}: ${LOCAL_CARDS[state.localCardIdx]}</span>
            <div class="kc-cards-row">
              ${LOCAL_CARDS.map(
                (card, idx) =>
                  `<div class="kc-mini-card ${idx === state.localCardIdx && state.localScopeActive ? 'is-selected' : ''}">${card}</div>`
              ).join('')}
            </div>
          </div>
        </div>
      </section>

      <section class="kc-card" id="sec-chords">
        <div class="kc-card-head">
          <h2>${escHtml(L.chordsTitle)}</h2>
        </div>
        <p class="kc-card-lead">${escHtml(L.chordsLead)}</p>
        <div class="kc-grid-4">
          <div class="kc-panel">
            <span class="kc-panel-label">${escHtml(L.chordFuel)}</span>
            <div class="kc-big-val mono">${FUELS[state.fuelIdx]}</div>
            <span class="mono" style="font-size: 0.78rem; color: var(--kc-muted);">${escHtml(L.chordFuelKeys)}</span>
          </div>
          <div class="kc-panel">
            <span class="kc-panel-label">${escHtml(L.chordRange)}</span>
            <div class="kc-big-val mono">${RANGES[state.rangeIdx]}</div>
            <span class="mono" style="font-size: 0.78rem; color: var(--kc-muted);">${escHtml(L.chordRangeKeys)}</span>
          </div>
          <div class="kc-panel">
            <span class="kc-panel-label">${escHtml(L.chordCurrency)}</span>
            <div class="kc-big-val mono">${CURRENCIES[state.currencyIdx]}</div>
            <span class="mono" style="font-size: 0.78rem; color: var(--kc-muted);">${escHtml(L.chordCurrencyKeys)}</span>
          </div>
          <div class="kc-panel">
            <span class="kc-panel-label">${escHtml(L.chordUnit)}</span>
            <div class="kc-big-val mono">${UNITS[state.unitIdx]}</div>
            <span class="mono" style="font-size: 0.78rem; color: var(--kc-muted);">${escHtml(L.chordUnitKeys)}</span>
          </div>
        </div>
      </section>

      <section class="kc-card" id="sec-fsm">
        <div class="kc-card-head">
          <h2>${escHtml(L.seqTitle)}</h2>
        </div>
        <p class="kc-card-lead">${escHtml(L.seqLead)}</p>
        <div class="kc-grid-2">
          <div class="kc-panel">
            <div class="kc-card-head">
              <span class="kc-panel-label">${escHtml(L.seqBoxTitle)}</span>
              <button type="button" class="kc-btn" id="kc-reset-grid">${escHtml(L.seqReset)}</button>
            </div>
            <div class="kc-grid-preview ${state.gridOverlay ? 'is-grid' : ''}">
              <span class="mono" style="font-weight: 700;">${escHtml(state.gridOverlay ? L.seqStateOn : L.seqStateOff)}</span>
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="2.5" fill="currentColor" fill-opacity="${state.gridOverlay ? '0.08' : '0.18'}" />
                ${
                  state.gridOverlay
                    ? '<line x1="9" y1="3" x2="9" y2="21" /><line x1="15" y1="3" x2="15" y2="21" /><line x1="3" y1="9" x2="21" y2="9" /><line x1="3" y1="15" x2="21" y2="15" />'
                    : '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" fill-opacity="0.22" />'
                }
              </svg>
            </div>
          </div>

          <div class="kc-panel">
            <span class="kc-panel-label">${escHtml(L.fsmBoxTitle)}</span>
            <div class="kc-fsm-track">
              <div class="kc-fsm-node is-idle ${state.fsmState === TRI_STATE.IDLE ? 'is-on' : ''}">${escHtml(L.fsmIdle)}</div>
              <div class="kc-fsm-node is-hold ${state.fsmState === TRI_STATE.HOLD ? 'is-on' : ''}">${escHtml(L.fsmHold)}</div>
              <div class="kc-fsm-node is-latch ${state.fsmState === TRI_STATE.LATCH ? 'is-on' : ''}">${escHtml(L.fsmLatch)}</div>
            </div>
            <span class="kc-card-lead">${escHtml(L.fsmGuide)}</span>
            <span class="mono" style="font-size: 0.76rem; color: var(--kc-muted);">${escHtml(L.fsmReason)}: ${escHtml(state.fsmReason)}</span>
          </div>
        </div>
      </section>

      <section class="kc-card" id="sec-api">
        <div class="kc-card-head">
          <h2>${escHtml(L.apiTitle)}</h2>
        </div>
        <div class="kc-code-wrap">
          <div class="kc-code-bar">
            <span class="kc-code-lang mono">JavaScript (ESM)</span>
            <button type="button" class="kc-btn kc-code-copy" id="kc-copy-snippet">${escHtml(state.copiedSnippet ? L.installCopied : L.installCopy)}</button>
          </div>
          <pre class="kc-code"><code>${highlightJs(QUICKSTART_SNIPPET)}</code></pre>
        </div>
        <div class="kc-table-wrap">
          <table class="kc-table">
            <thead>
              <tr>
                <th>${escHtml(L.apiTableMethod)}</th>
                <th>${escHtml(L.apiTableRole)}</th>
                <th>${escHtml(L.apiTableNotes)}</th>
              </tr>
            </thead>
            <tbody>
              ${API_ROWS.map(
                ([sym, role, notes]) => `
                <tr>
                  <td><span class="kc-cell-inner mono" style="font-weight: 700;">${escHtml(sym)}</span></td>
                  <td><span class="kc-cell-inner"><span class="kc-badge">${escHtml(role)}</span></span></td>
                  <td><span class="kc-cell-inner">${escHtml(notes)}</span></td>
                </tr>`
              ).join('')}
            </tbody>
          </table>
        </div>
      </section>
    </main>

    <footer class="kc-footer">
      <span>${escHtml(L.footerLicense)}</span>
      <div class="kc-footer-links">
        <a href="https://www.npmjs.com/package/@gkucmierz/key-controller" target="_blank" rel="nofollow noopener noreferrer" class="kc-ext-link">npm ${EXTERNAL_ICON}</a>
        <a href="https://gitea.7u.pl/gkucmierz/key-controller" target="_blank" rel="noopener">Gitea</a>
        <a href="https://nano-ui.7u.pl/" target="_blank" rel="noopener">nano-ui.7u.pl</a>
        <a href="https://7u.pl/" target="_blank" rel="noopener">7u.pl</a>
      </div>
    </footer>

    <div class="kc-modal-overlay" id="kc-help-overlay" ${state.showHelp ? '' : 'hidden'}>
      <div class="kc-modal-window" role="dialog" aria-modal="true" aria-labelledby="kc-help-title">
        <div class="kc-modal-header">
          <h2 id="kc-help-title">${escHtml(L.shortcutsTitle)}</h2>
          <button type="button" class="kc-modal-close" id="kc-help-close" aria-label="Close">×</button>
        </div>
        <div class="kc-modal-body">
          <section class="shortcut-group">
            <h3 class="group-title">${escHtml(L.shortcutsGlobal)}</h3>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">L</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutLang)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">T</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutTheme)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">?</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutHelp)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">ESC</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutEsc)}</span></div>
          </section>
          <section class="shortcut-group">
            <h3 class="group-title">${escHtml(L.shortcutsPlayground)}</h3>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">Space</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutSpace)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">←</kbd><kbd class="kc-kbd">→</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutArrows)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">Shift</kbd><kbd class="kc-kbd">←</kbd><kbd class="kc-kbd">→</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutShiftArrows)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">C</kbd><kbd class="kc-kbd">U</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutChords)}</span></div>
            <div class="shortcut-row"><span class="shortcut-keys"><kbd class="kc-kbd">Shift</kbd></span><span class="shortcut-desc">${escHtml(L.shortcutShiftFsm)}</span></div>
          </section>
        </div>
      </div>
    </div>
  `;

  // Wire DOM click listeners cleanly
  appEl.querySelectorAll('[data-nav]').forEach((link) => {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      navigateTo(link.getAttribute('data-nav'), link.getAttribute('data-sec'));
    });
  });

  document.getElementById('kc-lang-btn')?.addEventListener('click', toggleLang);
  document.getElementById('kc-theme-btn')?.addEventListener('click', toggleTheme);
  document.getElementById('kc-help-btn')?.addEventListener('click', () => {
    if (state.showHelp) closeHelp();
    else openHelp();
  });
  document.getElementById('kc-help-close')?.addEventListener('click', closeHelp);
  document.getElementById('kc-help-overlay')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeHelp();
  });
  document.getElementById('kc-clear-log')?.addEventListener('click', () => {
    state.logs = [];
    render();
  });
  document.getElementById('kc-blur-stage')?.addEventListener('click', () => {
    document.activeElement?.blur?.();
  });
  document.getElementById('kc-test-button')?.addEventListener('click', () => {
    state.buttonClicks += 1;
    pushLog('Space / Click', 'BUTTON', 'YIELDED (native)', 'yielded', `Button click #${state.buttonClicks}`);
    render();
  });
  document.getElementById('kc-test-checkbox')?.addEventListener('change', (e) => {
    state.switchChecked = Boolean(e.target.checked);
    render();
  });
  document.getElementById('kc-toggle-local')?.addEventListener('click', () => {
    state.localScopeActive = !state.localScopeActive;
    render();
  });
  document.getElementById('kc-reset-grid')?.addEventListener('click', () => {
    state.gridOverlay = false;
    render();
  });
  document.getElementById('kc-copy-snippet')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard?.writeText(QUICKSTART_SNIPPET);
      state.copiedSnippet = true;
      render();
      setTimeout(() => {
        state.copiedSnippet = false;
        render();
      }, 1500);
    } catch {
      // Clipboard unavailable in restricted context
    }
  });
  document.getElementById('kc-copy-install')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard?.writeText('npm i @gkucmierz/key-controller');
      state.copiedInstall = true;
      render();
      setTimeout(() => {
        state.copiedInstall = false;
        render();
      }, 1500);
    } catch {
      // Clipboard unavailable in restricted context
    }
  });

  if (preserveInput) {
    const input = document.getElementById('kc-text-sandbox');
    if (input) {
      input.focus();
      if (prevSelStart !== null && prevSelEnd !== null) {
        input.setSelectionRange(prevSelStart, prevSelEnd);
      }
    }
  }
}

// Dogfood @gkucmierz/key-controller directly!
const keys = getGlobalKeyController();

// Root app bindings (outermost in LIFO stack)
keys.bindAll({
  l: () => {
    toggleLang();
    pushLog('L', describeTarget(document.activeElement), 'MATCHED', 'matched', `Lang → ${state.lang.toUpperCase()}`);
    render();
  },
  t: () => {
    toggleTheme();
    pushLog('T', describeTarget(document.activeElement), 'MATCHED', 'matched', `Theme → ${state.dark ? 'Dark' : 'Light'}`);
    render();
  },
  '?': () => {
    if (state.showHelp) closeHelp();
    else openHelp();
  },
  Escape: () => {
    if (state.showHelp) {
      closeHelp();
      return;
    }
    if (isEditableTextTarget(document.activeElement)) {
      document.activeElement.blur();
      pushLog('Esc', 'INPUT', 'MATCHED', 'matched', 'Blurred text input');
      render();
    }
  },
  Space: (e) => {
    if (state.showHelp) return;
    state.spaceTriggers += 1;
    pushLog('Space', describeTarget(e?.target), 'MATCHED', 'matched', `Primary action #${state.spaceTriggers}`);
    render();
  },
  ArrowLeft: () => {
    state.fuelIdx = (state.fuelIdx - 1 + FUELS.length) % FUELS.length;
    pushLog('←', describeTarget(document.activeElement), 'MATCHED (root)', 'matched', `Fuel → ${FUELS[state.fuelIdx]}`);
    render();
  },
  ArrowRight: () => {
    state.fuelIdx = (state.fuelIdx + 1) % FUELS.length;
    pushLog('→', describeTarget(document.activeElement), 'MATCHED (root)', 'matched', `Fuel → ${FUELS[state.fuelIdx]}`);
    render();
  },
  'Shift+ArrowLeft': () => {
    state.rangeIdx = (state.rangeIdx - 1 + RANGES.length) % RANGES.length;
    pushLog('Shift+←', describeTarget(document.activeElement), 'CHORD (suppressed ←)', 'chord', `Range → ${RANGES[state.rangeIdx]}`);
    render();
  },
  'Shift+ArrowRight': () => {
    state.rangeIdx = (state.rangeIdx + 1) % RANGES.length;
    pushLog('Shift+→', describeTarget(document.activeElement), 'CHORD (suppressed →)', 'chord', `Range → ${RANGES[state.rangeIdx]}`);
    render();
  },
  c: () => {
    state.currencyIdx = (state.currencyIdx + 1) % CURRENCIES.length;
    pushLog('C (tap)', describeTarget(document.activeElement), 'MATCHED (keyup)', 'matched', `Currency → ${CURRENCIES[state.currencyIdx]}`);
    render();
  },
  'C+ArrowLeft': () => {
    state.currencyIdx = (state.currencyIdx - 1 + CURRENCIES.length) % CURRENCIES.length;
    pushLog('C+←', describeTarget(document.activeElement), 'HELD CHORD', 'chord', `Currency → ${CURRENCIES[state.currencyIdx]}`);
    render();
  },
  'C+ArrowRight': () => {
    state.currencyIdx = (state.currencyIdx + 1) % CURRENCIES.length;
    pushLog('C+→', describeTarget(document.activeElement), 'HELD CHORD', 'chord', `Currency → ${CURRENCIES[state.currencyIdx]}`);
    render();
  },
  u: () => {
    state.unitIdx = (state.unitIdx + 1) % UNITS.length;
    pushLog('U (tap)', describeTarget(document.activeElement), 'MATCHED (keyup)', 'matched', `Unit → ${UNITS[state.unitIdx]}`);
    render();
  },
  'U+ArrowLeft': () => {
    state.unitIdx = (state.unitIdx - 1 + UNITS.length) % UNITS.length;
    pushLog('U+←', describeTarget(document.activeElement), 'HELD CHORD', 'chord', `Unit → ${UNITS[state.unitIdx]}`);
    render();
  },
  'U+ArrowRight': () => {
    state.unitIdx = (state.unitIdx + 1) % UNITS.length;
    pushLog('U+→', describeTarget(document.activeElement), 'HELD CHORD', 'chord', `Unit → ${UNITS[state.unitIdx]}`);
    render();
  }
});

// Inner LIFO local tool scope (mounted AFTER root -> intercepts arrows while active)
keys.on(
  'ArrowLeft',
  () => {
    state.localCardIdx = (state.localCardIdx - 1 + LOCAL_CARDS.length) % LOCAL_CARDS.length;
    pushLog('←', describeTarget(document.activeElement), 'MATCHED (LIFO inner)', 'chord', `Local Card → ${LOCAL_CARDS[state.localCardIdx]}`);
    render();
  },
  { enabled: () => state.localScopeActive && !state.showHelp }
);

keys.on(
  'ArrowRight',
  () => {
    state.localCardIdx = (state.localCardIdx + 1) % LOCAL_CARDS.length;
    pushLog('→', describeTarget(document.activeElement), 'MATCHED (LIFO inner)', 'chord', `Local Card → ${LOCAL_CARDS[state.localCardIdx]}`);
    render();
  },
  { enabled: () => state.localScopeActive && !state.showHelp }
);

// Multi-key command sequence (/grid)
keys.onSequence(
  '/grid',
  () => {
    state.gridOverlay = !state.gridOverlay;
    pushLog('/grid', describeTarget(document.activeElement), 'SEQUENCE', 'matched', `Grid Overlay → ${state.gridOverlay ? 'ON' : 'OFF'}`);
    render();
  },
  { timeoutMs: 2000 }
);

// Tri-State FSM on Shift
const shiftFsm = createTriStateKey({
  key: 'Shift',
  onChange: (next, _prev, meta) => {
    state.fsmState = next;
    state.fsmReason = meta.reason;
    pushLog('Shift', 'FSM', `TRI-STATE → ${meta.name.toUpperCase()}`, 'chord', meta.reason);
    render();
  }
});

const mapDisplayKey = (raw) => {
  if (raw === ' ') return 'Space';
  if (raw === 'ArrowLeft') return '←';
  if (raw === 'ArrowRight') return '→';
  if (raw === 'Shift') return 'Shift';
  if (raw === '?') return '?';
  const up = String(raw || '').toUpperCase();
  if (['C', 'U', 'L', 'T'].includes(up)) return up;
  return null;
};

// Passive telemetry observer for live keycap LEDs + yielded-event logging + Tri-State FSM
window.addEventListener('keydown', (e) => {
  const disp = mapDisplayKey(e.key);
  if (disp) state.heldDisplay.add(disp);
  shiftFsm.handleKeyDown(e);

  if (isEditableTextTarget(e.target) && ['l', 't', ' ', '?'].includes(String(e.key).toLowerCase())) {
    pushLog(disp || e.key, describeTarget(e.target), 'YIELDED (text input)', 'yielded', 'Typed into input');
    render();
  } else if (e.key === ' ' && isNativeControlConflict(e.target, ' ')) {
    pushLog('Space', describeTarget(e.target), 'YIELDED (native)', 'yielded', 'Native control activation');
    render();
  } else if (disp) {
    render();
  }
});

window.addEventListener('keyup', (e) => {
  const disp = mapDisplayKey(e.key);
  if (disp) state.heldDisplay.delete(disp);
  shiftFsm.handleKeyUp(e);
  if (disp) render();
});

window.addEventListener('blur', () => {
  state.heldDisplay.clear();
  shiftFsm.handleBlur();
  render();
});

window.addEventListener('popstate', () => {
  state.route = globalThis.location?.pathname || '/';
  state.showHelp = globalThis.location?.hash === '#help';
  render();
});

window.addEventListener('hashchange', () => {
  state.showHelp = globalThis.location?.hash === '#help';
  render();
});

render();
requestAnimationFrame(() => document.documentElement.classList.remove('preload'));
