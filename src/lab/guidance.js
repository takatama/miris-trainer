import {edgeRoute} from "./lesson.js";

const whiteSticker=(cube,id)=>{
  const p=cube.locate(id);
  return [p,[...p].find(f=>cube.sticker(p,f)==="W")];
};

// Without a hint, show one possible goal, not the controls for reaching it.
// With a hint, illustrate the next turn, which can be a setup move.
export function edgePointers(task,cube,hint) {
  const moves=hint ? [hint.token] : edgeRoute(cube,task.id);
  return {
    sourceSticker:whiteSticker(cube,task.id),
    destination:whiteSticker(cube.apply(moves),task.id)
  };
}

export function edgeCamera(task,cube) {
  const {sourceSticker:[,white],destination:[pos]}=edgePointers(task,cube);
  const faces=white+pos;
  return [faces.includes("L")?-1.75:1.75,1.7,faces.includes("B")?-2.4:2.4];
}

export function pointSequence(stage) {
  let frame;
  function stop() {
    cancelAnimationFrame(frame);
    delete stage.dataset.phase;
  }
  function start() {
    stop();
    if(matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stage.dataset.phase="both";
      return;
    }
    const start=performance.now();
    function tick(now) {
      const phase=(now-start)%3200<1500?"source":"destination";
      if(stage.dataset.phase!==phase) stage.dataset.phase=phase;
      frame=requestAnimationFrame(tick);
    }
    tick(start);
  }
  return {start,stop};
}
