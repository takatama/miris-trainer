import { Cube, CORNERS, EDGES, FACES, IS, MIRIS, inverse, stickerGeometry } from "../engine/cube.js";
import { STEPS, U_EDGES, workSlots } from "../engine/conditions.js";
import { solve } from "../engine/solver.js";
import { scramble } from "../engine/scramble.js";

export const mechanics = ["spot", "choice", "combo", "mission"];
export const views = ["front", "left", "back", "backRight", "bottom", "bottomLeft", "bottomBack", "bottomRight", "top", "FR", "FL", "BL", "BR"];
export const faces = [...FACES, "Dw", "Uw", "x", "y", "z"];
export const turns = faces.flatMap(face => [face, face + "'", face + "2"]);
export const macros = { IS, MIRIS };
export const actions = [...turns, ...Object.keys(macros)];
export const goalIds = ["sticker", "choice", "combo", "state", ...STEPS.map(step => step.id)];
export const guardIds = ["none", "petals", "white-cross", "three-slots"];
export const expand = token => Object.hasOwn(macros, token) ? macros[token] : [token];
export const moveTokens = action => action.operations.map(move => move.token);
export const stickerIds = stickerGeometry.map(({position, face}) => `${position}:${face}`);
export const textFields = ["prompt", "tip", "success", "guardTriggered"];
const historyCache = new Map();

export function compress(moves) {
  const taps = [];
  for (let i = 0; i < moves.length;) {
    const macro = Object.keys(macros).find(id => macros[id].every((token, offset) => moves[i + offset] === token));
    taps.push(macro ?? moves[i]);
    i += macro ? 4 : 1;
  }
  return taps;
}

export function solverHistory(source) {
  const key = source.join(" ");
  if (historyCache.has(key)) return historyCache.get(key);
  const initial = new Cube().apply(source);
  const steps = solve(initial).history;
  const states = [initial];
  for (const action of steps) states.push(states.at(-1).apply(moveTokens(action)));
  const result = { steps, states };
  if (historyCache.size >= 40) historyCache.delete(historyCache.keys().next().value);
  historyCache.set(key, result);
  return result;
}

const yTurns = ["", "y", "y2", "y'"];

function turnInView(token, grip) {
  const base = token.replace(/['2]$/, "");
  const suffix = token.slice(base.length);
  if (["U","D","Uw","Dw","y"].includes(base)) return token;
  const original = new Cube();
  const face = base === "x" ? "R" : base === "z" ? "F" : base;
  const turned = FACES.find(id => grip.center(id) === original.center(face));
  if (base !== "x" && base !== "z") return turned + suffix;
  const axis = ["L","R"].includes(turned) ? "x" : "z";
  return ["L","B"].includes(turned) ? inverse([axis+suffix])[0] : axis+suffix;
}

function historyPosition(history, colorOffset) {
  const { seed, step, rule, occurrence = 0, count = 1, yOffset = 0, randomColor = false } = history;
  const source = scramble({seed}).moves;
  const { steps, states } = solverHistory(source);
  const matching = steps.flatMap((action, i) => action.step === step && action.rule === rule ? [i] : []);
  const start = matching[occurrence];
  if (start === undefined || start + count > steps.length) throw new Error("解法履歴に該当する局面がありません");
  const actions = steps.slice(start, start + count);
  const setupMoves = [...source, ...steps.slice(0, start).flatMap(moveTokens)];
  const recolor = randomColor ? yTurns[colorOffset % 4] : "";
  if (recolor) setupMoves.unshift(recolor);
  const colorBoard = recolor ? new Cube().apply(setupMoves) : states[start];
  const rotation = yTurns[yOffset];
  if (rotation) setupMoves.push(rotation);
  const cube = rotation ? colorBoard.turn(rotation) : colorBoard;
  const grip = rotation ? new Cube().turn(rotation) : null;
  const throughGrip = moves => grip ? moves.map(token => turnInView(token,grip)) : moves;
  const reserved = actions.find(action => action.rule.startsWith("reserve"));
  const originalWork = reserved?.workSlot ?? actions[0].workSlot;
  const workPosition = originalWork && workSlots(states[start]).find(slot => slot.id === originalWork)?.edge;
  const work = workPosition ? colorBoard.home(workPosition) : originalWork;
  const focus = actions[0].focus.map(({position}) => {
    if (!rotation) return position;
    if (position.length === 1) return FACES.find(face => cube.center(face) === colorBoard.center(position));
    return cube.locate(colorBoard.piece(position));
  });
  const afterPlan = [];
  for (const action of steps.slice(start + count)) {
    if (action.step !== step) break;
    afterPlan.push(...moveTokens(action));
  }
  return {cube, setupMoves, plan:throughGrip(actions.flatMap(moveTokens)), afterPlan:throughGrip(afterPlan), focus, work};
}

export function prepare(quest, colorOffset = 0) {
  const setup = quest.setup.history ? historyPosition(quest.setup.history, colorOffset) : {
    cube: new Cube().apply(inverse(quest.setup.inverseMoves)),
    setupMoves: inverse(quest.setup.inverseMoves), plan: [], afterPlan: [], focus: [], work: null,
  };
  const { cube, plan } = setup;
  const params = quest.goal.params ?? {};
  const target = cube.apply(params.moves ?? plan);
  const work = params.work ?? setup.work;
  const goal = quest.goal.id === "state" ? state => state.key === target.key :
    STEPS.find(step => step.id === quest.goal.id)?.end ?? (() => false);
  const keeps = goalState => goal(goalState, work);
  const protectedPetals = petals(cube).filter(id => petals(target).includes(id));
  const layers = [cube, target].map(board => EDGES.filter(pos => pos.includes(board.center("U") === "W" ? "U" : "D") && board.isSolved(pos))
    .map(pos => board.home(pos)));
  const protectedEdges = layers[0].filter(id => layers[1].includes(id));
  const slots = [cube, target].map(board => workSlots(board).filter(slot => slot.solved && slot.id !== work).map(slot => slot.id));
  const protectedSlots = slots[0].filter(id => slots[1].includes(id));
  function damage(state) {
    if (quest.guard.id === "none") return [];
    if (quest.guard.id === "petals") {
      const remaining = petals(state);
      return protectedPetals.filter(id => !remaining.includes(id)).map(id => state.locate(id));
    }
    const broken = protectedEdges.map(id => state.locate(id)).filter(pos => !state.isSolved(pos));
    if (quest.guard.id === "three-slots") {
      for (const id of protectedSlots) {
        const slot = workSlots(state).find(item => item.id === id);
        if (!slot?.solved) broken.push(...(slot ? [slot.edge, slot.corner] : CORNERS));
      }
    }
    return broken;
  }
  return { ...setup, work, target, keeps, damage, allowed: state => damage(state).length === 0 };
}

function petals(cube) {
  return cube.center("U") === "Y" ? U_EDGES.filter(pos => cube.sticker(pos, "U") === "W").map(pos => cube.piece(pos)) : [];
}

// Each edge in the search graph is one permitted tap. An unlocked macro is
// one edge, with protection evaluated on its settled board.
export function shortest(quest, board = prepare(quest), initial = board.cube, limit = 8) {
  if (board.keeps(initial)) return [];
  const edges = quest.controls.map(token => {
    const moves = expand(token);
    return {token, moves, reverse:inverse(moves)};
  });
  const forward = new Map([[initial.key,[]]]);
  let layer = [initial];
  const exact = quest.goal.id === "state";
  const backward = new Map([[board.target.key,[]]]);
  let backLayer = [board.target];
  for (let depth = 0; depth < limit && layer.length && (!exact || backLayer.length); depth++) {
    const reverse = exact && depth % 2 === 1;
    const inputs = reverse ? backLayer : layer;
    const seen = reverse ? backward : forward;
    const opposite = reverse ? forward : backward;
    const next = [];
    for (const cube of inputs) {
      const path = seen.get(cube.key);
      for (const edge of edges) {
        const state = cube.apply(reverse ? edge.reverse : edge.moves);
        if (seen.has(state.key) || !board.allowed(state)) continue;
        const route = reverse ? [edge.token,...path] : [...path,edge.token];
        if (exact && opposite.has(state.key)) {
          const other = opposite.get(state.key);
          return reverse ? [...other,...route] : [...route,...other];
        }
        if (!exact && board.keeps(state)) return route;
        seen.set(state.key,route);
        next.push(state);
      }
    }
    if (reverse) backLayer = next;
    else layer = next;
  }
  return null;
}

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = value => typeof value === "string" && value.trim().length > 0;
const included = (array, values) => Array.isArray(array) && array.every(item => values.includes(item));
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const sequence = value => included(value, turns) && value.length <= 500;

export function verifyQuest(quest, colorOffset = 0) {
  const require = (condition, message) => { if (!condition) throw new Error(message); };
  require(isObject(quest) && typeof quest.id === "string" && idPattern.test(quest.id) && integer(quest.chapterId, 0, 99) && isText(quest.title), "クエストの基本項目が不正です");
  require(mechanics.includes(quest.mechanic), "メカニクスが不正です");
  require(isObject(quest.setup) && ("inverseMoves" in quest.setup) !== ("history" in quest.setup), "初期盤面は手順か解法履歴のどちらかを指定してください");
  if ("inverseMoves" in quest.setup) require(sequence(quest.setup.inverseMoves), "初期手順が不正です");
  if ("history" in quest.setup) {
    const h = quest.setup.history;
    require(isObject(h) && integer(h.seed, 0, 0xffffffff) && isText(h.step) && isText(h.rule) &&
      integer(h.occurrence ?? 0, 0, 200) && integer(h.count ?? 1, 1, 20) &&
      integer(h.yOffset ?? 0, 0, 3) && typeof (h.randomColor ?? false) === "boolean", "解法履歴の指定が不正です");
  }
  const camera = quest.camera;
  require(isObject(camera) && views.includes(camera.view) && included(camera.peekViews, ["back", "bottom"]) &&
    new Set(camera.peekViews).size === camera.peekViews.length && typeof camera.showWorkSlot === "boolean" &&
    typeof camera.showFocus === "boolean" && ["always", "hint", "never"].includes(camera.destinationCueMode) &&
    (camera.destinationSticker === undefined || stickerIds.includes(camera.destinationSticker)), "カメラ設定が不正です");
  require(included(quest.controls, actions) && quest.controls.length <= 6 &&
    new Set(quest.controls).size === quest.controls.length, "許可ボタンは重複なしで最大6個です");
  require(["locked", "unlocked"].includes(quest.macroMode) &&
    (quest.macroMode === "unlocked" || !quest.controls.some(token => Object.hasOwn(macros, token))), "マクロ設定と許可ボタンが一致しません");
  require(isObject(quest.goal) && goalIds.includes(quest.goal.id) && isObject(quest.goal.params), "ゴール設定が不正です");
  require(isObject(quest.guard) && guardIds.includes(quest.guard.id) && typeof quest.guard.reassuranceGauge === "boolean", "保護条件が不正です");
  require(isObject(quest.copy) && textFields.every(field => isText(quest.copy[field])), "文言の必須項目を入力してください");
  require([...quest.copy.prompt].length <= 60 && !/[\r\n]/.test(quest.copy.prompt), "指示文は改行なしで60文字以内です");
  require(!Object.values(quest.copy).some(value => typeof value === "string" && /手元|手もと|実物|用意したキューブ/.test(value)), "画面のキューブを前提とした文言にしてください");
  const { params } = quest.goal;
  if (params.moves !== undefined) require(sequence(params.moves), "ゴールの手順が不正です");
  if (params.work !== undefined) require(typeof params.work === "string" && /^[BGOR]{2}$/.test(params.work), "作業用スロットの色が不正です");
  const board = prepare(quest, colorOffset);
  if (quest.mechanic === "spot") {
    require(quest.goal.id === "sticker" && included(quest.targetStickers, stickerIds) &&
      quest.targetStickers.length && quest.targetStickers.length < stickerIds.length &&
      new Set(quest.targetStickers).size === quest.targetStickers.length && !quest.controls.length, "ステッカーの正解設定が不正です");
    return { board, path: [quest.targetStickers[0]] };
  }
  if (quest.mechanic === "choice") {
    require(quest.goal.id === "choice" && Array.isArray(quest.choices) && quest.choices.length >= 2 && quest.choices.length <= 6 &&
      quest.choices.every(choice => isObject(choice) && isText(choice.label) && [...choice.label].length <= 12 &&
        typeof choice.correct === "boolean" && sequence(choice.moves) && choice.moves.length >= 1 && choice.moves.length <= 24) &&
      quest.choices.filter(choice => choice.correct).length === 1 && !quest.controls.length, "戦術カードの設定が不正です");
    const answer = quest.choices.findIndex(choice => choice.correct);
    const correct = board.cube.apply(quest.choices[answer].moves);
    require(correct.key !== board.cube.key, "正解カードで盤面を動かしてください");
    require(quest.choices.every(card => card.correct || board.cube.apply(card.moves).key !== correct.key),
      "不正解カードで正解と同じ状態になります");
    return { board, path: [answer] };
  }
  if (quest.mechanic === "combo") {
    require(quest.goal.id === "combo" && Object.hasOwn(macros, params.macro ?? "") &&
      integer(params.repeats, 1, 6) && quest.macroMode === "locked" &&
      macros[params.macro].every(token => quest.controls.includes(token)), "コンボの操作設定が不正です");
    const path = Array.from({length: params.repeats}, () => macros[params.macro]).flat();
    let state = board.cube;
    for (const token of path) {
      state = state.turn(token);
      require(board.allowed(state), "コンボが保護条件を破ります");
    }
    return { board, path };
  }
  require(!["sticker", "choice", "combo"].includes(quest.goal.id) && quest.controls.length, "ミッションのゴール設定が不正です");
  require(board.allowed(board.cube), "開始時に保護条件が破れています");
  require(!board.keeps(board.cube), "初期盤面でクリア条件を満たしています");
  const plan = quest.macroMode === "unlocked" ? compress(params.moves ?? board.plan) : (params.moves ?? board.plan);
  const path = shortest(quest, board, board.cube, plan.length ? Math.min(8, plan.length) : 7);
  require(path, "許可ボタンと保護条件で到達できる手順が見つかりません");
  return { board, path };
}

export function verifyCampaign(campaign) {
  if (!isObject(campaign) || campaign.version !== 1 || !Array.isArray(campaign.chapters) || !campaign.chapters.length) {
    throw new Error("シナリオの形式が不正です");
  }
  const ids = new Set();
  const chapters = new Set();
  const proven = [];
  for (const chapter of campaign.chapters) {
    if (!isObject(chapter) || !integer(chapter.id, 0, 99) || chapters.has(chapter.id) ||
        !isText(chapter.title) || !Array.isArray(chapter.quests) || !chapter.quests.length) {
      throw new Error("チャプターの形式が不正です");
    }
    chapters.add(chapter.id);
    for (const quest of chapter.quests) {
      if (quest?.chapterId !== chapter.id || ids.has(quest.id)) throw new Error("章番号またはクエストIDが重複・不一致です");
      ids.add(quest.id);
      try {
        const result = verifyQuest(quest);
        if (quest.setup.history?.randomColor) for (let offset = 1; offset < 4; offset++) verifyQuest(quest, offset);
        proven.push({ quest, ...result });
      } catch (error) {
        throw new Error(`${quest.id}: ${error.message}`, { cause: error });
      }
    }
  }
  return proven;
}
