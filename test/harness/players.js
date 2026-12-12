// The only input to this policy is visible text. It may ask for help.
// No DOM handles, internal status, board, scenario or solver.
export function choose(texts) {
  if(texts.some(t=>t.includes("できました！"))) return null;
  const token=texts.join(" ").match(/（([URFDLB]['2]?)）/)?.[1];
  if(!token) return "ヒント";
  return texts.find(t=>t.startsWith(token+" ")) ?? texts.find(t=>t.endsWith(" "+token[0]));
}

export async function followText({evaluate,tap,advance}) {
  const actions=[];
  for(let i=0;i<80;i++) {
    const visible=await evaluate(`[...document.querySelectorAll('h1,output,[role=status],button')]
      .filter(e=>e.getClientRects().length).map(e=>e.innerText.trim().replace(/\\s+/g," "))`);
    const next=choose(visible);
    if(next===null) return actions;
    const index=visible.indexOf(next);
    if(index<0) throw new Error("No visible action: "+visible.join(" / "));
    const point=await evaluate(`(() => {
      const n=[...document.querySelectorAll('h1,output,[role=status],button')].filter(e=>e.getClientRects().length)[${index}];
      const r=n.getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2};
    })()`);
    await tap(point);
    await advance(6,100);
    actions.push(next);
    if(actions.slice(-3).filter(a=>a===next).length===3) throw new Error("Repeated choice: "+actions.join(", "));
  }
  throw new Error("Text policy exhausted: "+actions.join(", "));
}

export async function move(driver,token) {
  if(!token.startsWith("y")) await driver.tap('[data-face="'+token[0]+'"]');
  await driver.tap('[data-move="'+token+'"]');
  await driver.advance(6,100);
}

// Trial and error: keep only visible gains. No hint button, move mapping or route.
export async function explore({read,press}) {
  const trace=[];
  const score=panel=>Number(panel.progress.split("/")[0]);
  let panel=await read();
  const faces=panel.buttons.filter(t=>/^[上下左右前奥] [A-Z]$/.test(t));
  if(!faces.length) throw new Error("No face choices");
  for(const face of faces) {
    await press(face);
    panel=await read();
    for(const button of panel.buttons.filter(t=>t.includes("回転") || t.includes("時計回り"))) {
      const previous=score(panel);
      await press(button);
      panel=await read();
      trace.push({face,button,progress:panel.progress});
      if(panel.success) return trace;
      if(score(panel)>previous) break;
      await press("戻す");
      panel=await read();
      if(score(panel)!==previous) throw new Error("Undo did not restore progress");
    }
  }
  return trace;
}

export function textInterface({evaluate,touchPoint,advance}) {
  const read=()=>evaluate(`({
    progress:document.querySelector("output").innerText,
    success:document.body.innerText.includes("できました！"),
    buttons:[...document.querySelectorAll("button")].filter(n=>n.getClientRects().length)
      .map(n=>n.innerText.trim().replace(/\\s+/g," "))
  })`);
  async function press(label) {
    const point=await evaluate(`(() => {
      const n=[...document.querySelectorAll("button")].find(n=>n.getClientRects().length &&
        n.innerText.trim().replace(/\\s+/g," ")===${JSON.stringify(label)});
      const r=n.getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2};
    })()`);
    await touchPoint(point);
    await advance(6,100);
  }
  return {read,press};
}
