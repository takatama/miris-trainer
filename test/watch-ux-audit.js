import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { observation, observationCount, observationScene } from "../src/trainer/fixtures.js";

// Installed before the app so each turn can be sampled deterministically.
export function installWatchAudit() {
  let now = 1000;
  let handle = 0;
  const callbacks = new Map();
  requestAnimationFrame = callback => {
    callbacks.set(++handle, callback);
    return handle;
  };
  cancelAnimationFrame = id => callbacks.delete(id);
  function frame() {
    now += 48;
    const queue = [...callbacks.keys()];
    for (const id of queue) {
      const callback = callbacks.get(id);
      callbacks.delete(id);
      callback?.(now);
    }
  }

  window.auditWatch = plan => {
    const player = document.querySelector(".movie-player");
    const diagram = player.querySelector("[data-diagram]");
    const play = player.querySelector("[data-action=play]");
    const index = () => Number(diagram.dataset.index);
    const busy = () => play.getAttribute("aria-disabled") === "true";
    const playing = () => Boolean(play.textContent.includes("一時停止"));
    const guide = () => diagram.querySelector("[data-watch-preview]");
    const pulse = () => diagram.getAnimations({ subtree: true }).some(animation =>
      ["watch-source-pulse", "watch-cone-float"].includes(animation.animationName));
    const offset = () => play.getBoundingClientRect().top - player.getBoundingClientRect().top;
    const stickers = () => [...diagram.querySelectorAll("[data-sticker]")]
      .map(sticker => sticker.getAttribute("d")).join("|");
    const findings = [];
    const errors = [];
    const check = (condition, message, turn = index()) => {
      if (!condition) errors.push({ turn, message });
    };
    const warn = (rule, detail, turn = index()) => findings.push({ turn, rule, detail });

    // This audit samples layer motion with a virtual clock. The regular browser
    // suite separately checks the real timing of the CSS cue and camera orbit.
    function settlePreview() {
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; busy() && i < 30; i++) frame();
        if (guide()?.dataset.watchPreview !== "source") break;
        diagram.dispatchEvent(new AnimationEvent("animationend", { animationName: "watch-source-pulse" }));
      }
      check(!busy(), "予告の視点が定まらない");
    }

    document.querySelector(`[data-seek="${plan.start}"]`).click();
    const observed = new Set();
    const hiddenTurns = new Set();
    let decisions = 0;
    let arrivals = 0;
    while (index() < plan.end && decisions++ < plan.turns.length) {
      settlePreview();
      const start = index();
      const beforePress = offset();
      const expectedDestination = plan.turns[start - plan.start]?.destinationFace;
      if (expectedDestination) {
        const mark = document.querySelector(`.movie-player [data-watch-destination-face="${expectedDestination}"] [data-watch-destination]`);
        const bounds = mark?.getBoundingClientRect();
        if (!bounds?.width || bounds.left < 0 || bounds.right > innerWidth) {
          warn("予告の行き先が画面内に見えない", expectedDestination, start);
        }
      }
      if (["three-slots", "yellow-cross"].includes(plan.step)) {
        const marks = [...diagram.querySelectorAll("[data-work-slot]")].map(mark => mark.getBBox());
        if (marks.length) {
          const left = Math.min(...marks.map(mark => mark.x));
          const right = Math.max(...marks.map(mark => mark.x + mark.width));
          const { x, width } = diagram.querySelector("svg").viewBox.baseVal;
          if (marks.length < 4 || Math.abs((left + right) / 2 - (x + width / 2)) > 1) {
            warn("作業用スロットが中央に見えない", `枠 ${marks.length} 個`, start);
          }
        }
      }
      const cue = guide()?.dataset.watchPreview;
      const previewPulses = pulse();
      play.click();
      const afterPress = offset();
      if (Math.abs(afterPress - beforePress) > 2) {
        warn("再生を押した瞬間にボタンが移動", `${Math.round(afterPress - beforePress)} px`, start);
      }
      if (cue && previewPulses && cue === guide()?.dataset.watchPreview && pulse()) {
        warn("予告で見せた点滅を再生時に繰り返す", cue, start);
      }

      let lastTurn = -1;
      let lastBoard;
      let lastOffset = afterPress;
      for (let ticks = 0; playing() && ticks < 450; ticks++) {
        const turn = index();
        const arrived = diagram.dataset.phase === "arrival";
        const entry = plan.turns[turn - plan.start];
        if (!entry) break;
        if (turn !== lastTurn || lastBoard === undefined) {
          lastTurn = turn;
          lastBoard = stickers();
          if (!arrived) check(diagram.dataset.state === entry.before, "回転前の盤面が手順と一致しない", turn);
        } else if (!arrived && stickers() !== lastBoard) {
          observed.add(turn);
        }
        if (diagram.dataset.phase === "motion" && entry.face && !hiddenTurns.has(turn) &&
            !diagram.querySelector(`[data-sticker="${entry.face}:${entry.face}"]`)) {
          hiddenTurns.add(turn);
          warn("回す面が主図の奥に隠れている", entry.face, turn);
        }
        const previousPhase = diagram.dataset.phase;
        frame();
        if (diagram.dataset.phase === "arrival" && previousPhase !== "arrival") {
          arrivals++;
          check(diagram.dataset.state === entry.after, "到達盤面が手順と一致しない", turn);
          check(!diagram.querySelector("[data-cue], [data-watch-destination], [data-watch-blocked], [data-watch-focus], [data-work-slot]"),
            "到達盤面に予告の印が残っている", turn);
        }
        if (index() !== turn || previousPhase !== diagram.dataset.phase) {
          const nextOffset = offset();
          if (Math.abs(nextOffset - lastOffset) > 2 && index() < plan.end &&
              (index() === turn || plan.turns[index() - plan.start]?.sameDecision)) {
            warn("動作中にボタンが移動", `${Math.round(nextOffset - lastOffset)} px`, turn);
          }
          lastOffset = nextOffset;
        }
      }
      check(!playing(), "操作が終わっても次の入力を待たない", start);
      if (playing() || index() <= start) {
        check(false, "操作が進まない", start);
        break;
      }
      check(diagram.dataset.state === (plan.turns[index() - plan.start]?.before ?? plan.final),
        "操作後の盤面が手順と一致しない");
      if (document.documentElement.scrollWidth > innerWidth) warn("横にはみ出す", `${innerWidth} px`);
    }

    for (const [i, turn] of plan.turns.entries()) {
      check(turn.framing || observed.has(plan.start + i), "回転の途中を描画していない", plan.start + i);
    }
    check(index() === plan.end, "工程の終わりまで進んでいない");
    return { findings, errors, decisions, arrivals, animated: observed.size };
  };
}

export async function runWatchAudit({ command, evalPage, site, until, size, output, strict }) {
  await command("Page.addScriptToEvaluateOnNewDocument", { source: `(${installWatchAudit})()` });
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const coverage = [];
  const findings = [];
  const errors = [];
  for (const [width, samples] of [[390, observationCount], [320, 1], [1440, 1]]) {
    await size(width, 960, width < 650);
    for (let sample = 0; sample < samples; sample++) {
      const url = new URL(`ja/?ux-audit=${width}-${sample + 1}#watch/${sample + 1}`, site);
      await command("Page.navigate", { url: url.href });
      await until(async () => await evalPage(`typeof auditWatch === "function" && location.href === ${JSON.stringify(url.href)} &&
        !!document.querySelector(".movie-player [data-diagram] svg")`), "観戦監査のページが開かない");
      const movie = observation(sample);
      const states = [movie.cube];
      for (const token of movie.moves) states.push(states.at(-1).turn(token));
      for (const stage of movie.stages.filter(stage => stage.end > stage.start)) {
        const turns = movie.moves.slice(stage.start, stage.end).map((token, offset) => {
          const index = stage.start + offset;
          const framing = token.startsWith("y") && ["three-slots", "yellow-cross"].includes(stage.step);
          const sameDecision = movie.frames[index] === movie.frames[index - 1];
          const scene = sameDecision ? null : observationScene(states[index], movie.frames[index]);
          const destinationFace = scene?.detour ? undefined : (scene?.destination ?? scene?.cornerSetup?.destination ??
            scene?.pairAlignment ?? scene?.pairCorner)?.[1];
          const face = /^[UDFBRL]/.test(token) ? token[0] : undefined;
          return { before: states[index].key, after: states[index + 1].key, face, framing, sameDecision, destinationFace };
        });
        const plan = { step: stage.step, start: stage.start, end: stage.end, turns, final: states[stage.end].key };
        const result = await evalPage(`auditWatch(${JSON.stringify(plan)})`);
        const context = { width, scramble: sample + 1, step: stage.step };
        const reproduce = item => ({ ...context, ...item, cue: movie.frames[item.turn]?.rule, token: movie.moves[item.turn] });
        findings.push(...result.findings.map(reproduce));
        errors.push(...result.errors.map(reproduce));
        coverage.push({ ...context, turns: turns.length, decisions: result.decisions, arrivals: result.arrivals, animated: result.animated });
      }
    }
  }
  const reportPath = join(output, "watch-ux-audit.json");
  await writeFile(reportPath, JSON.stringify({ coverage, errors, findings }, null, 2) + "\n");
  console.log(`観戦UX監査: ${coverage.length} 工程、${coverage.reduce((sum, row) => sum + row.animated, 0)} 回転、${errors.length} 件の検証エラー、${findings.length} 件の要確認`);
  console.log(reportPath);
  assert.equal(errors.length, 0, JSON.stringify(errors.slice(0, 8), null, 2));
  if (strict) assert.equal(findings.length, 0, JSON.stringify(findings.slice(0, 8), null, 2));
}
