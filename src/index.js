/**
 * @gkucmierz/key-controller
 * Ultra-minimal, focus-aware keyboard shortcut front-controller with automatic
 * used-modifier collision resolution (`ignoreUsedKeyModifiers`) — supporting both
 * standard modifiers (`Shift`, `Ctrl`, `Alt`, `Meta`) and held letter/key modifiers
 * (e.g. `C+ArrowLeft`, `U+ArrowRight`).
 */

export const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'range',
  'button',
  'submit',
  'reset',
  'image',
  'color',
  'file',
  'hidden'
]);

const ARROW_KEYS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown']);

/**
 * Returns true ONLY when focus is inside a genuine text-entry control
 * (text/search/number input, textarea, select, or contenteditable).
 * Non-text inputs such as <input type="checkbox"> (NanoSwitch) return false
 * so single-key shortcuts ([W], [L], [T], [?], [←/→]) continue to work!
 */
export const isEditableTextTarget = (target) => {
  if (!target || Object(target) !== target) return false;
  if (target.isContentEditable || target.contentEditable === 'true') return true;

  const tag = String(target.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') {
    return !target.readOnly && !target.disabled;
  }
  if (tag === 'INPUT') {
    const type = String(target.type || 'text').toLowerCase();
    if (NON_TEXT_INPUT_TYPES.has(type)) return false;
    return !target.readOnly && !target.disabled;
  }
  return false;
};

const readTargetAttr = (target, name) => {
  if (Boolean(target?.getAttribute && target.getAttribute.call)) {
    return target.getAttribute(name);
  }
  return target?.[name] ?? null;
};

const compileSingleCharPattern = (patternStr) => {
  const src = String(patternStr || '').trim();
  if (!src) return null;
  const unanchored = src.replace(/^\^/, '').replace(/\$$/, '');
  if (/^\[(?:\\.|[^\]\\])+\](?:[*+?]|{\d+(?:,\d*)?})?$/.test(unanchored)) {
    const classPart = unanchored.replace(/(?:[*+?]|{\d+(?:,\d*)?})$/, '');
    try {
      return new RegExp(`^${classPart}$`);
    } catch {
      return null;
    }
  }
  if (/^\\d(?:[*+?]|{\d+(?:,\d*)?})?$/.test(unanchored)) {
    return /^[0-9]$/;
  }
  return null;
};

/**
 * Returns `false` when a focused editable `<input>` has a restricted format
 * (`data-key-accept`, `pattern`, `type="number"`, `type="email"`, `type="url"`,
 * `inputmode="numeric"`, or `inputmode="decimal"`) that CANNOT accept `rawKey`.
 * Disallowed keys (e.g. `Space` or letters in a numeric / masked input) are ignored
 * by the input and bubble up to parent/global shortcuts in `key-controller`.
 */
export const isKeyAcceptedByEditableTarget = (target, rawKey) => {
  if (!target || Object(target) !== target) return true;
  const ch = String(rawKey ?? '');
  if (ch.length !== 1) return true;

  const tag = String(target.tagName || '').toUpperCase();
  if (tag !== 'INPUT') return true;

  const keyAcceptAttr = readTargetAttr(target, 'data-key-accept');
  if (keyAcceptAttr) {
    try {
      return new RegExp(keyAcceptAttr).test(ch);
    } catch {
      // ignore invalid regex
    }
  }

  const patternAttr = readTargetAttr(target, 'pattern');
  if (patternAttr) {
    const singleCharRe = compileSingleCharPattern(patternAttr);
    if (singleCharRe) {
      return singleCharRe.test(ch);
    }
    if (ch === ' ' && !/[ \t]|\\s/.test(String(patternAttr))) {
      return false;
    }
  }

  const type = String(target.type || 'text').toLowerCase();
  if (type === 'number') {
    return /^[0-9+\-.,eE]$/.test(ch);
  }
  if ((type === 'email' || type === 'url') && ch === ' ') {
    return false;
  }

  const inputMode = String(
    target.inputMode || readTargetAttr(target, 'inputmode') || ''
  ).toLowerCase();
  if (inputMode === 'numeric') {
    return /^[0-9+-]$/.test(ch);
  }
  if (inputMode === 'decimal') {
    return /^[0-9+\-.,]$/.test(ch);
  }

  return true;
};

/**
 * Prevents hijacking native browser activation keys on focused interactive controls:
 * - Space / Enter on focused buttons, checkboxes (switches), radios, or links
 * - Arrow keys on focused range sliders or radio groups
 */
const NATIVE_SPACE_ROLES = new Set([
  'button',
  'switch',
  'checkbox',
  'option',
  'radio',
  'tab',
  'menuitem',
  'gridcell'
]);

const NATIVE_SPACE_ANCESTOR_SELECTOR = [
  'button',
  'a[href]',
  'summary',
  ...[...NATIVE_SPACE_ROLES].map((r) => `[role="${r}"]`)
].join(', ');

export const isNativeControlConflict = (target, normalizedKey) => {
  if (!target || Object(target) !== target) return false;
  const tag = String(target.tagName || '').toUpperCase();
  const type = tag === 'INPUT' ? String(target.type || '').toLowerCase() : '';
  const role =
    Boolean(target.getAttribute && target.getAttribute.call)
      ? String(target.getAttribute('role') || '').toLowerCase()
      : '';

  if (normalizedKey === ' ' || normalizedKey === 'space' || normalizedKey === 'enter') {
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
    if (tag === 'INPUT' && NON_TEXT_INPUT_TYPES.has(type) && type !== 'range') return true;
    if (NATIVE_SPACE_ROLES.has(role)) return true;
    if (Boolean(target.closest && target.closest.call) && target.closest(NATIVE_SPACE_ANCESTOR_SELECTOR)) {
      return true;
    }
  }

  if (ARROW_KEYS.has(normalizedKey)) {
    if ((tag === 'INPUT' && (type === 'range' || type === 'radio')) || role === 'slider') {
      return true;
    }
  }

  return false;
};

const normalizeKeyName = (rawKey) => {
  const rawStr = String(rawKey ?? '');
  if (rawStr === ' ') return ' ';
  const k = rawStr.trim().toLowerCase();
  if (k === 'space' || k === 'spacebar') return ' ';
  if (k === 'esc') return 'escape';
  if (k === 'left') return 'arrowleft';
  if (k === 'right') return 'arrowright';
  if (k === 'up') return 'arrowup';
  if (k === 'down') return 'arrowdown';
  return k;
};

const sameHeldKeys = (a, b) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
};

/**
 * Parses a key combo string such as:
 * - 'w', ' ', 'Space', 'ArrowLeft', '?'
 * - 'Shift+ArrowLeft', 'Ctrl+K'
 * - 'C+ArrowLeft', 'U+ArrowRight' (held-key chord modifiers)
 */
export const parseKeyCombo = (combo) => {
  const rawStr = String(combo ?? '');
  if (rawStr === ' ') {
    return { key: ' ', shift: false, ctrl: false, alt: false, meta: false, heldKeys: [] };
  }
  const raw = rawStr.trim();
  if (raw === '+') {
    return { key: '+', shift: false, ctrl: false, alt: false, meta: false, heldKeys: [] };
  }

  const parts = raw.split('+').map((p) => p.trim()).filter(Boolean);
  const spec = {
    key: '',
    shift: false,
    ctrl: false,
    alt: false,
    meta: false,
    heldKeys: []
  };

  for (let i = 0; i < parts.length; i++) {
    const token = parts[i].toLowerCase();
    if (i < parts.length - 1) {
      if (token === 'shift') {
        spec.shift = true;
        continue;
      }
      if (token === 'ctrl' || token === 'control') {
        spec.ctrl = true;
        continue;
      }
      if (token === 'alt' || token === 'option') {
        spec.alt = true;
        continue;
      }
      if (token === 'meta' || token === 'cmd' || token === 'command') {
        spec.meta = true;
        continue;
      }
      const modKey = normalizeKeyName(parts[i]);
      if (modKey && !spec.heldKeys.includes(modKey)) {
        spec.heldKeys.push(modKey);
      }
      continue;
    }
    spec.key = normalizeKeyName(parts[i]);
  }

  spec.heldKeys.sort();
  return spec;
};

/**
 * Creates a keyboard shortcut front-controller instance.
 *
 * Key feature — `ignoreUsedKeyModifiers` (default: `true`):
 * - Works for both native modifiers (`Shift+ArrowLeft`) and held-key modifiers
 *   (`C+ArrowLeft`, `U+ArrowRight`).
 * - If Component A binds `'ArrowLeft'` and Component B binds `'Shift+ArrowLeft'` or `'C+ArrowLeft'`,
 *   pressing `Shift + ArrowLeft` or `C + ArrowLeft` sees that the modified combo is claimed
 *   in the controller, so it fires ONLY Component B and automatically skips Component A!
 * - If a key (e.g. `'c'`) is bound both as a standalone shortcut (`'c'`) and as a held modifier
 *   (`'C+ArrowLeft'`), tapping `'c'` fires `'c'` on release (`keyup`), while holding `'c'` + `'ArrowLeft'`
 *   fires only `'C+ArrowLeft'` without triggering standalone `'c'` or plain `'ArrowLeft'`.
 */
const MODIFIER_ONLY_KEYS = new Set(['shift', 'control', 'alt', 'meta', 'capslock', 'dead', 'process']);

export const createKeyController = ({
  target = typeof window !== 'undefined' ? window : null,
  now = () => Date.now()
} = {}) => {
  const bindings = new Set();
  const sequenceBindings = new Set();
  const heldKeyState = new Map();
  let seqBuffer = '';
  let seqLastTs = 0;
  let isListening = false;

  const resetSequenceBuffer = () => {
    seqBuffer = '';
    seqLastTs = 0;
  };

  const getActiveSequenceEntries = (inEditableText) => {
    const active = [];
    for (const entry of sequenceBindings) {
      if (entry.enabled && entry.enabled() === false) continue;
      if (inEditableText && !entry.allowInInput) continue;
      active.push(entry);
    }
    return active;
  };

  const handleSequenceKeyDown = (e, eventKey, inEditableText, ctrl, alt, meta) => {
    if (sequenceBindings.size === 0) return false;

    const activeEntries = getActiveSequenceEntries(inEditableText);
    if (activeEntries.length === 0) {
      resetSequenceBuffer();
      return false;
    }

    if (eventKey === 'escape') {
      if (seqBuffer.length > 0) {
        resetSequenceBuffer();
        if (typeof e.preventDefault === 'function') e.preventDefault();
        return true;
      }
      return false;
    }

    if (ctrl || alt || meta) {
      resetSequenceBuffer();
      return false;
    }

    if (MODIFIER_ONLY_KEYS.has(eventKey)) {
      return false;
    }

    const rawChar = String(e.key ?? '');
    if (rawChar.length !== 1) {
      resetSequenceBuffer();
      return false;
    }

    if (e.repeat) {
      return seqBuffer.length > 0;
    }

    const ts = Number(now());
    const maxTimeout = activeEntries.reduce((acc, entry) => Math.max(acc, entry.timeoutMs), 0);
    if (seqBuffer.length > 0 && ts - seqLastTs > maxTimeout) {
      resetSequenceBuffer();
    }

    const char = rawChar.toLowerCase();
    const candidate = seqBuffer + char;

    const exactMatches = [];
    const prefixMatches = [];
    for (const entry of activeEntries) {
      if (seqBuffer.length > 0 && ts - seqLastTs > entry.timeoutMs) continue;
      if (entry.sequence === candidate) {
        exactMatches.push(entry);
      } else if (entry.sequence.startsWith(candidate) && entry.sequence.length > candidate.length) {
        prefixMatches.push(entry);
      }
    }

    if (exactMatches.length > 0) {
      resetSequenceBuffer();
      const orderedMatches = [...exactMatches].reverse();
      for (const entry of orderedMatches) {
        if (entry.preventDefault !== false && typeof e.preventDefault === 'function') {
          e.preventDefault();
        }
        const result = entry.handler(e);
        if (result !== false && !entry.bubble && entry.stopPropagation !== false) {
          break;
        }
      }
      return true;
    }

    if (prefixMatches.length > 0) {
      seqBuffer = candidate;
      seqLastTs = ts;
      const shouldSuppress = prefixMatches.some((entry) => entry.suppressShortcuts !== false);
      if (shouldSuppress) {
        if (prefixMatches.some((entry) => entry.preventDefault !== false) && typeof e.preventDefault === 'function') {
          e.preventDefault();
        }
        return true;
      }
      return false;
    }

    if (seqBuffer.length > 0) {
      resetSequenceBuffer();
      const freshPrefix = activeEntries.filter(
        (entry) => entry.sequence.startsWith(char) && entry.sequence.length > 1
      );
      if (freshPrefix.length > 0) {
        seqBuffer = char;
        seqLastTs = ts;
        const shouldSuppress = freshPrefix.some((entry) => entry.suppressShortcuts !== false);
        if (shouldSuppress) {
          if (freshPrefix.some((entry) => entry.preventDefault !== false) && typeof e.preventDefault === 'function') {
            e.preventDefault();
          }
          return true;
        }
      }
    }

    return false;
  };

  const isKeyUsedAsModifier = (key) => {
    for (const b of bindings) {
      if (b.enabled && b.enabled() === false) continue;
      if (b.heldKeys.length > 0 && b.heldKeys.includes(key)) return true;
    }
    return false;
  };

  const hasSpecificModifierBinding = (eventKey, shift, ctrl, alt, meta, activeHeldKeys) => {
    for (const b of bindings) {
      if (b.enabled && b.enabled() === false) continue;
      if (
        b.key === eventKey &&
        b.shift === shift &&
        b.ctrl === ctrl &&
        b.alt === alt &&
        b.meta === meta &&
        sameHeldKeys(b.heldKeys, activeHeldKeys)
      ) {
        return true;
      }
    }
    return false;
  };

  const handleKeyDown = (e) => {
    if (!e || e.defaultPrevented) return;
    const eventKey = normalizeKeyName(e.key);
    if (!eventKey) return;

    const domTarget = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
    const inEditableText = isEditableTextTarget(domTarget);
    const blockedByEditableInput =
      inEditableText && isKeyAcceptedByEditableTarget(domTarget, e.key);
    const shift = Boolean(e.shiftKey);
    const ctrl = Boolean(e.ctrlKey);
    const alt = Boolean(e.altKey);
    const meta = Boolean(e.metaKey);

    if (handleSequenceKeyDown(e, eventKey, inEditableText, ctrl, alt, meta)) {
      return;
    }

    // If this key is currently held as a chord modifier, ignore keydown auto-repeat
    if (heldKeyState.has(eventKey)) {
      return;
    }

    // If this key is registered as a held-key modifier (e.g. 'C' in 'C+ArrowLeft' or 'U' in 'U+ArrowRight')
    // and no other modifier is active, track it in `heldKeyState` and defer standalone tap to `keyup`.
    if (!shift && !ctrl && !alt && !meta && heldKeyState.size === 0 && isKeyUsedAsModifier(eventKey)) {
      if (!blockedByEditableInput && !isNativeControlConflict(domTarget, eventKey)) {
        heldKeyState.set(eventKey, {
          chordUsed: false,
          domTarget,
          inEditableText: blockedByEditableInput
        });
        return;
      }
    }

    const activeHeldKeys = [...heldKeyState.keys()].filter((k) => k !== eventKey).sort();
    if (activeHeldKeys.length > 0) {
      for (const k of activeHeldKeys) {
        const st = heldKeyState.get(k);
        if (st) st.chordUsed = true;
      }
    }

    const anyModifierHeld = shift || ctrl || alt || meta || activeHeldKeys.length > 0;

    // Does any active binding in this controller explicitly claim this exact modifier combination?
    const exactComboClaimed = anyModifierHeld
      ? hasSpecificModifierBinding(eventKey, shift, ctrl, alt, meta, activeHeldKeys)
      : false;

    // Iterate in LIFO order (innermost / most-recently mounted local tool first,
    // bubbling down to outermost / root application bindings last).
    const orderedBindings = [...bindings].reverse();

    const dispatchBindings = (ev, { skipEditableBlock = false } = {}) => {
      for (const b of orderedBindings) {
        if (b.key !== eventKey) continue;
        if (b.enabled && b.enabled() === false) continue;
        if (!b.allowRepeat && ev.repeat) continue;

        // Editable text controls capture accepted typing keys first; keys rejected by a
        // restricted format (e.g. Space or letters inside a numeric/masked input) bubble up!
        if (!skipEditableBlock && blockedByEditableInput && !b.allowInInput && eventKey !== 'escape') {
          continue;
        }
        if (isNativeControlConflict(domTarget, eventKey)) continue;

        // Browser/OS shortcuts (Ctrl, Alt, Meta) must always match explicitly
        if (b.ctrl !== ctrl || b.alt !== alt || b.meta !== meta) continue;

        if (b.shift !== shift) {
          // Binding expects Shift (e.g. 'Shift+ArrowLeft'), but Shift is not held -> never match
          if (b.shift && !shift) continue;

          // Binding is unmodified (b.shift === false), but user held Shift (shift === true):
          if (b.strictModifiers) continue;
          if (b.ignoreUsedKeyModifiers && exactComboClaimed) continue;
        }

        if (!sameHeldKeys(b.heldKeys, activeHeldKeys)) {
          // Binding expects specific held key(s) (e.g. 'C+ArrowLeft'), but they are not held -> never match
          if (b.heldKeys.length > 0) continue;

          // Binding has no held keys (e.g. 'ArrowLeft'), but user is holding a key modifier (e.g. 'c'):
          if (b.strictModifiers) continue;
          if (b.ignoreUsedKeyModifiers && exactComboClaimed) continue;
        }

        if (!skipEditableBlock && b.preventDefault !== false && typeof ev.preventDefault === 'function') {
          ev.preventDefault();
        }
        const result = b.handler(ev);
        // Bubbling semantics: if the local/innermost handler returns `false` (or sets `bubble: true`),
        // allow the key event to continue bubbling down to parent/global bindings; otherwise stop here.
        if (result !== false && !b.bubble && b.stopPropagation !== false) {
          return true;
        }
      }
      return false;
    };

    const handledNow = dispatchBindings(e);

    // Universal black-box fallback: if a printable key (like Space) was initially deferred to an
    // <input> whose custom JS/mask validator silently ignores it (value & selection unchanged after
    // native input handling), bubble the ignored key up to matching global/parent bindings.
    if (
      !handledNow &&
      blockedByEditableInput &&
      !e.repeat &&
      String(e.key ?? '').length === 1 &&
      String(domTarget?.tagName || '').toUpperCase() === 'INPUT' &&
      typeof domTarget.value === 'string'
    ) {
      const valueBefore = domTarget.value;
      const selStartBefore = domTarget.selectionStart;
      const selEndBefore = domTarget.selectionEnd;
      const maxLen = Number(domTarget.maxLength);
      const atMaxLength = Number.isFinite(maxLen) && maxLen > 0 && valueBefore.length >= maxLen;
      const canBubbleUnchanged = eventKey === ' ' || !atMaxLength;

      if (canBubbleUnchanged && orderedBindings.some((b) => b.key === eventKey && (!b.enabled || b.enabled() !== false))) {
        globalThis.setTimeout(() => {
          if (domTarget.isConnected === false) return;
          if (
            domTarget.value === valueBefore &&
            domTarget.selectionStart === selStartBefore &&
            domTarget.selectionEnd === selEndBefore
          ) {
            dispatchBindings(e, { skipEditableBlock: true });
          }
        }, 0);
      }
    }
  };

  const handleKeyUp = (e) => {
    if (!e) return;
    const eventKey = normalizeKeyName(e.key);
    if (!eventKey) return;

    const st = heldKeyState.get(eventKey);
    if (!st) return;
    heldKeyState.delete(eventKey);

    // Clean single-key tap (released without pressing any chord key while held)
    if (!st.chordUsed) {
      const orderedBindings = [...bindings].reverse();
      for (const b of orderedBindings) {
        if (b.key !== eventKey) continue;
        if (b.heldKeys.length > 0 || b.shift || b.ctrl || b.alt || b.meta) continue;
        if (b.enabled && b.enabled() === false) continue;
        if (st.inEditableText && !b.allowInInput && eventKey !== 'escape') continue;
        if (isNativeControlConflict(st.domTarget, eventKey)) continue;
        const result = b.handler(e);
        if (result !== false && !b.bubble && b.stopPropagation !== false) {
          break;
        }
      }
    }
  };

  const handleBlur = () => {
    heldKeyState.clear();
    resetSequenceBuffer();
  };

  const attach = () => {
    if (isListening || !target || typeof target.addEventListener !== 'function') return;
    target.addEventListener('keydown', handleKeyDown);
    target.addEventListener('keyup', handleKeyUp);
    target.addEventListener('blur', handleBlur);
    isListening = true;
  };

  const detach = () => {
    if (!isListening || !target || typeof target.removeEventListener !== 'function') return;
    target.removeEventListener('keydown', handleKeyDown);
    target.removeEventListener('keyup', handleKeyUp);
    target.removeEventListener('blur', handleBlur);
    heldKeyState.clear();
    resetSequenceBuffer();
    isListening = false;
  };

  /**
   * Registers one or more key combos to a handler.
   * Returns an `off()` cleanup function.
   */
  const on = (combos, handler, options = {}) => {
    const list = Array.isArray(combos) ? combos : [combos];
    const added = [];

    for (const rawCombo of list) {
      const parsed = parseKeyCombo(rawCombo);
      const entry = {
        ...parsed,
        handler,
        ignoreUsedKeyModifiers: options.ignoreUsedKeyModifiers !== false,
        strictModifiers: Boolean(options.strictModifiers),
        allowInInput: Boolean(options.allowInInput || options.allowInEditable),
        allowRepeat: Boolean(options.allowRepeat),
        preventDefault: options.preventDefault !== false,
        bubble: Boolean(options.bubble),
        stopPropagation: options.stopPropagation !== false,
        enabled: typeof options.enabled === 'function' ? options.enabled : null
      };
      bindings.add(entry);
      added.push(entry);
    }

    if (bindings.size + sequenceBindings.size > 0) attach();

    return () => {
      for (const entry of added) {
        bindings.delete(entry);
      }
      if (bindings.size + sequenceBindings.size === 0) detach();
    };
  };

  /**
   * Registers one or more typed character sequences (e.g. `'/cmd'`, `':mode'`, `'quad'`) to a handler.
   * While a matching sequence prefix is in progress, single-key shortcuts are suppressed by default
   * (`suppressShortcuts: true`) until completion, `Escape`, mismatch, or `timeoutMs` expiration.
   * Returns an `off()` cleanup function.
   */
  const onSequence = (sequences, handler, options = {}) => {
    const list = Array.isArray(sequences) ? sequences : [sequences];
    const added = [];
    const timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
      ? Number(options.timeoutMs)
      : 2000;

    for (const rawSeq of list) {
      const normalized = String(rawSeq ?? '').trim().toLowerCase();
      if (!normalized) continue;
      const entry = {
        sequence: normalized,
        handler,
        timeoutMs,
        suppressShortcuts: options.suppressShortcuts !== false,
        allowInInput: Boolean(options.allowInInput || options.allowInEditable),
        preventDefault: options.preventDefault !== false,
        bubble: Boolean(options.bubble),
        stopPropagation: options.stopPropagation !== false,
        enabled: typeof options.enabled === 'function' ? options.enabled : null
      };
      sequenceBindings.add(entry);
      added.push(entry);
    }

    if (bindings.size + sequenceBindings.size > 0) attach();

    return () => {
      for (const entry of added) {
        sequenceBindings.delete(entry);
      }
      if (sequenceBindings.size === 0) resetSequenceBuffer();
      if (bindings.size + sequenceBindings.size === 0) detach();
    };
  };

  /**
   * Registers a dictionary of `{ [combo]: handler | { handler, ...options } }`.
   * Returns a single `offAll()` cleanup function.
   */
  const bindAll = (map, sharedOptions = {}) => {
    const disposers = [];
    for (const [combo, val] of Object.entries(map || {})) {
      if (typeof val === 'function') {
        disposers.push(on(combo, val, sharedOptions));
      } else if (val && typeof val.handler === 'function') {
        disposers.push(on(combo, val.handler, { ...sharedOptions, ...val }));
      }
    }
    return () => {
      for (const off of disposers) off();
    };
  };

  const clear = () => {
    bindings.clear();
    sequenceBindings.clear();
    heldKeyState.clear();
    resetSequenceBuffer();
    detach();
  };

  return {
    on,
    onSequence,
    bindAll,
    clear,
    destroy: clear,
    resetSequenceBuffer,
    handleKeyDown,
    handleKeyUp,
    handleBlur,
    get size() {
      return bindings.size + sequenceBindings.size;
    }
  };
};

// Shared singleton front-controller for app-wide shortcut coordination across components & bundles
const GLOBAL_KEY_CONTROLLER_SYMBOL = Symbol.for('@gkucmierz/key-controller.global');

export const getGlobalKeyController = () => {
  if (!globalThis[GLOBAL_KEY_CONTROLLER_SYMBOL]) {
    globalThis[GLOBAL_KEY_CONTROLLER_SYMBOL] = createKeyController();
  }
  return globalThis[GLOBAL_KEY_CONTROLLER_SYMBOL];
};

export { TRI_STATE, TRI_STATE_NAMES, createTriStateKey } from './triStateKey.js';
export default createKeyController;
