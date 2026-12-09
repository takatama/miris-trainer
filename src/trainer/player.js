import { IS, MIRIS, operation } from "../engine/cube.js";
import { cubeSvg, orbitView, palette, slotView, teachingViews, turnView } from "./diagram.js";
import { focusedPositions, observationScene, observationWords, slotCaption, workPositions, yellowSideMatches } from "./fixtures.js";
import { icon } from "./ui.js";
import { uiRuby as ruby } from "./reading.js";

const faces = { U: "上面", R: "右面", F: "正面", D: "下面", L: "左面", B: "背面", Dw: "下の2段", Uw: "上の2段" };
const grips = { x: "右面を軸に", y: "上面を軸に", z: "正面を軸に" };
export const views = { front: "手前・右", left: "手前・左", back: "背面・左", backRight: "背面・右", bottom: "下面", top: "真上" };
const half = token => token.endsWith("2");
const prime = token => token.endsWith("'");
const base = token => token.replace(/[2']$/, "");

export function moveWords(token) {
  const move = operation(token);
  const layer = faces[base(token)];
  const direction = half(token) ? "半回転" : prime(token) ? "反時計回りに90°" : "時計回りに90°";
  if (move.kind === "regrip") return {
    name: `全体を持ち替える`, direction: `${grips[base(token)]}${direction}`,
    tip: "ピースの並びを保ったまま、キューブ全体を回します。",
  };
  if (move.kind === "wideTurn") return {
    name: `${layer}を一緒に回す`, direction,
    tip: `${base(token) === "Dw" ? "下面" : "上面"}から見た回転方向です。残りの1段はその場に保ちます。`,
  };
  return {
    name: `${layer}を回す`, direction,
    tip: `${layer}を正面から見た回転方向です。`,
  };
}

const watchLabels = {
  ja: {
    hands: { "右の4手": "右の4手", "左の4手": "左の4手" },
    turns: ["時計回り", "反時計回り", "半回転"],
    faces, sides: { F: "手前", R: "右", B: "奥", L: "左" },
    colors: { W: "白", Y: "黄", G: "緑", B: "青", R: "赤", O: "オレンジ" },
    flip: "上下を入れ替える", frameCorner: "持ち替えて作業する角を手前へ", current: "いま", centers: "合わせるセンター", whiteCenter: "白センター", patterns: { all: "4色が一致", adjacent: "隣り合う2つが一致", opposite: "向かい合う2つが一致", none: "一致する位置を確認" },
    legend: "左がエッジ、右がセンター", match: "一致", mismatch: "不一致",
  },
  en: {
    hands: { "右の4手": "Right-hand sequence", "左の4手": "Left-hand sequence" },
    turns: ["Clockwise", "Counterclockwise", "Half turn"],
    faces: { U: "Top", R: "Right", F: "Front", D: "Bottom", L: "Left", B: "Back", Dw: "Bottom two layers", Uw: "Top two layers" },
    sides: { F: "Front", R: "Right", B: "Back", L: "Left" },
    colors: { W: "White", Y: "Yellow", G: "Green", B: "Blue", R: "Red", O: "Orange" },
    flip: "Turn the cube upside down", frameCorner: "Bring the working corner to the front", current: "Now", centers: "Matching center", whiteCenter: "White center", patterns: { all: "All four match", adjacent: "Two adjacent matches", opposite: "Two opposite matches", none: "Check the matching sides" },
    legend: "Edge on the left, center on the right", match: "Match", mismatch: "Mismatch",
  },
};

function alignmentMarkup(cube, labels) {
  const { current, token, sides, pattern } = yellowSideMatches(cube);
  const row = (heading, pairs) => `<tr><th scope="row">${heading}</th>${pairs.map(({ edge, center, matches }) =>
    `<td data-side-match="${matches}" aria-label="${labels.colors[edge]} / ${labels.colors[center]} · ${matches ? labels.match : labels.mismatch}">
      <i style="--sticker:${palette[edge]}"></i><i style="--sticker:${palette[center]}"></i><b aria-hidden="true">${matches ? "✓" : "×"}</b></td>`).join("")}</tr>`;
  const turn = half(token) ? "↔ 180°" : prime(token) ? "↺ 90°" : "↻ 90°";
  return `<table><caption>${labels.legend}</caption><thead><tr><td></td>
    ${current.map(({ face }) => `<th scope="col">${labels.sides[face]}</th>`).join("")}</tr></thead><tbody>
    ${row(labels.current, current)}${token ? row(turn, sides) : ""}</tbody></table>
    <strong data-match-pattern="${pattern}">${labels.patterns[pattern]}</strong>`;
}

export function repetitionFrames({ moves, frames }) {
  const repetitions = new Array(moves.length);
  const algorithms = [{ name: "右の4手", moves: IS }, { name: "左の4手", moves: MIRIS }];
  const matches = (algorithm, from, action) => algorithm.every((token, offset) =>
    moves[from + offset] === token && frames?.[from + offset] === action);
  for (let start = 0; start < moves.length;) {
    const action = frames?.[start];
    const algorithm = algorithms.find(({ moves }) => matches(moves, start, action));
    if (!algorithm) {
      start++;
      continue;
    }
    const size = algorithm.moves.length;
    let end = start + size;
    while (matches(algorithm.moves, end, action)) end += size;
    repetitions.fill({ name: algorithm.name, start, size, count: (end - start) / size }, start, end);
    start = end;
  }
  return repetitions;
}

export function playerMarkup(example, saved) {
  const n = example.moves.length;
  const hasSlotView = example.workSlot || example.movie;
  const useView = saved?.cameraOverride ?? (hasSlotView ? "slot" : saved?.camera ?? example.view ?? "front");
  const detail = `<div class="move-detail"><div data-instruction aria-live="polite"></div>${example.movie ? '<strong data-arrival-caption role="status"></strong>' : '<div class="move-badge" data-notation></div>'}</div>`;
  const controls = `<div class="player-actions">
        <button type="button" class="square" data-action="back" aria-label="1手戻る" title="1手戻る">${icon("skipBack")}</button>
        <button type="button" class="play-button" data-action="play">${icon("play")}<span>${example.movie ? ruby("この動きを見る") : "再生"}</span></button>
        <button type="button" class="square" data-action="forward" aria-label="1手進む" title="1手進む">${icon("skipNext")}</button>
        <button type="button" class="square" data-action="reset" aria-label="最初に戻る" title="最初に戻る">${icon("reset")}</button>
      </div>
      <div class="player-options">
        <span data-count></span>
        ${example.movie ? "" : `<button class="quiet" type="button" data-action="loop" aria-pressed="${Boolean(saved?.loop)}">${icon("repeat")}<span>繰り返す</span></button>`}
      </div>`;
  return `<article class="player panel ${example.movie ? "movie-player" : example.workSlot ? "slot-player" : ""}" aria-label="キューブの操作見本">
    ${example.movie ? '<div class="watch-goal" data-watch-goal aria-live="polite"></div>' : ""}
    <div class="cube-stage">
      <div class="player-tools">
        ${example.movie ? "" : `<label class="view-label">${icon("eye")}<span class="sr-only">図を見る方向</span>
          <select data-view>${Object.entries(hasSlotView ? { slot: "スロット側", ...views } : views).map(([value, name]) =>
            `<option value="${value}" ${useView === value ? "selected" : ""}>${name}</option>`).join("")}</select>
        </label>`}
        ${n ? `<button type="button" class="dim-control" data-dim aria-pressed="${Boolean(saved?.dim)}" aria-label="動かす層を強調" title="動かす層を強調">${icon("layers")}</button>` : ""}
      </div>
      ${example.movie ? '<div class="watch-motion" data-watch-motion></div>' : ""}
      <div class="cube-art" data-diagram></div>
      ${example.movie ? '<span class="watch-angle" data-watch-angle hidden>下から見た図</span>' : ""}
      <div class="cube-legend"><span data-slot-legend hidden><i class="legend-work"></i>${ruby(example.slotLabel ?? "作業用スロット")}</span></div>
    </div>
    ${n ? `<div class="player-body">
      ${example.movie ? `${controls}${detail}
        <div class="watch-aux" data-watch-aux hidden></div>
        <div class="watch-alignment" data-watch-alignment hidden></div>` : `${detail}${controls}`}
    </div>` : ""}
  </article>`;
}

export function connectPlayer(container, example, saved, persist, onFrame, getSpeed = () => 1) {
  const diagram = container.querySelector("[data-diagram]");
  const states = [example.cube];
  for (const token of example.moves) states.push(states.at(-1).turn(token));
  const length = example.moves.length;
  const language = container.closest("[lang]")?.lang.toLowerCase().split("-")[0] ?? "ja";
  const labels = watchLabels[language] ?? watchLabels.ja;
  const centeredSlot = step => step === "three-slots" || step === "yellow-cross";
  const isFramingTurn = index => centeredSlot(example.frames?.[index]?.step) && example.moves[index]?.startsWith("y");
  const visibleCounts = [0];
  for (let i = 0; i < length; i++) {
    visibleCounts.push(visibleCounts.at(-1) + Number(!isFramingTurn(i)));
  }
  const repetitions = repetitionFrames(example);
  const startsPairSequence = index => example.movie && repetitions[index]?.start === index &&
    example.frames[index]?.rule.startsWith("pair-");
  const cornerStep = index => example.movie && example.frames[index]?.step === "three-more-corners";
  const startsCornerSequence = index => cornerStep(index) && repetitions[index]?.start === index;
  const scenes = new Map();
  if (example.movie) {
    for (const start of new Set(example.actionStarts)) {
      const shot = example.frames[start];
      const scene = observationScene(states[start], shot);
      const focusFaces = ({ positions, focusStickers }) => positions.map(position =>
        focusStickers.filter(([piece]) => piece === position).map(([, face]) => face)).filter(faces => faces.length);
      const targets = focusFaces(scene);
      const marked = scene.detour?.blocked ?? scene.destination;
      if (marked) targets.push([marked[1]]);
      const finalViews = shot.lookFrom === undefined ? null :
        teachingViews([["U"], ...focusFaces(observationScene(states[shot.lookFrom], shot, false))]);
      const angles = centeredSlot(shot.step) ? [] :
        teachingViews(targets, shot.step === "three-more-corners" ? ["FR"] : marked ? [] : scene.work);
      const crossSide = shot.step === "white-cross" && marked ? [...marked[0]].find(face => face !== "D") : undefined;
      const dropView = crossSide && teachingViews([["D"], [crossSide]])[0];
      const destinationView = (dropView && dropView !== angles[0] ? dropView : undefined) ?? (marked ? angles[1] : undefined);
      scenes.set(start, { ...scene, views: angles, finalViews, destinationView, crossSide });
    }
  }
  const savedIndex = Math.trunc(saved?.index) || 0;
  const sourceIndex = Math.trunc(saved?.sourceIndex) || savedIndex;
  let index = example.originalIndices ? Math.max(0, example.originalIndices.findLastIndex(value => value <= sourceIndex)) :
    Math.max(0, Math.min(length, savedIndex));
  let view = container.querySelector("[data-view]")?.value;
  let cameraOverride = saved?.cameraOverride ?? (example.workSlot || example.movie ? undefined : saved?.camera);
  let viewAtStart = index;
  let dim = Boolean(saved?.dim);
  let loop = !example.movie && Boolean(saved?.loop);
  let playing = false;
  let frame = 0;
  let orbitFrame = 0;
  let cameraTarget;
  let displayedCamera;
  let previewStart;
  let destinationShown = false;
  let waitingForDestination = false;
  let previewTimer = 0;
  let elapsed = 0;
  let arrivalElapsed = null;
  let lastTime = 0;
  let resumeUntil = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function timing() {
    if (isFramingTurn(index)) return { cue: 0, motion: 0 };
    const group = repetitions[index];
    if (group && (example.movie || example.step)) {
      return { cue: index === group.start ? 1300 : 0, motion: 240 };
    }
    if (index >= example.frames?.[index]?.lookFrom) return { cue: 420, motion: 550 };
    return { cue: 850, motion: example.movie ? 650 : 750 };
  }
  const ease = t => t * t * (3 - 2 * t);
  const currentFraction = () => {
    if (reduced.matches) return 0;
    const { cue, motion } = timing();
    if (!motion) return 0;
    const t = Math.max(0, Math.min(1, (elapsed - cue) / motion));
    return ease(t);
  };
  const action = name => container.querySelector(`[data-action="${name}"]`);
  const save = () => persist({ index, source: example.source, sourceIndex: example.originalIndices?.[index], cameraOverride, dim, loop });
  function watchCamera(target, immediate = false) {
    if (target === cameraTarget && !(orbitFrame && (reduced.matches || immediate))) return displayedCamera;
    cancelAnimationFrame(orbitFrame);
    orbitFrame = 0;
    cameraTarget = target;
    if (!displayedCamera || reduced.matches || immediate) {
      displayedCamera = target;
      return target;
    }
    const from = displayedCamera;
    let started;
    function animate(now) {
      started ??= now;
      const progress = Math.min(1, (now - started) / 650);
      if (progress === 1 || reduced.matches) {
        displayedCamera = target;
        orbitFrame = 0;
        render();
      } else {
        displayedCamera = orbitView(from, target, ease(progress));
        draw(0);
        orbitFrame = requestAnimationFrame(animate);
      }
    }
    orbitFrame = requestAnimationFrame(animate);
    return displayedCamera;
  }

  function showDestination() {
    if (!waitingForDestination) return;
    clearTimeout(previewTimer);
    previewTimer = 0;
    destinationShown = true;
    render();
  }

  diagram.addEventListener("animationend", event => {
    if (event.animationName === "watch-source-pulse") showDestination();
  });

  function draw(fraction, full = false) {
    if (arrivalElapsed !== null) {
      const cube = states[index + 1];
      diagram.innerHTML = cubeSvg(cube, {
        view: displayedCamera, shadow: false,
      });
      diagram.dataset.state = cube.key;
      diagram.dataset.phase = "arrival";
      return;
    }
    if (fraction > 0) diagram.dataset.phase = "motion";
    else delete diagram.dataset.phase;
    const cube = states[index];
    const shot = example.frames?.[index];
    const start = example.actionStarts?.[index];
    const scene = scenes.get(start);
    if (previewStart !== start) {
      clearTimeout(previewTimer);
      previewTimer = 0;
      previewStart = start;
      destinationShown = false;
    }
    const annotations = scene && observationScene(cube, shot, false);
    const hands = repetitions[index];
    const cornerLesson = cornerStep(index);
    const cornerWork = startsCornerSequence(index) && elapsed < timing().cue;
    const settingCorner = scene?.cornerSetup && !hands;
    const positions = settingCorner ? [cube.locate(scene.cornerSetup.piece)] :
      annotations?.positions ?? example.positions ?? focusedPositions(cube, example.focus ?? []);
    const work = cornerWork ? ["UFR", "DFR"] : annotations?.work ?? workPositions(cube, example.workSlot);
    const anchor = playing || elapsed ? states[viewAtStart] : cube;
    const slotLesson = shot?.step === "three-slots";
    const token = example.moves[index];
    const angles = index >= shot?.lookFrom ? scene.finalViews : scene?.views;
    const alternate = scene?.destinationView;
    const destinationView = destinationShown && alternate;
    const showAlignment = shot?.step === "yellow-alignment";
    const teachingCamera = example.movie ? (centeredSlot(shot?.step) ? slotView(work) :
      cornerLesson || showAlignment ? "FR" : (destinationView || angles?.[0]) ?? "front") :
      view === "slot" ? slotView(workPositions(anchor, example.workSlot), example.view) : view;
    const camera = example.movie && (playing || elapsed) ? turnView(teachingCamera, token) : teachingCamera;
    const drawView = example.movie ? watchCamera(camera, cornerLesson || shot?.step === "yellow-cross") : camera;
    const showCue = example.movie ? (playing || slotLesson || cornerLesson) && !orbitFrame && elapsed < timing().cue : !playing || timing().cue > 0;
    const previewing = !playing && !elapsed && !orbitFrame;
    waitingForDestination = Boolean(previewing && alternate && !destinationShown);
    if (waitingForDestination && reduced.matches) {
      if (!previewTimer) previewTimer = setTimeout(showDestination, 760);
    } else if (!waitingForDestination && previewTimer) {
      clearTimeout(previewTimer);
      previewTimer = 0;
    }
    const detour = scene?.detour;
    const frameInAction = index - start;
    const clearing = detour && playing && frameInAction === detour.clearAt;
    const clearingPiece = clearing ? cube.locate(detour.piece) : undefined;
    const blocked = detour && frameInAction <= detour.clearAt && !fraction && !orbitFrame && (previewing || playing) ?
      [cube.locate(detour.piece), "U"] : undefined;
    const cleared = detour && (previewing || playing) && frameInAction === detour.prepareAt && !fraction;
    const cornerDestination = settingCorner && !fraction && !orbitFrame && elapsed < timing().cue ?
      scene.cornerSetup.destination : undefined;
    const pairDestination = !fraction && !orbitFrame && elapsed < timing().cue ?
      (startsPairSequence(index) ? scene.pairCorner : index === start ? scene?.pairAlignment : undefined) : undefined;
    const destination = pairDestination ?? cornerDestination ?? (cleared && scene.destination ? detour.finish :
      previewing && !waitingForDestination && !detour ? scene?.destination : undefined);
    const shownObstruction = blocked && playing && !destination;
    const previewDestination = pairDestination || shownObstruction || (cornerDestination && !previewing) ? undefined :
      waitingForDestination ? "source" :
      destination || blocked ? (destinationView || clearing || cleared ? "destination" : "together") : undefined;
    const insertingCorner = cornerLesson && hands && shot.rule.startsWith("place-yellow-");
    const inHands = slotLesson && Boolean(hands);
    const attention = slotLesson && shot.rule.startsWith("pair-") ?
      positions.slice(inHands ? 1 : 0, inHands ? 2 : 1) : positions;
    const focusStickers = slotLesson || settingCorner ? attention.flatMap(position => [...position].map(face => [position, face])) :
      annotations?.focusStickers.filter(([position]) => !insertingCorner || position === positions[0]);
    const focus = insertingCorner ? positions.slice(0, 1) : [...positions];
    if (scene?.crossSide) focus.push("D", scene.crossSide);
    if (showAlignment) focus.push("F", "R", "B", "L", "UF", "UR", "UB", "UL");
    const options = { focus, dim, work, fixedWork: cornerWork,
      focusStickers: clearingPiece ? [...(focusStickers ?? []), [clearingPiece, "U"]] : focusStickers,
      destination, blocked, previewDestination, shadow: !example.movie };
    diagram.innerHTML = cubeSvg(cube, { ...options, view: drawView, token: isFramingTurn(index) ? undefined : token, fraction, showCue });
    diagram.dataset.state = cube.key;
    diagram.dataset.index = index;
    if (full && example.movie) {
      container.querySelector("[data-watch-angle]").hidden = Boolean(orbitFrame) || !camera?.startsWith("bottom");
      const auxiliary = container.querySelector("[data-watch-aux]");
      const comparison = container.querySelector("[data-watch-alignment]");
      comparison.hidden = !showAlignment && !scene?.crossSide;
      if (showAlignment) comparison.innerHTML = alignmentMarkup(cube, labels);
      else if (scene?.crossSide) {
        const color = cube.center(scene.crossSide);
        comparison.innerHTML = `<div class="watch-centers">
          <span><i style="--sticker:${palette[color]}"></i>${labels.centers} · ${labels.colors[color]}</span>
          <span><i style="--sticker:${palette.W}"></i>${labels.whiteCenter}</span></div>`;
      }
      const extra = scene?.destination || detour || showAlignment || (cornerLesson && hands) ? [] : angles?.slice(1) ?? [];
      auxiliary.hidden = !extra.length;
      auxiliary.innerHTML = extra.map(view => {
        const label = view.startsWith("bottom") ? "下から見た図" : "別の角度";
        return `<figure>${cubeSvg(cube, { ...options, destination: settingCorner ? undefined : destination, view, label })}
          <figcaption>${ruby(label)}</figcaption></figure>`;
      }).join("");
    }
  }

  function render() {
    const arrived = arrivalElapsed !== null;
    container.toggleAttribute("data-arrived", arrived);
    draw(currentFraction(), true);
    const shot = example.frames?.[index];
    const legend = container.querySelector("[data-slot-legend]");
    legend.hidden = !diagram.querySelector("[data-work-slot]");
    if (example.movie && !legend.hidden) {
      legend.innerHTML = `<i class="legend-work"></i>${ruby(slotCaption(shot.step, shot.rule))}`;
    }
    onFrame?.(index);
    if (!length) return;
    const token = example.moves[index];
    const detail = token ? moveWords(token) : null;
    const caption = container.querySelector("[data-instruction]");
    const group = repetitions[index];
    const rep = group && Math.floor((index - group.start) / group.size) + 1;
    const heading = group ? `<strong>${ruby(group.name)} <span class="repeat-total" data-repetition>× ${ruby(`${group.count}回`)}</span>${group.count > 1 ?
      `<small data-repetition-progress>${ruby(`${rep}回目`)}</small>` : ""}</strong>` : "";
    let instruction;
    if (example.movie) {
      const start = example.actionStarts[index];
      const aligningPair = shot?.rule.startsWith("pair-") && !group;
      const selections = shot && !aligningPair ? repetitions.slice(start, start + shot.operations.length)
        .filter((item, offset) => item?.start === start + offset) : [];

      const note = shot?.step === "three-slots" && start === example.stages[2].start && selections.length ? "<span>" +
        ruby("右の4手と左の4手は鏡うつし。4手で1回です。") + "</span>" : "";
      const motion = shot?.step === "three-slots" && selections.length ?
        `<span>${ruby(`破線のスロットを手前にして、上段と横の面を交互に回します。`)}</span>` : "";
      const scene = scenes.get(start);
      let description = observationWords(shot);
      if (scene?.detour && index - start < scene.detour.prepareAt) description = "×の場所にはすでに黄色があります。上段を回してよけます。";
      else if (shot?.step === "yellow-cross" && scene?.destination) description = "スロットにある黄色いエッジを、上段の赤い印へ送ります。";
      else if (scene?.detour) description = "できている黄色をよけました。作業用スロットに次のエッジを受け取ります。";
      else if (shot?.rule.startsWith("pair-")) description = scene?.pairAlignment && index === start && !group ?
        "上段を回し、囲んだエッジを赤い印へ。エッジの横の色がセンターと合います。" :
        "囲んだコーナーを破線のスロットから赤い印へ上げ、エッジと組にします。";
      else if (shot?.rule.startsWith("place-yellow-")) description = group ?
        "持ち方はそのまま。上のコーナーを手前の下の角に入れます。" :
        "下段だけを回して、囲んだ角を赤い印に合わせます。ここが黄色いコーナーの行き先です。";
      instruction = ruby(description) + motion + note;
      const badge = container.querySelector("[data-watch-motion]");
      if (!arrived && group) {
        const count = language === "en" ? group.count : `${group.count}回`;
        const progress = language === "en" ? `${rep}/${group.count}` : `${rep}回目`;
        badge.innerHTML = `<strong>${labels.hands[group.name]}</strong> <span data-repetition>× ${count}</span>${group.count > 1 ?
          `<small data-repetition-progress>${progress}</small>` : ""}`;
        if (cornerStep(index)) {
          const turn = (index - group.start) % group.size + 1;
          const direction = prime(token) ? 1 : 0;
          const notation = token.replace("'", "′");
          badge.innerHTML += `<small data-watch-turn="${token}">${turn}/${group.size} · ${notation} ·
            ${labels.faces[base(token)]} ${labels.turns[direction]}</small>`;
        }
      } else if (!arrived && shot?.rule === "white-up" && token) {
        badge.innerHTML = `<strong>${token === "x2" ? labels.flip : labels.frameCorner}</strong>`;
      } else if (!arrived && token && detail && operation(token).kind !== "regrip") {
        const direction = half(token) ? 2 : prime(token) ? 1 : 0;
        badge.innerHTML = `<strong><span aria-hidden="true">${["↻", "↺", "↔"][direction]}</span>
          ${labels.faces[base(token)]} · ${labels.turns[direction]}</strong>`;
      } else badge.textContent = "";
    } else if (detail) {
      instruction = heading + (group ?
        `<span>${ruby(detail.name)} · ${ruby(detail.direction)}</span><span>${ruby(detail.tip)}</span>` :
        `<strong>${ruby(detail.name)}<small>${ruby(detail.direction)}</small></strong><span>${ruby(detail.tip)}</span>`);
    } else {
      instruction = "<strong>操作完了</strong><span>実物を観察し、説明の確認ポイントと比べましょう。</span>";
    }
    if (caption.dataset.wording !== instruction) {
      caption.dataset.wording = instruction;
      caption.innerHTML = instruction;
    }
    if (example.movie) {
      const status = container.querySelector("[data-arrival-caption]");
      const arrivalCaption = arrived ? ruby("到達") : "";
      if (status.innerHTML !== arrivalCaption) status.innerHTML = arrivalCaption;
    } else container.querySelector("[data-notation]").textContent = token ?? "✓";
    container.querySelector("[data-count]").textContent = `${visibleCounts[index + Number(arrived)]} / ${visibleCounts[length]} 手`;
    action("back").disabled = index === 0;
    action("forward").disabled = index === length;
    let playLabel = index === length ? "もう一度再生" : "再生";
    if (example.movie) playLabel = index === length ? "最初に戻る" : elapsed || arrived ? "続きを見る" : "この動きを見る";
    if (playing) playLabel = "一時停止";
    const playIcon = playing ? "pause" : example.movie && index === length ? "reset" : "play";
    action("play").setAttribute("aria-disabled", String(Boolean(orbitFrame && !playing)));
    action("play").innerHTML = `${icon(playIcon)}<span>${example.movie ? ruby(playLabel) : playLabel}</span>`;
    action("loop")?.setAttribute("aria-pressed", String(loop));
    container.querySelector("[data-dim]").setAttribute("aria-pressed", String(dim));
  }

  function stop() {
    playing = false;
    cancelAnimationFrame(frame);
    lastTime = 0;
    resumeUntil = 0;
  }

  function followSlot(from, to) {
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    const shot = example.frames?.[from];
    if (!centeredSlot(shot?.step) || example.frames[to] !== shot ||
        !example.moves.slice(low, high).some((_, offset) => isFramingTurn(low + offset))) return;
    const { work } = observationScene(states[to], shot, false);
    cancelAnimationFrame(orbitFrame);
    orbitFrame = 0;
    cameraTarget = slotView(work);
    displayedCamera = cameraTarget;
  }

  function jump(next) {
    stop();
    elapsed = 0;
    arrivalElapsed = null;
    const target = Math.max(0, Math.min(length, next));
    followSlot(index, target);
    index = target;
    if (index === example.actionStarts?.[index]) previewStart = undefined;
    save();
    render();
  }

  function step(direction) {
    let cursor = index;
    if (direction > 0) {
      while (isFramingTurn(cursor)) cursor++;
    }
    cursor += direction;
    while (isFramingTurn(cursor)) cursor += direction;
    jump(cursor);
  }

  function finishTurn(now) {
    const finishedShot = example.frames?.[index];
    followSlot(index, index + 1);
    index++;
    elapsed = 0;
    arrivalElapsed = null;
    save();
    // Each observation frame points to the engine decision whose operation it animates.
    if (example.movie && (example.frames[index] !== finishedShot || startsPairSequence(index))) {
      stop();
    } else if (index === length) {
      if (!loop) stop();
      else {
        resumeUntil = now + 670 / getSpeed();
        lastTime = 0;
      }
    }
    render();
  }

  function tick(now) {
    if (!playing) return;
    if (orbitFrame || resumeUntil > now) {
      lastTime = 0;
      frame = requestAnimationFrame(tick);
      return;
    }
    if (index === length) {
      index = 0;
      viewAtStart = 0;
      resumeUntil = 0;
      lastTime = 0;
      render();
    }
    const delta = lastTime ? (now - lastTime) * getSpeed() : 0;
    lastTime = now;
    if (arrivalElapsed !== null) {
      arrivalElapsed += delta;
      if (arrivalElapsed >= 560) finishTurn(now);
      if (playing) frame = requestAnimationFrame(tick);
      return;
    }
    const { cue, motion } = timing();
    const duration = cue + (reduced.matches && cue ? 0 : motion);
    const previousElapsed = elapsed;
    elapsed += delta;
    if (elapsed >= duration) {
      const hand = repetitions[index];
      const insideHand = hand && repetitions[index + 1] === hand && example.frames[index] === example.frames[index + 1];
      if (example.movie && !isFramingTurn(index) && !insideHand) {
        arrivalElapsed = 0;
        render();
      } else finishTurn(now);
    } else if (startsCornerSequence(index) && previousElapsed < cue && elapsed >= cue) {
      render();
    } else if (!reduced.matches && elapsed > cue) {
      draw(currentFraction());
    }
    if (playing) frame = requestAnimationFrame(tick);
  }

  function toggle() {
    if (orbitFrame && !playing) return;
    if (playing) {
      stop();
      render();
      return;
    }
    if (index === length) {
      if (example.movie) {
        jump(0);
        return;
      }
      index = 0;
      elapsed = 0;
      save();
    }
    if (!elapsed) {
      viewAtStart = index;
      const step = example.frames?.[index]?.step;
      if ((step === "three-slots" || step === "three-more-corners") && !isFramingTurn(index)) {
        elapsed = timing().cue;
      }
    }
    playing = true;
    render();
    frame = requestAnimationFrame(tick);
  }

  container.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-dim")) {
      dim = !dim;
      save();
      render();
    }
    const actions = { back: () => step(-1), forward: () => step(1),
      reset: () => jump(0), play: toggle, loop: () => { loop = !loop; save(); render(); } };
    actions[button.dataset.action]?.();
  });
  container.addEventListener("change", event => {
    if (event.target.matches("[data-view]")) {
      view = event.target.value;
      cameraOverride = view;
    }
    save();
    render();
  });
  render();
  return {
    stop: () => {
      stop();
      cancelAnimationFrame(orbitFrame);
      clearTimeout(previewTimer);
    },
    pause: () => { if (playing) toggle(); },
    seek: jump,
  };
}
