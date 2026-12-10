import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as poll } from "node:timers/promises";
import { createServer } from "vite";
import { Cube, inverse } from "../src/engine/cube.js";
import { scramble } from "../src/engine/scramble.js";
import { expand, faceAt, facePairs, hasIntroduction, prepare, promptLimit, shortest, verifyCampaign } from "../src/scenarios/model.js";
import { scenarioSave } from "../vite.config.js";

const campaign = JSON.parse(await readFile(new URL("../src/scenarios/campaign.json", import.meta.url)));
const fixtures = verifyCampaign(campaign);
const studioFixture = fixtures.find(({quest}) => quest.id === "spot-edge");
const sizes = [[375, 620], [390, 844]];
const profile = await mkdtemp(join(tmpdir(), "miris-mobile-"));
const savedPath = join(profile,"campaign.json");
const server = await createServer({
  configFile:false, plugins:[scenarioSave(savedPath)],
  server:{host:"127.0.0.1",hmr:false}, logLevel:"warn",
});
await server.listen();
const site = server.resolvedUrls.local[0];
const browser = spawn(process.env.CHROMIUM || "chromium", [
  "--headless", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking",
  "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
], { stdio: "ignore" });
const exited = new Promise(resolve => { browser.once("error", resolve); browser.once("exit", resolve); });

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const events = [];
  let id = 0;
  socket.addEventListener("message", ({data}) => {
    const response = JSON.parse(data);
    if (response.id) pending.get(response.id)?.(response);
    else events.push(response);
  });
  return new Promise((resolve, reject) => {
    socket.addEventListener("error", reject, {once:true});
    socket.addEventListener("open", () => resolve({
      events, close: () => socket.close(),
      send(method, params = {}) {
        return new Promise((resolve, reject) => {
          const index = ++id;
          const timeout = setTimeout(() => {
            pending.delete(index);
            reject(new Error(`CDP timeout: ${method}`));
          }, 10000);
          pending.set(index, ({error, result}) => {
            pending.delete(index);
            clearTimeout(timeout);
            if (error) reject(new Error(`${method}: ${error.message}`));
            else resolve(result);
          });
          socket.send(JSON.stringify({id:index, method, params}));
        });
      },
    }), {once:true});
  });
}

async function until(fn, label) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const value = await fn();
    if (value) return value;
    await poll(35);
  }
  throw new Error(`Timed out: ${label}`);
}

let cdp;
try {
  const port = await until(async () => {
    try { return (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; }
    catch { return null; }
  }, "Chromium DevTools port");
  const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json());
  cdp = await connect(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await cdp.send("Runtime.enable");
  await cdp.send("Page.enable");
  await cdp.send("Log.enable");
  await cdp.send("Emulation.setTouchEmulationEnabled", {enabled:true, maxTouchPoints:1});
  // CDP installs the clock before application code on every navigation. Each
  // advance runs requestAnimationFrame callbacks at the supplied frame times.
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {source:`
    let now = 0, nextFrame = 0;
    const frames = new Map();
    performance.now = () => now;
    window.requestAnimationFrame = callback => { frames.set(++nextFrame, callback); return nextFrame; };
    window.cancelAnimationFrame = id => frames.delete(id);
    window.advanceHarnessClock = async (steps, milliseconds) => {
      for (let i = 0; i < steps; i++) {
        now += milliseconds;
        const batch = [...frames.values()];
        frames.clear();
        for (const callback of batch) callback(now);
        await Promise.resolve();
      }
    };
  `});
  const evaluate = async expression => {
    const result = await cdp.send("Runtime.evaluate", {expression, returnByValue:true, awaitPromise:true});
    assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
    return result.result.value;
  };
  async function touchPoint(point, times = 1) {
    for (let i = 0; i < times; i++) {
      await cdp.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[point]});
      await cdp.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
    }
  }
  const tap = async (selector, times = 1) => {
    const point = await evaluate(`(() => {
      const node=document.querySelector(${JSON.stringify(selector)});
      if (!node) return null;
      const bounds=node.getBoundingClientRect();
      if(bounds.bottom>innerHeight || bounds.top<0) node.scrollIntoView({block:"nearest"});
      const {x,y,width,height}=node.getBoundingClientRect();
      const hit=document.elementFromPoint(x+width/2,y+height/2);
      return hit && (hit === node || node.contains(hit)) ? {x:x+width/2,y:y+height/2} : null;
    })()`);
    if (!point) {
      const detail = await evaluate(`(() => {
        const node=document.querySelector(${JSON.stringify(selector)});
        const box=node?.getBoundingClientRect();
        return {quest:document.querySelector('[data-game]')?.dataset.quest, box:box?.toJSON(),
          hit:box && document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.outerHTML.slice(0,200)};
      })()`);
      assert.fail(`Unreachable touch target: ${selector} ${JSON.stringify(detail)}`);
    }
    await touchPoint(point,times);
  };
  const advance = (frames = 30, ms = 100) => evaluate(`advanceHarnessClock(${frames},${ms})`);
  const select = (attribute, value) => `[data-${attribute}=${JSON.stringify(String(value))}]`;
  const state = () => evaluate("({...document.querySelector('[data-game]').dataset})");
  const navigate = async (path, ready = "[data-game]") => {
    await cdp.send("Page.navigate", {url:new URL(path, site).href});
    await until(() => evaluate(`Boolean(document.querySelector(${JSON.stringify(ready)}))`).catch(() => false), ready);
  };
  async function reload() {
    const before = await evaluate("performance.timeOrigin");
    await cdp.send("Page.reload");
    await until(async () => {
      try { return await evaluate("performance.timeOrigin !== " + before + " && Boolean(document.querySelector('[data-game]'))"); }
      catch { return false; }
    }, "new game document after reload");
  }
  async function introduction(quest) {
    if (quest.guide?.quiz) {
      const trainingBoard = (await state()).board;
      for (const [index,question] of quest.guide.quiz.entries()) {
        assert.equal(await evaluate("document.querySelector('[data-quiz-step]').textContent"),`判断 ${index+1} / 2`);
        const diagramBefore = await evaluate("document.querySelector('[data-quiz-board]').innerHTML");
        await tap(select("quiz-answer",1-question.answer));
        assert.equal(await evaluate("document.querySelector('[data-quiz-feedback]').textContent"),question.tip);
        assert.equal(await evaluate("document.querySelector('[data-quiz-board]').innerHTML"),diagramBefore);
        await tap(select("quiz-answer",question.answer));
      }
      assert.equal((await state()).board,trainingBoard,"quiz feedback keeps the playable board unchanged");
      await tap("[data-quiz-demo]");
    }
    const info = () => evaluate(`(() => {
      const card=document.querySelector('[data-intro]');
      if (!card || card.closest('[hidden]')) return null;
      const board=card.querySelector('[data-demo-board]');
      if (!board) return {phase:card.dataset.phase};
      const marks=type=>[...board.querySelectorAll('[data-piece-mark="'+type+'"]')].map(mark=>mark.dataset.markedSticker);
      const stickers=[...board.querySelectorAll('[data-sticker]')].map(node=>[node.dataset.sticker,node.dataset.color,node.getAttribute('d')]);
      return {phase:card.dataset.phase,svg:board?.querySelector('svg')?.innerHTML,
        source:marks('source'),destination:marks('destination'),stickers,
        model:Boolean(card.querySelector('.mg-intro-goal svg')),
        whiteUnder:Boolean(card.querySelector('[data-underside] [data-sticker$=":D"][data-color="W"][data-watch-focus]')),
        slot:Boolean(board.querySelector('[data-work-slot]')),
        disabled:card.querySelector('[data-start-intro]').disabled,
        onScreen:card.getBoundingClientRect().bottom<=innerHeight};
    })()`);
    const before = await info();
    if (!hasIntroduction(quest)) {
      assert.equal(before,null,quest.id);
      return;
    }
    if (quest.intro) {
      assert.equal(before?.phase,"observe");
      assert.ok(await evaluate("Boolean(document.querySelector('[data-intro] .mg-intro-goal svg'))"));
      await tap("[data-start-intro]");
      assert.equal(await info(),null);
      return;
    }
    assert.ok(before?.model && before.svg && before.disabled && before.onScreen,quest.id);
    assert.equal(before.phase,"source",quest.id);
    assert.ok(before.source.length,quest.id);
    if (quest.guide?.slots.length || quest.guide?.pair) assert.ok(before.slot,quest.id + " fixed working slot");
    if (quest.guide?.underside) {
      assert.ok(before.whiteUnder,quest.id + " white sticker shown from below");
      assert.equal(new Set(before.source.map(id => id.split(":")[0])).size,2,quest.id + " both pieces marked");
    }
    assert.deepEqual(before.destination,[],quest.id);
    if (quest.id === "slot-first") assert.ok(before.source.includes("UFR:U"),"the first marked corner shows its upper sticker");
    await advance(9,100);
    const landing = await info();
    assert.equal(landing.phase,"destination",quest.id);
    assert.ok(landing.destination.length,quest.id);
    assert.deepEqual(landing.source,[],quest.id);
    assert.deepEqual(landing.stickers,before.stickers,"the destination is marked before any turn");
    if (quest.id === "slot-first") assert.ok(landing.destination.every(id => id.startsWith("DFR:")));
    await advance(11,100);
    const moving = await info();
    assert.equal(moving.phase,"moving",quest.id);
    assert.ok(moving.source.length,quest.id);
    assert.equal(moving.disabled,true,quest.id);
    assert.notDeepEqual(moving.stickers,before.stickers,quest.id + " intermediate rotation");
    if (quest.guide?.underside) {
      await advance(4,100);
      const aligned = await info();
      assert.equal(aligned.phase,"aligned",quest.id);
      const side = quest.macroGrip ? "UR:R" : "UF:F";
      assert.ok(aligned.source.includes(side),quest.id + " matching edge above the blue center");
      assert.ok(aligned.stickers.some(([id,color]) => id === side && color === "B"));
    }
    await advance(34,100);
    const after = await info();
    assert.equal(after.phase,"after",quest.id);
    assert.notEqual(after.svg,before.svg,quest.id);
    assert.equal(after.disabled,false,quest.id);
    assert.deepEqual(after.destination,landing.destination,quest.id);
    if (quest.id === "slot-first") {
      await tap("[data-replay-intro]");
      const replay = await info();
      assert.equal(replay.phase,"source");
      assert.deepEqual(replay.stickers,before.stickers);
      await advance(44,100);
    }
    await tap("[data-start-intro]");
    assert.equal(await info(),null,quest.id);
  }
  const visualCube = () => evaluate("document.querySelector('[data-cube] svg').innerHTML");
  async function dragCube(settle = true) {
    const initial = await state();
    const point = await evaluate(`(() => {
      const {x,y,width,height}=document.querySelector('[data-cube] svg').getBoundingClientRect();
      return {x:x+width/2,y:y+height/2};
    })()`);
    const before = await visualCube();
    const miniatures = () => evaluate("document.querySelector('[data-move-preview]')?.innerHTML");
    const originalMiniature = await miniatures();
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
    for (const distance of [20,45,75]) {
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:point.x+distance,y:point.y-15}]});
    }
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    assert.ok(await visualCube() !== before,"touch drag changes the perspective");
    assert.equal((await state()).view,"custom");
    assert.equal((await state()).board,initial.board,"touch drag leaves the actual board unchanged");
    assert.equal((await state()).status,initial.status,"a drag never answers a sticker question");
    assert.equal(await miniatures(),originalMiniature,"peek keeps the move notation and its model anchored to the front");
    if (!settle) return;
    await advance(2,100);
    assert.notEqual(await visualCube(),before,"spring-back animates");
    await advance(2,100);
    assert.equal(await visualCube(),before,"released drag returns to the exact base in 250ms");
    assert.equal((await state()).view,initial.view);
  }

  async function audit(label, targets = [], previous = []) {
    const report = await evaluate(`(() => {
      const issues=[];
      const root=document.querySelector('[data-game]');
      const screen=n=>{const {x,y,width,height}=n.getBoundingClientRect();return [x,y,width,height]};
      const rect=n=>{const [x,y,w,h]=screen(n);return [x,y+scrollY,w,h]};
      const standard=innerHeight>=740;
      const nodes=[...root.querySelectorAll('[data-dock] button')].filter(node=>!node.closest('[hidden]'));
      const keys=nodes.map(rect);
      const fits=([x,y,w,h])=>x>=-.1 && y>=-.1 && x+w<=innerWidth+.1 && y+h<=(standard?innerHeight:document.documentElement.scrollHeight)+.1;
      if(standard && document.documentElement.scrollHeight>innerHeight || document.documentElement.scrollWidth>innerWidth) issues.push('page scroll');
      for(const selector of ['[data-game-header]','[data-cube] svg','[data-dock]','[data-goal-preview] svg','[data-subgoal-progress]']) {
        if(!root.querySelector(selector) || !fits(rect(root.querySelector(selector)))) issues.push(selector+' outside viewport');
      }
      const prompt=root.querySelector('[data-prompt]');
      const range=document.createRange();range.selectNodeContents(prompt);
      if(standard && new Set([...range.getClientRects()].map(box=>Math.round(box.top))).size>8) issues.push('goal explanation overflows');
      const preview=root.querySelector('[data-goal-preview] svg');
      if(!preview?.querySelector('[data-sticker]:not([data-dimmed])') ||
        !preview?.querySelector('[data-dimmed]') && root.dataset.quest!=='free') issues.push('goal image lacks a visible color mask');
      const badge=root.querySelector('[data-subgoal-progress]');
      if(!badge?.textContent.match(/[0-9]+ [/] [0-9]+$/) || Number(badge.dataset.total)<1 ||
        Number(badge.dataset.value)>Number(badge.dataset.total)) issues.push('missing subgoal progress');
      keys.forEach(([x,y,w,h],i)=>{
        if(!fits(keys[i])||w<47.99||h<47.99||y<innerHeight/2) issues.push('tap target '+i+': '+keys[i]);
        for(const [a,b,c,d] of keys.slice(0,i)){
          const gapX=Math.max(a-x-w,x-a-c,0),gapY=Math.max(b-y-h,y-b-d,0);
          if(Math.hypot(gapX,gapY)<7.99) issues.push('button gap '+i);
        }
      });
      const miniatures=[...root.querySelectorAll('[data-dock] [data-move]')];
      for(const button of miniatures) {
        const key=button.dataset.move, expected=key==='IS'?'R':key==='MIRIS'?(root.dataset.quest==='slot-pair-left'?"F'":"L'"):key;
        const model=button.querySelector('[data-move-preview] svg');
        const cue=model?.querySelector('[data-cue]');
        if(!cue || cue.dataset.direction!==expected || !cue.querySelector('polygon')) issues.push('missing movement triangles '+key);
        if(model) {
          const [bx,by,bw,bh]=rect(button);
          const [mx,my,mw,mh]=rect(model);
          if(mw<40 || mh<40 || mx<bx-.1 || mx+mw>bx+bw+.1 || my<by-.1 || my+mh>by+bh+.1) issues.push('unreadable miniature '+key);
          if(root.dataset.busy==='false' && root.dataset.view==='front' && cue?.dataset.cuePlacement==='surface') {
            const main=root.querySelector('[data-cube] svg');
            const centers=[...model.querySelectorAll('[data-sticker]')].filter(shape=>shape.dataset.sticker.length===3);
            if(centers.some(center=>center.hasAttribute('data-dimmed') ||
              center.dataset.color!==main.querySelector('[data-sticker='+JSON.stringify(center.dataset.sticker)+']')?.dataset.color)) issues.push('miniature center colors '+key);
            const markers=[...cue.querySelectorAll('[data-cue-sticker]')];
            if(markers.some(marker=>{
              const selector='[data-sticker='+JSON.stringify(marker.dataset.cueSticker)+']';
              const shape=model.querySelector(selector);
              const live=main.querySelector(selector);
              return !shape || !live || shape.getAttribute('d')!==live.getAttribute('d') || shape.dataset.color!==live.dataset.color;
            })) issues.push('miniature does not match the displayed cube '+key);
          }
        }
      }
      const grips=[...root.querySelectorAll('[data-grip]')];
      const gripBoxes=grips.map(rect);
      const boardBox=rect(root.querySelector('[data-cube]'));
      if(grips.length!==2 || grips[0].dataset.move!=="y'" || grips[1].dataset.move!=="y" ||
        gripBoxes.some(box=>!fits(box)||box[2]<48||box[3]<48) ||
        gripBoxes[0][0]+gripBoxes[0][2]>boardBox[0] || gripBoxes[1][0]<boardBox[0]+boardBox[2] ||
        root.querySelector('[data-peek]')) issues.push('regrips should flank the cube without a peek button');
      if(Number(root.dataset.chapterId)<3 && miniatures.some(button=>['IS','MIRIS'].includes(button.dataset.move))) issues.push('premature macro');
      const mirrored=miniatures.find(button=>button.dataset.move==='MIRIS');
      const right=miniatures.find(button=>button.dataset.move==='IS');
      if(mirrored && right) {
        const [lx,ly]=rect(mirrored),[rx,ry]=rect(right);
        if(lx>=rx || Math.abs(ly-ry)>1) issues.push('MirIS should sit to the left of IS');
      }
      const earlier=${JSON.stringify(previous)};
      if(earlier.length && (earlier.length!==keys.length || keys.some((box,i)=>box.some((value,j)=>Math.abs(value-earlier[i][j])>=2)))) issues.push('dock shifted');
      for(const id of ${JSON.stringify(targets)}){
        const node=root.querySelector('[data-cube] [data-sticker='+JSON.stringify(id)+']');
        if(!node){issues.push('hidden sticker '+id);continue}
        const [x,y,w,h]=screen(node),hit=document.elementFromPoint(x+w/2,y+h/2);
        if(w*h<400 || (hit!==node && hit?.closest('[data-sticker]')!==node)) issues.push('sticker hit '+id+' '+w*h+' '+hit?.outerHTML.slice(0,190)+' @ '+[x,y,w,h]);
      }
      return {issues,keys};
    })()`);
    assert.deepEqual(report.issues, [], label);
    return report.keys;
  }

  async function answer(quest, path, before) {
    const anchor = () => evaluate("document.querySelector('[data-reference]').textContent");
    if (quest.guide?.slots.length) {
      assert.match(await anchor(),quest.macroGrip ? /^正面 オレンジ · 基準 青/ : /^正面 青 · 基準 青/);
    }
    for (let index = 0; index < path.length; index++) {
      const token = path[index];
      const selector = quest.mechanic === "spot" ? "[data-cube] " + select("sticker", token) :
        quest.mechanic === "choice" ? select("choice", token) : select("move", token);
      const beforeMiris = token === "MIRIS" && !quest.macroGrip ? await state() : null;
      await tap(selector);
      if (beforeMiris) {
        const regrip = () => evaluate("document.querySelector('[data-cube]').dataset.mirisRegrip");
        await advance(1,0);
        assert.equal(await regrip(),"enter");
        await advance(6,100);
        assert.equal(await regrip(),"turn");
        assert.ok(await evaluate(`Boolean(document.querySelector('[data-cube] [data-sticker="L:L"]'))`),
          "the left layer is visible while MirIS plays");
        assert.equal((await state()).moves,beforeMiris.moves,"the preview regrip consumes no move");
        await advance(22,50);
        assert.equal(await regrip(),"return");
      }
      if (index === 0 && quest.mechanic !== "spot") {
        await advance(2, 35);
        await audit(quest.id + " during animation", [], before);
      }
      await advance();
      if (beforeMiris) {
        const settled = await state();
        assert.equal(settled.view,quest.camera.view);
        assert.equal(settled.moves,String(Number(beforeMiris.moves)+1));
      }
      if (quest.id === "slot-corners") {
        assert.equal(await anchor(),index === path.length-1 ? "正面 青 · 基準 青" : "正面 青 · 基準 青 · 左手前下");
      }
      if (quest.id === "slot-pair-right" && index === 0) {
        const current = (await state()).board;
        await tap("[data-tip]");
        await tap("[data-review-guide]");
        await introduction(quest);
        assert.equal((await state()).board,current,"reviewing the demo preserves the practice board");
      }
      await audit(quest.id + " settled", quest.mechanic === "spot" ? quest.targetStickers : [], before);
    }
    assert.equal((await state()).status, "complete", quest.id);
  }

  for (const [width, height] of sizes) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {width,height,deviceScaleFactor:1,mobile:true});
    await navigate("ja/");
    await evaluate(`localStorage.clear(); localStorage.setItem("miris-game-v1",JSON.stringify({
      current:"lesson-0-c", completed:["combo-right","lesson-1-a"], introductions:["lesson-0-c"],
      session:{id:"lesson-0-c",taps:["y"],status:"ready"}
    }))`);
    await reload();
    assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('miris-game-v1')).completed"),["lesson-1-a"]);
    await evaluate("localStorage.clear()");
    await reload();
    await until(async () => (await state().catch(() => ({}))).quest === fixtures[0].quest.id, "first quest");
    for (const [index, fixture] of fixtures.entries()) {
      const {quest, path} = fixture;
      assert.equal((await state()).quest, quest.id);
      await introduction(quest);
      if (quest.stage === "D") {
        assert.ok(await evaluate("!document.querySelector('[data-cube] [data-watch-destination], [data-keys] .is-hint')"));
        assert.equal(await evaluate("document.querySelector('[data-extra-faces]').getAttribute('aria-pressed')"),"true");
        assert.ok(await evaluate(`${JSON.stringify(facePairs)}.every(token=>[...document.querySelectorAll('[data-keys] [data-move]')].some(button=>button.dataset.move===token))`));
      }
      if (quest.id === "spot-edge") {
        const marked = await evaluate("[...document.querySelectorAll('[data-cube] [data-watch-focus]')].map(node=>node.dataset.sticker).sort()");
        assert.deepEqual(marked,[...quest.targetStickers].sort(),"both faces of the single starter edge are marked");
      }
      const starting = await evaluate("Number(document.querySelector('[data-subgoal-progress]').dataset.value)");
      const before = await audit(quest.id, quest.targetStickers ?? []);
      if (quest.camera.sourceSticker) {
        assert.ok(await evaluate("Boolean(document.querySelector('[data-cube] [data-source-pointer]'))"),quest.id + " white edge marker");
      }
      if (quest.id === "lesson-3-a") {
        assert.equal(await evaluate("new Set([...document.querySelectorAll('[data-cube] [data-piece-mark=source]')].map(mark=>mark.dataset.markedSticker.split(':')[0])).size"),2);
        assert.ok(await evaluate("Boolean(document.querySelector('[data-cube] [data-work-slot]'))"),"reserved slot differs from insertion pair");
      }
      if (quest.id === "slot-first") assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-dock] [data-move]')].map(button=>button.dataset.move)"),["IS"]);
      await answer(quest, quest.id === "spot-edge" ? ["UF:F"] : path, before);
      if (quest.id === "spot-edge") {
        assert.equal(await evaluate("document.querySelector('[data-subgoal-progress]').dataset.value"),"1");
        assert.match(await evaluate("document.querySelector('[data-message]').textContent"),/辺が1つ/);
      }
      if (quest.stage === "D") {
        assert.ok(await evaluate("Number(document.querySelector('[data-subgoal-progress]').dataset.value)") >= starting + 2,quest.id);
      }
      if (index < fixtures.length - 1) await tap("[data-next]");
      if (index === 4) {
        await reload();
        await until(async () => (await state().catch(() => ({}))).quest === fixtures[index+1].quest.id, "saved quest");
        assert.equal(await evaluate("JSON.parse(localStorage.getItem('miris-game-v1')).completed.length"), index+1);
      }
    }
    await reload();
    await until(async () => (await state().catch(() => ({}))).status === "complete", "restored campaign completion");
    await tap("[data-menu]");
    await tap(select("menu-chapter",1));
    await tap(select("quest-link","lesson-1-a"));
    const alternateFixture = fixtures.find(({quest}) => quest.id === "lesson-1-a");
    await introduction(alternateFixture.quest);
    const startingBoard = prepare(alternateFixture.quest,Number((await state()).colorOffset)).cube;
    assert.equal(await evaluate("document.querySelector('[data-extra-faces]').getAttribute('aria-pressed')"),"false");
    assert.ok(!await evaluate("Boolean(document.querySelector('[data-move=L]'))"));
    await tap("[data-extra-faces]");
    const expanded = await audit("expanded daisy dock");
    const back = await evaluate(`(() => {
      const button=document.querySelector('[data-move="B"]');
      return Boolean(button.title && button.querySelector('[data-sticker="F:F"]') && !button.textContent.includes('裏から'));
    })()`);
    assert.ok(back,"the rear turn keeps the front-facing miniature with guidance");
    await dragCube(false);
    await tap(select("move","y'"));
    await advance(2,100);
    assert.equal((await state()).board,startingBoard.key,"the physical regrip starts after the camera springs back");
    await advance();
    assert.equal((await state()).board,startingBoard.turn("y'").key);
    assert.equal((await state()).view,"front");
    await audit("regrip updates every miniature",[],expanded);
    await tap(select("move","y'"));
    await advance();
    const turned = startingBoard.apply(["y'","y'"]);
    assert.equal((await state()).board,turned.key);
    assert.equal(await evaluate("document.querySelector('[data-extra-faces]').getAttribute('aria-pressed')"),"true");
    await reload();
    assert.equal((await state()).board,turned.key);
    assert.equal(await evaluate("document.querySelector('[data-extra-faces]').getAttribute('aria-pressed')"),"true");
    const side = faceAt(startingBoard,turned,alternateFixture.path[0]);
    assert.equal(side,"L");
    await tap(select("move",side));
    await advance();
    assert.equal((await state()).status,"complete","the extra left turn completes the daisy in a new grip");
    console.log(`Optimal Tap Bot  ${width}×${height}  ${fixtures.length} quests`);

    let guardChecks = 0, fastChecks = 0, peekChecks = 0, hintChecks = 0, ongoingRestoreChecks = 0, turningFeedback = 0;
    for (const {quest, path} of fixtures) {
      await tap("[data-menu]");
      await tap(select("menu-chapter", quest.chapterId));
      await tap(select("quest-link", quest.id));
      await introduction(quest);
      const board = prepare(quest, Number((await state()).colorOffset));
      const before = await audit(quest.id, quest.targetStickers ?? []);
      if (quest.mechanic === "spot") {
        await dragCube();
        assert.equal((await state()).view,quest.camera.view);
        const wrong = await evaluate(`[...document.querySelectorAll('[data-cube] [data-sticker]')].find(node=>{
          const {x,y,width,height}=node.getBoundingClientRect();
          return !${JSON.stringify(quest.targetStickers)}.includes(node.dataset.sticker) &&
            document.elementFromPoint(x+width/2,y+height/2)===node;
        }).dataset.sticker`);
        await tap("[data-cube] " + select("sticker", wrong));
        assert.equal((await state()).status, "retry");
      } else if (quest.mechanic === "choice") {
        const initial = (await state()).board;
        const svg = () => evaluate("document.querySelector('[data-cube] svg').innerHTML");
        const initialSvg = await svg();
        await tap(select("choice", quest.choices.findIndex(card => !card.correct)));
        await advance(4);
        assert.notEqual(await svg(),initialSvg,"wrong option demonstrates actual turns");
        assert.notEqual((await state()).status, "complete");
        await advance(60);
        assert.equal((await state()).board, initial, "wrong choice rewinds");
        assert.equal(await svg(),initialSvg,"wrong choice restores the rendered board");
        assert.equal((await state()).status, "retry");
      } else {
        if (quest.mechanic === "mission") {
          const bad = quest.controls.find(token => board.damage(board.cube.apply(expand(token,quest))).length);
          if (bad) {
            await tap(select("move", bad));
            await advance();
            assert.equal((await state()).status, "guard", quest.id);
            await audit(quest.id + " guard feedback", [], before);
            assert.ok(await evaluate("Boolean(document.querySelector('[data-undo].is-hint'))"),quest.id);
            await tap("[data-undo]");
            await advance();
            assert.equal((await state()).board, board.cube.key, quest.id);
            guardChecks++;
          }
          if (quest.id === "lesson-1-a") {
            const reverse = inverse(expand(path[0],quest))[0];
            await tap(select("move",reverse));
            await advance();
            assert.equal((await state()).status,"ready","unprotected wrong turn stays playable");
            assert.notEqual((await state()).board,board.cube.key);
            assert.match(await evaluate("document.querySelector('[data-message]').textContent"), /逆向き/);
            await tap(select("move",path[0]));
            await advance();
            assert.equal((await state()).board,board.cube.key);
            turningFeedback++;
          }
          const alternate = quest.controls.find(token => token !== path[0] && board.allowed(board.cube.apply(expand(token,quest))) &&
            !board.keeps(board.cube.apply(expand(token,quest))) && shortest(quest, board, board.cube.apply(expand(token,quest)), 5)?.length);
          if (alternate) {
            const recovery = shortest(quest, board, board.cube.apply(expand(alternate,quest)), 5);
            await tap(select("move", alternate));
            await advance();
            await tap("[data-hint]");
            const indicated = await evaluate("document.querySelector('[data-move].is-hint')?.dataset.move");
            assert.ok(indicated && shortest(quest,board,board.cube.apply(expand(alternate,quest)).apply(expand(indicated,quest)),5)?.length === recovery.length-1,quest.id);
            if (!ongoingRestoreChecks) {
              const moved = (await state()).board;
              await reload();
              await until(async () => (await state().catch(() => ({}))).quest === quest.id, "in-progress quest");
              assert.equal((await state()).board, moved);
              ongoingRestoreChecks++;
            }
            await tap("[data-undo]");
            await advance();
            hintChecks++;
          }
        }
        if (quest.id === "warmup-turn") await dragCube();
        if (path.length > 1 && path[0] !== "MIRIS") {
          await dragCube(false);
          assert.notEqual((await state()).view, quest.camera.view);
          await tap(select("move", path[0]), 4);
          await advance(2, 30);
          await audit(quest.id + " spring back", [], before);
          await advance();
          assert.equal((await state()).view, quest.camera.view);
          assert.equal((await state()).board, board.cube.apply(expand(path[0],quest)).key, "one tap accepted during animation");
          await tap("[data-undo]");
          await advance();
          assert.equal((await state()).board, board.cube.key);
          fastChecks++;
          peekChecks++;
        }
      }
      await tap("[data-hint]");
      if (quest.stage === "D") assert.ok(await evaluate("Boolean(document.querySelector('[data-cube] [data-watch-destination]'))"),quest.id);
      await audit(quest.id + " hint", quest.targetStickers ?? [], before);
      await answer(quest, path, before);
    }
    assert.ok(guardChecks > 0 && hintChecks > 0 && fastChecks > 0 && peekChecks > 0 && ongoingRestoreChecks > 0 && turningFeedback > 0);
    console.log(`Chaos & Recovery Tap Bot  ${width}×${height}  ${guardChecks} guards, ${hintChecks} dynamic recoveries, ${peekChecks} peek/burst checks`);

    for (let round = 0; round < 20; round++) {
      const seed = (width * 1009 + round * 7919) >>> 0;
      const length = 12;
      await navigate(`ja/?free=1&seed=${seed}`);
      const initial = scramble({seed,length});
      assert.equal((await state()).board, new Cube().apply(initial.moves).key);
      const before = await audit("free challenge");
      if (round === 0) {
        await tap("[data-hint]");
        assert.ok(await evaluate("Boolean(document.querySelector('[data-move].is-hint') || document.querySelector('[data-free-picker].is-hint'))"));
      }
      const path = inverse(initial.moves);
      for (const token of path) {
        const group = token.replace(/['2]$/, "");
        if ((await state()).group !== group) {
          await tap("[data-free-picker]");
          await tap(select("free-group", group));
        }
        await tap(select("move", token));
        await advance();
        await audit("free challenge settled", [], before);
      }
      assert.equal((await state()).status, "complete", `free seed ${seed}`);
      assert.equal(Number((await state()).moves), path.length);
      assert.ok(Number((await state()).elapsed) > 0);
    }
    console.log(`Free-Play Bot  ${width}×${height}  20 scrambles`);
  }

  await cdp.send("Emulation.setDeviceMetricsOverride", {width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await navigate("?editor=1", "[data-studio]");
  const studio = async expression => evaluate(`(() => {const frame=document.querySelector('[data-preview]'); return (${expression});})()`);
  const setField = (name,value) => evaluate(`(() => {
    const field=document.querySelector('[name='+${JSON.stringify(JSON.stringify(name))}+']');
    field.value=${JSON.stringify(value)};
    field.dispatchEvent(new Event(field.matches("select")?"change":"input",{bubbles:true}));
  })()`);
  await until(() => studio("Boolean(frame.contentDocument.querySelector('[data-game]'))"), "studio initial preview");
  const trainingMission = fixtures.find(({quest})=>quest.id === "lesson-1-a").quest;
  await setField("chapter","1");
  await setField("quest",trainingMission.id);
  await setField("prompt","F'をタップして回そう。");
  await until(() => evaluate("document.querySelector('[data-tutorial-copy]').dataset.valid === 'false'"),"work instruction flagged");
  await setField("prompt",trainingMission.copy.prompt);
  await until(() => evaluate("document.querySelector('[data-tutorial-copy]').dataset.valid === 'true' && document.querySelector('[data-tutorial-curve]').dataset.valid === 'true'"),"difficulty and copy valid");
  const longerGuide = "見本の白い角を探そう。手前の角だけでなく、となりに並ぶエッジの色にも注目してね。白と横の二色が見本のようにそろえば、今回のゴールは完成だよ。";
  assert.ok([...longerGuide].length > 60);
  await setField("prompt",longerGuide);
  await until(() => studio(`frame.contentDocument.querySelector('[data-prompt]').textContent===${JSON.stringify(longerGuide)}`),"longer guide rendered");
  assert.equal(await evaluate("document.querySelector('[data-ux]').dataset.valid"),"true");
  assert.equal(await evaluate("document.querySelector('[data-tutorial-copy]').dataset.valid"),"true");
  await setField("prompt",trainingMission.copy.prompt);
  await setField("stage","B");
  await until(() => evaluate("document.querySelector('[data-tutorial-curve]').dataset.valid === 'false'"),"broken curve flagged");
  await setField("stage","A");
  await until(() => evaluate("document.querySelector('[data-tutorial-curve]').dataset.valid === 'true'"),"difficulty restored");
  await setField("chapter","0");
  await setField("quest",studioFixture.quest.id);
  await until(() => studio("frame.contentDocument.querySelector('[data-game]')?.dataset.quest === " + JSON.stringify(studioFixture.quest.id)), "studio spot preview");
  for (const [width,height] of [...sizes].reverse()) {
    await tap(select("frame-size", width));
    await until(() => studio(`frame.contentWindow.innerWidth===${width} && frame.contentWindow.innerHeight===${height}`), "exact studio viewport");
    await until(() => evaluate("document.querySelector('[data-ux]').dataset.valid === 'true'"), "editor layout validation");
  }
  await tap("[data-heatmap]");
  await until(() => studio("Boolean(frame.contentDocument.querySelector('.heatmap .hit-preview'))"), "heat map");
  async function tapPreview(selector) {
    const point = await studio(`(() => {
      const outer=frame.getBoundingClientRect();
      const rect=frame.contentDocument.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return {x:outer.x+rect.x+rect.width/2,y:outer.y+rect.y+rect.height/2};
    })()`);
    await touchPoint(point);
  }
  const previewState = () => studio("({...frame.contentDocument.querySelector('[data-game]').dataset})");
  await tapPreview("[data-cube] " + select("sticker",studioFixture.path[0]));
  assert.equal((await previewState()).status,"complete","real preview touch");
  await tap("[data-sandbox]");
  await until(() => studio("!frame.contentDocument.querySelector('[data-free-picker]').hidden"), "sandbox controls");
  const initialPreview = await previewState();
  await tapPreview(select("move","U"));
  await studio("frame.contentWindow.advanceHarnessClock(30,100)");
  const captured = await previewState();
  assert.notEqual(captured.board,initialPreview.board);
  await tap("[data-capture]");
  await until(() => studio("frame.contentDocument.querySelector('[data-free-picker]').hidden"), "capture restores simulator");
  assert.equal((await previewState()).board,captured.board,"captured start board");
  await setField("prompt","上".repeat(promptLimit+1));
  await until(() => evaluate("document.querySelector('[data-proof]').dataset.valid === 'false'"), "prompt schema warning");
  assert.equal(await evaluate("document.querySelector('[data-counter]').textContent"),`${promptLimit+1} / ${promptLimit}`);
  await setField("prompt",studioFixture.quest.copy.prompt);
  await until(() => evaluate("document.querySelector('[data-proof]').dataset.valid === 'true'"), "prompt recovery");
  await setField("view","bottom");
  await until(() => evaluate("document.querySelector('[data-visibility]').dataset.valid === 'false'"), "hidden target detection");
  await setField("view","front");
  await until(() => evaluate("document.querySelector('[data-visibility]').dataset.valid === 'true'"), "visible target recovery");
  await evaluate(`(() => {
    const checkbox=document.querySelector('[name="mask:U:U"]');
    checkbox.checked=true;
    checkbox.dispatchEvent(new Event("change",{bubbles:true}));
  })()`);
  await until(() => studio("Boolean(frame.contentDocument.querySelector('[data-goal-preview] [data-sticker=\"U:U\"]:not([data-dimmed])'))"),"edited goal mask");
  assert.equal(await evaluate("document.querySelector('[data-goal-audit]').dataset.valid"),"true");
  await tap("[data-save]");
  await until(() => evaluate("document.querySelector('[data-file-status]').textContent.includes('保存しました')"), "save to a test campaign file");
  const saved = JSON.parse(await readFile(savedPath,"utf8"));
  assert.equal(prepare(saved.chapters[0].quests.find(item => item.id === studioFixture.quest.id)).cube.key,captured.board);
  const refused = await fetch(new URL("/__api/scenarios",site), {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({chapters:[]}),
  });
  assert.equal(refused.status,422);
  assert.deepEqual(JSON.parse(await readFile(savedPath,"utf8")),saved,"invalid save preserves the file");
  const issues = cdp.events.filter(event => event.method === "Runtime.exceptionThrown" ||
    (event.method === "Runtime.consoleAPICalled" && ["error","warning"].includes(event.params.type)) ||
    (event.method === "Log.entryAdded" && ["error","warning"].includes(event.params.entry.level)));
  assert.deepEqual(issues, [], "browser warnings or unhandled errors");
  console.log("Mobile browser and studio audit: 0 errors, 0 warnings");
} finally {
  cdp?.close();
  browser.kill();
  await exited;
  await server.close();
  await rm(profile, {recursive:true, force:true, maxRetries:5});
}
