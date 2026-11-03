export declare const NON_TEXT_INPUT_TYPES: Set<string>;
export declare function isEditableTextTarget(target: EventTarget | null | undefined): boolean;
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
  enabled?: () => boolean;
}

export interface KeyController {
  on(combos: string | string[], handler: (e: KeyboardEvent) => void, options?: KeyBindingOptions): () => void;
  bindAll(map: Record<string, ((e: KeyboardEvent) => void) | ({ handler: (e: KeyboardEvent) => void } & KeyBindingOptions)>, sharedOptions?: KeyBindingOptions): () => void;
  clear(): void;
  handleKeyDown(e: KeyboardEvent): void;
  handleKeyUp(e: KeyboardEvent): void;
  handleBlur(): void;
  readonly size: number;
}

export declare function parseKeyCombo(combo: string): ParsedKeyCombo;
export declare function createKeyController(options?: { target?: EventTarget | null }): KeyController;
export declare function getGlobalKeyController(): KeyController;
export default createKeyController;
