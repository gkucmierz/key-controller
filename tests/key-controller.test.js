import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createKeyController,
  isEditableTextTarget,
  isKeyAcceptedByEditableTarget,
  isNativeControlConflict,
  parseKeyCombo
} from '../src/index.js';

describe('@gkucmierz/key-controller', () => {
  it('distinguishes editable text inputs from non-text inputs like checkbox (NanoSwitch)', () => {
    assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
    assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'range' }), false);
    assert.equal(isEditableTextTarget({ tagName: 'BUTTON' }), false);
    assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'text' }), true);
    assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'search' }), true);
    assert.equal(isEditableTextTarget({ tagName: 'TEXTAREA' }), true);
    assert.equal(isEditableTextTarget({ isContentEditable: true }), true);
  });

  it('guards native control activation keys (Space on checkbox/button, Arrows on range slider, while allowing Space on range slider & canvas)', () => {
    assert.equal(isNativeControlConflict({ tagName: 'INPUT', type: 'checkbox' }, ' '), true);
    assert.equal(isNativeControlConflict({ tagName: 'BUTTON' }, ' '), true);
    assert.equal(isNativeControlConflict({ tagName: 'INPUT', type: 'range' }, ' '), false);
    assert.equal(isNativeControlConflict({ tagName: 'DIV' }, ' '), false);
    assert.equal(isNativeControlConflict({ tagName: 'INPUT', type: 'checkbox' }, 'w'), false);
    assert.equal(isNativeControlConflict({ tagName: 'INPUT', type: 'range' }, 'arrowleft'), true);
    assert.equal(isNativeControlConflict({ tagName: 'INPUT', type: 'checkbox' }, 'arrowleft'), false);
  });

  it('parses and dispatches literal Space (" ") and "Space" combos without .trim() stripping " " to empty string', () => {
    assert.equal(parseKeyCombo(' ').key, ' ');
    assert.equal(parseKeyCombo('Space').key, ' ');

    const controller = createKeyController({ target: null });
    let jumps = 0;
    controller.on(' ', () => {
      jumps += 1;
    });
    controller.handleKeyDown({
      key: ' ',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'DIV' },
      preventDefault() {}
    });
    controller.handleKeyDown({
      key: ' ',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'INPUT', type: 'range' },
      preventDefault() {}
    });
    assert.equal(jumps, 2);
  });

  it('bubbles disallowed keys (Space, letters) out of numeric and restricted-format inputs while capturing valid characters', () => {
    const numberInput = { tagName: 'INPUT', type: 'number' };
    const digitPatternInput = { tagName: 'INPUT', type: 'text', inputMode: 'numeric', pattern: '[0-9]*' };
    const kwMaskedInput = {
      tagName: 'INPUT',
      type: 'text',
      getAttribute: (k) => (k === 'data-key-accept' ? '^(?:[0-9]|-)$' : null)
    };
    const plainTextInput = { tagName: 'INPUT', type: 'text' };

    // Format acceptability checks
    assert.equal(isKeyAcceptedByEditableTarget(numberInput, '5'), true);
    assert.equal(isKeyAcceptedByEditableTarget(numberInput, 'e'), true);
    assert.equal(isKeyAcceptedByEditableTarget(numberInput, ' '), false);
    assert.equal(isKeyAcceptedByEditableTarget(numberInput, 'l'), false);
    assert.equal(isKeyAcceptedByEditableTarget(digitPatternInput, '9'), true);
    assert.equal(isKeyAcceptedByEditableTarget(digitPatternInput, ' '), false);
    assert.equal(isKeyAcceptedByEditableTarget(digitPatternInput, 't'), false);
    assert.equal(isKeyAcceptedByEditableTarget(kwMaskedInput, '4'), true);
    assert.equal(isKeyAcceptedByEditableTarget(kwMaskedInput, '-'), true);
    assert.equal(isKeyAcceptedByEditableTarget(kwMaskedInput, ' '), false);
    assert.equal(isKeyAcceptedByEditableTarget(kwMaskedInput, 'l'), false);
    assert.equal(isKeyAcceptedByEditableTarget(plainTextInput, ' '), true);
    assert.equal(isKeyAcceptedByEditableTarget(plainTextInput, 'l'), true);

    const controller = createKeyController({ target: null });
    const fired = [];
    controller.on('Space', () => fired.push('roll'));
    controller.on('l', () => fired.push('lang'));

    const fire = (key, target) =>
      controller.handleKeyDown({
        key,
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        target,
        preventDefault() {}
      });

    // Space & L bubble out of number / pattern / masked inputs
    fire(' ', numberInput);
    fire('l', numberInput);
    fire(' ', digitPatternInput);
    fire(' ', kwMaskedInput);
    fire('l', kwMaskedInput);
    // Plain text input still captures both Space and L
    fire(' ', plainTextInput);
    fire('l', plainTextInput);

    assert.deepEqual(fired, ['roll', 'lang', 'roll', 'roll', 'lang']);
    controller.destroy();
  });

  it('bubbles ignored Space from custom JS-validated <input> when value remains unchanged after input tick', async () => {
    const controller = createKeyController({ target: null });
    let rolls = 0;
    controller.on('Space', () => {
      rolls += 1;
    });

    // Plain <input type="text"> with no pattern/data-key-accept whose value does NOT change (JS validator rejected Space)
    const customValidatedInput = {
      tagName: 'INPUT',
      type: 'text',
      value: '15',
      selectionStart: 2,
      selectionEnd: 2
    };
    controller.handleKeyDown({
      key: ' ',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: customValidatedInput,
      preventDefault() {}
    });

    // Plain <input type="text"> that DOES accept Space (browser inserts ' ' synchronously after keydown)
    const normalTextInput = {
      tagName: 'INPUT',
      type: 'text',
      value: '2d6',
      selectionStart: 3,
      selectionEnd: 3
    };
    controller.handleKeyDown({
      key: ' ',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: normalTextInput,
      preventDefault() {}
    });
    normalTextInput.value = '2d6 ';
    normalTextInput.selectionStart = 4;
    normalTextInput.selectionEnd = 4;

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(rolls, 1);
    controller.destroy();
  });

  it('parses key combos with native and held-key modifiers cleanly', () => {
    assert.deepEqual(parseKeyCombo('Shift+ArrowLeft'), {
      key: 'arrowleft',
      shift: true,
      ctrl: false,
      alt: false,
      meta: false,
      heldKeys: []
    });
    assert.deepEqual(parseKeyCombo('C+ArrowLeft'), {
      key: 'arrowleft',
      shift: false,
      ctrl: false,
      alt: false,
      meta: false,
      heldKeys: ['c']
    });
    assert.deepEqual(parseKeyCombo('w'), {
      key: 'w',
      shift: false,
      ctrl: false,
      alt: false,
      meta: false,
      heldKeys: []
    });
  });

  it('resolves modifier collisions via ignoreUsedKeyModifiers (Shift+ArrowLeft vs plain ArrowLeft)', () => {
    const controller = createKeyController({ target: null });
    const fired = [];

    // Main fuel selector binds plain ArrowLeft / ArrowRight (ignoreUsedKeyModifiers: true by default)
    controller.on('ArrowLeft', () => fired.push('plain-left'));
    // Chart range selector binds Shift+ArrowLeft
    controller.on('Shift+ArrowLeft', () => fired.push('shift-left'));

    // 1. Plain ArrowLeft -> fires ONLY plain-left
    controller.handleKeyDown({
      key: 'ArrowLeft',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault() {}
    });
    assert.deepEqual(fired, ['plain-left']);

    // 2. Shift+ArrowLeft -> because 'Shift+ArrowLeft' is registered in the app,
    //    plain 'ArrowLeft' automatically ignores the Shift press and ONLY 'shift-left' fires!
    fired.length = 0;
    controller.handleKeyDown({
      key: 'ArrowLeft',
      shiftKey: true,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault() {}
    });
    assert.deepEqual(fired, ['shift-left']);

    // 3. For an unclaimed Shift+ArrowRight (where only plain ArrowRight is bound),
    //    ignoreUsedKeyModifiers allows plain ArrowRight to respond when Shift+ArrowRight is unclaimed
    controller.on('ArrowRight', () => fired.push('plain-right'));
    fired.length = 0;
    controller.handleKeyDown({
      key: 'ArrowRight',
      shiftKey: true,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault() {}
    });
    assert.deepEqual(fired, ['plain-right']);
  });

  it('supports held-key chord modifiers (C+ArrowLeft, U+ArrowRight) without triggering plain arrows or standalone C/U', () => {
    const controller = createKeyController({ target: null });
    const fired = [];
    const baseEvent = (key) => ({
      key,
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault() {}
    });

    controller.bindAll({
      ArrowLeft: () => fired.push('fuel-left'),
      ArrowRight: () => fired.push('fuel-right'),
      c: () => fired.push('currency-tap'),
      'C+ArrowLeft': () => fired.push('currency-left'),
      'C+ArrowRight': () => fired.push('currency-right'),
      u: () => fired.push('unit-tap'),
      'U+ArrowLeft': () => fired.push('unit-left'),
      'U+ArrowRight': () => fired.push('unit-right')
    });

    // 1. Clean tap on [C] (keydown + keyup without arrows) -> fires 'currency-tap'
    controller.handleKeyDown(baseEvent('c'));
    assert.deepEqual(fired, []);
    controller.handleKeyUp(baseEvent('c'));
    assert.deepEqual(fired, ['currency-tap']);

    // 2. Hold [C] + press [ArrowLeft] then [ArrowRight], then release [C]
    //    -> fires ONLY 'currency-left' and 'currency-right' (never 'fuel-left', 'fuel-right', or 'currency-tap')
    fired.length = 0;
    controller.handleKeyDown(baseEvent('c'));
    controller.handleKeyDown(baseEvent('ArrowLeft'));
    controller.handleKeyDown(baseEvent('ArrowRight'));
    controller.handleKeyUp(baseEvent('c'));
    assert.deepEqual(fired, ['currency-left', 'currency-right']);

    // 3. Hold [U] + press [ArrowLeft], then release [U]
    //    -> fires ONLY 'unit-left'
    fired.length = 0;
    controller.handleKeyDown(baseEvent('u'));
    controller.handleKeyDown(baseEvent('ArrowLeft'));
    controller.handleKeyUp(baseEvent('u'));
    assert.deepEqual(fired, ['unit-left']);
  });

  it('implements DOM-like bubbling (input/textarea captures first -> local tool LIFO -> root app fallback)', () => {
    const controller = createKeyController({ target: null });
    const fired = [];

    // 1. Root application mounts first and registers global 't' (toggleTheme)
    controller.on('t', () => {
      fired.push('root-theme-toggle');
    });

    // 2. When focus is inside <input type="text"> or <textarea>, 't' is captured by the text field
    controller.handleKeyDown({
      key: 't',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'INPUT', type: 'text' },
      preventDefault() {}
    });
    assert.deepEqual(fired, []);

    // 3. When focus is on the modal/body (or a sub-view that does not claim 't'), 't' bubbles down to root app
    controller.handleKeyDown({
      key: 't',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'DIV', className: 'nano-modal-overlay' },
      preventDefault() {}
    });
    assert.deepEqual(fired, ['root-theme-toggle']);

    // 4. If a local tool mounts later and registers a more specific 't' handler while active:
    //    - when active, the local tool consumes 't' first (stopping propagation to root)
    //    - when inactive (enabled() === false or returns false), 't' bubbles down to root app!
    let localToolActive = true;
    const offLocal = controller.on(
      't',
      () => {
        fired.push('local-tool-t');
      },
      { enabled: () => localToolActive }
    );

    fired.length = 0;
    controller.handleKeyDown({
      key: 't',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault() {}
    });
    assert.deepEqual(fired, ['local-tool-t']);

    localToolActive = false;
    fired.length = 0;
    controller.handleKeyDown({
      key: 't',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault() {}
    });
    assert.deepEqual(fired, ['root-theme-toggle']);

    offLocal();
  });

  it('recognizes multi-key sequences via onSequence() while suppressing colliding single-key shortcuts', () => {
    let clock = 1000;
    const controller = createKeyController({ target: null, now: () => clock });
    const fired = [];
    let preventedCount = 0;

    controller.on('g', () => fired.push('single-g'));
    controller.on('r', () => fired.push('single-r'));
    controller.on('d', () => fired.push('single-d'));
    controller.on('Escape', () => fired.push('escape-modal'));
    const offSeq = controller.onSequence('/grid', () => fired.push('seq-grid'), { timeoutMs: 2000 });

    const fireKey = (key, target = { tagName: 'CANVAS' }) => {
      clock += 100;
      controller.handleKeyDown({
        key,
        shiftKey: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        target,
        preventDefault() {
          preventedCount += 1;
        }
      });
    };

    // 1. Typing "/grid" triggers ONLY seq-grid (suppressing g, r, d and preventing Quick Find on "/")
    for (const ch of ['/', 'g', 'r', 'i', 'd']) {
      fireKey(ch);
    }
    assert.deepEqual(fired, ['seq-grid']);
    assert.equal(preventedCount, 5);

    // 2. Standalone single keys still fire immediately when no sequence prefix is active
    fired.length = 0;
    fireKey('g');
    fireKey('r');
    fireKey('d');
    assert.deepEqual(fired, ['single-g', 'single-r', 'single-d']);

    // 3. Typing "/grid" inside a text input / textarea is completely ignored
    fired.length = 0;
    for (const ch of ['/', 'g', 'r', 'i', 'd']) {
      fireKey(ch, { tagName: 'TEXTAREA' });
    }
    assert.deepEqual(fired, []);

    // 4. Timeout expiration resets sequence buffer so subsequent "g" runs normally
    fired.length = 0;
    fireKey('/');
    clock += 2500;
    fireKey('g');
    assert.deepEqual(fired, ['single-g']);

    // 5. Escape cancels an active "/" prefix without closing underlying modals, then works normally once clear
    fired.length = 0;
    fireKey('/');
    fireKey('g');
    fireKey('Escape');
    assert.deepEqual(fired, []);
    fireKey('Escape');
    assert.deepEqual(fired, ['escape-modal']);

    // 6. Repeated leader ("//grid") recovers cleanly
    fired.length = 0;
    for (const ch of ['/', '/', 'g', 'r', 'i', 'd']) {
      fireKey(ch);
    }
    assert.deepEqual(fired, ['seq-grid']);

    offSeq();
    assert.equal(controller.size, 4);
  });
});
