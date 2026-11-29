import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TRI_STATE, TRI_STATE_NAMES, createTriStateKey } from '../src/index.js';

describe('@gkucmierz/key-controller: createTriStateKey (Tri-State Single-Key FSM)', () => {
  it('transitions IDLE (0) -> HOLD (1) -> IDLE (0) on normal press and release', () => {
    let now = 1000;
    const transitions = [];
    const tri = createTriStateKey({
      key: 'Shift',
      now: () => now,
      onChange: (state, prev, meta) => transitions.push([prev, state, meta.reason]),
    });

    assert.equal(tri.state, TRI_STATE.IDLE);
    assert.equal(tri.name, TRI_STATE_NAMES[0]);

    tri.press();
    assert.equal(tri.state, TRI_STATE.HOLD);
    assert.equal(tri.isHold(), true);
    assert.equal(tri.pressed, true);

    now += 500;
    tri.release();
    assert.equal(tri.state, TRI_STATE.IDLE);
    assert.equal(tri.isIdle(), true);
    assert.equal(tri.pressed, false);
    assert.deepEqual(transitions, [
      [0, 1, 'press-hold'],
      [1, 0, 'release-idle'],
    ]);
  });

  it('latches into LATCH (2) on fast double-tap and stays latched after 2nd release', () => {
    let now = 1000;
    const tri = createTriStateKey({ doubleTapWindowMs: 320, tapMaxHoldMs: 320, now: () => now });

    // Tap 1
    tri.press();
    assert.equal(tri.state, TRI_STATE.HOLD);
    now += 90;
    tri.release();
    assert.equal(tri.state, TRI_STATE.IDLE);

    // Tap 2 within doubleTapWindowMs -> enters LATCH (2)
    now += 140;
    tri.press();
    assert.equal(tri.state, TRI_STATE.LATCH);
    assert.equal(tri.isLatch(), true);

    // Releasing Tap 2 stays latched in LATCH (2)
    now += 80;
    tri.release();
    assert.equal(tri.state, TRI_STATE.LATCH);
    assert.equal(tri.pressed, false);
  });

  it('exits LATCH (2) via press -> HOLD (1 half-turbo) -> release -> IDLE (0) without bouncing back', () => {
    let now = 2000;
    const tri = createTriStateKey({ doubleTapWindowMs: 320, tapMaxHoldMs: 320, now: () => now });

    // Enter LATCH (2)
    tri.press(); now += 60; tri.release();
    now += 100;
    tri.press(); now += 60; tri.release();
    assert.equal(tri.state, TRI_STATE.LATCH);

    // Press Shift again -> steps down to HOLD (1 / half-turbo)
    now += 600;
    tri.press();
    assert.equal(tri.state, TRI_STATE.HOLD);
    assert.equal(tri.pressed, true);

    // Release Shift -> exits completely to IDLE (0)
    now += 70;
    tri.release();
    assert.equal(tri.state, TRI_STATE.IDLE);

    // Immediate next press must NOT bounce straight back to LATCH (requires fresh double-tap)
    now += 90;
    tri.press();
    assert.equal(tri.state, TRI_STATE.HOLD);
  });

  it('does not trigger LATCH after a long hold or after markHoldUsed()', () => {
    let now = 3000;
    const tri = createTriStateKey({ doubleTapWindowMs: 320, tapMaxHoldMs: 300, now: () => now });

    // Long hold (600ms > tapMaxHoldMs)
    tri.press();
    now += 600;
    tri.release();
    now += 100;
    tri.press();
    assert.equal(tri.state, TRI_STATE.HOLD);
    now += 50;
    tri.release();

    // Quick hold where Shift+Arrow was actually used (markHoldUsed)
    now += 500;
    tri.press();
    tri.markHoldUsed();
    now += 90;
    tri.release();
    now += 100;
    tri.press();
    assert.equal(tri.state, TRI_STATE.HOLD);
  });

  it('ignores keyboard repeat events and resets cleanly on handleBlur()', () => {
    let now = 4000;
    const tri = createTriStateKey({ key: 'Shift', now: () => now });

    tri.handleKeyDown({ key: 'Shift', repeat: false });
    assert.equal(tri.state, TRI_STATE.HOLD);
    // Repeat must not change state
    tri.handleKeyDown({ key: 'Shift', repeat: true });
    assert.equal(tri.state, TRI_STATE.HOLD);
    // Unrelated key must be ignored
    tri.handleKeyDown({ key: 'ArrowRight', repeat: false });
    assert.equal(tri.state, TRI_STATE.HOLD);

    now += 60;
    tri.handleKeyUp({ key: 'Shift' });
    now += 100;
    tri.handleKeyDown({ key: 'Shift', repeat: false });
    assert.equal(tri.state, TRI_STATE.LATCH);

    tri.handleBlur();
    assert.equal(tri.state, TRI_STATE.IDLE);
    assert.equal(tri.pressed, false);
  });
});
