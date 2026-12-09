import { Cube, CORNERS, EDGES, FACES, IS, MIRIS, inverse, operation, pieceKey } from "./cube.js";
import {
  D_CORNERS, D_EDGES, MIDDLE, SIDE_FACES, STEPS, U_CORNERS, U_EDGES,
  finalCornersDone, slotAt, workSlots,
} from "./conditions.js";

const yaws = [[], ["y"], ["y'"], ["y2"]];
const offsets = face => [[], [face], [`${face}'`], [`${face}2`]];
const sides = position => [...position].filter(face => SIDE_FACES.includes(face));
const repeat = (algorithm, n) => Array.from({ length: n }, () => algorithm).flat();
const samePosition = (a, b) => pieceKey(a) === pieceKey(b);
const whiteEdges = (cube, positions) => positions.filter(pos => cube.piece(pos).includes("W"));

class StepBlocked extends Error {}

function choose(cube, options, predicate, reason) {
  const moves = options.find(candidate => predicate(cube.apply(candidate)));
  if (!moves) throw new StepBlocked(reason);
  return moves;
}

function orient(cube, up, predicate = () => true) {
  const tips = [[], ["x"], ["x'"], ["x2"], ["z"], ["z'"]];
  return choose(cube, tips.flatMap(tip => yaws.map(yaw => [...tip, ...yaw])),
    next => next.center("U") === up && predicate(next), "指定の持ち方にできません");
}

function align(cube, move, predicate) {
  return choose(cube, offsets(move), predicate, `${move} を回しても指定位置に合わせられません`);
}

function gripSlot(cube, id, edge = "FR", frontColor) {
  return choose(cube, yaws, next => samePosition(slotAt(next, id).edge, edge) &&
    (frontColor === undefined || next.center("F") === frontColor), "作業スロットが手前に来ません");
}

function gripHand(cube, id, frontColor) {
  const right = gripSlot(cube, id);
  if (frontColor === undefined || cube.apply(right).center("F") === frontColor) {
    return { grip: right, algorithm: IS, side: "UR", hand: "right" };
  }
  return { grip: gripSlot(cube, id, "LF", frontColor), algorithm: MIRIS, side: "UL", hand: "left" };
}

class Run {
  constructor(cube, record, maxActions) {
    this.cube = cube;
    this.record = record;
    this.maxActions = maxActions;
    this.history = [];
    this.stages = [];
    this.rules = new Set();
    this.actions = 0;
  }

  act(rule, reason, moves, positions = [], progress = "") {
    const before = this.cube;
    const key = JSON.stringify([rule, before.key, this.work, progress]);
    if (this.seen.has(key)) throw new StepBlocked(`同じ判断状態に戻りました: ${rule}`);
    if (this.actions >= this.maxActions) throw new StepBlocked(`操作上限に達しました: ${rule}`);
    this.seen.add(key);
    this.cube = before.apply(moves);
    this.actions++;
    this.rules.add(`${this.step}/${rule}`);
    if (this.record) {
      this.history.push({
        step: this.step, rule, reason, workSlot: this.work ?? null,
        focus: positions.map(position => ({ position, piece: before.piece(position) })),
        operations: moves.map(operation),
        before: before.snapshot(), after: this.cube.snapshot(),
      });
    }
  }

  note(step, solver) {
    this.step = step.id;
    this.seen = new Set();
    if (!step.start(this.cube, this.work)) throw new StepBlocked(`開始条件を満たしていません: ${this.step}`);
    const from = this.actions;
    solver(this);
    if (!step.end(this.cube, this.work)) throw new StepBlocked(`終了条件を満たしていません: ${this.step}`);
    this.stages.push({ step: step.id, from, to: this.actions, workSlot: this.work ?? null });
  }
}

function daisy(run) {
  while (!STEPS[0].end(run.cube)) {
    const cube = run.cube;
    const middle = whiteEdges(cube, MIDDLE)[0];
    const bottom = whiteEdges(cube, D_EDGES)[0];
    const position = middle ?? bottom ?? whiteEdges(cube, U_EDGES).find(p => cube.sticker(p, "U") !== "W");
    const side = middle ? sides(position).find(face => cube.sticker(position, face) !== "W") : sides(position)[0];
    const setup = align(cube, "U", next => next.sticker(`U${side}`, "U") !== "W");
    const aligned = cube.apply(setup);
    const piece = cube.piece(position);
    if (middle) {
      const lift = choose(aligned, [[side], [`${side}'`]],
        next => next.piece(`U${side}`) === piece && next.sticker(`U${side}`, "U") === "W",
        "白エッジを中段から上げられません");
      const reason = setup.length ? "花びらをよけてから、中段の白エッジを上に向けて入れます。" :
        "入れ先が空いているので、中段の白エッジを上に向けて入れます。";
      run.act(setup.length ? "lift-with-space" : "lift", reason, [...setup, ...lift], [position]);
    } else {
      run.act(bottom ? "raise-from-bottom" : "lower-flipped-top",
        bottom ? "下段の白エッジを中段へ出します。" : "横を向いた上段の白エッジを中段へ出します。",
        [...setup, side], [position]);
    }
    if (whiteEdges(run.cube, U_EDGES).filter(pos => run.cube.sticker(pos, "U") === "W").length <
        whiteEdges(cube, U_EDGES).filter(pos => cube.sticker(pos, "U") === "W").length) {
      throw new StepBlocked("デイジーの花びらが失われました");
    }
  }
}

function whiteCross(run) {
  while (!STEPS[1].end(run.cube)) {
    const cube = run.cube;
    const position = whiteEdges(cube, U_EDGES)[0];
    const side = sides(position)[0];
    const preserved = D_EDGES.filter(pos => cube.isSolved(pos)).map(pos => cube.piece(pos));
    const setup = align(cube, "Dw", next => next.sticker(position, side) === next.center(side));
    run.act("match-and-drop", "花びらの側面色にセンターを合わせ、白センターまで半回転で下ろします。",
      [...setup, `${side}2`], [position]);
    if (preserved.some(piece => !run.cube.isSolved(run.cube.locate(piece)))) throw new StepBlocked("白十字が崩れました");
  }
}

function insertCorner(run, id, piece, phase) {
  const position = run.cube.locate(piece);
  const setup = align(run.cube, "U", next => samePosition(next.locate(piece), `U${slotAt(next, id).edge}`));
  const aligned = run.cube.apply(setup);
  const above = aligned.locate(piece);
  const whiteFace = [...above].find(face => aligned.sticker(above, face) === "W");
  if (phase === "pair" && whiteFace === "U") throw new StepBlocked("組を作った後も白が上を向いています");
  const hand = gripHand(aligned, id, whiteFace === "U" ? undefined : aligned.center(whiteFace));
  const count = whiteFace === "U" ? 3 : 1;
  const focus = phase === "pair" ? [position, run.cube.locate(id)] : [position];
  run.act(`insert-${phase}-${whiteFace === "U" ? "up" : hand.hand}`,
    whiteFace === "U" ? "白が上を向くので、右手の手順を3回使って入れます。" :
      "白を手前に向け、入れるスロット側の手順を使います。",
    [...setup, ...hand.grip, ...repeat(hand.algorithm, count)], focus);
}

function extract(run, piece, type) {
  const position = run.cube.locate(piece);
  const id = run.cube.home(sides(position));
  run.act(`extract-${type}`, "必要なピースが下の2段にあるので、そのスロットから上段へ出します。",
    [...gripSlot(run.cube, id), ...IS], [position]);
}

function threeSlots(run, reserved) {
  while (reserved ? !STEPS[2].end(run.cube, reserved) :
    workSlots(run.cube).filter(slot => slot.solved).length < 3) {
    const cube = run.cube;
    const slots = workSlots(cube);
    const protectedIds = slots.filter(slot => slot.solved).map(slot => slot.id);
    const slot = slots.find(item => !item.solved && item.id !== reserved);
    const corner = cube.home(slot.corner);
    const edge = slot.id;
    run.work = slot.id;

    // An edge already at home may be lifted by the corner insertion.
    if (!cube.locate(edge).includes("U") && !samePosition(cube.locate(edge), slot.edge)) extract(run, edge, "edge");
    if (!run.cube.isSolved(slotAt(run.cube, slot.id).corner)) {
      if (!run.cube.locate(corner).includes("U")) extract(run, corner, "corner");
      insertCorner(run, slot.id, corner, "corner");
    }
    if (!slotAt(run.cube, slot.id).solved) {
      if (!run.cube.locate(edge).includes("U")) {
        extract(run, edge, "edge");
        if (!run.cube.isSolved(slotAt(run.cube, slot.id).corner)) insertCorner(run, slot.id, corner, "corner");
      }
      const position = run.cube.locate(edge);
      if (!position.includes("U")) throw new StepBlocked("組にするエッジが上段にありません");
      const color = run.cube.sticker(position, sides(position)[0]);
      const setup = align(run.cube, "U", next => sides(next.locate(edge)).some(face => next.center(face) === color));
      const hand = gripHand(run.cube.apply(setup), slot.id, color);
      run.act(`pair-${hand.hand}`, "エッジの側面色をセンターに合わせ、白コーナーを上段へ上げて組にします。",
        [...setup, ...hand.grip, ...hand.algorithm], [position, run.cube.locate(corner)]);
      insertCorner(run, slot.id, corner, "pair");
    }
    if (!slotAt(run.cube, slot.id).solved ||
        protectedIds.some(id => !slotAt(run.cube, id).solved) || !STEPS[1].end(run.cube)) {
      throw new StepBlocked("スロット挿入で白十字または完成スロットが崩れました");
    }
  }
  const work = workSlots(run.cube).find(slot => !slot.solved);
  run.work = reserved ?? work?.id ?? workSlots(run.cube)[0].id;
  run.act(work ? "reserve-slot" : "reserve-complete-slot",
    work ? "残る1スロットを次の工程の作業場所にします。" : "4つとも完成しているので、必要なときに使う1スロットを指定します。",
    [], [slotAt(run.cube, run.work).edge, slotAt(run.cube, run.work).corner]);
}

function yellowCross(run) {
  while (!STEPS[3].end(run.cube, run.work)) {
    const slot = slotAt(run.cube, run.work);
    const yellowFace = [...slot.edge].find(face => run.cube.sticker(slot.edge, face) === "Y");
    const hand = gripHand(run.cube, run.work, yellowFace && run.cube.center(yellowFace));
    const oriented = run.cube.apply(hand.grip);
    const setup = align(oriented, "U", next => next.sticker(hand.side, "U") !== "Y");
    const oldCount = U_EDGES.filter(pos => oriented.sticker(pos, "U") === "Y").length;
    const reason = yellowFace ? "作業スロットの黄シールを手前に向け、黄が上を向くように送ります。" :
      "作業スロットに黄がないため、右手の手順で上段の未完成エッジを受け取ります。";
    run.act(`feed-${yellowFace ? hand.hand : "non-yellow"}${setup.length ? "-with-space" : ""}`,
      setup.length ? `できている黄エッジを上段でよけます。${reason}` : reason,
      [...hand.grip, ...setup, ...hand.algorithm], [slot.edge]);
    const count = U_EDGES.filter(pos => run.cube.sticker(pos, "U") === "Y").length;
    if (count !== oldCount + Number(Boolean(yellowFace)) || !STEPS[2].end(run.cube, run.work)) {
      throw new StepBlocked("黄十字の操作で保護対象が崩れました");
    }
  }
}

function yellowAlignment(run) {
  if (STEPS[4].end(run.cube, run.work)) return;
  const grip = gripSlot(run.cube, run.work);
  if (grip.length) run.act("right-work-slot", "黄エッジを交換できるよう作業スロットを右手前に置きます。", grip);
  const exchange = [...IS, "U", ...IS];
  while (!STEPS[4].end(run.cube, run.work)) {
    const cube = run.cube;
    const aligned = offsets("U").find(moves => U_EDGES.every(pos => cube.apply(moves).isSolved(pos)));
    if (aligned) {
      run.act("align-top", "上段を回すと黄エッジ4個の側面色が一致します。", aligned, U_EDGES);
      continue;
    }
    const adjacentPairs = [["UF", "UR"], ["UR", "UB"], ["UB", "UL"], ["UL", "UF"]];
    const pair = offsets("U").map(moves => cube.apply(moves))
      .flatMap(next => adjacentPairs.filter(positions => positions.every(pos => next.isSolved(pos)))
        .map(positions => positions.map(pos => next.piece(pos))))[0];
    if (pair) {
      const setup = align(cube, "U", next => pair.includes(next.piece("UB")) && pair.includes(next.piece("UL")));
      run.act("exchange-adjacent", "側面色が合う隣り合った2個を左と奥に置き、残り2個を交換します。",
        [...setup, ...exchange], pair.map(piece => cube.locate(piece)));
      continue;
    }
    const opposite = offsets("U").some(moves => {
      const next = cube.apply(moves);
      return (next.isSolved("UF") && next.isSolved("UB")) || (next.isSolved("UR") && next.isSolved("UL"));
    });
    if (!opposite) throw new StepBlocked("黄エッジの整列パターンが見つかりません");
    run.act("exchange-opposite", "側面色が合う2個が向かい合うので、隣り合う2個を合わせられる並びに変えます。",
      exchange, U_EDGES);
    if (!U_EDGES.every(pos => run.cube.sticker(pos, "U") === "Y") || !STEPS[2].end(run.cube, run.work)) {
      throw new StepBlocked("黄エッジの交換で保護対象が崩れました");
    }
  }
}

function alignedBottom(cube) {
  return align(cube, "D", next => D_EDGES.every(pos => next.isSolved(pos)));
}

function bottomUnsolved(cube) {
  const aligned = cube.apply(alignedBottom(cube));
  return D_CORNERS.filter(pos => !aligned.isSolved(aligned.locate(cube.piece(pos))));
}

function threeMoreCorners(run, resume = false) {
  if (STEPS[5].end(run.cube)) return;
  const grip = resume ? [] : orient(run.cube, "W", cube => {
    const unsolved = U_CORNERS.filter(pos => !cube.isSolved(pos));
    return !unsolved.length || unsolved.includes("UFR");
  });
  if (grip.length) run.act("white-up", "白センターを上に持ち替え、作業する白コーナーを右手前に置きます。", grip);
  while (bottomUnsolved(run.cube).length > 1) {
    const cube = run.cube;
    const piece = cube.piece("UFR");
    if (piece.includes("W")) {
      const target = cube.piece(bottomUnsolved(cube)[0]);
      const setup = align(cube, "D", next => next.piece("DFR") === target);
      run.act("fetch-yellow", "右手前が白コーナーなので、下段の未完成コーナーと交換します。", [...setup, ...IS],
        ["UFR", cube.locate(target)]);
      continue;
    }
    const aligned = cube.apply(alignedBottom(cube));
    const home = D_CORNERS.find(pos => aligned.home(pos) === piece);
    const marker = aligned.home(home.replace("D", ""));
    const setup = align(cube, "D", next => {
      // D edges retain their common offset. Use a marker from this corner's two sides.
      const restore = alignedBottom(next);
      const target = next.apply(restore);
      const position = target.locate(next.piece("DFR"));
      return target.home(sides(position).join("")) === marker;
    });
    const atHome = cube.apply(setup);
    const spin = choose(atHome, [1, 3, 5].map(n => repeat(IS, n)),
      next => next.piece("DFR") === piece && !bottomUnsolved(next).includes("DFR"),
      "黄コーナーの向きを合わせられません");
    run.act(`place-yellow-${spin.length / IS.length}`, "黄コーナーの行き先を右手前の下に合わせ、位置と向きが揃うまで右手の手順を使います。",
      [...setup, ...spin], ["UFR", "DFR"]);
  }

  const remaining = bottomUnsolved(run.cube)[0];
  if (remaining) {
    const last = run.cube.piece(remaining);
    const setup = align(run.cube, "D", next => next.piece("DFR") === last);
    const restoreTop = choose(run.cube.apply(setup), [0, 1, 2, 3, 4, 5].map(n => repeat(IS, n)),
      next => U_CORNERS.filter(pos => pos !== "UFR").every(pos => next.isSolved(pos)) &&
        EDGES.filter(pos => !pos.includes("D")).every(pos => next.isSolved(pos)),
      "上段の作業コーナー以外を復元できません");
    run.act("restore-top", "下段で最後に残ったコーナーを右手前に置き、作業コーナー以外を元に戻します。",
      [...setup, ...restoreTop], [remaining, "UFR"]);
  }
  const restore = alignedBottom(run.cube);
  if (restore.length) run.act("restore-bottom-alignment", "下段のエッジをセンターに合わせます。", restore, D_EDGES);
}

function finalCorners(run) {
  const cube = run.cube;
  if (finalCornersDone(cube)) return;
  const bad = CORNERS.filter(pos => !cube.isSolved(pos));
  if (bad.length !== 2) throw new StepBlocked("最後の未完成コーナーが2個ではありません");
  const pieces = bad.map(pos => cube.piece(pos));
  const common = [...bad[0]].find(face => bad[1].includes(face));
  const solved = new Cube();
  let reference = solved.apply(orient(solved, cube.center("U"),
    next => next.center("F") === cube.center("F")));
  let restoreFace;
  let grip;
  if (common) {
    grip = orient(cube, cube.center(CORNERS_FACE_OPPOSITE[common]));
  } else {
    const side = sides(bad[0])[0];
    restoreFace = cube.center(side);
    const prepared = cube.turn(`${side}2`);
    const [a, b] = pieces.map(piece => prepared.locate(piece));
    const layer = [...a].find(face => b.includes(face));
    grip = orient(prepared, prepared.center(CORNERS_FACE_OPPOSITE[layer]));
    run.act("diagonal-setup", "2個が同じ面にないため、側面を半回転して同じ下段に移します。",
      [`${side}2`], bad);
    reference = reference.turn(`${side}2`);
  }
  if (grip.length) run.act("corners-down", "最後のコーナー2個が下段に来るように持ち替えます。",
    grip, pieces.map(piece => run.cube.locate(piece)));
  finishCornerTwists(run, pieces, reference.apply(grip), restoreFace, []);
}

function finishCornerTwists(run, pieces, reference, restoreFace, setupHistory) {
  for (const piece of pieces) {
    const current = run.cube;
    const setup = align(current, "D", next => next.piece("DFR") === piece);
    setupHistory.push(...setup);
    reference = reference.apply(setup);
    // These cubies are already at their home positions. Compare their color on
    // the D sticker with a solved cube subjected to the same setup.

    const spin = choose(current.apply(setup), [2, 4].map(n => repeat(IS, n)),
      next => [..."DFR"].every(face => next.sticker("DFR", face) === reference.sticker("DFR", face)),
      "最後のコーナーを正しい向きにできません");
    run.act(`twist-${spin.length / IS.length}`, "右手前の下段にコーナーを置き、下を向く色が合うまで右手の手順を使います。",
      [...setup, ...spin], [current.locate(piece)], piece);
  }
  const restored = run.cube.apply(inverse(setupHistory));
  const restore = align(run.cube, "D", next => next.key === restored.key);
  if (restore.length) run.act("restore-bottom", "下段を作業前の位置へ戻します。", restore, D_EDGES);
  if (restoreFace) {
    const face = SIDE_AND_VERTICAL.find(pos => run.cube.center(pos) === restoreFace);
    run.act("undo-diagonal-setup", "最初に回した面をもう一度半回転して戻します。", [`${face}2`]);
  }
}

const CORNERS_FACE_OPPOSITE = { U: "D", D: "U", L: "R", R: "L", F: "B", B: "F" };
const SIDE_AND_VERTICAL = [...SIDE_FACES, "U", "D"];
const solvers = [daisy, whiteCross, threeSlots, yellowCross, yellowAlignment, threeMoreCorners, finalCorners];

function decisionRun(cube, step, work) {
  const run = new Run(cube, true, 200);
  run.step = step;
  run.seen = new Set();
  run.work = work;
  return run;
}

// At a decision boundary in the final stage, the reference board differs
// from solved by at most the diagonal setup and the accumulated D offset.
function finalContinuation(cube, work) {
  const solved = new Cube();
  const oriented = solved.apply(orient(solved, cube.center("U"), next => next.center("F") === cube.center("F")));
  for (const face of [null, ...FACES]) {
    const setup = face ? [`${face}2`] : [];
    const prepared = oriented.apply(setup);
    for (const offset of offsets("D")) {
      const reference = prepared.apply(offset);
      if (!D_EDGES.every(pos => [...pos].every(side => cube.sticker(pos, side) === reference.sticker(pos, side)))) continue;
      if (!D_CORNERS.every(pos => cube.piece(pos) === reference.piece(pos))) continue;
      const remaining = D_CORNERS.filter(pos => [...pos].some(side => cube.sticker(pos, side) !== reference.sticker(pos, side)));
      if (remaining.length > 2) continue;
      const run = decisionRun(cube, "final-corners", work);
      try {
        finishCornerTwists(run, remaining.map(pos => cube.piece(pos)), reference, face && cube.center(face), [...offset]);
      } catch (error) {
        if (error instanceof StepBlocked) continue;
        throw error;
      }
      if (finalCornersDone(run.cube)) return run.history;
    }
    // Immediately after diagonal setup the two corners may still need a regrip.
    if (face) {
      const before = cube.apply(setup);
      if (!STEPS[6].start(before) || finalCornersDone(before)) continue;
      const run = decisionRun(before, "final-corners", work);
      finalCorners(run);
      if (run.history[0]?.rule === "diagonal-setup" && run.history[0].operations[0].token === setup[0]) {
        return run.history.slice(1);
      }
    }
  }
  return null;
}

// The stage entry condition need not still hold after a valid decision.
export function planStep(cube, stepId, workSlot) {
  const index = STEPS.findIndex(step => step.id === stepId);
  if (index < 0) throw new RangeError(`不明なステップ: ${stepId}`);
  const step = STEPS[index];
  if (step.end(cube, workSlot)) return [];
  const run = decisionRun(cube, stepId, workSlot);
  if (index < 5) {
    const grip = orient(cube, "Y");
    if (grip.length) run.act("yellow-up", "黄センターが上になるように持ち替えます。", grip,
      [FACES.find(face => cube.center(face) === "Y")]);
  }
  if (stepId === "three-more-corners" && !["Y", "W"].includes(cube.center("U"))) {
    run.act("white-up", "白センターが上になるように持ち替えます。", orient(cube, "W"));
  }
  const current = run.cube;
  const ready = step.start(current, workSlot);
  const dropping = stepId === "white-cross" && D_EDGES.filter(pos => current.isSolved(pos)).length +
    U_EDGES.filter(pos => current.sticker(pos, "U") === "W").length === 4;
  if (stepId === "three-slots" && workSlot && !slotAt(current, workSlot)) {
    throw new RangeError(`不明な作業スロット: ${workSlot}`);
  }
  try {
    if (ready || dropping) {
      if (stepId === "three-slots") threeSlots(run, workSlot);
      else solvers[index](run);
      if (step.end(run.cube, workSlot ?? run.work)) return run.history;
    }

    // The final stages can temporarily displace pieces protected at entry.
    if (stepId === "final-corners") {
      const tail = finalContinuation(cube, workSlot);
      if (tail) return tail;
    } else if (stepId === "three-more-corners" && current.center("U") === "W") {
      threeMoreCorners(run, true);
      if (step.end(run.cube)) return run.history;
    }
  } catch (error) {
    if (!(error instanceof StepBlocked)) throw error;
  }
  return solve(cube).history;
}

export function solve(cube, { record = true, maxActions = 200 } = {}) {
  if (!Number.isInteger(maxActions) || maxActions < 0) throw new RangeError("maxActions は非負整数で指定してください");
  const run = new Run(cube, record, maxActions);
  try {
    if (!finalCornersDone(cube)) {
      run.step = "setup";
      run.seen = new Set();
      const grip = orient(cube, "Y");
      if (grip.length) {
        const yellow = FACES.find(face => cube.center(face) === "Y");
        run.act("yellow-up", "黄センターが上になるように持ち替えます。", grip, [yellow]);
      }
      STEPS.forEach((step, index) => run.note(step, solvers[index]));
    }
    return { cube: run.cube, stages: run.stages, history: run.history, rules: [...run.rules], actions: run.actions };
  } catch (cause) {
    const error = new Error(`${run.step}: ${cause.message}`, { cause });
    error.step = run.step;
    error.state = run.cube.snapshot();
    error.history = run.history;
    throw error;
  }
}

export function solveScramble(scramble, options) {
  return solve(new Cube().apply(scramble), options);
}
