import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as poll } from "node:timers/promises";
import { createServer } from "vite";
import { scenarioSave } from "../../vite.config.js";
import { installClock, clock } from "./clock.js";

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

export async function until(fn, label) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const value = await fn();
    if (value) return value;
    await poll(35);
  }
  throw new Error(`Timed out: ${label}`);
}

export async function withBrowser(run, { virtual = true } = {}) {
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
    if (virtual) await installClock(cdp);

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
    const navigate = async (path, ready = "[data-game]") => {
      const before = await evaluate("performance.timeOrigin");
      await cdp.send("Page.navigate", {url:new URL(path, site).href});
      await until(() => evaluate(`performance.timeOrigin !== ${before} && Boolean(document.querySelector(${JSON.stringify(ready)}))`).catch(() => false), ready);
    };
    await run({cdp, site, savedPath, evaluate, navigate, tap, touchPoint, advance: clock(evaluate)});
    const issues = cdp.events.filter(event => event.method === "Runtime.exceptionThrown" ||
      (event.method === "Runtime.consoleAPICalled" && ["error","warning"].includes(event.params.type)) ||
      (event.method === "Log.entryAdded" && ["error","warning"].includes(event.params.entry.level)));
    assert.deepEqual(issues, [], "browser warnings or unhandled errors");
  } finally {
    cdp?.close();
    browser.kill();
    await exited;
    await server.close();
    await rm(profile, {recursive:true, force:true, maxRetries:5});
  }
}
