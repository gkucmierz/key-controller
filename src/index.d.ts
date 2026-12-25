export declare const NON_TEXT_INPUT_TYPES: Set<string>;
export declare function isEditableTextTarget(target: EventTarget | null | undefined): boolean;
export declare function isKeyAcceptedByEditableTarget(target: EventTarget | null | undefined, rawKey: string): boolean;
export declare function isNativeControlConflict(target: EventTarget | null | undefined, normalizedKey: string): boolean;

export interface ParsedKeyCombo {
  key: string;
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
  meta: boolean;
  heldKeys: string[];
}

export interface KeyBindingOptions {
  ignoreUsedKeyModifiers?: boolean;
  strictModifiers?: boolean;
  allowInInput?: boolean;
  allowRepeat?: boolean;
  preventDefault?: boolean;
  bubble?: boolean;
  stopPropagation?: boolean;
  enabled?: () => boolean;
}

export interface KeySequenceOptions {
  timeoutMs?: number;
  suppressShortcuts?: boolean;
  allowInInput?: boolean;
  allowInEditable?: boolean;
  preventDefault?: boolean;
  bubble?: boolean;
  stopPropagation?: boolean;
  enabled?: () => boolean;
}

export interface KeyController {
  on(combos: string | string[], handler: (e: KeyboardEvent) => void, options?: KeyBindingOptions): () => void;
  onSequence(sequences: string | string[], handler: (e: KeyboardEvent) => void, options?: KeySequenceOptions): () => void;
  bindAll(map: Record<string, ((e: KeyboardEvent) => void) | ({ handler: (e: KeyboardEvent) => void } & KeyBindingOptions)>, sharedOptions?: KeyBindingOptions): () => void;
  clear(): void;
  destroy(): void;
  resetSequenceBuffer(): void;
  handleKeyDown(e: KeyboardEvent): void;
  handleKeyUp(e: KeyboardEvent): void;
  handleBlur(): void;
  readonly size: number;
}

export declare function parseKeyCombo(combo: string): ParsedKeyCombo;
export declare function createKeyController(options?: { target?: EventTarget | null; now?: () => number }): KeyController;
export declare function getGlobalKeyController(): KeyController;
export declare const TRI_STATE: Readonly<{ IDLE: 0; HOLD: 1; LATCH: 2 }>;
export declare const TRI_STATE_NAMES: readonly ['idle', 'hold', 'latch'];

export type TriStateValue = 0 | 1 | 2;
export type TriStateName = 'idle' | 'hold' | 'latch';

export interface TriStateChangeMeta {
  state: TriStateValue;
  prevState: TriStateValue;
  name: TriStateName;
  prevName: TriStateName;
  pressed: boolean;
  reason: string;
}

export interface TriStateKeyOptions {
  key?: string;
  doubleTapWindowMs?: number;
  tapMaxHoldMs?: number;
  now?: () => number;
  onChange?: (state: TriStateValue, prevState: TriStateValue, meta: TriStateChangeMeta) => void;
}

export interface TriStateKey {
  readonly state: TriStateValue;
  readonly name: TriStateName;
  readonly pressed: boolean;
  getState(): TriStateValue;
  isIdle(): boolean;
  isHold(): boolean;
  isLatch(): boolean;
  press(timestamp?: number): TriStateValue;
  release(timestamp?: number): TriStateValue;
  markHoldUsed(): void;
  reset(reason?: string): TriStateValue;
  handleKeyDown(e: KeyboardEvent, timestamp?: number): TriStateValue;
  handleKeyUp(e: KeyboardEvent, timestamp?: number): TriStateValue;
  handleBlur(): TriStateValue;
  onChange(fn: (state: TriStateValue, prevState: TriStateValue, meta: TriStateChangeMeta) => void): () => void;
}

export declare function createTriStateKey(options?: TriStateKeyOptions): TriStateKey;
export default createKeyController;
