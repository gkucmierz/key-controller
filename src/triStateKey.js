/**
 * Tri-State Single-Key / Modifier FSM (`0 = IDLE`, `1 = HOLD`, `2 = LATCH`)
 *
 * Encodes 3 deterministic states on a single physical key (e.g. `Shift`) using
 * temporal double-tap detection:
 *
 *   IDLE (0) ── press ──────────────────────────► HOLD (1)
 *   HOLD (1) ── release ────────────────────────► IDLE (0)   [arms double-tap if short tap]
 *   IDLE (0) ── press (within doubleTapWindow) ─► LATCH (2)  [latched; release stays in 2]
 *   LATCH (2) ─ press ──────────────────────────► HOLD (1)   [step-down "half-turbo"]
 *   HOLD (1) ── release (after step-down) ──────► IDLE (0)   [clean exit, no bounce]
 *   ANY (*) ─── reset / blur ───────────────────► IDLE (0)
 *
 * Zero DOM dependencies · Deterministic clock injection · Pure Layer-0 LEGO block.
 */

export const TRI_STATE = Object.freeze({
  IDLE: 0,
  HOLD: 1,
  LATCH: 2,
});

export const TRI_STATE_NAMES = Object.freeze(['idle', 'hold', 'latch']);

const isFn = (v) => Object.prototype.toString.call(v) === '[object Function]';

/**
 * Create a deterministic 3-state single-key FSM.
 *
 * @param {object} [options]
 * @param {string} [options.key='Shift'] Key matched by `handleKeyDown`/`handleKeyUp` (case-insensitive)
 * @param {number} [options.doubleTapWindowMs=320] Max gap between 1st release and 2nd press to enter LATCH (2)
 * @param {number} [options.tapMaxHoldMs=320] Max hold duration of 1st press to count as a quick tap
 * @param {() => number} [options.now] Clock source (injectable for deterministic tests)
 * @param {(state: number, prevState: number, meta: object) => void} [options.onChange] State-change callback
 */
export const createTriStateKey = (options = {}) => {
  const targetKey = String(options.key ?? 'Shift').trim().toLowerCase();
  const doubleTapWindowMs = Number.isFinite(options.doubleTapWindowMs) && options.doubleTapWindowMs > 0
    ? options.doubleTapWindowMs
    : 320;
  const tapMaxHoldMs = Number.isFinite(options.tapMaxHoldMs) && options.tapMaxHoldMs > 0
    ? options.tapMaxHoldMs
    : 320;
  const now = isFn(options.now) ? options.now : () => Date.now();

  const listeners = new Set();
  if (isFn(options.onChange)) listeners.add(options.onChange);

  let state = TRI_STATE.IDLE;
  let pressed = false;
  let pressStartedAt = -Infinity;
  let lastShortTapReleasedAt = -Infinity;
  let enteredLatchOnCurrentPress = false;
  let steppedDownFromLatch = false;
  let holdConsumed = false;

  const emit = (prevState, reason) => {
    if (prevState === state) return;
    const meta = {
      state,
      prevState,
      name: TRI_STATE_NAMES[state],
      prevName: TRI_STATE_NAMES[prevState],
      pressed,
      reason,
    };
    for (const fn of listeners) {
      fn(state, prevState, meta);
    }
  };

  const press = (timestamp) => {
    if (pressed) return state;
    const t = Number.isFinite(timestamp) ? timestamp : now();
    const prevState = state;
    pressed = true;
    pressStartedAt = t;
    holdConsumed = false;

    if (state === TRI_STATE.LATCH) {
      // Stepping down from LATCH (2) -> HOLD (1) ("half-turbo"); subsequent release exits to IDLE (0).
      state = TRI_STATE.HOLD;
      enteredLatchOnCurrentPress = false;
      steppedDownFromLatch = true;
      lastShortTapReleasedAt = -Infinity;
      emit(prevState, 'step-down');
      return state;
    }

    if (state === TRI_STATE.IDLE && t - lastShortTapReleasedAt <= doubleTapWindowMs) {
      // Fast double-tap detected -> enter LATCH (2)
      state = TRI_STATE.LATCH;
      enteredLatchOnCurrentPress = true;
      steppedDownFromLatch = false;
      lastShortTapReleasedAt = -Infinity;
      emit(prevState, 'double-tap-latch');
      return state;
    }

    // Standard press from IDLE (0) -> HOLD (1)
    state = TRI_STATE.HOLD;
    enteredLatchOnCurrentPress = false;
    steppedDownFromLatch = false;
    emit(prevState, 'press-hold');
    return state;
  };

  const release = (timestamp) => {
    if (!pressed) return state;
    const t = Number.isFinite(timestamp) ? timestamp : now();
    const prevState = state;
    const holdDuration = t - pressStartedAt;
    pressed = false;

    if (state === TRI_STATE.LATCH && enteredLatchOnCurrentPress) {
      // Releasing the 2nd tap of a double-tap keeps LATCH (2) active
      enteredLatchOnCurrentPress = false;
      return state;
    }

    if (state === TRI_STATE.HOLD) {
      const wasCleanShortTap =
        !steppedDownFromLatch &&
        !holdConsumed &&
        holdDuration >= 0 &&
        holdDuration <= tapMaxHoldMs;
      lastShortTapReleasedAt = wasCleanShortTap ? t : -Infinity;
      steppedDownFromLatch = false;
      holdConsumed = false;
      state = TRI_STATE.IDLE;
      emit(prevState, 'release-idle');
      return state;
    }

    return state;
  };

  /**
   * Optional hint called when another action (e.g. Shift+Arrow) was performed
   * during a HOLD so releasing a quick Shift+Arrow does not arm double-tap.
   */
  const markHoldUsed = () => {
    if (pressed && state === TRI_STATE.HOLD) {
      holdConsumed = true;
    }
  };

  const reset = (reason = 'reset') => {
    const prevState = state;
    state = TRI_STATE.IDLE;
    pressed = false;
    pressStartedAt = -Infinity;
    lastShortTapReleasedAt = -Infinity;
    enteredLatchOnCurrentPress = false;
    steppedDownFromLatch = false;
    holdConsumed = false;
    emit(prevState, reason);
    return state;
  };

  const matchesEvent = (e) => {
    if (!e) return false;
    const k = String(e.key || '').trim().toLowerCase();
    return k === targetKey;
  };

  const handleKeyDown = (e, timestamp) => {
    if (!matchesEvent(e)) return state;
    if (e.repeat) return state;
    return press(timestamp);
  };

  const handleKeyUp = (e, timestamp) => {
    if (!matchesEvent(e)) return state;
    return release(timestamp);
  };

  const handleBlur = () => reset('blur');

  const onChange = (fn) => {
    if (!isFn(fn)) return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  return {
    get state() {
      return state;
    },
    get name() {
      return TRI_STATE_NAMES[state];
    },
    get pressed() {
      return pressed;
    },
    getState: () => state,
    isIdle: () => state === TRI_STATE.IDLE,
    isHold: () => state === TRI_STATE.HOLD,
    isLatch: () => state === TRI_STATE.LATCH,
    press,
    release,
    markHoldUsed,
    reset,
    handleKeyDown,
    handleKeyUp,
    handleBlur,
    onChange,
  };
};
