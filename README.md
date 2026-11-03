# `@gkucmierz/key-controller`

Ultra-minimal, focus-aware keyboard shortcut front-controller with automatic used-modifier collision resolution (`ignoreUsedKeyModifiers`) — supporting both native modifiers (`Shift`, `Ctrl`, `Alt`, `Meta`) and held letter/key chord modifiers (`C+ArrowLeft`, `U+ArrowRight`).

## Quick Start (3-5 lines)

```js
import { getGlobalKeyController } from '@gkucmierz/key-controller';

const keys = getGlobalKeyController();
const offMain = keys.on('ArrowLeft', () => cycleFuel(-1)); // Ignored on Shift+ArrowLeft or C+ArrowLeft if claimed!
const offChart = keys.on('Shift+ArrowLeft', () => cycleRange(-1));
```

## Held-Key Chord Modifiers (`C + ←/→`, `U + ←/→`)

```js
const off = getGlobalKeyController().bindAll({
  ArrowLeft: () => cycleFuel(-1),
  ArrowRight: () => cycleFuel(1),
  c: () => cycleCurrency(1),
  'C+ArrowLeft': () => cycleCurrency(-1),
  'C+ArrowRight': () => cycleCurrency(1),
  u: () => cycleUnit(1),
  'U+ArrowLeft': () => cycleUnit(-1),
  'U+ArrowRight': () => cycleUnit(1)
});
```
- **Tap `C`**: fires `c` on key release (`keyup`).
- **Hold `C` + press `←` / `→`**: fires `C+ArrowLeft` / `C+ArrowRight` while automatically suppressing plain `ArrowLeft` / `ArrowRight` (`ignoreUsedKeyModifiers: true`) and suppressing standalone `c` when `C` is released.
