import { appendFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { scramble } from "../src/engine/scramble.js";
import { solveScramble } from "../src/engine/solver.js";

const { values } = parseArgs({ options: {
  count: { type: "string", default: "10000" },
  seed: { type: "string", default: "0" },
  failures: { type: "string", default: "miris-failures.ndjson" },
  replay: { type: "string" },
  "max-actions": { type: "string" },
} });
const count = Number(values.count);
const start = Number(values.seed);
const budget = values["max-actions"];
if (budget !== undefined && (!/^\d+$/.test(budget) || !Number.isSafeInteger(Number(budget)))) {
  throw new RangeError("max-actions は非負整数で指定してください");
}
const maxActionsLimit = budget === undefined ? undefined : Number(budget);

let passed = 0;
let failed = 0;
let maxActions = 0;
const distinct = new Set();
const rules = new Set();

function verify({ seed, moves }, saveFailure = false) {
  distinct.add(Array.isArray(moves) ? moves.join(" ") : moves);
  try {
    const result = solveScramble(moves, { record: false, maxActions: maxActionsLimit });
    const faces = Object.entries(result.cube.snapshot());
    const uniform = faces.every(([face, stickers]) => Object.values(stickers).every(color => color === stickers[face]));
    if (!uniform) throw new Error("全面が完成していません");
    for (const rule of result.rules) rules.add(rule);
    maxActions = Math.max(maxActions, result.actions);
    passed++;
  } catch (error) {
    const failure = { seed, moves, step: error.step, reason: error.message, state: error.state };
    if (saveFailure) appendFileSync(values.failures, JSON.stringify(failure) + "\n");
    if (failed < 5) console.error(JSON.stringify(failure));
    failed++;
  }
}

if (values.replay) {
  const lines = readFileSync(values.replay, "utf8").trim().split("\n").filter(Boolean);
  for (const line of lines) verify(JSON.parse(line));
} else {
  if (![values.count, values.seed].every(value => /^\d+$/.test(value)) ||
      !Number.isInteger(count) || !Number.isInteger(start) || count < 1 || start + count > 2 ** 32) {
    throw new RangeError("seed と count が32ビットの試験範囲を超えています");
  }
  for (let seed = start; seed < start + count; seed++) verify(scramble({ seed }), true);
}

console.log(JSON.stringify({
  passed, failed, distinct: distinct.size, maxActions, rules: [...rules].sort(),
}, null, 2));
if (failed) process.exitCode = 1;
