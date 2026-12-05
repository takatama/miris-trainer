import { randomBytes } from "node:crypto";
import { FACES } from "./cube.js";

export function scramble({ seed = randomBytes(4).readUInt32LE(), length = 25 } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError("seed は符号なし32ビット整数で指定してください");
  if (!Number.isInteger(length) || length < 1 || length > 1000) throw new RangeError("length は1～1000の整数で指定してください");
  let state = seed;
  // Mulberry32. Keep the seed alongside a scramble to reproduce test inputs.
  const pick = limit => {
    state = (state + 0x6d2b79f5) >>> 0;
    let word = Math.imul(state ^ (state >>> 15), state | 1);
    word ^= word + Math.imul(word ^ (word >>> 7), word | 61);
    return ((word ^ (word >>> 14)) >>> 0) % limit;
  };
  const moves = [];
  let previous;
  for (let i = 0; i < length; i++) {
    const faces = FACES.filter(face => face !== previous);
    const face = faces[pick(faces.length)];
    moves.push(face + ["", "'", "2"][pick(3)]);
    previous = face;
  }
  return { seed, moves };
}
