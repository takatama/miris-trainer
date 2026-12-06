import { IS, MIRIS, operation } from "../engine/cube.js";
import { cubeSvg, slotView } from "./diagram.js";
import { focusedPositions, workPositions } from "./fixtures.js";
import { icon } from "./ui.js";
import { ruby } from "./reading.js";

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
  return `<article class="player panel ${example.movie ? "movie-player" : example.workSlot ? "slot-player" : ""}" aria-label="キューブの操作見本">
    <div class="cube-stage">
      <div class="player-tools">
        <label class="view-label">${icon("eye")}<span class="sr-only">図を見る方向</span>
          <select data-view>${Object.entries(hasSlotView ? { slot: "スロット側", ...views } : views).map(([value, name]) =>
            `<option value="${value}" ${useView === value ? "selected" : ""}>${name}</option>`).join("")}</select>
        </label>
        ${n ? `<button type="button" class="dim-control" data-dim aria-pressed="${Boolean(saved?.dim)}" aria-label="動かす層を強調" title="動かす層を強調">${icon("layers")}</button>` : ""}
      </div>
      <div class="cube-art" data-diagram></div>
      <div class="cube-legend"><span data-slot-legend hidden><i class="legend-work"></i>${ruby("作業用スロット")}</span></div>
    </div>
    ${n ? `<div class="player-body">
      <div class="move-detail"><div data-instruction aria-live="polite"></div>${example.movie ? "" : '<div class="move-badge" data-notation></div>'}</div>
      <div class="player-actions">
        <button type="button" class="square" data-action="back" aria-label="1手戻る" title="1手戻る">${icon("skipBack")}</button>
        <button type="button" class="play-button" data-action="play">${icon("play")}<span>${example.movie ? ruby("この動きを見る") : "再生"}</span></button>
        <button type="button" class="square" data-action="forward" aria-label="1手進む" title="1手進む">${icon("skipNext")}</button>
        <button type="button" class="square" data-action="reset" aria-label="最初に戻る" title="最初に戻る">${icon("reset")}</button>
      </div>
      <div class="player-options">
        <span data-count></span>
        ${example.movie ? "" : `<button class="quiet" type="button" data-action="loop" aria-pressed="${Boolean(saved?.loop)}">${icon("repeat")}<span>繰り返す</span></button>`}
      </div>
    </div>` : ""}
  </article>`;
}

export function connectPlayer(container, example, saved, persist, onFrame, getSpeed = () => 1) {
  const diagram = container.querySelector("[data-diagram]");
  const states = [example.cube];
  for (const token of example.moves) states.push(states.at(-1).turn(token));
  const length = example.moves.length;
  const repetitions = repetitionFrames(example);
  let index = Math.max(0, Math.min(length, Math.trunc(saved?.index) || 0));
  let view = container.querySelector("[data-view]").value;
  let cameraOverride = saved?.cameraOverride ?? (example.workSlot || example.movie ? undefined : saved?.camera);
  let viewAtStart = index;
  let dim = Boolean(saved?.dim);
  let loop = !example.movie && Boolean(saved?.loop);
  let playing = false;
  let frame = 0;
  let elapsed = 0;
  let lastTime = 0;
  let resumeUntil = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function timing() {
    const group = repetitions[index];
    if (group && (example.movie || example.step)) {
      return { cue: index === group.start ? 1300 : 0, motion: 240 };
    }
    return { cue: 850, motion: example.movie ? 650 : 750 };
  }
  const currentFraction = () => {
    if (reduced.matches) return 0;
    const { cue, motion } = timing();
    const t = Math.max(0, Math.min(1, (elapsed - cue) / motion));
    return t * t * (3 - 2 * t);
  };
  const action = name => container.querySelector(`[data-action="${name}"]`);
  const save = () => persist({ index, cameraOverride, dim, loop });
  const draw = fraction => {
    const cube = states[index];
    const shot = example.frames?.[index];
    const positions = example.positions ?? focusedPositions(cube, shot?.focus ?? example.focus ?? []);
    const watchedSlot = shot && ["three-slots", "yellow-cross", "yellow-alignment"].includes(shot.step) ? shot.workSlot : null;
    const workSlot = watchedSlot ?? example.workSlot;
    const work = workPositions(cube, workSlot);
    // Keep the view steady during motion so the learner can see the cube turn.
    const anchor = playing || elapsed ? states[viewAtStart] : cube;
    const camera = view === "slot" ? slotView(workPositions(anchor, workSlot), example.view) : view;
    const showCue = !playing || timing().cue > 0;
    diagram.innerHTML = cubeSvg(cube, { view: camera, focus: positions, dim, token: example.moves[index], fraction, work, showCue });
    diagram.dataset.state = cube.key;
    diagram.dataset.index = index;
  };

  function render() {
    draw(currentFraction());
    const shot = example.frames?.[index];
    container.querySelector("[data-slot-legend]").hidden = !diagram.querySelector("[data-work-slot]");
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
      const wording = (shot?.reason ?? "全面完成")
        .replaceAll("右手の手順", "右の4手").replaceAll("左手の手順", "左の4手");
      instruction = group ? heading + `<span>${ruby(wording)}</span>` : ruby(wording);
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
    if (!example.movie) container.querySelector("[data-notation]").textContent = token ?? "✓";
    container.querySelector("[data-count]").textContent = `${index} / ${length} 手`;
    action("back").disabled = index === 0;
    action("forward").disabled = index === length;
    let playLabel = index === length ? "もう一度再生" : "再生";
    if (example.movie) playLabel = index === length ? "最初に戻る" : elapsed ? "続きを見る" : "この動きを見る";
    if (playing) playLabel = "一時停止";
    const playIcon = playing ? "pause" : example.movie && index === length ? "reset" : "play";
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

  function jump(next) {
    stop();
    elapsed = 0;
    index = Math.max(0, Math.min(length, next));
    save();
    render();
  }

  function tick(now) {
    if (!playing) return;
    if (resumeUntil > now) {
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
    const { cue, motion } = timing();
    const duration = cue + (reduced.matches && cue ? 0 : motion);
    if (lastTime) elapsed += (now - lastTime) * getSpeed();
    lastTime = now;
    if (elapsed >= duration) {
      index++;
      elapsed = 0;
      save();
      // Each observation frame points to the engine decision whose operation it animates.
      if (example.movie && example.frames[index] !== example.frames[index - 1]) {
        stop();
      } else if (index === length) {
        if (!loop) stop();
        else {
          resumeUntil = now + 670 / getSpeed();
          lastTime = 0;
        }
      }
      render();
    } else if (!reduced.matches && elapsed > cue) {
      draw(currentFraction());
    }
    if (playing) frame = requestAnimationFrame(tick);
  }

  function toggle() {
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
    if (!elapsed) viewAtStart = index;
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
    const actions = { back: () => jump(index - 1), forward: () => jump(index + 1),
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
  return { stop, pause: () => { if (playing) toggle(); }, seek: jump };
}
