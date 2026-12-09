import { Cube, EDGES, CORNERS, FACES, IS, MIRIS, operation } from "../engine/cube.js";
import { slotAt, workSlots } from "../engine/conditions.js";
import { solveScramble } from "../engine/solver.js";
import { algorithms, basics, chapters } from "./lessons.js";

// Legal scrambles from the engine's regression seeds 0, 1, 2, 3, 4, and 159.
export const sources = [
  "F' R F2 U2 R L D R U2 L' D B' D' F B' R L2 D2 B F2 U2 F2 D' F2 U'",
  "R D2 L2 B' L2 F2 D2 U' B F B F R D2 U' F' U F R L' U B2 L' F D2",
  "B' F2 D L B2 L' F2 D' B2 L F2 B' L U L2 B2 L2 R U' R' D' L' R F' D2",
  "L D R' U L F R F2 L B2 L B2 R' B' L' B2 F2 D L U' L' F2 L' B2 F",
  "F' U R D' F2 L D' R L2 D' R' F' B L' R2 D2 B' F2 R U L' F' B L' R2",
  "L' D F L U D2 U B2 F2 D R' L2 D2 B' R' D' L' F2 D' L' D' L' R2 D' L'",
];

const tokens = action => action.operations.map(({ token }) => token);
const runs = sources.map(source => {
  const result = solveScramble(source);
  const states = [new Cube().apply(source)];
  for (const action of result.history) states.push(states.at(-1).apply(tokens(action)));
  return { ...result, source, states };
});
const examples = runs.flatMap(run => run.history.map((action, index) => ({
  action, run, index, cube: run.states[index],
})));

function fits(definition, { action, cube }) {
  const target = action.focus[0]?.position;
  if (definition.filter === "white-down") return cube.sticker(target, "D") === "W";
  if (definition.filter === "white-side") return cube.sticker(target, "D") !== "W";
  if (definition.filter === "wide") return action.operations.some(move => move.kind === "wideTurn");
  return true;
}

function chooseExample(chapter, definition) {
  const candidates = examples.filter(item => item.action.step === chapter.id &&
    definition.rules.includes(item.action.rule) && fits(definition, item));
  return candidates.find(({ action }) => action.focus[0]?.position === definition.prefer) ??
    (definition.filter === "prefer-first" ? candidates.find(({ action }) => action.rule === definition.rules[0]) : undefined) ??
    candidates.find(({ action }) => action.focus[0]?.position === "DF") ?? candidates[0];
}

function diagramPair(cube, type) {
  const ring = ["UF", "UR", "UB", "UL"];
  for (const setup of ["", "U", "U'", "U2"]) {
    const aligned = cube.apply(setup);
    const matches = ring.map((pos, index) => aligned.isSolved(pos) ? index : -1).filter(index => index >= 0);
    if (matches.length === 2 && (matches[1] - matches[0] === 2) === (type === "opposite")) {
      return { cube: aligned, positions: matches.map(index => ring[index]) };
    }
  }
  throw new Error(`黄十字の比較例が見つかりません: ${type}`);
}

function ensureExample(chapter, definition) {
  const found = chooseExample(chapter, definition);
  if (!found) throw new Error(`教材例が見つかりません: ${chapter.id}/${definition.id}`);
  const { run, index, cube, action } = found;
  const workSlot = displayedSlot(action);
  const first = tokens(action)[0];
  const face = first && operation(first).kind === "faceTurn" ? first[0] : "U";
  const focus = action.focus.length ? action.focus : [{ position: face, piece: cube.piece(face) }];
  return {
    ...definition, step: chapter.id, source: run.source, index, cube, moves: tokens(action),
    after: run.states[index + 1], beforeSnapshot: action.before, afterSnapshot: action.after,
    focus, workSlot, slotLabel: slotCaption(chapter.id, action.rule), reason: action.reason, rule: action.rule,
    comparison: definition.compare ? diagramPair(cube, definition.compare) : null,
  };
}

function goalFocus(chapter, cube, workSlot) {
  const white = cube.center("D") === "W" ? "D" : "U";
  if (chapter.number === 1 || chapter.number === 4 || chapter.number === 5) return EDGES.filter(pos => pos.includes("U"));
  if (chapter.number === 2) return EDGES.filter(pos => pos.includes(white));
  if (chapter.number === 3) return workSlots(cube).filter(slot => slot.id !== workSlot).flatMap(slot => [slot.corner, slot.edge]);
  if (chapter.number === 6) return CORNERS.filter(pos => !cube.isSolved(pos));
  return [];
}

export const course = chapters.map(chapter => {
  const cases = chapter.cases.map(definition => ensureExample(chapter, definition));
  const run = runs[0];
  const stage = run.stages.find(item => item.step === chapter.id);
  const cube = run.states[stage.to];
  return {
    ...chapter, cases,
    target: { cube, positions: goalFocus(chapter, cube, stage.workSlot), workSlot: chapter.number >= 3 && chapter.number <= 5 ? stage.workSlot : null },
  };
});

export const guides = basics.map(topic => {
  const cube = new Cube().apply(topic.prefix);
  return { ...topic, cube, moves: topic.moves ?? [], focus: topic.focus?.map(position => ({
    position, piece: cube.piece(position),
  })) ?? [] };
});

export const practice = algorithms.map((topic, i) => {
  const cube = new Cube().apply("x2");
  return { ...topic, cube, moves: i === 0 ? IS : MIRIS, focus: [] };
});

function displayedSlot(action) {
  if (action?.step === "three-slots" && action.rule.startsWith("extract-")) {
    return [...action.focus[0].position].filter(face => !/[UD]/.test(face))
      .map(face => action.before[face][face]).join("");
  }
  return ["three-slots", "yellow-cross", "yellow-alignment"].includes(action?.step) ? action.workSlot : null;
}

export function slotCaption(step, rule) {
  if (step === "three-more-corners") return "作業位置";
  if (step === "three-slots" && rule?.startsWith("extract-")) return "取り出すスロット";
  return step === "three-slots" && !rule?.startsWith("reserve") ? "対象スロット" : "作業用スロット";
}

function yellowPlacement(cube, action) {
  const moves = tokens(action);
  const n = moves.length - IS.length;
  const landing = moves[n] === IS[0] ? "UR" : "UL";
  const clearAt = moves.slice(0, n).findIndex(token => token.startsWith("U"));
  const oriented = cube.apply(moves.slice(0, clearAt === -1 ? n : clearAt));
  const beforePosition = position => [`U${FACES.find(face => cube.center(face) === oriented.center(position[1]))}`, "U"];
  const focus = action.focus[0].piece;
  const finish = focus.includes("Y") ? cube.apply(moves).locate(focus) : null;
  const detour = clearAt >= 0 && oriented.sticker(landing, "U") === "Y" ? {
    piece: oriented.piece(landing), blocked: beforePosition(landing), clearAt, prepareAt: n,
    landing: [landing, "U"], finish: finish ? [finish, "U"] : undefined,
  } : null;
  return { destination: finish ? beforePosition(finish) : undefined, detour };
}

const alignmentSides = ["F", "R", "B", "L"];

export function yellowSideMatches(cube) {
  const compare = state => alignmentSides.map(face => {
    const edge = state.sticker(`U${face}`, face);
    const center = state.center(face);
    return { face, edge, center, matches: edge === center };
  });
  const current = compare(cube);
  let best = { token: "", sides: current };
  const count = sides => sides.filter(side => side.matches).length;
  for (const token of ["U", "U'", "U2"]) {
    const sides = compare(cube.turn(token));
    if (count(sides) > count(best.sides)) best = { token, sides };
  }
  const matched = best.sides.map((side, index) => side.matches ? index : -1).filter(index => index >= 0);
  const pattern = matched.length === 4 ? "all" : matched.length === 2 ?
    (matched[1] - matched[0] === 2 ? "opposite" : "adjacent") : "none";
  return { current, ...best, pattern };
}

export function observationScene(cube, action, includeDestination = true) {
  let moving = action?.focus ?? [];
  let cornerSetup;
  if (includeDestination && action?.rule.startsWith("place-yellow-") && action.operations[0].token.startsWith("D")) {
    // The upper corner stays put while its destination in the bottom layer is lined up.
    const piece = cube.turn(action.operations[0].token).piece("DFR");
    const face = cube.locate(piece).includes("F") ? "R" : "F";
    cornerSetup = { piece, destination: ["DFR", face] };
    moving = [{ piece }];
  }
  const whiteEdge = ["daisy", "white-cross"].includes(action?.step);
  const positions = focusedPositions(cube, moving);
  const focusStickers = positions.flatMap(position => {
    const color = whiteEdge || action.step === "three-slots" ? "W" : action.step === "yellow-cross" ? "Y" : null;
    const face = color && [...position].find(face => cube.sticker(position, face) === color);
    return (face ? [face] : [...position]).map(face => [position, face]);
  });
  const work = workPositions(cube, displayedSlot(action));
  let destination;
  let detour;
  let pairAlignment;
  let pairCorner;
  if (includeDestination && action?.rule.startsWith("pair-")) {
    const paired = cube.apply(tokens(action));
    pairCorner = [paired.locate(moving[1].piece), "U"];
    const setup = action.operations[0].token;
    if (action.operations.length > IS.length && setup.startsWith("U")) {
      const aligned = cube.turn(setup);
      const target = aligned.locate(moving[0].piece);
      const face = [...target].find(side => side !== "U");
      pairAlignment = [target, face];
    }
  }
  if (includeDestination && action?.step === "yellow-cross" && action.rule.startsWith("feed-")) {
    const placement = yellowPlacement(cube, action);
    detour = placement.detour;
    destination = placement.destination;
  } else if (includeDestination && whiteEdge && moving.length) {
    const target = cube.apply(tokens(action)).locate(moving[0].piece);
    if (target && target !== positions[0]) {
      const face = target.match(/[UD]/)?.[0] ?? [...target].find(face => !/[UD]/.test(face));
      destination = [target, face];
    }
  }
  return { positions, focusStickers, work, destination, detour, cornerSetup, pairAlignment, pairCorner };
}

export function observationWords(action) {
  if (action?.rule === "insert-corner-up") {
    return "白が上を向いたコーナーを、破線のスロットの真上に合わせます。白を上にしたまま、右の4手で入れます。";
  }
  if (action?.rule.startsWith("insert-")) {
    const moving = action.rule.startsWith("insert-pair") ? "囲んだ2つのピース" : "囲んだコーナー";
    return `${moving}を、破線で囲んだスロットの上へ。白を手前に向け、表示された4手で入れます。`;
  }
  if (action?.rule.startsWith("pair-")) {
    return "囲んだエッジの横の色をセンターに合わせます。破線の場所からコーナーを上げ、2つを組にします。";
  }
  switch (action?.rule) {
    case "lift": return "囲んだ白を、赤い印の場所へ移します。黄色センターのとなりに、白が1つ増えます。";
    case "lift-with-space": return "上の段を回して、赤い印の場所にある白をよけます。それから囲んだ白を入れます。";
    case "half-from-bottom": return action.operations.length === 1 ?
      "白が下を向いています。側面を半回転させ、囲んだ白を黄色センターのとなりまで一気に上げます。" :
      "上段の花びらをよけて、側面を半回転させます。囲んだ白が黄色センターのとなりに来ます。";
    case "lift-from-bottom": return "白が横を向いているので、側面を続けて2回回し、囲んだ白を赤い印まで移します。";
    case "raise-from-bottom": return "下の段にある、囲んだ白いエッジを、赤い印がある中段へ出します。";
    case "lower-flipped-top": return "白が横を向いています。囲んだエッジを、赤い印がある中段へ出します。";
    case "match-and-drop": return "囲んだ白いエッジの横の色にセンターを合わせます。面を半回転させて、下面の赤い印へ下ろします。";
    case "extract-corner":
    case "extract-edge": return "破線のスロットにあるピースを、上の段に取り出します。";
    default: return (action?.reason ?? "全面完成")
      .replaceAll("右手の手順", "右の4手").replaceAll("左手の手順", "左の4手");
  }
}

export function focusedPositions(cube, focus) {
  return focus.map(({ piece }) => piece.length === 1 ?
    FACES.find(face => cube.center(face) === piece) : cube.locate(piece)).filter(Boolean);
}

export function workPositions(cube, workSlot) {
  const slot = workSlot && slotAt(cube, workSlot);
  return slot ? [slot.corner, slot.edge] : [];
}

// Seed 159 shows all seven stages and starts STEP 3 with both matching pieces on top.
const observationRuns = [runs[5], runs[2], ...runs.slice(0, 2), ...runs.slice(3, 5)];
export const observationCount = observationRuns.length;

export function observation(index = 0) {
  const run = observationRuns[index];
  const moves = [];
  const frames = [];
  const actionStarts = [];
  const offsets = [0];
  const originalIndices = [0];
  for (let i = 0; i < run.history.length; i++) {
    const start = moves.length;
    const action = run.history[i];
    const next = run.history[i + 1];
    const joinsRaise = action.rule === "raise-from-bottom" && next?.step === "daisy" &&
      ["lift", "lift-with-space"].includes(next.rule) && action.focus[0].piece === next.focus[0].piece;
    let shot = action;
    let halfTurn = false;
    if (joinsRaise) {
      const turn = action.operations.at(-1).token;
      halfTurn = /^[FRBL]'?$/.test(turn) && next.operations.length === 1 && next.operations[0].token === turn;
      const operations = halfTurn ? [...action.operations.slice(0, -1), operation(`${turn[0]}2`)] :
        [...action.operations, ...next.operations];
      shot = { ...action, rule: halfTurn ? "half-from-bottom" : "lift-from-bottom", operations, after: next.after };
      if (!halfTurn) shot.lookFrom = start + action.operations.length;
      offsets.push(start + (halfTurn ? action.operations.length - 1 : action.operations.length));
      i++;
    }
    for (const [moveIndex, token] of tokens(shot).entries()) {
      moves.push(token);
      frames.push(shot);
      actionStarts.push(start);
      originalIndices.push(originalIndices.at(-1) + (halfTurn && moveIndex === shot.operations.length - 1 ? 2 : 1));
    }
    offsets.push(moves.length);
  }
  const stages = run.stages.map((stage, i) => ({
    ...stage, title: course[i].short, start: offsets[stage.from], end: offsets[stage.to],
  }));
  return { movie: true, cube: run.states[0], moves, frames, actionStarts, originalIndices, stages, source: run.source };
}
