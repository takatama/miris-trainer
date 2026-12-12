export async function installClock(cdp) {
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
}

export function clock(evaluate) {
  const advance = (frames = 30, ms = 100) => evaluate(`advanceHarnessClock(${frames},${ms})`);
  return advance;
}
