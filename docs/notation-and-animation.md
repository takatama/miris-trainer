# Notation And Animation Definitions

This document records the original animation demo's notation and its fixed examples. The current Japanese course uses the engine's coordinates and rotation definition. Its supported face turns include half turns and the two-layer operations `Dw` and `Uw`. The current JSON history records focus as data attached to a decision, and records whole-cube regrips as separate operations. See [the engine design](miris-engine.md) and [the trainer design](trainer.md).

## Standard Moves

- Face turns use uppercase notation: `U`, `F`, `R`, `D`, `B`, `L`.
- Prime turns add `'`, for example `U'` or `R'`.
- Double turns add `2`, for example `U2` or `R2`. These are planned but not fully implemented yet.
- Wide turns may be written as lowercase or `w` notation, for example `u` / `uW`. These are planned.
- Slice turns are `M`, `E`, and `S`, with optional prime or `2`. These are planned.
- Whole cube rotations use lowercase `x`, `y`, and `z`, with optional prime or `2`.

## Animation-Only Steps

Some lesson steps are not cube moves. They are visual focus steps that blink a sticker or part.

Examples:

- `FOCUS_WHITE_UR_R`: blink the white sticker on the `UR` edge, on the `R` face.
- `FOCUS_WHITE_FR_R`: blink the white sticker on the `FR` edge, on the `R` face.

These focus steps should not be treated as Rubik's Cube notation.

For Daisy Step 2, focus names are view-based. After a whole cube rotation, `FOCUS_WHITE_FR_R`
means "the edge currently seen at `FR`, on the currently visible `R` face", not the cubie's
original internal coordinate before the rotation.

## Coordinate Policy

The app should prefer standard notation for real cube moves.

- Use `R`, `U`, `F`, etc. for layer turns.
- Use `x`, `y`, and `z` for whole cube rotations. In lesson sequences, these are view-axis moves:
  `x` uses the screen-visible `R-L` axis, `y` uses the screen-visible `U-D` axis, and `z` uses the
  screen-visible `F-B` axis. They do not follow the cubie's original internal coordinate after prior
  whole-cube rotations.
- Avoid custom move names such as `WU`, `WR`, or `WL` for new lesson sequences.
- Keep custom `FOCUS_...` names only for visual teaching cues.

## Current Daisy Step 2 Sequence

The white-edge discovery guide is expressed as:

```text
FOCUS_WHITE_UR_R, FOCUS_WHITE_FR_R, y, FOCUS_WHITE_FR_R, z', FOCUS_WHITE_UR_R, z
```

In lesson language, this means:

1. Blink the white sticker on `UR-R`.
2. Blink the white sticker on `FR-R`.
3. Rotate the whole cube with `y`.
4. Blink the white sticker now visible at `FR-R`.
5. Rotate the whole cube with `z'`.
6. Blink the white sticker now visible at `UR-R`.
7. Rotate back with `z`.
