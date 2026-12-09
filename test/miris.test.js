import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Cube, CORNERS, EDGES, FACES, IS, MIRIS, inverse, operation } from "../src/engine/cube.js";
import { STEPS, finalCornersDone, slotAt, workSlots } from "../src/engine/conditions.js";
import { evaluateMoves, nextHint } from "../src/engine/evaluator.js";
import { scramble } from "../src/engine/scramble.js";
import { solve, solveScramble } from "../src/engine/solver.js";

const solved = new Cube();
const mixed = solved.apply("R U2 F' B D L' R2");
const repeated = (moves, count) => Array.from({ length: count }, () => moves).flat();
const colors = cube => FACES.map(face => cube.center(face));

test("外層回転の方向、逆操作、半回転、4回の復元", () => {
  const right = solved.turn("R");
  assert.equal(right.locate(solved.piece("FR")), "UR");
  assert.equal(right.sticker("UR", "U"), "G");
  assert.equal(solved.turn("U").locate(solved.piece("UF")), "UL");
  assert.equal(solved.turn("F").locate(solved.piece("UF")), "FR");
  for (const face of FACES) {
    assert.equal(mixed.apply([face, face + "'"]).key, mixed.key);
    assert.equal(mixed.apply(repeated([face], 4)).key, mixed.key);
    assert.equal(mixed.turn(face + "2").key, mixed.apply([face, face]).key);
    assert.deepEqual(colors(mixed.turn(face)), colors(mixed));
  }
  assert.equal(mixed.apply(inverse("R U2 F' B D L' R2")).key, solved.key);
  assert.throws(() => mixed.turn("FOCUS_WHITE"), RangeError);
});

test("IS と MirIS は途中で状態を変え、6回でステッカー配置を復元する", () => {
  for (const algorithm of [IS, MIRIS]) {
    for (let times = 1; times < 6; times++) {
      assert.notEqual(mixed.apply(repeated(algorithm, times)).key, mixed.key);
    }
    assert.equal(mixed.apply(repeated(algorithm, 6)).key, mixed.key);
  }
});

test("24通りの持ち替えでセンターの隣接関係を保ち、手元の面を基準に回す", () => {
  const grips = [[], ["x"], ["x'"], ["x2"], ["z"], ["z'"]].flatMap(tip =>
    [[], ["y"], ["y'"], ["y2"]].map(yaw => [...tip, ...yaw]));
  const frames = new Set();
  const adjacent = EDGES.map(pos => solved.home(pos)).sort();
  for (const grip of grips) {
    const next = mixed.apply(grip);
    assert.deepEqual(EDGES.map(pos => next.home(pos)).sort(), adjacent);
    assert.equal(next.apply(inverse(grip)).key, mixed.key);
    assert.ok(finalCornersDone(solved.apply(grip)));
    frames.add(colors(next).join(""));
  }
  assert.equal(frames.size, 24);
  assert.equal(mixed.apply("y R y'").key, mixed.turn("B").key);
  assert.equal(mixed.apply("Dw U'").key, mixed.turn("y'").key);
  assert.deepEqual(["y", "R2", "Dw"].map(token => operation(token).kind),
    ["regrip", "faceTurn", "wideTurn"]);
});

const branchSeeds = [0, 1, 2, 3, 4, 159];

function trace(scrambled) {
  const result = solve(scrambled);
  const states = [scrambled];
  for (const action of result.history) {
    const state = states.at(-1);
    assert.deepEqual(action.before, state.snapshot());
    for (const { position, piece } of action.focus) assert.equal(piece, state.piece(position));
    assert.ok(action.reason.length);
    const after = state.apply(action.operations.map(item => item.token));
    assert.deepEqual(action.after, after.snapshot());
    states.push(after);
  }
  assert.equal(states.at(-1).key, result.cube.key);
  assert.ok(finalCornersDone(result.cube));
  return { result, states };
}

test("履歴を再生して7ステップの開始・終了、保護対象、全分岐を確認する", () => {
  const expected = {
    setup: "yellow-up",
    daisy: "lift lift-with-space lower-flipped-top raise-from-bottom",
    "white-cross": "match-and-drop",
    "three-slots": "extract-corner extract-edge insert-corner-left insert-corner-right insert-corner-up insert-pair-left insert-pair-right pair-left pair-right reserve-complete-slot reserve-slot",
    "yellow-cross": "feed-left feed-left-with-space feed-non-yellow feed-non-yellow-with-space feed-right feed-right-with-space",
    "yellow-alignment": "align-top exchange-adjacent exchange-opposite right-work-slot",
    "three-more-corners": "fetch-yellow place-yellow-1 place-yellow-3 place-yellow-5 restore-bottom-alignment restore-top white-up",
    "final-corners": "corners-down diagonal-setup restore-bottom twist-2 twist-4 undo-diagonal-setup",
  };
  const seen = new Set();
  const advanced = new Set();
  for (const seed of branchSeeds) {
    const { result, states } = trace(solved.apply(scramble({ seed }).moves));
    assert.deepEqual(result.stages.map(stage => stage.step), STEPS.map(step => step.id));
    for (const [i, { from, to, workSlot }] of result.stages.entries()) {
      const step = STEPS[i];
      assert.ok(step.start(states[from], workSlot), `${step.id}: start`);
      assert.ok(step.end(states[to], workSlot), `${step.id}: end`);
      if (!step.end(states[from], workSlot)) advanced.add(step.id);
      if (i === 3 || i === 4) {
        for (const state of states.slice(from, to + 1)) {
          assert.ok(STEPS[2].end(state, workSlot));
        }
      }
    }
    for (const action of result.history) seen.add(`${action.step}/${action.rule}`);
  }
  assert.deepEqual(advanced, new Set(STEPS.map(step => step.id)));
  assert.deepEqual(seen, new Set(Object.entries(expected).flatMap(([step, rules]) =>
    rules.split(" ").map(rule => `${step}/${rule}`))));
});

test("4スロット完成時は1つを確保し、残る3つを保護する", () => {
  const { result, states } = trace(solved.apply(scramble({ seed: 159 }).moves));
  const index = result.history.findIndex(action => action.rule === "reserve-complete-slot");
  assert.ok(index >= 0);
  const { workSlot } = result.history[index];
  const chosen = states[index + 1];
  assert.equal(workSlots(chosen).filter(slot => slot.solved).length, 4);
  assert.ok(slotAt(chosen, workSlot).solved);
  const yellow = result.stages[3];
  assert.equal(yellow.workSlot, workSlot);
  for (const state of states.slice(yellow.from, yellow.to + 1)) assert.ok(STEPS[2].end(state, workSlot));
});

test("完成済みの入力は操作せず、最終工程の判定はエッジとコーナー双方を確認する", () => {
  const rotatedSolved = solved.apply("x y'");
  const result = solve(rotatedSolved);
  assert.equal(result.actions, 0);
  assert.equal(result.cube.key, rotatedSolved.key);
  assert.ok(!STEPS[0].start(solved));
  assert.ok(!STEPS[1].start(solved.turn("x2")));
  assert.ok(!STEPS[2].start(mixed));
  assert.ok(!STEPS[3].start(mixed, "GR"));
  assert.ok(!STEPS[4].start(mixed, "GR"));
  assert.ok(!STEPS[5].start(mixed, "GR"));
  assert.ok(!STEPS[6].start(mixed));
  assert.ok(!finalCornersDone(mixed));
  const { result: traced, states } = trace(solved.apply(scramble({ seed: 1 }).moves));
  const last = states[traced.stages.at(-1).from];
  assert.equal(EDGES.filter(pos => last.isSolved(pos)).length, 12);
  assert.equal(CORNERS.filter(pos => !last.isSolved(pos)).length, 2);
  assert.ok(!finalCornersDone(last));
});

test("停滞状態を検出し、操作上限でも停止する", () => {
  const stalled = solved.apply("x2 U");
  stalled.apply = () => stalled;
  assert.throws(() => solve(stalled), /daisy: 同じ判断状態に戻りました/);
  assert.throws(() => solve(mixed, { maxActions: 0 }), /操作上限/);
});

test("保存済みの失敗を再生する", () => {
  const database = readFileSync(new URL("./miris-regressions.ndjson", import.meta.url), "utf8");
  for (const line of database.trim().split("\n")) {
    const { moves, reason } = JSON.parse(line);
    assert.ok(finalCornersDone(solveScramble(moves).cube), reason);
  }
});

test("シードから合法なスクランブルを再現できる", () => {
  const random = scramble();
  assert.deepEqual(scramble({ seed: random.seed }), random);
  const generated = scramble({ seed: 42, length: 15 });
  assert.deepEqual(generated, scramble({ seed: 42, length: 15 }));
  assert.equal(generated.moves.length, 15);
  assert.ok(generated.moves.every((move, i) => i === 0 || move[0] !== generated.moves[i - 1][0]));
  assert.ok(finalCornersDone(solveScramble(generated.moves).cube));
  assert.throws(() => scramble({ seed: -1 }), RangeError);
  assert.throws(() => scramble({ length: 0 }), RangeError);
});

test("異なる面を組み合わせた0～2手のスクランブル289件を揃える", () => {
  const tokens = FACES.flatMap(face => [face, `${face}'`, `${face}2`]);
  const cases = [
    [],
    ...tokens.map(move => [move]),
    ...tokens.flatMap(first => tokens.filter(second => second[0] !== first[0]).map(second => [first, second])),
  ];
  assert.equal(cases.length, 289);
  for (const moves of cases) {
    const { cube } = solveScramble(moves, { record: false });
    assert.ok(finalCornersDone(cube), moves.join(" "));
  }
});

test("盤面評価は持ち替えを許し、失った花びら・白エッジ・保護スロットを識別する", () => {
  const initial = solved.apply("x2 F2 R2 B2 L2");
  const key = initial.key;
  assert.equal(evaluateMoves(initial, "daisy", null, []).completed, true);
  assert.deepEqual(evaluateMoves(initial, "daisy", null, "x").brokenInvariants, []);
  assert.deepEqual(evaluateMoves(initial, "daisy", null, "F").brokenInvariants, ["daisy-petals"]);
  assert.equal(initial.key, key);
  const cube = solved.turn("x2");
  const slot = workSlots(cube)[0];
  const { brokenInvariants, hint } = evaluateMoves(cube, "yellow-cross", slot.id, "F");
  assert.ok(brokenInvariants.includes(`white-cross:${cube.piece("DF")}`));
  assert.ok(brokenInvariants.includes("yellow-cross-petals"));
  assert.ok(brokenInvariants.some(id => id.startsWith("slot:")));
  assert.ok(!brokenInvariants.includes(`slot:${slot.id}`));
  assert.ok(hint.operations.length);
  assert.equal(evaluateMoves(cube, "final-corners", null, "x").hint, null);
  assert.throws(() => nextHint(cube, "unknown"), RangeError);
  assert.throws(() => evaluateMoves(cube, "daisy", null, "Q"), RangeError);
});

test("各工程で現在の盤面からヒントを選び直して終了条件まで進める", () => {
  for (const seed of [0, 1, 2]) {
    let cube = solved.apply(scramble({ seed }).moves);
    const { stages, history } = solve(cube);
    let index = 0;
    for (const [i, stage] of stages.entries()) {
      while (index < stage.from) cube = cube.apply(history[index++].operations.map(move => move.token));
      const seen = new Set();
      let current = cube;
      while (!STEPS[i].end(current, stage.workSlot)) {
        assert.ok(!seen.has(current.key) && seen.size < 80, stage.step);
        seen.add(current.key);
        const hint = nextHint(current, stage.step, stage.workSlot);
        assert.equal(hint.step, stage.step);
        assert.ok(hint.rule && hint.reason && Array.isArray(hint.focus));
        const moves = hint.operations.map(move => move.token);
        const result = evaluateMoves(current, stage.step, stage.workSlot, moves);
        assert.equal(result.cube.key, current.apply(moves).key);
        assert.deepEqual(result.brokenInvariants, []);
        assert.equal(result.completed, STEPS[i].end(result.cube, stage.workSlot));
        current = result.cube;
      }
      assert.equal(nextHint(current, stage.step, stage.workSlot), null);
      while (index < stage.to) cube = cube.apply(history[index++].operations.map(move => move.token));
    }
  }
});

test("終盤の手順を外れた盤面にも復旧のヒントを返す", () => {
  let cube = solved.apply(scramble({ seed: 0 }).moves);
  const { history } = solve(cube);
  const decision = history.find(action => action.step === "three-more-corners" && action.rule === "place-yellow-3");
  for (const action of history.slice(0, history.indexOf(decision))) {
    cube = cube.apply(action.operations.map(move => move.token));
  }
  const result = evaluateMoves(cube, decision.step, decision.workSlot, "U'");
  assert.equal(result.completed, false);
  assert.deepEqual(result.brokenInvariants, ["three-more-corners:restoration"]);
  assert.ok(result.hint.operations.length);
});
