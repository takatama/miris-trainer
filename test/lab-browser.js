import assert from "node:assert/strict";
import {writeFile,mkdtemp,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {withBrowser,until} from "./harness/browser.js";
import {observe} from "./harness/observe.js";
import {checkFrame,layout,turn} from "./harness/rules.js";
import {move,followText,explore,textInterface} from "./harness/players.js";

const only=process.argv[2]==="--only" ? process.argv[3] : null;
const groups=["sandbox","parts","guide","edge","daisy","cross","examples","players"];
if(process.argv[2]==="--only") assert.ok(groups.includes(only),"Choose "+groups.join(", "));
if(process.argv[2] && !only) {
  const frames=JSON.parse(await readFile(process.argv[2],"utf8"));
  assert.ok(frames.length);
  frames.forEach(checkFrame);
  console.log("Replayed",frames.length,"observations");
} else {
  await withBrowser(run);
  await withBrowser(async ({evaluate,tap,navigate})=>{
    await navigate("lab/","main[data-mode]");
    const before=await observe(evaluate);
    await tap('[data-move="F"]');
    await until(async()=>!((await observe(evaluate)).busy),"real time turn");
    assert.deepEqual((await observe(evaluate)).board,turn(before.board,"F"));
  },{virtual:false});
  console.log("Lab browser and real time checks passed");
}

async function run(driver) {
  const {cdp,tap,touchPoint,navigate,evaluate,advance}=driver;
  const frames=[];
  const inspect=async()=>{
    const frame=await observe(evaluate);
    frames.push(frame);
    checkFrame(frame);
    return frame;
  };
  const open=async(mode,seed=0)=>{
    await navigate("lab/?mode="+mode+"&seed="+seed,"main[data-mode]");
    const frame=await inspect();
    assert.equal(frame.mode,mode);
    return frame;
  };
  try {
    const sizes=only ? [[390,844]] : [[320,568],[375,620],[390,844]];
    for(const [width,height] of sizes) {
      await cdp.send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});
      if(!only || only==="sandbox") {
        const start=await open("sandbox");
        const visual=()=>evaluate("document.querySelector('#cube').innerHTML");
        const before=await visual();
        for(const [type,x] of [["touchStart",width/2],["touchMove",width/2+60],["touchEnd",0]]) {
          await cdp.send("Input.dispatchTouchEvent",{type,touchPoints:x?[{x,y:height*.36}]:[]});
        }
        assert.notEqual(await visual(),before);
        await advance(1,249);
        assert.notEqual(await visual(),before);
        await advance(1,1);
        assert.equal(await visual(),before);
        assert.deepEqual((await inspect()).board,start.board);
        await tap('[data-move="F"]',4);
        await advance(1,180);
        assert.notEqual(await visual(),before);
        assert.equal((await observe(evaluate)).busy,true);
        await advance(1,180);
        const after=await inspect();
        assert.equal(after.moves,1);
        assert.deepEqual(after.board,turn(start.board,"F"));
        layout(after,start);
        await tap("#undo");
        assert.deepEqual((await inspect()).board,start.board);
        let state=start.board;
        for(const token of ["y","L'","R2","U","B","D'","y'"]) {
          await move(driver,token);
          state=turn(state,token);
          assert.deepEqual((await inspect()).board,state);
        }
        await tap("#reset");
        assert.deepEqual((await inspect()).board,start.board);
      }
      if(!only || only==="parts") {
        for(const [seed,pos] of ["F","UF","UFR"].entries()) {
          await open("parts",seed);
          const pick=id=>tap('#cube [data-sticker="'+id+'"]');
          await pick(seed?"F:F":"UF:F");
          assert.equal((await inspect()).done,false);
          await pick(pos+":F");
          assert.equal((await inspect()).done,true);
        }
      }
      if(!only || only==="guide") {
        await open("guide");
        await move(driver,"R");
        assert.ok((await inspect()).done);
      }
      if(!only || only==="edge") {
        const edge=await open("edge");
        assert.equal(edge.guide,null);
        await move(driver,"R'");
        assert.equal((await inspect()).done,false);
        await tap("#undo");
        assert.deepEqual((await inspect()).board,edge.board);
        await move(driver,"y");
        await tap("#hint");
        const next=await inspect();
        await move(driver,next.guide.token);
        assert.ok((await inspect()).done);
      }
      if(!only || only==="daisy") {
        await open("daisy");
        await move(driver,"F2");
        await tap("#hint");
        const partial=await inspect();
        assert.notEqual(partial.guide.destination,"UF");
        await move(driver,"F2");
        assert.match((await inspect()).note,/外れ/);
        await tap("#undo");
        assert.deepEqual((await inspect()).board,partial.board);
        for(const token of ["L2","B2","R2"]) await move(driver,token);
        assert.ok((await inspect()).done);
      }
      if(!only || only==="cross") {
        const cross=await open("cross");
        await move(driver,"F");
        assert.match((await inspect()).note,/戻す/);
        await tap("#undo");
        assert.deepEqual((await inspect()).board,cross.board);
        for(let i=0;i<8;i++) {
          await tap("#hint");
          const guided=await inspect();
          await move(driver,guided.guide.token);
          if((await inspect()).done) break;
        }
        assert.ok((await inspect()).done);
      }
      if(!only || only==="examples") {
        for(const mode of ["white-cross","three-slots","yellow-cross","yellow-alignment","three-more-corners","final-corners"]) {
          let frame=await open(mode);
          for(let i=0;i<200 && !frame.done;i++) {
            const expected=turn(frame.board,frame.guide.token);
            await tap("#step");
            await advance(6,100);
            const result=await inspect();
            assert.deepEqual(result.board,expected);
            layout(result,frame);
            frame=result;
            if(width!==390) break;
          }
          if(width===390) assert.ok(frame.done);
        }
      }
      if(frames.length) console.log(width,height,"passed",frames.length,"frames");
    }
    if(!only || only==="players") {
      for(const mode of ["edge","daisy"]) {
        await open(mode,13);
        const trace=await followText({evaluate,tap:touchPoint,advance});
        assert.ok(trace.length && (await inspect()).done);
        console.log("Visible text with help",mode,trace.length,"actions");
      }
      await open("daisy");
      const attempts=await explore(textInterface(driver));
      assert.ok(attempts.length && (await inspect()).done);
      console.log("No hints, progress only",attempts.length,"attempts");
    }
    assert.ok(frames.length,"No browser observations");
    if(process.env.LAB_TRACE) await writeFile(process.env.LAB_TRACE,JSON.stringify(frames));
  } catch(error) {
    const dir=await mkdtemp(join(tmpdir(),"lab-failure-"));
    console.error("Failure trace",dir,frames.at(-1)?.mode,frames.at(-1)?.note);
    await writeFile(join(dir,"frames.json"),JSON.stringify(frames));
    await writeFile(join(dir,"screen.png"),Buffer.from((await cdp.send("Page.captureScreenshot")).data,"base64"));
    throw error;
  }
}
