import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { course, guides, practice, observation, observationScene } from "../src/trainer/fixtures.js";

import { runWatchAudit } from "./watch-ux-audit.js";
import { repetitionFrames } from "../src/trainer/player.js";

const [site = "http://127.0.0.1:4173/", debug = "http://127.0.0.1:9333", output = "/tmp/miris-browser-test"] = process.argv.slice(2).filter(argument => !argument.startsWith("--"));
await mkdir(output, { recursive: true });
const targets = await fetch(new URL("/json/list", debug)).then(response => response.json());
const tab = targets.find(target => target.type === "page");
const browser = await fetch(new URL("/json/version", debug)).then(response => response.json());

async function connect(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  const events = [];
  socket.addEventListener("message", event => {
    const message = JSON.parse(event.data);
    if (!message.id) {
      events.push(message);
      return;
    }
    const callbacks = pending.get(message.id);
    if (!callbacks) return;
    pending.delete(message.id);
    clearTimeout(callbacks.timeout);
    if (message.error) callbacks.reject(new Error(JSON.stringify(message.error)));
    else callbacks.resolve(message.result);
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Chromium command timed out: ${method}`));
      }, 10000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return { send, events, close: () => socket.close() };
}

const page = await connect(tab);
const cdp = await connect(browser);
const command = page.send;
const evalPage = async expression => {
  const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};

async function until(condition, message, attempts = 80) {
  for (let i = 0; i < attempts; i++) {
    if (await condition()) return;
    await pause(75);
  }
  assert.fail(message);
}

const locator = selector => `document.querySelector(${JSON.stringify(selector)})`;
const click = async selector => evalPage(`${locator(selector)}.click()`);
const read = async (selector, property = "textContent") => evalPage(property === "textContent" ? `{
  const copy = ${locator(selector)}?.cloneNode(true);
  copy?.querySelectorAll("rt").forEach(node => node.remove());
  copy?.textContent;
}` : `${locator(selector)}?.${property}`);
const index = () => evalPage('Number(document.querySelector("[data-diagram]").dataset.index)');
const select = async (selector, value) => evalPage(`{
  const field = ${locator(selector)};
  field.value = ${JSON.stringify(value)};
  field.dispatchEvent(new Event("change",{bubbles:true}));
}`);
const capture = async name => {
  await evalPage("new Promise(resolve => { window.scrollTo(0, 0); requestAnimationFrame(() => resolve()); })");
  const result = await command("Page.captureScreenshot", { format: "png", fromSurface: true });
  await writeFile(join(output, name + ".png"), Buffer.from(result.data, "base64"));
};
const go = async (hash, title) => {
  await command("Page.navigate", { url: new URL(`ja/${hash}`, site).href });
  await until(async () => (await read("h1")) === title && await evalPage(`document.querySelector("#trainer").dataset.route === ${JSON.stringify(hash)}`),
    `画面が表示されません: ${hash}`);
};
async function tap(selector) {
  const [x, y] = await evalPage(`{
    const target = ${locator(selector)};
    target.scrollIntoView({block:"center"});
    const rect = target.getBoundingClientRect();
    [rect.x + rect.width/2, rect.y + rect.height/2];
  }`);
  await command("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await command("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
async function size(width, height, mobile) {
  await command("Emulation.setDeviceMetricsOverride", { width, height, mobile, deviceScaleFactor: 1 });
  await command("Emulation.setTouchEmulationEnabled", { enabled: mobile });
}
async function checkWidth() {
  assert.ok(await evalPage("document.documentElement.scrollWidth <= innerWidth"), "横スクロール");
}
async function checkWorkSlot(label = "対象スロット") {
  assert.equal(await read("[data-slot-legend]"), label);
  assert.equal(await read("[data-slot-legend]", "hidden"), false);
  assert.ok(await evalPage(`{
    const svg = document.querySelector("[data-diagram] svg");
    const marks = [...svg.querySelectorAll("[data-work-slot]")].map(mark => mark.getBBox());
    const left = Math.min(...marks.map(mark => mark.x));
    const right = Math.max(...marks.map(mark => mark.x + mark.width));
    marks.length === 4 && Math.abs((left + right) / 2 - svg.viewBox.baseVal.width / 2) < 0.5;
  }`), "作業用スロットの破線がキューブの中央にある");
}
const playerDiagram = "[data-diagram]";
const moves = { back: "[data-action=back]", forward: "[data-action=forward]",
  play: "[data-action=play]", reset: "[data-action=reset]", loop: "[data-action=loop]" };

async function advanceTo(target) {
  await evalPage(`{
    const diagram = ${locator(playerDiagram)};
    const forward = ${locator(moves.forward)};
    for (let i = 0; Number(diagram.dataset.index) < ${target} && i < ${target}; i++) forward.click();
  }`);
}

async function run() {
  await command("Page.enable");
  await command("Runtime.enable");
  await command("Page.addScriptToEvaluateOnNewDocument", { source: `
    const originalContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...parameters) {
      return type.includes("webgl") ? null : originalContext.call(this, type, ...parameters);
    };
  ` });
  if (process.argv.includes("--audit")) {
    await runWatchAudit({ command, evalPage, site, until, size, output, strict: process.argv.includes("--strict") });
    return;
  }
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: output, eventsEnabled: true });
  await size(1440, 1000, false);
  await command("Page.navigate", { url: site });
  await until(async () => await evalPage('location.pathname.endsWith("/ja/") && !!document.querySelector("h1")'), "ルートの日本語教材への移動");
  await evalPage("localStorage.removeItem('miris-trainer-v1')");
  await command("Page.navigate", { url: new URL("ja/index.html", site).href });
  await until(async () => await evalPage('location.pathname.endsWith("/ja/index.html") && document.querySelector("#trainer")?.dataset.route === "#watch/1"'), "初めて開いたときは観戦を表示");
  await go("#watch/1", "そろうまで見てみよう");
  const movie = observation();
  await checkWidth();
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.key);
  assert.equal(await evalPage('document.querySelectorAll(".watch-rail [data-seek]:enabled").length'), 7);
  assert.equal(await read(".movie-player [data-view]", "outerHTML"), undefined);
  assert.equal(await read("[data-watch-goal]", "dataset.step"), "daisy");
  assert.equal(await read('[data-watch-goal] [data-sticker="U:U"]', "dataset.color"), "Y");
  await size(390, 844, true);
  const firstActions = [...new Set(movie.actionStarts)].slice(1, 16);
  for (const [i, start] of firstActions.entries()) {
    await advanceTo(start);
    const shot = movie.frames[start];
    assert.equal(await read("[data-watch-goal]", "dataset.step"), shot.step);
    assert.ok(await evalPage('!!document.querySelector("[data-diagram] [data-watch-focus], [data-watch-aux] [data-watch-focus]")'), shot.rule);
    if (shot.step === "daisy") {
      assert.equal(await read("[data-watch-aux]", "hidden"), true);
      await until(async () => !!await read("[data-diagram] [data-watch-destination]", "outerHTML"), shot.rule);
    }
    if (shot.step === "white-cross") {
      assert.equal(await read("[data-watch-aux]", "hidden"), true);
      await until(async () => !!await read('[data-diagram] [data-watch-destination-face="D"]', "outerHTML"),
        "白十字の行き先を同じ図で下面から示す");
    }
    if (i < 2 || shot.step === "white-cross" && start === movie.stages[1].start) {
      await capture(`mobile-watch-action-${i + 1}`);
    }
    if (shot.step === "three-slots") {
      await checkWorkSlot(shot.rule.startsWith("extract-") ? "取り出すスロット" : "対象スロット");
      assert.equal(await read("[data-watch-aux]", "hidden"), true);
      assert.ok(await read("[data-diagram] [data-watch-focus]", "outerHTML"), "注目ピースがスロットと同じ図にある");
    }
    if (shot.step === "three-slots" && start === movie.stages[2].start) {
      assert.ok(shot.rule.startsWith("insert-corner"), "STEP 3の最初は上段の白コーナーを入れる");
      assert.ok(shot.focus[0].position.includes("U"));
      assert.equal(await read("[data-slot-legend]"), "対象スロット");
      assert.ok((await read("[data-watch-goal]")).includes("上段で白いコーナーを探します"));
    }
    if (shot.step === "three-slots" && ["extract-edge", "insert-corner-left"].includes(shot.rule)) {
      const movedFace = shot.rule === "extract-edge" ? "R" : "L";
      const hand = repetitionFrames(movie).slice(start, start + shot.operations.length).find(Boolean);
      await advanceTo(hand.start);
      await checkWorkSlot(movedFace === "R" ? "取り出すスロット" : "対象スロット");
      assert.equal(await read("[data-diagram] [data-cue]", "dataset.direction"), movie.moves[hand.start]);
      assert.equal(await read("[data-watch-aux]", "hidden"), true);
      assert.ok(await read("[data-diagram] [data-watch-focus]", "outerHTML"));
      await capture(`mobile-watch-four-turns-${movedFace}`);
    }
    if (shot.rule.startsWith("pair-")) {
      const hand = repetitionFrames(movie).slice(start, start + shot.operations.length).find(Boolean);
      if (hand.start !== start) {
        assert.ok(await evalPage(`[...document.querySelectorAll("[data-watch-focus]")].every(
          sticker => sticker.dataset.sticker.split(":")[0].length === 2)`), "ペアを作る前はエッジに注目");
      }
      const scene = observationScene(movie.cube.apply(movie.moves.slice(0, start)), shot);
      if (scene.pairAlignment) {
        assert.ok(await read("[data-diagram] [data-watch-destination]", "outerHTML"));
        assert.equal(await read("[data-diagram] svg", "dataset.watchDestinationFace"), scene.pairAlignment[1]);
        assert.equal(await read("[data-diagram] svg", "dataset.watchPreview"), undefined);
        assert.match(await read("[data-instruction]"), /囲んだエッジを赤い印へ/);
      }
      await advanceTo(hand.start);
      if (hand.start !== start) {
        assert.equal(await read("[data-diagram] svg", "dataset.watchDestinationFace"), "U");
        assert.match(await read("[data-instruction]"), /コーナーを破線のスロットから赤い印へ上げ/);
        const marked = await evalPage(`[...document.querySelectorAll("[data-diagram] [data-watch-focus]")].map(
          sticker => sticker.dataset.sticker.split(":")[0])`);
        assert.ok(marked.length && marked.every(piece => piece.length === 3), "4手を回すときはコーナーに注目");
      }
    }
    await checkWidth();
  }
  await click(moves.reset);
  await click(moves.forward);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await tap(moves.play);
  const lowerEdge = firstActions[1];
  const cameraBusy = () => evalPage(`${locator(moves.play)}.getAttribute("aria-disabled") === "true"`);
  await until(async () => await index() === lowerEdge && await cameraBusy(), "下段の白エッジへ視点を動かす");
  const orbitStart = await read(playerDiagram, "innerHTML");
  await until(async () => await cameraBusy() && await read(playerDiagram, "innerHTML") !== orbitStart,
    "視点が回り込む途中の描画");
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, lowerEdge)).key);
  assert.equal(await read("[data-diagram] [data-cue]", "outerHTML"), undefined);
  await click(moves.play);
  await until(async () => !await cameraBusy(), "視点移動が終わる");
  assert.equal(await index(), lowerEdge, "次の手順の再生を始めない");
  assert.ok(await read("[data-diagram] [data-watch-focus]", "outerHTML"));
  assert.equal(await read("[data-watch-angle]", "hidden"), false);
  const sourceCue = "[data-diagram] [data-watch-preview=source]";
  const marker = "[data-diagram] [data-watch-destination]";
  assert.ok(await read(sourceCue, "outerHTML"));
  assert.equal(await read("[data-watch-aux]", "hidden"), true);
  assert.equal(await read(marker, "outerHTML"), undefined);
  const flashes = await evalPage(`${locator("[data-diagram] [data-watch-focus-ring]")}.getAnimations()[0].effect.getTiming().iterations`);
  assert.equal(flashes, 2);
  await until(cameraBusy, "枠が光ってから、同じキューブで行き先へ視点を動かす");
  assert.equal(await read(marker, "outerHTML"), undefined);
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, lowerEdge)).key);
  await until(async () => !await cameraBusy() && !!await read(marker, "outerHTML"), "視点が落ち着いてから行き先が現れる");
  const cueTiming = await evalPage(`{
    const marker = ${locator(marker)};
    const destination = marker.getAnimations()[0]?.effect.getTiming();
    const cone = marker.querySelector("[data-watch-cone]")?.getAnimations()[0]?.effect.getTiming();
    [destination?.delay, cone?.delay, cone?.iterations];
  }`);
  const [destinationDelay, floatDelay, floats] = cueTiming;
  assert.ok(destinationDelay === 0 && floatDelay > 0 && floats === 2, "到着後すぐ円錐が現れて2回浮く");
  assert.equal(await read("[data-watch-aux]", "hidden"), true);
  await size(320, 740, true);
  await checkWidth();
  await until(async () => await evalPage(`{
    const mark = document.querySelector(".movie-player [data-watch-destination]");
    Number(getComputedStyle(mark).opacity) === 1;
  }`), "円錐が現れる");
  await capture("mobile-320-watch-destination");
  await size(390, 844, true);
  await capture("mobile-watch-after-camera-orbit");
  const joined = movie.frames[lowerEdge];
  assert.equal(joined.rule, "half-from-bottom");
  assert.equal(joined.operations.length, 1);
  assert.ok(await read('.movie-player [data-watch-destination-face="U"]', "outerHTML"));
  const controlsOffset = () => evalPage(`{
    const player = document.querySelector(".movie-player").getBoundingClientRect();
    document.querySelector("[data-action=play]").getBoundingClientRect().top - player.top;
  }`);
  const mobileControls = await controlsOffset();
  await tap(moves.play);
  await until(async () => await read("[data-diagram] [data-cue]", "dataset.direction") === joined.operations[0].token,
    "同じ面を半回転1手で予告する");
  const joinedEnd = lowerEdge + joined.operations.length;
  await until(async () => await read(playerDiagram, "dataset.phase") === "arrival", "到達した盤面で一拍止まる");
  assert.equal(await read("[data-arrival-caption]"), "到達");
  assert.equal(await controlsOffset(), mobileControls, "スマートフォンで到達表示に切り替わってもボタンが動かない");
  assert.equal(await read(marker, "outerHTML"), undefined);
  assert.equal(await read("[data-diagram] [data-cue]", "outerHTML"), undefined);
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, joinedEnd)).key);
  await until(async () => await index() === joinedEnd, "半回転1手で白エッジが上段まで届く");
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, joinedEnd)).key);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await click(moves.back);
  await until(async () => !await cameraBusy(), "視覚効果を減らす設定では途中の回り込みを省く");
  await until(async () => !!await read(marker, "outerHTML"), "視覚効果を減らす設定で行き先を表示");
  assert.equal(await evalPage(`{
    const mark = document.querySelector(".movie-player [data-watch-destination]");
    getComputedStyle(mark).animationName;
  }`), "none", "視覚効果を減らす設定では行き先を静止表示");
  const whiteCross = movie.stages[1];
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await click(`.watch-rail [data-seek="${whiteCross.start}"]`);
  await until(async () => !await cameraBusy() && !!await read(sourceCue, "outerHTML"), "白十字の白エッジを先に見せる");
  assert.equal(await read(marker, "outerHTML"), undefined);
  await until(cameraBusy, "白十字の行き先へ回り込む");
  await until(async () => !await cameraBusy() && !!await read('[data-diagram] [data-watch-destination-face="D"]', "outerHTML"),
    "下面が見えてから赤い印を出す");
  assert.equal(await read("[data-watch-aux]", "hidden"), true);
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, whiteCross.start)).key);
  assert.ok(await read('[data-diagram] [data-sticker="D:D"]', "outerHTML"));
  assert.match(await read("[data-watch-alignment]"), /合わせるセンター/);
  await capture("mobile-watch-white-cross-destination");

  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const yellowCross = movie.stages[3];
  await click(`.watch-rail [data-seek="${yellowCross.start}"]`);
  const yellowMove = movie.frames.findIndex(frame =>
    frame.step === "yellow-cross" && frame.rule.endsWith("-with-space") && frame.focus[0]?.piece.includes("Y") &&
    frame.operations[0].token.startsWith("y"));
  await advanceTo(movie.actionStarts[yellowMove - 1]);
  await click(moves.play);
  await until(async () => await index() === yellowMove && await read(moves.play) === "この動きを見る", "次の判断の冒頭で止まる");
  const blockedMark = "[data-diagram] [data-watch-blocked]";
  await until(async () => !!await read(blockedMark, "outerHTML"), "黄色の先客を×で示す");
  assert.equal(await evalPage(`getComputedStyle(document.querySelector(${JSON.stringify(blockedMark)})).animationName`),
    "none", "視覚効果を減らす設定では×をすぐに表示する");
  assert.equal(await read(marker, "outerHTML"), undefined);
  assert.equal(await read("[data-watch-aux]", "hidden"), true);
  assert.ok((await read("[data-instruction]")).includes("×の場所"));
  await checkWorkSlot("作業用スロット");
  const blockedPosition = await evalPage(`${locator(blockedMark)}.getAttribute("transform")`);
  const beforeClearing = await read("[data-count]");
  await capture("mobile-yellow-cross-blocked");
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await click(moves.play);
  const clearAt = yellowMove + movie.frames[yellowMove].operations.findIndex(({ token }) => token.startsWith("U"));
  await until(async () => await index() === clearAt && await read("[data-diagram] [data-cue=face]", "outerHTML"),
    "持ち替えの再生を挟まず上段を回してよける");
  assert.equal(await read("[data-diagram] [data-cue=regrip]", "outerHTML"), undefined);
  assert.equal(await evalPage(`${locator(blockedMark)}.getAttribute("transform")`), blockedPosition);
  assert.equal(await read("[data-count]"), beforeClearing);
  await checkWorkSlot("作業用スロット");
  await until(async () => await index() > clearAt && !!await read(marker, "outerHTML"), "よけてから新しい黄色の行き先を示す");
  assert.equal(await read(blockedMark, "outerHTML"), undefined);
  await capture("mobile-yellow-cross-cleared");
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  const alignmentStage = movie.stages[4];
  await click(`.watch-rail [data-seek="${alignmentStage.start}"]`);
  assert.equal(await read("[data-watch-alignment] [data-match-pattern]", "dataset.matchPattern"), "opposite");
  assert.ok(await evalPage('document.querySelectorAll("[data-watch-alignment] [data-side-match]").length >= 4'));
  await checkWidth();
  await capture("mobile-watch-yellow-alignment");

  const sixthStage = movie.stages[5];
  await click(`.watch-rail [data-seek="${sixthStage.start}"]`);
  assert.equal(await index(), sixthStage.start);
  assert.equal(await read('[data-diagram] [data-sticker="U:U"]', "dataset.color"), "Y");
  assert.equal(await read("[data-diagram] [data-cue=regrip]", "dataset.direction"), "x2");
  assert.equal(await cameraBusy(), false);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await click(moves.play);
  const beforeFlip = await read(playerDiagram, "innerHTML");
  await until(async () => await index() === sixthStage.start && await read(playerDiagram, "innerHTML") !== beforeFlip,
    "キューブ全体を上下に入れ替える途中を表示する");
  await until(async () => await index() === sixthStage.start + 1 &&
    await read("[data-diagram] [data-cue=regrip]", "dataset.direction") === movie.moves[sixthStage.start + 1],
    "上下を入れ替えたあと、作業する角を手前へ向ける回転も見せる");
  const afterFlip = sixthStage.start + movie.frames[sixthStage.start].operations.length;
  await until(async () => await index() === afterFlip && await read(moves.play) === "この動きを見る", "上下を入れ替え終えたら止まる");
  assert.equal(await read('[data-diagram] [data-sticker="U:U"]', "dataset.color"), "W");
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, afterFlip)).key);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const placeAt = movie.frames.findIndex(shot => shot.rule.startsWith("place-yellow-"));
  const firstCornerTurn = repetitionFrames(movie).slice(placeAt).find(Boolean).start;
  await advanceTo(placeAt);
  assert.equal(await read("[data-slot-legend]", "hidden"), true);
  assert.ok(await read("[data-diagram] [data-watch-cone]", "outerHTML"));
  assert.ok(await read("[data-diagram] [data-watch-focus], [data-watch-aux] [data-watch-focus]", "outerHTML"));
  assert.ok((await read("[data-instruction]", "innerHTML")).includes("<ruby>回<rt>まわ</rt></ruby>して"));
  await capture("mobile-watch-corner-setup");
  const outline = () => evalPage(`[...document.querySelectorAll("[data-diagram] [data-work-slot]")].map(mark => mark.getAttribute("d"))`);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await click(moves.play);
  assert.equal(await read("[data-diagram] [data-watch-preview]", "outerHTML"), undefined, "コーナーの予告を再生時に繰り返さない");
  await click(moves.play);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await advanceTo(firstCornerTurn);
  await checkWorkSlot("作業位置");
  assert.equal(await read("[data-diagram] [data-watch-destination]", "outerHTML"), undefined);
  assert.ok((await read("[data-instruction]")).includes("持ち方はそのまま"));
  await capture("mobile-watch-corner-work-position");
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await click(moves.play);
  assert.deepEqual(await outline(), [], "再生を押したら作業位置を出し直さず回転を始める");
  assert.equal(await read("[data-slot-legend]", "hidden"), true);
  assert.equal(await evalPage('document.querySelector("[data-diagram]").getAnimations({ subtree: true }).length'), 0);
  for (const [offset, token] of ["U", "R", "U'", "R'"].entries()) {
    const turnIndex = firstCornerTurn + offset;
    await until(async () => await index() === turnIndex && !await cameraBusy(),
      `${token} の回転へ進む`);
    assert.equal(await read("[data-watch-turn]", "dataset.watchTurn"), token);
    assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, turnIndex)).key);
    const beforeTurn = await read(playerDiagram, "innerHTML");
    await until(async () => await index() === turnIndex && await read(playerDiagram, "innerHTML") !== beforeTurn,
      `${token} の回転途中を表示する`);
    assert.deepEqual(await outline(), [], "回転中に破線を出し直さない");
  }
  const cornerEnd = placeAt + movie.frames[placeAt].operations.length;
  await until(async () => await index() === cornerEnd, "右の4手の再生を終える");
  assert.equal(await read("[data-slot-legend]", "hidden"), true);
  await click(moves.reset);
  await size(1440, 1000, false);
  await capture("desktop-observation");
  const thirdStage = movie.stages[2];
  await click(`.watch-rail [data-seek="${thirdStage.start}"]`);
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, thirdStage.start)).key);
  assert.equal(await evalPage('Number(document.querySelector(".watch-rail [aria-current=step]").dataset.seek)'), thirdStage.start);
  assert.equal(await read("[data-watch-source]", "href"), "https://cube.rider.biz/#thCE");
  assert.equal(await read("[data-slot-legend]"), "対象スロット");
  await until(async () => !await cameraBusy(), "STEP3の視点が落ち着く");
  await checkWorkSlot();
  const chapterActionEnd = thirdStage.start + movie.frames[thirdStage.start].operations.length;
  const beforeAction = await read("[data-instruction]");
  assert.ok(beforeAction);
  assert.equal(await read(moves.play), "この動きを見る");
  assert.equal(await read(moves.loop), undefined);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const firstHand = repetitionFrames(movie).find(group => group?.start > thirdStage.start);
  const visibleBefore = Number.parseInt(await read("[data-count]"), 10);
  await click(moves.forward);
  assert.equal(await index(), firstHand.start, "1手進むで上段を回し、横の持ち替えを飛ばす");
  assert.equal(Number.parseInt(await read("[data-count]"), 10), visibleBefore + 1);
  await click(moves.back);
  assert.equal(await index(), thirdStage.start);
  assert.equal(Number.parseInt(await read("[data-count]"), 10), visibleBefore);
  await click(`.watch-rail [data-seek="${thirdStage.start}"]`);
  const cueState = () => evalPage(`{
    const diagram = document.querySelector("[data-diagram]");
    const guides = [...diagram.querySelectorAll("[data-watch-focus-ring], [data-work-slot], [data-cue]")];
    [guides.map(guide => guide.outerHTML), diagram.getAnimations({ subtree: true }).length];
  }`);
  await size(1440, 900, false);
  const desktopControls = await controlsOffset();
  const waitingCue = await cueState();
  assert.ok(waitingCue[0].length);
  assert.equal(waitingCue[1], 0, "待機中に同じ案内を点滅させない");
  assert.equal(await read("[data-diagram] [data-cue]", "dataset.direction"), movie.moves[thirdStage.start]);
  await click(moves.play);
  assert.equal((await cueState())[1], 0, "再生を押しても案内を点滅させない");
  assert.equal(await read("[data-diagram] [data-cue]", "outerHTML"), undefined, "表示済みの予告を繰り返さず、回転を始める");
  await until(async () => await read(playerDiagram, "dataset.phase") === "arrival", "位置合わせの到達を確認する");
  assert.deepEqual(await cueState(), [[], 0], "到達画面は盤面だけを見せる");
  assert.equal(await controlsOffset(), desktopControls, "長い説明を到達表示に切り替えてもボタンが動かない");
  assert.equal(await evalPage('getComputedStyle(document.querySelector("[data-instruction]")).visibility'), "hidden");
  await size(390, 844, true);
  await until(async () => await index() === firstHand.start &&
    await read("[data-diagram] [data-cue]", "dataset.direction") === movie.moves[firstHand.start],
    "位置合わせの到達後に4手を予告");
  await checkWorkSlot();
  assert.equal((await cueState())[1], 0, "次の手の案内は静止表示する");
  await pause(260);
  assert.equal(await read("[data-instruction]"), beforeAction, "再生を押しても操作の説明を保つ");
  await click(moves.play);
  assert.equal(await read(moves.play), "続きを見る");
  await click(moves.play);
  await until(async () => await index() === chapterActionEnd, "説明に対応する操作を一度に再生", 160);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves.slice(0, chapterActionEnd)).key);
  assert.equal(await read(moves.play), "この動きを見る");
  const nextInstruction = await read("[data-instruction]");
  assert.notEqual(nextInstruction, beforeAction);
  await pause(1100);
  assert.equal(await index(), chapterActionEnd, "次の説明を表示して待つ");
  assert.equal(await read("[data-instruction]"), nextInstruction);
  await click(moves.play);
  const pairStart = [...new Set(movie.actionStarts)].find(start => {
    const shot = movie.frames[start];
    return shot.rule.startsWith("pair-") && shot.operations.length > 4 && shot.operations[0].token.startsWith("U");
  });
  const pairHand = repetitionFrames(movie).slice(pairStart).find(Boolean);
  await click(`.watch-rail [data-seek="${thirdStage.start}"]`);
  await advanceTo(pairStart);
  await click(moves.play);
  await until(async () => await index() === pairHand.start && await read(moves.play) === "この動きを見る",
    "エッジを合わせてからコーナーの予告で待つ");
  assert.equal(await read("[data-diagram] svg", "dataset.watchDestinationFace"), "U");
  await click(moves.play);
  await until(async () => await index() === pairHand.start + 4 && await read(moves.play) === "この動きを見る",
    "別の再生でコーナーを上げて組にする");
  const seventhStage = movie.stages[6];
  await click(`.watch-rail [data-seek="${seventhStage.start}"]`);
  await pause(1100);
  assert.equal(await index(), seventhStage.start, "工程を選んだら説明を表示して待つ");
  assert.equal(await read(moves.play), "この動きを見る");
  await size(390, 844, true);
  await capture("mobile-observation");
  await checkWidth();
  const repeated = repetitionFrames(movie).find(group => group?.count > 1);
  assert.ok(repeated, "観戦のサンプルに連続する4手がある");
  const repeatedStage = movie.stages.find(stage => stage.start <= repeated.start && repeated.start < stage.end);
  await click(`.watch-rail [data-seek="${repeatedStage.start}"]`);
  await advanceTo(repeated.start);
  assert.equal(await read("[data-repetition]"), `× ${repeated.count}回`);
  assert.equal(await read("[data-repetition-progress]"), "1回目");
  await capture("mobile-observation-repetitions");
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await click(moves.play);
  if (repeatedStage.step !== "three-slots") {
    await pause(750);
    assert.equal(await index(), repeated.start, "回数を先に見せる");
  }
  await until(async () => await index() === repeated.start + 1, "4手の早送りを開始");
  await pause(400);
  assert.ok(await index() >= repeated.start + 2, "4手の途中に通常の予告を挟まない");
  await until(async () => await read("[data-repetition-progress]") === "2回目", "4手ごとに回数を進める");
  await click(moves.play);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await advanceTo(movie.moves.length - 1);
  await tap(moves.play);
  await until(async () => await index() === movie.moves.length, "最後の操作をタップで再生");
  assert.equal(await read(playerDiagram, "dataset.state"), movie.cube.apply(movie.moves).key);
  assert.equal(await read("[data-instruction]"), "全面完成");
  assert.equal(await read(moves.play), "最初に戻る");
  await click(moves.play);
  await pause(1000);
  assert.equal(await index(), 0, "最初の説明に戻り、再生を始めない");
  await click("[data-watch-next]");
  await until(async () => await read("#trainer", "dataset.route") === "#watch/2", "別のスクランブル");
  assert.equal(await read(playerDiagram, "dataset.state"), observation(1).cube.key);

  await size(1440, 1000, false);
  await go("#basics/pieces", "キューブの基礎");
  await capture("desktop-basics");
  await go("#daisy/middle", course[0].title);
  await click(moves.reset);
  await checkWidth();
  await capture("desktop-daisy");
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  const initialPath = await read(playerDiagram, "innerHTML");
  await click(moves.play);
  await pause(320);
  assert.equal(await read(playerDiagram, "innerHTML"), initialPath, "予告中は三角形を表示して面を止める");
  await until(async () => await index() === 0 && !(await evalPage('!!document.querySelector("[data-cue]")')), "3D回転の中間フレーム");
  await click(moves.reset);
  await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  await size(390, 844, true);
  await go("#three-slots/corner-up", course[2].title);
  await click(moves.reset);
  await checkWidth();
  assert.equal(await read("main .case-detail .original-link", "href"), "https://cube.rider.biz/#thCE");
  assert.ok(await evalPage('document.querySelectorAll("main ruby rt").length > 8'));
  await checkWorkSlot();
  await capture("mobile-step-3");
  assert.ok(await evalPage('document.querySelector("[data-diagram] svg").getBoundingClientRect().bottom < document.querySelector("[data-instruction]").getBoundingClientRect().bottom'));
  await tap(moves.forward);
  await until(async () => await index() === 1, "タッチで1手進む");
  assert.equal(await read(playerDiagram, "dataset.state"), course[2].cases.find(item => item.id === "corner-up").cube.turn("U2").key);
  await click(moves.back);
  assert.equal(await index(), 0);
  await select("[data-view]", "bottom");
  assert.ok(await evalPage('!!document.querySelector("[data-sticker=\\"D:D\\"]")'));
  await click("[data-dim]");
  assert.ok(await evalPage('!!document.querySelector("[data-diagram] [fill=\\"#8d9594\\"]")'));
  assert.equal(await read("[data-cue=face]", "dataset.cuePlacement"), "surface");
  assert.equal(await evalPage('document.querySelectorAll("[data-cue-sticker]").length'), 6);
  await select("[data-view]", "top");
  assert.equal(await read("[data-cue=face]", "dataset.cuePlacement"), "inset");
  assert.equal(await evalPage('document.querySelectorAll("[data-cue-sticker]").length'), 3);
  assert.equal(await evalPage('document.querySelectorAll("[data-cue=face] polygon").length'), 6);
  await capture("mobile-hidden-face");
  await tap("[data-open-settings]");
  assert.ok(await evalPage('document.querySelector("[data-settings]").open'));
  await select("[data-speed]", "1.25");
  await click("[data-close-settings]");
  assert.ok(!await evalPage('document.querySelector("[data-settings]").open'));
  await click(moves.play);
  await until(async () => await index() >= 1, "再生");
  await click(moves.play);
  const paused = await index();
  await pause(550);
  assert.equal(await index(), paused);
  await click(moves.play);
  await until(async () => await index() > paused, "一時停止からの再開");
  await select("[data-case-select]", "#three-slots/pair-in-left");
  await until(async () => await evalPage('location.hash === "#three-slots/pair-in-left" && document.querySelector("[data-diagram]")?.dataset.index === "0"'), "再生中の局面移動");
  await click(moves.forward);
  await command("Page.reload");
  await until(async () => await evalPage('performance.getEntriesByType("navigation")[0]?.type === "reload"') &&
    (await read("[data-count]"))?.startsWith("1 /"), "中断した局面と手数を復元");
  await click("[data-open-settings]");
  assert.equal(await read("[data-speed]", "value"), "1.25", "再生速度を別の局面と再読み込みで引き継ぐ");
  await click("[data-close-settings]");
  await click(moves.reset);
  assert.equal(await index(), 0);

  await go("#practice/is", "基本の回転手順");
  assert.equal(await read("[data-repetition]"), "× 1回");
  assert.equal(await read("[data-cue=face]", "dataset.cuePlacement"), "surface");
  assert.ok(await read('[data-cue-sticker="UF:F"] polygon', "outerHTML"));
  await capture("mobile-upper-layer-left");

  await go("#daisy/middle", course[0].title);
  await click(moves.reset);
  await click(moves.loop);
  await click(moves.play);
  await until(async () => await index() === 1, "ループの1周目");
  await until(async () => await index() === 0, "自動で同じ操作に戻る");
  assert.equal(await evalPage("location.hash"), "#daisy/middle");
  await click(moves.play);
  await click(moves.loop);
  await click(moves.reset);
  await capture("mobile-daisy");

  for (const width of [320, 390, 768, 1024]) {
    await size(width, width < 500 ? 844 : 1000, width < 500);
    for (const [section, examples, title] of [["basics", guides, "キューブの基礎"], ["practice", practice, "基本の回転手順"],
      ...course.map(chapter => [chapter.id, width === 390 ? chapter.cases : chapter.cases.slice(0, 1), chapter.title])]) {
      for (const example of examples) {
        await go(`#${section}/${example.id}`, title);
        await checkWidth();
        const expected = example.cube.apply(example.moves).key;
        await evalPage(`{
          const next = ${locator(moves.forward)};
          if (next) {
            ${locator(moves.reset)}.click();
            for (let i = 0; i < ${example.moves.length}; i++) next.click();
          }
        }`);
        assert.equal(await read(playerDiagram, "dataset.state"), expected, example.id);
      }
    }
  }

  await size(390, 844, true);
  await go("#review", "手元のキューブと見比べる");
  await click('.review-entry:nth-child(5) summary');
  await click('a[href="#yellow-alignment/opposite"]');
  await until(async () => await read("h1") === course[4].title, "復習から局面への移動");
  assert.ok(await evalPage('document.querySelectorAll(".comparison a").length === 2'));

  for (const chapter of course) {
    await go(`#${chapter.id}/goal`, chapter.title);
    await click("[data-complete]");
  }
  await until(async () => await read("h1") === "全面完成、おめでとう！", "全ステップを完了");
  assert.equal(await evalPage("JSON.parse(localStorage.getItem('miris-trainer-v1')).done.length"), 7);

  for (const id of ["practice", ...course.map(chapter => chapter.id)]) {
    await go(`#sheets/${id}`, "手順カード");
    await checkWidth();
    assert.ok((await read(".sheet-paper footer .original-link", "href")).startsWith("https://cube.rider.biz/#"));
    await click("[data-download]");
    await until(async () => (await read("[data-sheet-status]"))?.includes("保存を開始"), `PNG生成: ${id}`, 240);
    await until(() => {
      const download = cdp.events.find(item => item.method === "Browser.downloadWillBegin" &&
        item.params.suggestedFilename === `miris-${id}.png`);
      return download && cdp.events.some(item => item.method === "Browser.downloadProgress" &&
        item.params.guid === download.params.guid && item.params.state === "completed");
    }, `PNGダウンロード: ${id}`);
    await until(async () => {
      try {
        return (await readFile(join(output, `miris-${id}.png`))).readUInt32BE(16) === 1080;
      } catch { return false; }
    }, `PNG保存: ${id}`);
  }

  await go("#sheets/daisy", "手順カード");
  const pdf = await command("Page.printToPDF", { printBackground: true, preferCSSPageSize: true });
  await writeFile(join(output, "miris-daisy.pdf"), Buffer.from(pdf.data, "base64"));
  await evalPage('document.documentElement.lang = "en"');
  await go("#watch/1", "そろうまで見てみよう");
  await click(`.watch-rail [data-seek="${alignmentStage.start}"]`);
  assert.match(await read("[data-watch-alignment]"), /Two opposite matches/);
  assert.match(await read("[data-watch-motion]"), /Right-hand sequence/);
  await size(320, 740, true);
  await checkWidth();
  await evalPage('document.documentElement.lang = "ja"');
  const exceptions = page.events.filter(message => message.method === "Runtime.exceptionThrown");
  assert.deepEqual(exceptions, [], "ブラウザの実行時例外");
  console.log("Chromium: 320/390/768/1024/1440px、観戦と工程移動、全教材例、タッチ、再開、完了、PNG 8件、PDF、WebGL無効で成功");
}

try {
  await run();
} finally {
  page.close();
  cdp.close();
}
