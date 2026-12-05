import { operation } from "../engine/cube.js";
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

export function playerMarkup(example, saved) {
  const n = example.moves.length;
  const initialView = example.workSlot ? slotView(workPositions(example.cube, example.workSlot), example.view) : example.view;
  const useView = saved?.camera ?? initialView ?? "front";
  return `<article class="player panel ${example.movie ? "movie-player" : ""}" aria-label="キューブの操作見本">
    <div class="cube-stage">
      <div class="player-tools">
        <label class="view-label">${icon("eye")}<span class="sr-only">図を見る方向</span>
          <select data-view>${Object.entries((example.workSlot || example.movie) ? { ...views, slot: "スロット側" } : views).map(([value, name]) =>
            `<option value="${value}" ${useView === value ? "selected" : ""}>${name}</option>`).join("")}</select>
        </label>
        ${n ? `<button type="button" class="dim-control" data-dim aria-pressed="${Boolean(saved?.dim)}" aria-label="動かす層を強調" title="動かす層を強調">${icon("layers")}</button>` : ""}
      </div>
      <div class="cube-art" data-diagram></div>
      <div class="cube-legend"><span data-slot-legend hidden><i class="legend-work"></i>${ruby(example.slotLabel ?? "作業用スロット")}</span></div>
    </div>
    ${n ? `<div class="player-body">
      <div class="move-detail"><div data-instruction aria-live="polite"></div>${example.movie ? "" : '<div class="move-badge" data-notation></div>'}</div>
      <div class="player-actions">
        <button type="button" class="square" data-action="back" aria-label="1手戻る" title="1手戻る">${icon("skipBack")}</button>
        <button type="button" class="play-button" data-action="play">${icon("play")}<span>再生</span></button>
        <button type="button" class="square" data-action="forward" aria-label="1手進む" title="1手進む">${icon("skipNext")}</button>
        <button type="button" class="square" data-action="reset" aria-label="最初に戻る" title="最初に戻る">${icon("reset")}</button>
      </div>
      <div class="player-options">
        <span data-count></span>
        <button class="quiet" type="button" data-action="loop" aria-pressed="${Boolean(saved?.loop)}">${icon("repeat")}<span>繰り返す</span></button>
        <label class="speed-label"><span class="sr-only">再生速度</span><select data-speed>
          <option value="1.35" ${saved?.speed === 1.35 ? "selected" : ""}>ゆっくり</option>
          <option value="1" ${!saved?.speed || saved.speed === 1 ? "selected" : ""}>標準</option>
          <option value=".72" ${saved?.speed === .72 ? "selected" : ""}>速め</option>
        </select></label>
      </div>
    </div>` : ""}
  </article>`;
}

export function connectPlayer(container, example, saved, persist, onFrame) {
  const diagram = container.querySelector("[data-diagram]");
  const states = [example.cube];
  for (const token of example.moves) states.push(states.at(-1).turn(token));
  const length = example.moves.length;
  let index = Math.max(0, Math.min(length, Math.trunc(saved?.index) || 0));
  let view = container.querySelector("[data-view]").value;
  let dim = Boolean(saved?.dim);
  let loop = Boolean(saved?.loop);
  let speed = saved?.speed ?? 1;
  let playing = false;
  let frame = 0;
  let elapsed = 0;
  let lastTime = 0;
  let resumeUntil = 0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const durationFor = () => (reduced.matches ? 420 : example.movie ? 790 : 1180) * speed;
  const action = name => container.querySelector(`[data-action="${name}"]`);
  const save = () => persist({ index, camera: view, dim, loop, speed });
  const draw = fraction => {
    const cube = states[index];
    const shot = example.frames?.[index];
    const positions = example.positions ?? focusedPositions(cube, shot?.focus ?? example.focus ?? []);
    const watchedSlot = shot && ["three-slots", "yellow-cross", "yellow-alignment"].includes(shot.step) ? shot.workSlot : null;
    const work = workPositions(cube, watchedSlot ?? example.workSlot);
    const camera = view === "slot" ? slotView(work, example.view) : view;
    diagram.innerHTML = cubeSvg(cube, { view: camera, focus: positions, dim, token: example.moves[index], fraction, work });
    diagram.dataset.state = cube.key;
    diagram.dataset.index = index;
  };

  function render() {
    draw(0);
    const shot = example.frames?.[index];
    const label = container.querySelector("[data-slot-legend]");
    label.hidden = !example.workSlot && !diagram.querySelector("[data-work-slot]");
    if (example.movie && shot) {
      label.innerHTML = `<i class="legend-work"></i>${ruby(shot.step === "three-slots" ? "対象スロット" : "作業用スロット")}`;
    }
    onFrame?.(index);
    if (!length) return;
    const token = example.moves[index];
    const detail = token ? moveWords(token) : null;
    const caption = container.querySelector("[data-instruction]");
    if (example.movie) {
      const wording = (shot?.reason ?? "全面完成")
        .replaceAll("右手の手順", "右の4手").replaceAll("左手の手順", "左の4手");
      if (caption.dataset.wording !== wording) {
        caption.dataset.wording = wording;
        caption.innerHTML = ruby(wording);
      }
    } else {
      caption.innerHTML = detail ? `<strong>${ruby(detail.name)}<small>${ruby(detail.direction)}</small></strong><span>${ruby(detail.tip)}</span>` :
        "<strong>操作完了</strong><span>実物を観察し、説明の確認ポイントと比べましょう。</span>";
      container.querySelector("[data-notation]").textContent = token ?? "✓";
    }
    container.querySelector("[data-count]").textContent = `${index} / ${length} 手`;
    action("back").disabled = index === 0;
    action("forward").disabled = index === length;
    action("play").innerHTML = `${icon(playing ? "pause" : "play")}<span>${playing ? "一時停止" : index === length ? "もう一度再生" : "再生"}</span>`;
    action("loop").setAttribute("aria-pressed", String(loop));
    container.querySelector("[data-dim]").setAttribute("aria-pressed", String(dim));
  }

  function stop() {
    playing = false;
    cancelAnimationFrame(frame);
    lastTime = 0;
    resumeUntil = 0;
  }

  function jump(next, continuePlaying = false) {
    stop();
    elapsed = 0;
    index = Math.max(0, Math.min(length, next));
    save();
    render();
    if (continuePlaying && index < length) toggle();
  }

  function tick(now) {
    if (!playing) return;
    if (resumeUntil > now) {
      frame = requestAnimationFrame(tick);
      return;
    }
    if (index === length) {
      index = 0;
      resumeUntil = 0;
      lastTime = 0;
      render();
    }
    const duration = durationFor();
    if (lastTime) elapsed += now - lastTime;
    lastTime = now;
    if (elapsed >= duration) {
      index++;
      elapsed = 0;
      save();
      if (index === length) {
        if (!loop) stop();
        else {
          resumeUntil = now + 670 * speed;
          lastTime = 0;
        }
      }
      render();
    } else if (!reduced.matches && elapsed > duration * .30) {
      const t = Math.min(1, (elapsed / duration - .30) / .70);
      draw(t * t * (3 - 2 * t));
    }
    if (playing) frame = requestAnimationFrame(tick);
  }

  function toggle() {
    if (playing) {
      stop();
      render();
      if (elapsed && !reduced.matches) {
        const t = Math.max(0, (elapsed / durationFor() - .30) / .70);
        draw(t * t * (3 - 2 * t));
      }
      return;
    }
    if (index === length) {
      index = 0;
      elapsed = 0;
      save();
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
    const actions = { back: () => jump(index - 1), forward: () => jump(index + 1),
      reset: () => jump(0), play: toggle, loop: () => { loop = !loop; save(); render(); } };
    actions[button.dataset.action]?.();
  });
  container.addEventListener("change", event => {
    if (event.target.matches("[data-view]")) view = event.target.value;
    if (event.target.matches("[data-speed]")) speed = Number(event.target.value);
    save();
    render();
  });
  render();
  return { stop, seek: next => jump(next, playing) };
}
