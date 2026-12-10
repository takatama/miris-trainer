import { Cube, CORNERS, EDGES, FACES, IS, MIRIS, inverse, pieceKey, stickerGeometry } from "../engine/cube.js";
import { STEPS, U_EDGES, workSlots } from "../engine/conditions.js";
import { solve } from "../engine/solver.js";
import { scramble } from "../engine/scramble.js";

export const mechanics = ["spot", "choice", "combo", "mission"];
export const views = ["front", "left", "back", "backRight", "bottom", "bottomLeft", "bottomBack", "bottomRight", "top", "FR", "FL", "BL", "BR"];
export const faces = [...FACES, "Dw", "Uw", "x", "y", "z"];
export const turns = faces.flatMap(face => [face, face + "'", face + "2"]);
export const macros = { IS, MIRIS };
export const actions = [...turns, ...Object.keys(macros)];
export const goalIds = ["sticker", "choice", "combo", "state", "pieces", "front-center", ...STEPS.map(step => step.id)];
export const guardIds = ["none", "petals", "white-cross", "three-slots"];
export function expand(token, quest, cube, setup) {
  if (!Object.hasOwn(macros,token)) return [token];
  if (token !== "MIRIS" || quest?.macroGrip !== "y'") return macros[token];
  const face = setup && cube ? faceAt(setup,cube,"F") : "F";
  return macros[token].map(move => move.replace(/^L/,face));
}
export function expandPath(path, quest, setup) {
  let cube = setup;
  return path.flatMap(token => {
    const moves = expand(token,quest,cube,setup);
    if (cube && quest.macroGrip) cube = cube.apply(moves);
    return moves;
  });
}
export const moveTokens = action => action.operations.map(move => move.token);
export const regrips = ["y'", "y"];
export const facePairs = FACES.flatMap(face => [face, face + "'"]);
export const faceOf = token => token.replace(/['2]$/, "");
export const stickerIds = stickerGeometry.map(({position, face}) => `${position}:${face}`);
export const lessonSteps = ["A", "B", "C", "D"];
export const goalPositions = [...FACES, ...EDGES, ...CORNERS];
const positionByKey = new Map(goalPositions.map(pos => [pieceKey(pos),pos]));
export const promptLimit = 125;
const notationInPrompt = /(?<![A-Za-z0-9])(?:[URFDLB]w?|[xyz])(?:2|['’′])?(?![A-Za-z0-9])|[URFDLB](?:w|2|['’′])|(?<![A-Za-z])(?:IS|MirIS)(?![A-Za-z])/u;
const actionInPrompt = /ボタン.{0,12}(押|タップ|選)|(?:タップ|クリック)(?:して|で|しよう)|(?:回|まわ)(?:して|そう|します|すと|すだけ|す順|せば)|(?:右|左)の[4４四]手|(?:半回転|時計回り|反時計回り)|[0-9０-９]+\s*度|(?:持ち替|ひっくり返)(?:え|す|して)|逆回転|(?:上段|中段|下段|面|全体)(?:だけ)?を.{0,10}(?:動か|ひね|スライド)/u;
export function promptIssue(text, mechanic) {
  if ([...text].length > promptLimit) return `ゴールの説明は${promptLimit}文字以内です`;
  if (mechanic !== "combo" && (notationInPrompt.test(text) || actionInPrompt.test(text))) {
    return "説明には目指す盤面を書き、回転記号や操作手順はコツへ移してください";
  }
  return "";
}

export const hasIntroduction = quest => quest.stage === "A" || Boolean(quest.demo || quest.guide || quest.intro);

export function playableControls(quest) {
  return [...new Set([...quest.controls, ...regrips, ...(quest.mechanic === "mission" ? facePairs : [])])];
}

export const textFields = ["prompt", "tip", "success", "guardTriggered"];
const historyCache = new Map();

export function compress(moves, quest) {
  const taps = [];
  for (let i = 0; i < moves.length;) {
    const macro = Object.keys(macros).find(id => expand(id,quest).every((token, offset) => moves[i + offset] === token));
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

// Translate lesson coordinates by the colors of their centers when the
// learner picks up the cube. Face turns still use the live spatial axes.
export function faceAt(from, to, face) {
  return FACES.find(side => to.center(side) === from.center(face));
}

export function positionAt(from, to, position) {
  const key = pieceKey([...position].map(face => faceAt(from,to,face)).join(""));
  return positionByKey.get(key);
}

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
  const { seed, step, rule, occurrence = 0, count = 1, skipTaps = 0, takeTaps, yOffset = 0, randomColor = false } = history;
  const source = scramble({seed}).moves;
  const { steps, states } = solverHistory(source);
  const matching = steps.flatMap((action, i) => action.step === step && action.rule === rule ? [i] : []);
  const start = matching[occurrence];
  if (start === undefined || start + count > steps.length) throw new Error("解法履歴に該当する局面がありません");
  const actions = steps.slice(start, start + count);
  const taps = compress(actions.flatMap(moveTokens));
  const end = takeTaps === undefined ? taps.length : skipTaps + takeTaps;
  if (skipTaps > taps.length || end > taps.length) throw new Error("解法履歴のタップ範囲が不正です");
  const prefix = taps.slice(0,skipTaps).flatMap(expand);
  const setupMoves = [...source, ...steps.slice(0, start).flatMap(moveTokens)];
  const recolor = randomColor ? yTurns[colorOffset % 4] : "";
  if (recolor) setupMoves.unshift(recolor);
  const extraction = recolor ? new Cube().apply(setupMoves) : states[start];
  setupMoves.push(...prefix);
  const colorBoard = extraction.apply(prefix);
  const rotation = yTurns[yOffset];
  if (rotation) setupMoves.push(rotation);
  const cube = rotation ? colorBoard.turn(rotation) : colorBoard;
  const grip = rotation ? new Cube().turn(rotation) : null;
  const throughGrip = moves => grip ? moves.map(token => turnInView(token,grip)) : moves;
  const reserved = actions.find(action => action.rule.startsWith("reserve"));
  const originalWork = reserved?.workSlot ?? actions[0].workSlot;
  const workPosition = originalWork && workSlots(states[start]).find(slot => slot.id === originalWork)?.edge;
  const work = workPosition ? extraction.home(workPosition) : originalWork;
  const focus = actions[0].focus.map(({position}) => {
    if (!rotation && !prefix.length) return position;
    if (position.length === 1) return FACES.find(face => cube.center(face) === extraction.center(position));
    return cube.locate(extraction.piece(position));
  });
  const afterPlan = taps.slice(end).flatMap(expand);
  for (const action of steps.slice(start + count)) {
    if (action.step !== step) break;
    afterPlan.push(...moveTokens(action));
  }
  return {cube, setupMoves, plan:throughGrip(taps.slice(skipTaps,end).flatMap(expand)), afterPlan:throughGrip(afterPlan), focus, work};
}

export function prepare(quest, colorOffset = 0) {
  const setup = quest.setup.history ? historyPosition(quest.setup.history, colorOffset) : {
    cube: new Cube().apply(inverse(quest.setup.inverseMoves)),
    setupMoves: inverse(quest.setup.inverseMoves), plan: [], afterPlan: [], focus: [], work: null,
  };
  const { cube, plan } = setup;
  const params = quest.goal.params ?? {};
  const demo = quest.demo && new Cube().apply(inverse(quest.demo.inverseMoves));
  const target = demo ? demo.apply(quest.demo.moves) : quest.mechanic === "choice" ?
    cube.apply(quest.choices?.find(card => card.correct)?.moves ?? []) : cube.apply(params.moves ?? plan);
  const targetPositions = params.positions ?? [];
  const targetFrames = new Map();
  const matches = (state, position) => {
    const centers = state.key.slice(0,6);
    if (!targetFrames.has(centers)) {
      targetFrames.set(centers,new Map(targetPositions.map(pos => {
        const current = positionAt(target,state,pos);
        return [pos,[current,[...pos].map(face => [faceAt(target,state,face),target.sticker(pos,face)])]];
      })));
    }
    const [current, stickers] = targetFrames.get(centers).get(position);
    return stickers.every(([face,color]) => state.sticker(current,face) === color);
  };
  const targetGrips = quest.goal.id === "state" ? yTurns.map(turn => turn ? target.turn(turn) : target) : [];
  const work = params.work ?? setup.work;
  const goal = quest.goal.id === "state" ? state => targetGrips.some(grip => grip.key === state.key) :
    quest.goal.id === "front-center" ? state => state.center("F") === target.center("F") :
    quest.goal.id === "pieces" ? state => targetPositions.every(position => matches(state, position)) :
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
  const white = FACES.find(face => target.center(face) === "W");
  const yellow = FACES.find(face => target.center(face) === "Y");
  const whiteEdges = EDGES.filter(pos => pos.includes(white));
  const yellowEdges = EDGES.filter(pos => pos.includes(yellow));
  const targetSlots = workSlots(target).filter(slot => slot.id !== work);
  const orderedCorners = [...CORNERS].sort((a,b) => Number(target.isSolved(b)) - Number(target.isSolved(a)));
  const progressByGoal = {
    "front-center": [["F"], state => state.center("F") === target.center("F")],
    daisy: [yellowEdges, (state,pos) => state.sticker(pos, yellow) === "W" && state.center(yellow) === "Y", yellow],
    "white-cross": [whiteEdges, (state,pos) => state.isSolved(pos) && state.center(white) === "W", white],
    "three-slots": [targetSlots.map(slot => slot.edge), (state,pos) => {
      const id = target.home(pos);
      return workSlots(state).some(slot => slot.id === id && slot.solved);
    }],
    "yellow-cross": [yellowEdges, (state,pos) => state.sticker(pos, yellow) === "Y" && state.center(yellow) === "Y", yellow],
    "yellow-alignment": [yellowEdges, (state,pos) => state.isSolved(positionAt(target,state,pos))],
    "three-more-corners": [orderedCorners.slice(0,6), (state,pos) => state.isSolved(pos)],
    "final-corners": [CORNERS, (state,pos) => state.isSolved(pos)],
  };
  const [positions, check, face] = progressByGoal[quest.goal.id] ?? [targetPositions, matches];
  const shownPositions = quest.goal.id === "three-slots" ? targetSlots.flatMap(slot => [slot.edge,slot.corner]) : positions;
  const previewStickers = quest.goalPreview?.stickers ?? (quest.mechanic === "spot" ? quest.targetStickers :
    face && ["daisy","yellow-cross"].includes(quest.goal.id) ? [face + ":" + face,...positions.map(pos => pos + ":" + face)] :
    (shownPositions.length ? shownPositions : FACES).flatMap(pos => [...pos].map(side => pos + ":" + side)));
  function progress(state) {
    const missing = positions.filter(pos => !check(state,pos));
    const total = positions.length;
    const value = quest.goal.id === "three-more-corners" ?
      Math.min(total,CORNERS.filter(pos => state.isSolved(pos)).length) : total-missing.length;
    return {value,total,missing};
  }
  return { ...setup, work, target, targetGrips, keeps, damage, progress, previewStickers, demo, allowed: state => damage(state).length === 0 };
}

function petals(cube) {
  return cube.center("U") === "Y" ? U_EDGES.filter(pos => cube.sticker(pos, "U") === "W").map(pos => cube.piece(pos)) : [];
}

// Each edge in the search graph is one permitted tap. An unlocked macro is
// one edge, with protection evaluated on its settled board.
export function shortest(quest, board = prepare(quest), initial = board.cube, limit = 8, controls = quest.controls, maxStates = Infinity) {
  if (board.keeps(initial)) return [];
  const edges = controls.map(token => {
    if (token === "MIRIS" && quest.macroGrip) {
      return {token, resolve: (cube,reverse) => {
        const moves = expand(token,quest,cube,board.cube);
        return reverse ? inverse(moves) : moves;
      }};
    }
    const moves = expand(token,quest);
    const undo = inverse(moves);
    return {token, resolve: (_cube,reverse) => reverse ? undo : moves};
  });
  const forward = new Map([[initial.key,[]]]);
  let layer = [initial];
  const exact = quest.goal.id === "state";
  let backLayer = board.targetGrips;
  const backward = new Map(backLayer.map(grip => [grip.key,[]]));
  for (let depth = 0; depth < limit && layer.length && (!exact || backLayer.length); depth++) {
    const reverse = exact && depth % 2 === 1;
    const inputs = reverse ? backLayer : layer;
    const seen = reverse ? backward : forward;
    const opposite = reverse ? forward : backward;
    const next = [];
    for (const cube of inputs) {
      const path = seen.get(cube.key);
      for (const edge of edges) {
        const state = cube.apply(edge.resolve(cube,reverse));
        if (seen.has(state.key) || !board.allowed(state)) continue;
        const route = reverse ? [edge.token,...path] : [...path,edge.token];
        if (exact && opposite.has(state.key)) {
          const other = opposite.get(state.key);
          return reverse ? [...other,...route] : [...route,...other];
        }
        if (!exact && board.keeps(state)) return route;
        if (forward.size + backward.size >= maxStates) return null;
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
      integer(h.skipTaps ?? 0, 0, 100) && (h.takeTaps === undefined || integer(h.takeTaps, 1, 100)) &&
      integer(h.yOffset ?? 0, 0, 3) && typeof (h.randomColor ?? false) === "boolean", "解法履歴の指定が不正です");
  }
  const camera = quest.camera;
  require(isObject(camera) && views.includes(camera.view) && included(camera.peekViews, ["back", "bottom"]) &&
    new Set(camera.peekViews).size === camera.peekViews.length && typeof camera.showWorkSlot === "boolean" &&
    typeof camera.showFocus === "boolean" && ["always", "hint", "never"].includes(camera.destinationCueMode) &&
    (camera.destinationSticker === undefined || stickerIds.includes(camera.destinationSticker)) &&
    (camera.sourceSticker === undefined || stickerIds.includes(camera.sourceSticker)), "カメラ設定が不正です");
  require(included(quest.controls, actions) && quest.controls.length <= 6 &&
    new Set(quest.controls).size === quest.controls.length, "許可ボタンは重複なしで最大6個です");
  require(["locked", "unlocked"].includes(quest.macroMode) &&
    (quest.macroMode === "unlocked" || !quest.controls.some(token => Object.hasOwn(macros, token))), "マクロ設定と許可ボタンが一致しません");
  require(quest.macroGrip === undefined || quest.macroGrip === "y'" &&
    (quest.goal?.params?.macro === "MIRIS" || quest.controls.includes("MIRIS")), "左の4手の持ち替え設定が不正です");
  require(isObject(quest.goal) && goalIds.includes(quest.goal.id) && isObject(quest.goal.params), "ゴール設定が不正です");
  require(isObject(quest.guard) && guardIds.includes(quest.guard.id) && typeof quest.guard.reassuranceGauge === "boolean", "保護条件が不正です");
  require(isObject(quest.copy) && textFields.every(field => isText(quest.copy[field])), "文言の必須項目を入力してください");
  const issue = promptIssue(quest.copy.prompt, quest.mechanic);
  require(!issue, issue);
  require(!Object.values(quest.copy).some(value => typeof value === "string" && /手元|手もと|実物|用意したキューブ/.test(value)), "画面のキューブを前提とした文言にしてください");
  const { params } = quest.goal;
  if (params.moves !== undefined) require(sequence(params.moves), "ゴールの手順が不正です");
  if (params.positions !== undefined) require(included(params.positions, goalPositions) &&
    new Set(params.positions).size === params.positions.length, "対象ピースの指定が不正です");
  if (quest.goal.id === "pieces") require(params.positions?.length, "ゴールにするピースを指定してください");
  require(quest.stage === undefined || lessonSteps.includes(quest.stage) && quest.mechanic === "mission", "段階指定が不正です");
  require(quest.intro === undefined || quest.mechanic === "spot" && isText(quest.intro), "観察ガイドの設定が不正です");
  const preview = quest.goalPreview;
  require(isObject(preview) && views.includes(preview.view) && isText(preview.label) &&
    (preview.stickers === undefined || included(preview.stickers, stickerIds) && preview.stickers.length &&
     new Set(preview.stickers).size === preview.stickers.length), "完成見本の設定が不正です");
  if (quest.demo !== undefined || quest.mechanic === "combo") require(isObject(quest.demo) &&
    sequence(quest.demo.inverseMoves) && sequence(quest.demo.moves) && quest.demo.moves.length > 0 &&
    quest.demo.moves.length <= 8 && isText(quest.demo.text), "コンボのお手本を指定してください");
  if (quest.guide !== undefined) {
    const guide = quest.guide;
    require(["mission","combo"].includes(quest.mechanic) && isObject(guide) && isText(guide.text) && included(guide.slots,["DFR","DLF"]) &&
      new Set(guide.slots).size === guide.slots.length &&
      (guide.underside === undefined || typeof guide.underside === "boolean") &&
      (guide.pair === undefined || typeof guide.pair === "boolean") &&
      (guide.quiz === undefined || guide.underside && Array.isArray(guide.quiz) && guide.quiz.length === 2 &&
        guide.quiz.every(item => isObject(item) && isText(item.prompt) && isText(item.tip) &&
          Array.isArray(item.options) && item.options.length === 2 && item.options.every(isText) &&
          integer(item.answer,0,1))) &&
      (guide.taps === undefined || integer(guide.taps,1,5)), "やってみようガイドの設定が不正です");
  }
  if (params.work !== undefined) require(typeof params.work === "string" && /^[BGOR]{2}$/.test(params.work), "作業用スロットの色が不正です");
  const board = prepare(quest, colorOffset);
  if (camera.sourceSticker) {
    const [position,face] = camera.sourceSticker.split(":");
    require(position.length === 2 && board.cube.sticker(position,face) === "W", "持ち上げる白い辺を指定してください");
  }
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
    require(board.previewStickers.some(id => {
      const position = id.split(":")[0];
      return position.length === 3 && !board.demo.isSolved(position) && board.target.isSolved(position);
    }), "お手本では見本に含まれる角を実際にそろえてください");
    require(quest.goal.id === "combo" && Object.hasOwn(macros, params.macro ?? "") &&
      integer(params.repeats, 1, 6) && quest.macroMode === "locked" &&
      expand(params.macro,quest).every(token => quest.controls.includes(token)), "コンボの操作設定が不正です");
    const path = Array.from({length: params.repeats}, () => expand(params.macro,quest)).flat();
    let state = board.cube;
    for (const token of path) {
      state = state.turn(token);
      require(board.allowed(state), "コンボが保護条件を破ります");
    }
    return { board, path };
  }
  const firstMacro = Boolean(quest.guide && quest.controls.length === 1 && Object.hasOwn(macros,quest.controls[0]));
  require(!["sticker", "choice", "combo"].includes(quest.goal.id) && (quest.controls.length >= 4 || firstMacro),
    "ミッションには4〜6個の操作を用意してください");
  require(firstMacro || quest.controls.some(token => !token.endsWith("2") && quest.controls.includes(inverse(expand(token,quest)).join(" "))) ||
    quest.controls.includes("IS") && quest.controls.includes("MIRIS"), "逆向きの操作か、左右のコンボを用意してください");
  require(board.allowed(board.cube), "開始時に保護条件が破れています");
  require(!board.keeps(board.cube), "初期盤面でクリア条件を満たしています");
  if (quest.goal.id === "front-center") require(quest.goal.params.moves?.every(token => regrips.includes(token)), "正面のセンターを持ち替えで指定してください");
  const plan = quest.macroMode === "unlocked" ? compress(params.moves ?? board.plan,quest) : (params.moves ?? board.plan);
  const path = shortest(quest, board, board.cube, plan.length ? Math.min(8, plan.length) : 8);
  require(path, "許可ボタンと保護条件で到達できる手順が見つかりません");
  return { board, path };
}

export function verifyLesson(chapter, results = chapter.quests.map(quest => ({quest,...verifyQuest(quest)}))) {
  const steps = results.filter(({quest}) => quest.stage);
  if (!isText(chapter.intro)) throw new Error("章のゴール紹介を用意してください");
  if (chapter.id <= 2 && results.some(({quest}) => quest.mechanic === "combo" || quest.macroMode !== "locked" ||
    quest.controls.some(token => Object.hasOwn(macros,token)) ||
    quest.choices?.some(card => compress(card.moves).some(token => Object.hasOwn(macros,token))))) {
    throw new Error("左右の4手は白十字の後、3章から導入してください");
  }
  if (chapter.id === 0) {
    const [center,edge,corner,turn,grip] = results;
    const types = [center,edge,corner].every((result,index) => result?.quest.mechanic === "spot" &&
      result.quest.targetStickers.length === index+1 &&
      result.quest.targetStickers.every(id => id.split(":")[0] === result.quest.targetStickers[0].split(":")[0] &&
        id.split(":")[0].length === index+1));
    if (!types || !center.quest.intro || turn?.path.length !== 1 || !facePairs.includes(turn.path[0]) ||
        grip?.quest.goal.id !== "front-center" || !regrips.includes(grip.path[0])) {
      throw new Error("0章はセンター・辺・角、1面の回転、持ち替えの順にしてください");
    }
    return [turn.path.length,grip.path.length];
  }
  if (steps.map(({quest}) => quest.stage).join("") !== "ABCD") {
    throw new Error("ゴール紹介と、ミッション A → B → C → D を用意してください");
  }
  if (chapter.id === 3) {
    const [right,left,insert,pairRight,pairLeft,finish] = results;
    const practice = [right,left].every((result,index) => result?.quest.mechanic === "combo" &&
      result.quest.goal.params.macro === ["IS","MIRIS"][index] && result.path.length === 4 &&
      result.board.cube.key === result.board.demo.key &&
      result.board.cube.apply(result.path).key === result.board.target.key);
    const guided = [right,left,insert,pairRight,pairLeft,finish].every(result => result?.quest.guide &&
      result.board.cube.center(result.quest.macroGrip ? "R" : "F") === "B" &&
      result.board.cube.apply(expandPath(result.path,result.quest)).center(result.quest.macroGrip ? "R" : "F") === "B" &&
      (!result.quest.guide.taps || result.path.length >= result.quest.guide.taps));
    if (!practice || !guided) throw new Error("3章は左右の4手を練習し、正面のセンターと作業場所を示して始めてください");
    for (const [result,hand,shelf,side] of [[pairRight,"IS","UF","F"],[pairLeft,"MIRIS","UR","R"]]) {
      const {quest,board,path} = result;
      const slot = "DFR";
      const edge = board.target.piece(shelf);
      const start = board.cube.locate(edge);
      const aligned = board.cube.apply(expand(path[0]));
      const corner = board.cube.piece(slot);
      if (!quest.guide.underside || !quest.guide.quiz || quest.guide.slots[0] !== slot || path.length !== 2 ||
        path[1] !== hand || !start?.includes("U") || corner.replace("W","") !== edge ||
        board.cube.sticker(slot,"D") !== "W" || aligned.locate(edge) !== shelf ||
        aligned.sticker(shelf,side) !== aligned.center(side)) {
        throw new Error("3章のペア作りは、下向きの白い角と横2色が同じ辺を正面で合わせる例にしてください");
      }
    }
  }
  const [a,b,c,d] = steps.map(({path}) => path.length);
  if (a < 1 || a > 2 || b < 2 || b > 3 || c < b || c > 5 || a >= b || d <= c) {
    throw new Error(`最短タップ数は A 1〜2、B 2〜3、C 2〜5、D は C より多くします（現在 ${a} → ${b} → ${c} → ${d}）`);
  }
  if (steps[0].board.progress(steps[0].board.cube).missing.length !== 1) {
    throw new Error("段階Aでは見本まで残り1ピースにしてください");
  }
  const {quest,board,path} = steps[3];
  const start = board.progress(board.cube);
  const end = board.progress(board.cube.apply(path.flatMap(expand)));
  const expectedGoal = STEPS[chapter.id - 1]?.id ?? quest.goal.id;
  if (quest.goal.id !== expectedGoal || end.value - start.value < 2 ||
      quest.camera.destinationCueMode !== "hint" || !quest.camera.destinationSticker || quest.camera.showFocus) {
    throw new Error("段階Dでは章のゴールまで複数のピースをそろえ、行き先はヒント時だけ表示してください");
  }
  return [a,b,c,d];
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
    const first = proven.length;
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
    try { verifyLesson(chapter,proven.slice(first)); }
    catch (error) { throw new Error(`チャプター ${chapter.id}: ${error.message}`,{cause:error}); }
  }
  return proven;
}
