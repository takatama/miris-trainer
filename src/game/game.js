import "./game.css";
import campaign from "../scenarios/campaign.json";
import { Cube, CORNERS, EDGES, inverse, pieceKey } from "../engine/cube.js";
import { finalCornersDone, slotAt } from "../engine/conditions.js";
import { scramble } from "../engine/scramble.js";
import { solve } from "../engine/solver.js";
import { cubeSvg, dragView, mirisView, orbitView, transitionView } from "../trainer/diagram.js";
import { ruby } from "../trainer/reading.js";
import { compress, expand, expandPath, faceAt, faceOf, facePairs, faces, hasIntroduction, macros, moveTokens, playableControls, positionAt, prepare, regrips, shortest } from "../scenarios/model.js";

const campaignKey = "miris-game-v1";
const courseRevision = 3;
const changedSetups = ["lesson-1-b","lesson-1-d","lesson-2-b","cross-choice","combo-left","slot-first","slot-pair-left"];
const allQuests = campaign.chapters.flatMap(chapter => chapter.quests);
const defaultView = "front";
const slotNames = {DFR:"右手前下",DLF:"左手前下"};
const slotPieces = slot => [slot,slot.slice(1)];
const stageNames = {A:"あと1手",B:"ひと工夫",C:"ケース判断",D:"仕上げチャレンジ"};
const previewOptions = (quest, board) => ({
  view:quest.goalPreview.view, compact:true, tight:true, shadow:false, dim:true,
  focusStickers:board.previewStickers.map(asSticker), label:quest.goalPreview.label + "の完成見本",
});
const labels = {U:"上段",R:"右面",F:"正面",D:"下段",L:"左面",B:"背面",Dw:"下2段",Uw:"上2段",x:"縦に持ち替え",y:"横に持ち替え",z:"正面軸で持つ"};
const colors = {W:"白",Y:"黄色",R:"赤",G:"緑",O:"オレンジ",B:"青"};
const viewNames = { U:"上面",D:"下面",F:"正面",B:"背面",R:"右面",L:"左面" };
const asSticker = id => id.split(":");
const baseView = quest => quest.camera.view;
const safe = text => String(text).replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const control = (attribute, value, label, addition = "") =>
  `<button type="button" data-${attribute}="${safe(value)}"${addition}>${label}</button>`;

function moveLabel(token) {
  if (token === "IS") return "右の4手";
  if (token === "MIRIS") return "左の4手";
  return labels[faceOf(token)];
}

function moveButton(token, compact = false) {
  const label = moveLabel(token);
  const symbol = token === "MIRIS" ? "MirIS" : token;
  const back = faceOf(token) === "B";
  const caption = token.endsWith("2") ? "180°" : label;
  return control("move",token,
    `<span class="mg-move-preview" data-move-preview aria-hidden="true"></span><span class="mg-key-copy"><b>${symbol}</b>${!compact || back || token.endsWith("2") || Object.hasOwn(macros,token) ? `<span>${caption}</span>` : ""}</span>`,
    ` aria-label="${safe(label + " " + symbol + (token.endsWith("2") ? " 半回転" : ""))}"${back ? ' title="いま見えているキューブの奥の層が回ります。"' : ""}`);
}

function gripButton(token) {
  const left = token.endsWith("'");
  const arrow = `<svg viewBox="0 0 38 26" aria-hidden="true" ${left ? 'style="transform:scaleX(-1)"' : ""}>
    <path d="M5 19C8 7 22 5 30 11l3 2m-9 2 9-2-4-8" fill="none" stroke="#adc8b8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 2)"/>
    <path d="M5 19C8 7 22 5 30 11l3 2m-9 2 9-2-4-8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
  return control("move",token,`${arrow}<span>持ち替え</span>`,
    ` class="mg-grip mg-grip-${left ? "left" : "right"}" aria-label="${left ? "左" : "右"}へキューブ全体を持ち替える ${left ? "y′" : "y"}" data-grip`);
}

function explainMove(quest, board) {
  const taps = quest.demo ? [] : shortest(quest,board,board.cube,quest.guide ? 8 : 2) ?? [];
  const moves = quest.demo?.moves ?? expandPath(taps.slice(0,quest.guide?.taps),quest,board.cube);
  const before = board.demo ?? board.cube;
  const after = before.apply(moves);
  const destinations = [...new Set([
    ...(quest.goal.params.positions ?? []), ...board.progress(before).missing,
    ...board.previewStickers.map(id => asSticker(id)[0]),
  ])];
  const changed = destinations.filter(pos => pos.length > 1 &&
    [...pos].some(face => before.sticker(pos,face) !== after.sticker(pos,face)));
  const pairs = changed.map(destination => {
    const piece = after.piece(destination);
    return {piece,destination,source:before.locate(piece)};
  }).filter(item => item.source);
  const focus = new Set(board.focus.map(pieceKey));
  const primary = pairs.find(item => focus.has(pieceKey(item.source)) && item.source !== item.destination) ??
    pairs.find(item => item.source !== item.destination) ?? pairs[0];
  const tracked = quest.guide?.pair ? pairs.filter(item => focus.has(pieceKey(item.source))) :
    quest.guide?.underside ? pairs : primary ? [primary] : [];
  return {moves,before,tracked};
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(campaignKey)) ?? {};
    if (saved.courseRevision === courseRevision) return saved;
    if (changedSetups.includes(saved.session?.id)) delete saved.session;
    if (saved.courseRevision === 2) return saved;
    const changed = id => /^(?:spot-edge|lesson-0-|combo-(?:left|right))/.test(id ?? "");
    if (Array.isArray(saved.completed)) saved.completed = saved.completed.filter(id => !changed(id));
    if (Array.isArray(saved.introductions)) saved.introductions = saved.introductions.filter(id => !changed(id));
    if (changed(saved.current)) delete saved.current;
    if (changed(saved.session?.id)) delete saved.session;
    return saved;
  } catch { return {}; }
}

export function mountGame(root, { preview = false, free = false } = {}) {
  const loaded = preview ? {} : loadProgress();
  const progress = {
    current: typeof loaded.current === "string" ? loaded.current : allQuests[0].id,
    completed: Array.isArray(loaded.completed) ? loaded.completed.filter(id => allQuests.some(item => item.id === id)) : [],
    introductions: Array.isArray(loaded.introductions) ? loaded.introductions : [],
    colorOffset: Number.isInteger(loaded.colorOffset) ? loaded.colorOffset : preview ? 0 : Math.floor(Math.random()*4),
    session: loaded.session,
    courseRevision,
  };
  let quest, board, cube, view, group, seed;
  let playing, frame, aborted = false;
  let status, message, combo, history, tokens, hint, showGuide, broken, clockStart, clockStop, draftMode;
  let menuChapter, heatmap, gaugeRoute, introActive, feedbackFocus, walkthrough;
  let drag, ignoreDiagramClick, touchTap, tapAfterDrag;
  let lookFrame, keyboardReturn, extraFaces;
  let goalPreview, goalBadge, reference, movePreviewStamp;
  let strip, prompt, chapterLabel, track, diagram, dock, auxiliary, toolbar, panel, statusLine, gauge, freePicker, undo, next;

  const writeProgress = () => {
    if (preview || free || draftMode) return;
    progress.session = {id:quest.id, taps:history.map(item => item.tap), status, extraFaces};
    try { localStorage.setItem(campaignKey, JSON.stringify(progress)); } catch { /* Progress remains available in memory. */ }
  };

  function shell() {
    root.innerHTML = `<main class="mg" data-game>
      <header class="mg-header" data-game-header>
        <div class="mg-top">
          <div class="mg-identity"><span class="mg-brand">Mir<span>IS</span></span><span class="mg-chapter" data-chapter></span></div>
          ${control("menu","","☰ <span>メニュー</span>",' class="mg-menu" aria-haspopup="dialog"')}
        </div>
        <div class="mg-track" data-track role="progressbar" aria-label="キャンペーン進行" aria-valuemin="0" aria-valuemax="${allQuests.length}"></div>
        <div class="mg-goal-header">
          <div class="mg-goal-copy"><h1 class="mg-title" data-title></h1><p class="mg-prompt" data-prompt></p></div>
          <figure class="mg-goal-preview" data-goal-preview>
            <figcaption>完成見本</figcaption><div data-goal-art></div><span data-subgoal-progress></span>
          </figure>
        </div>
        <div class="mg-help">
          ${control("tip","","💡 コツ", ' aria-haspopup="dialog"')}
          ${control("hint","","💡 次の一手ヒント")}
        </div>
      </header>
      <section class="mg-stage" aria-label="キューブ">
        <div class="mg-cube" data-cube tabindex="0" aria-label="キューブの見回し。ドラッグまたは矢印キーでのぞき見できます"></div>
        <span class="mg-orbit-label" aria-hidden="true">ドラッグでのぞく</span>
        <span class="mg-reference" data-reference hidden></span>
        ${regrips.map(gripButton).join("")}
        <div class="mg-view">
          ${control("free-picker","","", ' hidden aria-haspopup="dialog"')}
        </div>
      </section>
      <section class="mg-dock" data-dock aria-label="操作">
        <div class="mg-status"><div class="mg-message" role="status" data-message></div><div class="mg-gauge" data-gauge hidden></div></div>
        <div class="mg-keys" data-keys></div>
        <div class="mg-keys mg-special" data-auxiliary></div>
        <div class="mg-keys mg-toolbar" data-toolbar></div>
        <div class="mg-dock-footer">
          ${control("undo","","↩ 1手戻す")}
          ${control("next","","次へ →")}
        </div>
      </section>
      <div class="mg-panel" data-panel hidden></div>
    </main>`;
    const get = name => root.querySelector(`[data-${name}]`);
    strip = get("game"); chapterLabel = get("chapter"); track = get("track"); prompt = get("prompt");
    goalPreview = get("goal-art"); goalBadge = get("subgoal-progress");
    diagram = get("cube"); reference = get("reference"); dock = get("keys"); panel = get("panel"); statusLine = get("message"); gauge = get("gauge");
    auxiliary = get("auxiliary"); toolbar = get("toolbar");
    freePicker = get("free-picker"); undo = get("undo"); next = get("next");
  }

  function setQuest(selected, restore = false, sandbox = false) {
    cancelAnimationFrame(frame);
    stopLooking();
    delete diagram.dataset.orbiting;
    delete diagram.dataset.mirisRegrip;
    quest = selected;
    introActive = false;
    drag = null;
    touchTap = null;
    tapAfterDrag = false;
    ignoreDiagramClick = false;
    diagram.classList.remove("is-dragging");
    feedbackFocus = [];
    draftMode = sandbox;
    board = prepare(quest, progress.colorOffset);
    cube = board.cube;
    if (free) {
      const source = scramble({seed, length:12});
      cube = new Cube().apply(source.moves);
      const pieces = [...EDGES,...CORNERS];
      board = {...board,cube,setupMoves:source.moves,keeps:finalCornersDone,
        previewStickers:pieces.flatMap(pos => [...pos].map(face => pos + ":" + face)),
        progress:state => ({value:pieces.filter(pos => state.isSolved(pos)).length,total:pieces.length}),
      };
    }
    if (draftMode) board = {...board, keeps:() => false, damage:() => [], allowed:() => true};
    walkthrough = !free && !draftMode && hasIntroduction(quest) ? explainMove(quest,board) : null;
    history = [];
    tokens = [];
    combo = 0;
    view = baseView(quest);
    extraFaces = restore && loaded.session?.id === quest.id && typeof loaded.session.extraFaces === "boolean" ?
      loaded.session.extraFaces : quest.stage === "D";
    group = "U";
    hint = null;
    showGuide = false;
    broken = [];
    gaugeRoute = null;
    playing = false;
    status = "ready";
    message = "";
    clockStart = null;
    clockStop = null;
    if (restore && loaded.session?.id === quest.id && Array.isArray(loaded.session.taps)) {
      for (const tap of loaded.session.taps) {
        if (!playableControls(quest).includes(tap)) break;
        if (quest.mechanic === "combo" && !regrips.includes(tap) && tap !== comboMove()) break;
        recordTap(tap);
        if (quest.mechanic === "combo" && !regrips.includes(tap)) combo++;
        if (board.damage(cube).length) break;
      }
      broken = board.damage(cube);
      if (broken.length) setStatus("guard", quest.copy.guardTriggered);
      if (loaded.session.status === "complete" && progress.completed.includes(quest.id)) setStatus("complete", quest.copy.success);
    }
    progress.current = quest.id;
    closePanel();
    chapterLabel.textContent = free ? "フリー挑戦" : draftMode ? "盤面を作る" :
      `章 ${quest.chapterId}${quest.stage ? " · " + stageNames[quest.stage] : ""}`;
    root.querySelector("[data-title]").textContent = quest.title;
    prompt.textContent = quest.copy.prompt;
    goalPreview.innerHTML = cubeSvg(board.target,previewOptions(quest,board));
    freePicker.hidden = !(free || draftMode);
    freePicker.textContent = `面を選ぶ · ${labels[group]}`;
    updateControls();
    draw();
    refresh();
    writeProgress();
    if (!preview && !free && !draftMode && hasIntroduction(quest) &&
      (!restore || !progress.introductions.includes(quest.id))) void showIntroduction();
  }

  const comboSequence = () => Array.from({length:quest.goal.params.repeats}, () => expand(quest.goal.params.macro,quest)).flat();
  const moveFromSetup = token => {
    const face = faceOf(token);
    return face.length === 1 && face in viewNames ? faceAt(board.cube,cube,face) + token.slice(1) : token;
  };
  const comboMove = () => comboSequence()[combo] && moveFromSetup(comboSequence()[combo]);
  function stickerAt(id, from = board.cube) {
    const [pos,face] = asSticker(id);
    return [positionAt(from,cube,pos),faceAt(from,cube,face)];
  }

  const liveTargets = () => (quest.targetStickers ?? []).map(id => stickerAt(id).join(":"));

  function updateControls() {
    const editor = free || draftMode;
    const mission = !editor && quest.mechanic === "mission";
    const choice = !editor && quest.mechanic === "choice";
    const mainFaces = [...new Set(quest.controls.map(faceOf).filter(face => /^[URFDLB]$/.test(face)))].slice(0,3);
    const primary = mainFaces.flatMap(face => [face, face + "'"]);
    const tokens = editor ? [group, group + "'", group + "2"].filter(token => !regrips.includes(token)) : mission ?
      [...primary, ...(extraFaces ? facePairs.filter(token => !primary.includes(token)) : [])] :
      quest.mechanic === "combo" ? quest.controls.map(moveFromSetup) : [];
    const extra = mission ? quest.controls.filter(token => !facePairs.includes(token) && !regrips.includes(token) && !Object.hasOwn(macros,token)) : [];
    dock.innerHTML = choice ? quest.choices.map((card,index) => control("choice",index,safe(card.label))).join("") :
      tokens.map(token => moveButton(token,mission)).join("");
    dock.dataset.count = dock.childElementCount;
    dock.classList.toggle("mg-face-keys",mission);
    dock.hidden = !dock.childElementCount;
    auxiliary.innerHTML = extra.map(token => moveButton(token,true)).join("");
    auxiliary.hidden = !extra.length;
    const macroButtons = ["MIRIS","IS"].filter(token => mission && quest.controls.includes(token));
    toolbar.innerHTML = macroButtons.map(token => moveButton(token,true)).join("") +
      (mission && quest.controls.length > 1 ? control("extra-faces","", extraFaces ? "− 他の面" : "＋ 他の面", ` aria-pressed="${extraFaces}"`) : "");
    toolbar.hidden = !toolbar.childElementCount;
    movePreviewStamp = null;
  }

  function updateMovePreviews() {
    const stamp = cube.key;
    if (movePreviewStamp === stamp) return;
    movePreviewStamp = stamp;
    for (const button of strip.querySelectorAll("[data-dock] [data-move]")) {
      const move = button.dataset.move;
      const token = Object.hasOwn(macros,move) ? movesFor(move)[1] : move;
      button.querySelector("[data-move-preview]").innerHTML = cubeSvg(cube,{
        view:baseView(quest),token,miniature:true,compact:true,tight:true,shadow:false,dim:true,
      });
    }
  }

  const movesFor = (tap, started = cube) => expand(tap,quest,started,board.cube);

  function draw(camera = view, token, fraction = 0) {
    const slot = quest.camera.showWorkSlot && board.work ? slotAt(cube, board.work) : null;
    const guideSlots = draftMode ? [] : quest.guide?.slots ?? [];
    const missing = guideSlots.length > 1 ? board.progress(cube).missing : guideSlots;
    const active = guideSlots.find(pos => missing.includes(pos));
    const activeSlot = active && positionAt(board.cube,cube,active);
    const tracked = !draftMode && status !== "complete" && (quest.camera.showFocus || quest.guide && quest.stage !== "D") ?
      walkthrough?.tracked ?? [] : [];
    const focus = broken.length ? broken : feedbackFocus.length ? feedbackFocus : quest.camera.showFocus && !tracked.length ? board.focus : [];
    const targets = liveTargets();
    const petalSource = !draftMode && quest.camera.sourceSticker;
    const petalPosition = petalSource && cube.locate(board.cube.piece(asSticker(petalSource)[0]));
    const whiteFace = petalPosition && [...petalPosition].find(side => cube.sticker(petalPosition,side) === "W");
    const sourceSticker = whiteFace && whiteFace !== "U" ? [petalPosition,whiteFace] : undefined;
    const focusStickers = (heatmap || (quest.mechanic === "spot" && (quest.camera.showFocus || showGuide || status === "complete"))) ? targets.map(asSticker) : [];
    const anchorFace = quest.macroGrip ? "R" : "F";
    if (guideSlots.length) focusStickers.push(stickerAt(anchorFace + ":" + anchorFace));
    const destMode = quest.camera.destinationCueMode;
    const cue = (destMode === "always" || (destMode === "hint" && showGuide)) &&
      (guideSlots.length > 1 && active ? active + ":F" : quest.camera.destinationSticker);
    const destination = cue && stickerAt(cue);
    if (destination && !/[URF]/.test(destination[1]) && /[URF]/.test(destination[0])) {
      destination[1] = [...destination[0]].find(face => /[URF]/.test(face));
    }
    const source = !broken.length ? tracked.map(item => cube.locate(item.piece)).filter(Boolean) : [];
    const work = activeSlot ? [activeSlot,[...activeSlot].filter(face => !/[UD]/.test(face)).join("")] : slot ? [slot.corner,slot.edge] : [];
    const referenceText = `正面 ${colors[cube.center("F")]}${guideSlots.length ? " · 基準 " + colors[board.cube.center(anchorFace)] +
      (activeSlot && slotNames[activeSlot] ? " · " + (quest.macroGrip ? "手前の継ぎ目" : slotNames[activeSlot]) : "") : ""}`;
    if (reference.textContent !== referenceText) reference.textContent = referenceText;
    reference.hidden = !referenceText;
    diagram.innerHTML = cubeSvg(cube, {view:camera, pieceMarks:{source}, compact:true, tight:true, shadow:false, token, fraction,
      showCue:false, focus, focusStickers, work, fixedWork:Boolean(active), destination: destination || undefined, sourceSticker, shortCues:true});
    if (status === "complete" && quest.mechanic === "spot") diagram.dataset.spark = "true";
    else delete diagram.dataset.spark;
    if (heatmap || broken.length) {
      for (const path of diagram.querySelectorAll("[data-sticker]")) {
        if (heatmap && targets.includes(path.dataset.sticker)) path.classList.add("hit-preview");
        if (broken.includes(asSticker(path.dataset.sticker)[0])) path.classList.add("guard-damage");
      }
    }
  }

  function animate(duration, paint, {pause = false} = {}) {
    if (aborted) return Promise.resolve();
    if (!pause && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      paint(1);
      return Promise.resolve();
    }
    const started = performance.now();
    return new Promise(resolve => {
      const tick = now => {
        if (aborted) return resolve();
        const t = Math.min(1, (now-started)/duration);
        paint(t);
        if (t === 1) resolve();
        else frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
  }

  async function orbit(to, duration = 620) {
    if (view === to) return;
    const from = view;
    diagram.dataset.orbiting = "true";
    await animate(duration, t => draw(orbitView(from,to,t*t*(3-2*t))));
    delete diagram.dataset.orbiting;
    view = to;
    draw();
  }

  function stopLooking() {
    cancelAnimationFrame(lookFrame);
    clearTimeout(keyboardReturn);
    delete diagram.dataset.orbiting;
  }

  function lookAt(to, duration) {
    stopLooking();
    const from = view;
    if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      view = to;
      draw();
      refresh();
      return;
    }
    diagram.dataset.orbiting = "true";
    let start;
    const tick = now => {
      start ??= now;
      const t = Math.min((now-start)/duration,1);
      view = t === 1 ? to : orbitView(from,to,t*t*(3-2*t));
      draw();
      if (t < 1) lookFrame = requestAnimationFrame(tick);
      else {
        delete diagram.dataset.orbiting;
        refresh();
      }
    };
    lookFrame = requestAnimationFrame(tick);
  }

  async function returnToFront() {
    stopLooking();
    await orbit(baseView(quest),250);
  }

  async function replay(moves, duration = moves.length > 1 ? 110 : 175) {
    for (const token of moves) {
      if (aborted) return;
      await animate(duration, t => draw(view, token, t*t*(3-2*t)));
      cube = cube.turn(token);
      draw();
    }
  }

  function recordTap(tap, before = cube) {
    const moves = movesFor(tap,before);
    history.push({tap, before, combo});
    tokens.push(...moves);
    cube = before.apply(moves);
  }

  function setStatus(value, text = "") {
    status = value;
    message = text;
  }

  function finish() {
    setStatus("complete", free ? "全面完成！" : quest.copy.success);
    if (free) clockStop = performance.now();
    if (!preview && !free && !progress.completed.includes(quest.id)) progress.completed.push(quest.id);
  }

  function elapsed() {
    return clockStart === null ? 0 : Math.max(0, Math.floor(((clockStop ?? performance.now()) - clockStart)/1000));
  }
  function updateClock() {
    if (!free || !strip.isConnected || aborted || status === "complete") return;
    setTimerText();
    requestAnimationFrame(updateClock);
  }
  function setTimerText() {
    const seconds = elapsed();
    strip.dataset.elapsed = seconds;
    const text = `${history.length}手 · ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
    if (gauge.textContent !== text) gauge.textContent = text;
  }

  function refresh() {
    Object.assign(strip.dataset, {quest:quest.id, chapterId:quest.chapterId, status, view:Array.isArray(view) ? "custom" : view, board:cube.key, group,
      moves:history.length, colorOffset:progress.colorOffset, busy:String(playing)});
    updateMovePreviews();
    strip.classList.toggle("heatmap", Boolean(heatmap));
    strip.classList.toggle("mg-guard", status === "guard");
    track.style.setProperty("--progress", `${progress.completed.length/allQuests.length*100}%`);
    track.setAttribute("aria-valuenow", progress.completed.length);
    const unit = board.progress(cube);
    const goalCount = quest.mechanic === "combo" && !draftMode ? {value:Math.floor(combo/4),total:quest.goal.params.repeats} :
      !unit.total ? {value:Number(status === "complete"),total:1} : unit;
    const unitLabel = quest.mechanic === "combo" && !draftMode ? "セット" : quest.goalPreview.label;
    goalBadge.textContent = `${unitLabel} ${goalCount.value} / ${goalCount.total}`;
    goalBadge.dataset.value = goalCount.value;
    goalBadge.dataset.total = goalCount.total;
    const base = {spot:"見本と同じピースを見つけよう。",combo:"光った順に、4手で1セット。",choice:"見本に近づく作戦を選ぼう。",mission:"見本と今の盤面を見比べよう。"};
    statusLine.textContent = message || (free ? "6面の色をそろえよう。" : base[quest.mechanic]);
    gauge.hidden = !(free || (!draftMode && (quest.mechanic === "combo" || quest.guard.reassuranceGauge)));
    if (free) setTimerText();
    else if (!draftMode && quest.mechanic === "combo") {
      const total = comboSequence().length;
      gauge.innerHTML = `<progress value="${combo}" max="${total}" aria-label="コンボ"></progress><span>${Math.floor(combo/4)} / ${total/4} セット</span>`;
    } else if (!draftMode && quest.guard.reassuranceGauge) {
      if (!gaugeRoute || gaugeRoute.key !== cube.key) {
        gaugeRoute = {key:cube.key, taps:shortest(quest,board,cube,8)};
      }
      const complete = quest.chapterId === 6 ? EDGES.every(pos => cube.isSolved(pos)) && quest.goal.id === "three-more-corners" && board.keeps(cube) : finalCornersDone(cube);
      const remaining = complete ? [] : gaugeRoute.taps && [...gaugeRoute.taps, ...compress(board.afterPlan,quest)];
      const repeats = remaining?.filter(token => token === "IS" || token === "MIRIS").length;
      const label = complete ? "復元完了" : repeats ? `崩れて見えても大丈夫 · あと${repeats}回の4手` :
        remaining?.length ? "復元まであと少し" : remaining ? "このクエストの手順は完了" : "1手戻すと復元の手順を確認できるよ";
      const total = Math.max(1,history.length+(remaining?.length ?? 1));
      gauge.innerHTML = `<progress value="${complete ? total : remaining ? history.length : 0}" max="${total}" aria-label="復元"></progress><span>${label}</span>`;
    }
    for (const button of strip.querySelectorAll("button:is([data-move],[data-choice])")) {
      button.classList.toggle("is-hint", button.dataset.move === (hint ?? (quest.mechanic === "combo" && !draftMode ? comboMove() : null)) &&
        button.hasAttribute("data-move") || hint !== null && button.dataset.choice === String(hint));
      button.setAttribute("aria-disabled", String(playing || status === "guard" || status === "complete"));
    }
    undo.setAttribute("aria-disabled", String(!history.length || playing || status === "complete"));
    undo.classList.toggle("is-hint", status === "guard" || hint === "undo");
    freePicker.classList.toggle("is-hint", Boolean(hint && hint !== "undo" && free && faceOf(hint) !== group));
    next.setAttribute("aria-disabled", String(status !== "complete"));
    next.textContent = free ? "もう一度 ↻" : quest.id === allQuests.at(-1).id ? "フリー挑戦 →" : "次へ →";
  }

  async function takeTurn(tap) {
    if (playing || status === "complete" || status === "guard") return;
    const regrip = regrips.includes(tap);
    if (!regrip && !free && !draftMode && quest.mechanic === "combo" && tap !== comboMove()) {
      setStatus("retry", "光っているボタンを押そう。");
      return refresh();
    }
    if (free && clockStart === null) {
      clockStart = performance.now();
      requestAnimationFrame(updateClock);
    }
    const before = cube;
    playing = true;
    hint = null;
    showGuide = false;
    feedbackFocus = [];
    setStatus("ready");
    refresh();
    const base = baseView(quest);
    await returnToFront();
    if (tap === "MIRIS" && !quest.macroGrip) {
      diagram.dataset.mirisRegrip = "enter";
      await orbit(mirisView(base),500);
      diagram.dataset.mirisRegrip = "turn";
      await replay(movesFor(tap,before),210);
      diagram.dataset.mirisRegrip = "return";
      await orbit(base,500);
      delete diagram.dataset.mirisRegrip;
    } else {
      await replay(movesFor(tap,before));
    }
    if (aborted) return;
    recordTap(tap,before);
    if (quest.mechanic === "combo" && !draftMode) {
      if (regrip) updateControls();
      else {
        combo++;
        if (combo === comboSequence().length) finish();
        else if (combo % 4 === 0) setStatus("ready", `${combo/4}セット！ 次の4手へ。`);
      }
    } else {
      broken = board.damage(cube);
      if (broken.length) setStatus("guard", quest.copy.guardTriggered);
      else if (board.keeps(cube)) finish();
      else if (!free && !draftMode && quest.mechanic === "mission" && !regrip) describeTurn(before,tap);
    }
    playing = false;
    draw();
    refresh();
    writeProgress();
  }

  function describeTurn(before, tap) {
    const initial = board.progress(before);
    if (!initial.missing.length) return;
    const reverse = inverse(movesFor(tap,before)).join(" ");
    const expected = shortest(quest,board,before,3)?.[0];
    const score = board.progress(cube).value;
    const movedAway = score < initial.value || expected && movesFor(expected,before).join(" ") === reverse;
    if (score > initial.value) return;
    const changed = initial.missing.map(pos => board.target.piece(pos)).find(piece => piece.length > 1 &&
      pieceKey(before.locate(piece) ?? "") !== pieceKey(cube.locate(piece) ?? ""));
    const at = changed && cube.locate(changed);
    const zone = at?.includes("D") ? "下段" : at?.includes("U") ? "上段" : "中段";
    if (!at && !movedAway) return;
    if (at) feedbackFocus = [at];
    const observation = at ? "目当てのピースが" + zone + "へ動いたよ。" : "見本から離れたよ。";
    setStatus("ready", observation + (movedAway ? "逆向きか「1手戻す」で試そう。" : "見本と色を比べてみよう。"));
  }

  async function rewind() {
    if (!history.length || playing || status === "complete") return;
    const item = history.pop();
    const moves = movesFor(item.tap,item.before);
    tokens.splice(tokens.length-moves.length);
    playing = true;
    feedbackFocus = [];
    broken = [];
    hint = null;
    setStatus("ready", "1手戻したよ。次の一手を試そう。");
    refresh();
    await returnToFront();
    await replay(inverse(moves));
    if (aborted) return;
    cube = item.before;
    combo = item.combo;
    if (quest.mechanic === "combo" && regrips.includes(item.tap)) updateControls();
    playing = false;
    draw();
    refresh();
    writeProgress();
  }

  async function choose(index) {
    if (playing || status === "complete") return;
    const card = quest.choices[index];
    const before = cube;
    playing = true;
    hint = null;
    setStatus("ready", card.correct ? "動きを見てみよう。" : "どう動くか見てから、元に戻すよ。");
    refresh();
    await returnToFront();
    const moves = card.moves.map(moveFromSetup);
    await replay(moves);
    if (aborted) return;
    if (card.correct) {
      tokens.push(...moves);
      finish();
    } else {
      await animate(330, () => {});
      await replay(inverse(moves));
      if (aborted) return;
      cube = before;
      setStatus("retry", "盤面を戻したよ。別の作戦を試そう。");
    }
    playing = false;
    draw();
    refresh();
    writeProgress();
  }

  function spot(event) {
    if (playing || draftMode || quest.mechanic !== "spot" || status === "complete") return;
    let target = event.target.closest("[data-sticker]");
    if (!target) {
      // Hit-test against the rendered shape. Sample outward rings so a gap
      // goes to the nearest visible sticker rather than a hidden SVG path.
      for (let radius = 3; radius <= 24 && !target; radius += 3) {
        for (let spoke = 0; spoke < 24 && !target; spoke++) {
          const angle = spoke*Math.PI/12;
          const hit = document.elementFromPoint(event.clientX + Math.cos(angle)*radius, event.clientY + Math.sin(angle)*radius);
          const candidate = hit?.closest("[data-sticker]");
          if (candidate && diagram.contains(candidate)) target = candidate;
        }
      }
    }
    if (!target || !quest.targetStickers?.length) return;
    const id = target.dataset.sticker;
    if (liveTargets().includes(id)) finish();
    else {
      const [position, face] = stickerAt(quest.targetStickers[0]);
      showGuide = true;
      setStatus("retry", `${viewNames[face]}の${colors[cube.sticker(position,face)]}に注目しよう。`);
    }
    draw();
    refresh();
    writeProgress();
  }

  function showHint() {
    if (playing || status === "complete" || draftMode) return;
    showGuide = true;
    if (status === "guard") hint = "undo";
    else if (free) {
      try { hint = solve(cube).history.flatMap(moveTokens)[0]; }
      catch { hint = "undo"; }
      if (hint && hint !== "undo") setStatus("ready", `次は ${moveLabel(hint)} ${hint}。`);
    } else if (quest.mechanic === "spot" && quest.targetStickers?.length) {
      const [position, face] = stickerAt(quest.targetStickers[0]);
      setStatus("ready", `${viewNames[face]}で${colors[cube.sticker(position,face)]}を探そう。`);
    } else if (quest.mechanic === "spot") {
      return;
    } else if (quest.mechanic === "choice") {
      hint = quest.choices.findIndex(card => card.correct);
      setStatus("ready", "光った作戦の動きを見てみよう。");
    } else if (quest.mechanic === "combo") {
      hint = comboMove();
      setStatus("ready", `次は ${moveLabel(hint)} ${hint}。`);
    } else {
      // Try the live MirIS route first as a bound. The quest can be a partial
      // goal, and only the dock graph can certify the shortest legal tap path.
      let oracleLimit = 8;
      try {
        let state = cube;
        const route = solve(cube).history.flatMap(moveTokens);
        const taps = quest.macroMode === "unlocked" ? compress(route,quest) : route;
        for (let index = 0; index < taps.length && index < 8; index++) {
          if (!quest.controls.includes(taps[index])) break;
          state = state.apply(movesFor(taps[index],state));
          if (!board.allowed(state)) break;
          if (board.keeps(state)) { oracleLimit = index+1; break; }
        }
      } catch { /* A partial quest can be outside the solver's lesson stage. */ }
      const taught = shortest(quest,board,cube,oracleLimit);
      hint = taught?.[0] ?? shortest(quest,board,cube,oracleLimit,playableControls(quest),12000)?.[0] ?? "undo";
      if (hint !== "undo" && !strip.querySelector(`[data-move="${hint}"]`)) {
        extraFaces = true;
        updateControls();
      }
      setStatus("ready", hint === "undo" ? "1手戻すと、クリアへの手順に戻れるよ。" : `次は ${moveLabel(hint)} ${hint}。`);
    }
    draw();
    refresh();
  }

  function showPairQuiz() {
    const {before,moves,tracked} = walkthrough;
    const {quiz,slots} = quest.guide;
    const anchor = quest.macroGrip ? "R" : "F";
    let step = 0;
    introActive = true;
    panel.hidden = false;
    panel.innerHTML = `<section class="mg-intro mg-quiz" role="dialog" aria-modal="true" aria-labelledby="mg-intro-title" data-intro data-phase="quiz">
      <span class="mg-intro-kicker" data-quiz-step></span><h2 id="mg-intro-title">ペアの考え方</h2>
      <p data-quiz-question></p><div data-quiz-board></div><div data-quiz-options></div>
      <p data-quiz-feedback role="status"></p>
      ${control("quiz-demo","","動きを見る", " hidden")}
    </section>`;
    const card = panel.querySelector(".mg-quiz");
    function paint() {
      const question = quiz[step];
      const sample = step ? before.turn(moves[0]) : before;
      card.querySelector("[data-quiz-step]").textContent = `判断 ${step+1} / ${quiz.length}`;
      card.querySelector("[data-quiz-question]").textContent = question.prompt;
      card.querySelector("[data-quiz-feedback]").textContent = "";
      card.querySelector("[data-quiz-options]").innerHTML = question.options.map((option,index) =>
        control("quiz-answer",index,safe(option))).join("");
      card.querySelector("[data-quiz-board]").innerHTML = cubeSvg(sample,{
        view:baseView(quest), tight:true, shadow:false, fixedWork:true, work:slotPieces(slots[0]),
        focusStickers:[[anchor,anchor]], pieceMarks:{source:tracked.map(item=>sample.locate(item.piece)).filter(Boolean)},
      });
    }
    paint();
    card.addEventListener("click",event => {
      if (event.target.closest("[data-quiz-demo]")) return showIntroduction(true);
      const answer = event.target.closest("[data-quiz-answer]");
      if (!answer) return;
      if (Number(answer.dataset.quizAnswer) !== quiz[step].answer) {
        card.querySelector("[data-quiz-feedback]").textContent = quiz[step].tip;
      } else if (step < quiz.length-1) {
        step++;
        paint();
      } else {
        card.querySelector("[data-quiz-feedback]").textContent = "色を合わせる場所と、角がいる側を見分けられたよ。";
        card.querySelector("[data-quiz-demo]").hidden = false;
        for (const button of card.querySelectorAll("[data-quiz-answer]")) button.disabled = true;
      }
    });
  }

  async function showIntroduction(skipQuiz = false) {
    const current = quest;
    stopLooking();
    if (quest.guide?.quiz && !skipQuiz) return showPairQuiz();
    if (quest.intro) {
      introActive = true;
      panel.hidden = false;
      panel.innerHTML = `<section class="mg-intro" role="dialog" aria-modal="true" aria-labelledby="mg-intro-title" data-intro data-phase="observe">
        <h2 id="mg-intro-title">${safe(quest.title)}</h2><p>${safe(quest.intro)}</p>
        <figure class="mg-intro-goal"><figcaption>見つけるピース</figcaption>${cubeSvg(board.target,previewOptions(quest,board))}</figure>
        ${control("start-intro","","さぁ、やってみよう！")}
      </section>`;
      return;
    }
    const chapter = campaign.chapters.find(item => item.id === quest.chapterId);
    const example = quest.demo;
    const {before, moves, tracked} = walkthrough;
    let sample = before;
    const lesson = quest.guide;
    const title = lesson ? quest.title : example ? "この4手で、白い角が入る" : "今回のゴールはこの形！";
    const text = lesson?.text ?? example?.text ?? chapter?.intro ?? quest.copy.prompt;
    const options = {...previewOptions(quest,board),tight:false};
    const angle = lesson && tracked.length > 1 ? lesson.slots[0] === "DLF" ? "left" : quest.camera.view :
      transitionView(tracked[0]?.source, tracked[0]?.destination, quest.camera.view);
    const referenceColor = colors[before.center("F")];
    const marks = tracked.map(item => item.source);
    const destinations = tracked.map(item => item.destination);
    const reserved = board.work && quest.camera.showWorkSlot && slotAt(before,board.work);
    const work = lesson?.slots[0] ? slotPieces(lesson.slots[0]) : reserved ? [reserved.corner,reserved.edge] : [];
    const centerFace = quest.macroGrip ? "R" : "F";
    const diagramOptions = {...options, view:angle, dim:false, focusStickers:lesson?.slots.length ? [[centerFace,centerFace]] : [], work, fixedWork:Boolean(lesson?.slots.length)};
    const large = cubeSvg(board.target,options);
    const bottom = lesson?.underside && work.length && cubeSvg(before,{...options,view:work[0]==="DLF"?"bottomLeft":"bottom",
      focusStickers:[[work[0],"D"]],pieceMarks:{source:work[0]}});
    introActive = true;
    panel.hidden = false;
    panel.innerHTML = `<section class="mg-intro" role="dialog" aria-modal="true" aria-labelledby="mg-intro-title" data-intro data-phase="source">
      <span class="mg-intro-kicker">${safe(quest.macroGrip ? "左のスロットを手前に" : lesson?.slots.length ? referenceColor + "を正面 · " + lesson.slots.map(slot => slotNames[slot]).join("と") :
        example ? "コンボのお手本" : chapter?.title ?? quest.title)}</span>
      <h2 id="mg-intro-title">${safe(title)}</h2><p>${safe(text)}</p>
      <div class="mg-intro-figures${bottom ? " is-pair" : ""}">
        ${bottom ? `<figure class="mg-intro-goal" data-underside><figcaption>底から見た白い角</figcaption>${bottom}</figure>` : ""}
        <figure class="mg-intro-goal"><figcaption>${bottom ? "上段でできるペア" : "完成見本"}</figcaption>${large}</figure>
      </div>
      <div class="mg-demo">
        <div><span>動かす前</span>${cubeSvg(before,{...diagramOptions, pieceMarks:{source:marks}})}</div>
        <span aria-hidden="true">→</span>
        <div><span data-demo-caption>${bottom ? "① 白い角と辺" : "① 動かすピース"}</span><div data-demo-board></div></div>
      </div>
      <div class="mg-intro-actions">
        ${control("replay-intro","","もう一度見る",' disabled')}
        ${control("start-intro","","さぁ、やってみよう！",' disabled')}
      </div>
    </section>`;
    const intro = panel.querySelector("[data-intro]");
    const stage = intro.querySelector("[data-demo-board]");
    const caption = intro.querySelector("[data-demo-caption]");
    const phase = (name,text) => { intro.dataset.phase = name; caption.textContent = text; };
    const paint = (token, fraction, destination) => {
      const source = !destination ? tracked.map(item => sample.locate(item.piece)).filter(Boolean) : [];
      stage.innerHTML = cubeSvg(sample,{...diagramOptions,token,fraction,showCue:false,pieceMarks:{source,destination}});
    };
    const wait = duration => animate(duration, () => {}, {pause:true});
    paint();
    await wait(750);
    if (aborted || current !== quest) return;
    phase("destination",bottom ? "② 上段で並ぶ位置" : "② ピースの行き先");
    paint(undefined,0,destinations);
    await wait(950);
    if (aborted || current !== quest) return;
    phase("moving",lesson?.underside ? "③ 辺を正面へ" : "③ ピースの動き");
    for (const [index,token] of moves.entries()) {
      await animate(moves.length === 1 ? 650 : 310, fraction => paint(token,fraction));
      if (aborted || current !== quest) return;
      sample = sample.turn(token);
      if (index === 0 && lesson?.underside && moves.length > 1) {
        phase("aligned","辺の横の青とセンターが一致");
        paint();
        await wait(850);
        if (aborted || current !== quest) return;
        phase("moving","④ 角と辺が上段に並ぶ");
      }
    }
    phase("after","動かしたあと");
    paint(undefined,0,destinations);
    intro.querySelector("[data-start-intro]").disabled = false;
    intro.querySelector("[data-replay-intro]").disabled = false;
  }

  function closePanel() {
    panel.hidden = true;
  }

  function openPanel(name) {
    panel.hidden = false;
    const close = control("close-panel","","閉じる ×",' class="mg-close"');
    if (name === "tip") {
      panel.innerHTML = `<section role="dialog" aria-label="コツ"><div class="mg-panel-head"><h2>コツ</h2>${close}</div><p>${ruby(quest.copy.tip)}</p>${quest.guide && !draftMode ? control("review-guide","","お手本を見直す") : ""}</section>`;
    } else if (name === "faces") {
      panel.innerHTML = `<section role="dialog" aria-label="操作する面"><div class="mg-panel-head"><h2>操作する面</h2>${close}</div>
        <div class="mg-face-list">${faces.map(face => control("free-group",face,`${labels[face]} <b>${face}</b>`,
          ` class="${hint && faceOf(hint) === face ? "is-hint" : ""}"`)).join("")}</div></section>`;
    } else {
      const current = campaign.chapters.find(chapter => chapter.id === menuChapter) ?? campaign.chapters[0];
      panel.innerHTML = `<section role="dialog" aria-label="メニュー"><div class="mg-panel-head"><h2>チャプター</h2>${close}</div>
        <div class="mg-chapter-grid">${campaign.chapters.map(chapter => control("menu-chapter",chapter.id,chapter.id,
          ` aria-label="${safe(chapter.title)}" aria-pressed="${chapter.id === current.id}"`)).join("")}</div>
        <h3>${safe(current.title)}</h3>
        <div class="mg-quest-list">${current.quests.map(item => control("quest-link",item.id,`${progress.completed.includes(item.id) ? "✓ " : ""}${safe(item.title)}`)).join("")}</div>
        <nav class="mg-links" aria-label="その他のモード">
          <a href="?free=1">フリー挑戦</a><a href="?lesson=1#watch/1">観戦</a><a href="?lesson=1#review">手もとでやる</a><a href="?lesson=1#sheets">手順カード</a>
          <a href="?editor=1">シナリオ・スタジオ</a>
        </nav></section>`;
    }
  }

  function beginDrag(event) {
    if (!event.isPrimary || event.button !== 0 || playing || introActive || !panel.hidden) return;
    ignoreDiagramClick = false;
    drag = {pointer:event.pointerId,x:event.clientX,y:event.clientY,view,moved:false};
  }

  function moveDrag(event) {
    if (drag?.pointer !== event.pointerId || playing || introActive) return;
    const dx = event.clientX-drag.x;
    const dy = event.clientY-drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx,dy) < 7) return;
      drag.moved = true;
      stopLooking();
      ignoreDiagramClick = true;
      diagram.setPointerCapture(event.pointerId);
      diagram.classList.add("is-dragging");
    }
    view = dragView(drag.view,dx,dy);
    draw();
  }

  function endDrag(event) {
    if (drag?.pointer !== event.pointerId || event.type === "lostpointercapture" && event.target !== diagram) return;
    const moved = drag.moved;
    drag = null;
    diagram.classList.remove("is-dragging");
    if (moved) {
      tapAfterDrag = true;
      refresh();
      lookAt(baseView(quest),250);
    }
  }

  function startTouchTap(event) {
    touchTap = null;
    if ((!Array.isArray(view) && !tapAfterDrag) || event.touches.length !== 1 || !panel.hidden) return;
    const button = event.target.closest("button");
    const target = button ?? (quest.mechanic === "spot" && diagram.contains(event.target) ? diagram : null);
    if (!target) return;
    const {identifier,clientX,clientY} = event.touches[0];
    touchTap = {target,identifier,clientX,clientY};
  }

  function finishTouchTap(event) {
    // A browser may suppress the click immediately after a drag, even when
    // the next touch lands squarely on a control. Keep that deliberate tap.
    const start = touchTap;
    touchTap = null;
    if (!start || event.touches.length || !event.cancelable) return;
    const touch = [...event.changedTouches].find(item => item.identifier === start.identifier);
    if (!touch || Math.hypot(touch.clientX-start.clientX,touch.clientY-start.clientY) >= 7) return;
    const hit = document.elementFromPoint(touch.clientX,touch.clientY);
    if (!start.target.contains(hit)) return;
    event.preventDefault();
    tapAfterDrag = false;
    if (start.target === diagram) {
      spot({target:hit,clientX:touch.clientX,clientY:touch.clientY});
    } else start.target.click();
  }

  function keyboardOrbit(event) {
    const steps = {ArrowLeft:[-18,0],ArrowRight:[18,0],ArrowUp:[0,-18],ArrowDown:[0,18]};
    if (!Object.hasOwn(steps,event.key) || playing || introActive || !panel.hidden) return;
    event.preventDefault();
    stopLooking();
    view = dragView(view,...steps[event.key]);
    draw();
    refresh();
    keyboardReturn = setTimeout(() => lookAt(baseView(quest),250),300);
  }

  function click(event) {
    if (introActive) {
      const replay = event.target.closest("[data-replay-intro]");
      if (replay && !replay.disabled) return showIntroduction(true);
      const start = event.target.closest("[data-start-intro]");
      if (start && !start.disabled) {
        introActive = false;
        if (!progress.introductions.includes(quest.id)) progress.introductions.push(quest.id);
        closePanel();
        writeProgress();
      }
      return;
    }
    if (event.target.closest("[data-cube]")) {
      if (!ignoreDiagramClick) spot(event);
      return;
    }
    const button = event.target.closest("button");
    if (!button || !strip.contains(button)) return;
    const data = button.dataset;
    if ("closePanel" in data) return closePanel();
    if ("menuChapter" in data) { menuChapter = Number(data.menuChapter); return openPanel("menu"); }
    if ("freeGroup" in data) {
      group = data.freeGroup;
      freePicker.textContent = `面を選ぶ · ${labels[group]}`;
      updateControls();
      refresh();
      return closePanel();
    }
    if (playing) return;
    if ("menu" in data && !preview) { menuChapter = quest.chapterId; return openPanel("menu"); }
    if ("questLink" in data) {
      if (free) { location.href = "./"; return; }
      const item = allQuests.find(item => item.id === data.questLink);
      return setQuest(item);
    }
    if ("tip" in data) return openPanel("tip");
    if ("reviewGuide" in data) return showIntroduction();
    if ("freePicker" in data) return openPanel("faces");
    if ("hint" in data) return showHint();
    if ("extraFaces" in data) {
      extraFaces = !extraFaces;
      updateControls();
      refresh();
      toolbar.querySelector("[data-extra-faces]").focus({preventScroll:true});
      writeProgress();
      return;
    }
    if ("choice" in data) return choose(Number(data.choice));
    if ("move" in data) return takeTurn(data.move);
    if ("undo" in data) return rewind();
    if ("next" in data && status === "complete") {
      if (preview) return setQuest(quest);
      if (free) { seed = undefined; return setQuest(quest); }
      const nextQuest = allQuests[allQuests.indexOf(quest)+1];
      if (nextQuest) return setQuest(nextQuest);
      location.href = "?free=1";
    }

  }

  function previewChange(event) {
    const {quest: selected, sandbox, heatmap: showHeatmap, introduction} = event.detail;
    if (introduction && !playing && !introActive && !draftMode && hasIntroduction(quest)) return showIntroduction();
    heatmap = showHeatmap;
    if (selected) setQuest(selected, false, sandbox);
    else { draw(); refresh(); }
  }

  shell();
  if (free) {
    const param = new URLSearchParams(location.search).get("seed");
    seed = param !== null && /^\d+$/.test(param) && Number(param) <= 0xffffffff ? Number(param) : undefined;
    setQuest({
      id:"free", chapterId:0, title:"全面完成チャレンジ", mechanic:"mission", controls:[], macroMode:"locked",
      setup:{inverseMoves:[]}, goal:{id:"final-corners",params:{}}, goalPreview:{view:"front",label:"ピース"}, guard:{id:"none",reassuranceGauge:false},
      camera:{view:defaultView,peekViews:["back","bottom"],showWorkSlot:false,showFocus:false,destinationCueMode:"never"},
      copy:{prompt:"6面がそれぞれ同じ色になるのがゴール。正面だけでなく、裏と底の色も確認しよう。",tip:"面を選んでから、時計回り・反時計回り・半回転のボタンを使います。最初の回転から時間を計ります。"},
    });
  } else setQuest(allQuests.find(item => item.id === progress.current) ?? allQuests[0], !preview);
  root.addEventListener("click", click);
  root.addEventListener("touchstart",startTouchTap,{passive:true});
  root.addEventListener("touchend",finishTouchTap,{passive:false});
  diagram.addEventListener("pointerdown",beginDrag);
  diagram.addEventListener("pointermove",moveDrag);
  diagram.addEventListener("pointerup",endDrag);
  diagram.addEventListener("pointercancel",endDrag);
  diagram.addEventListener("lostpointercapture",endDrag);
  diagram.addEventListener("keydown",keyboardOrbit);
  if (preview) {
    window.addEventListener("miris-preview",previewChange);
    window.mirisCapture = () => playing ? null : inverse([...board.setupMoves,...tokens]);
    strip.querySelector("[data-menu]").hidden = true;
  }
  return () => {
    aborted = true;
    stopLooking();
    cancelAnimationFrame(frame);
    root.removeEventListener("click",click);
    root.removeEventListener("touchstart",startTouchTap);
    root.removeEventListener("touchend",finishTouchTap);
    diagram.removeEventListener("pointerdown",beginDrag);
    diagram.removeEventListener("pointermove",moveDrag);
    diagram.removeEventListener("pointerup",endDrag);
    diagram.removeEventListener("pointercancel",endDrag);
    diagram.removeEventListener("lostpointercapture",endDrag);
    diagram.removeEventListener("keydown",keyboardOrbit);
    window.removeEventListener("miris-preview",previewChange);
    if (preview) delete window.mirisCapture;
  };
}
