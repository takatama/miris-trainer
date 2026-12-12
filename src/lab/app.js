import "./style.css";
import {cubeSvg, palette, dragView, orbitView} from "../trainer/diagram.js";
import {lesson, modes, sides, colors, guide, complete, flowers, describe, crossEdges, recoverCross} from "./lesson.js";

const $=selector=>document.querySelector(selector);
const root=$("main"), stage=$("#cube"), mode=$("#mode");
const params=new URLSearchParams(location.search);
for(const [key,label] of Object.entries(modes)) mode.add(new Option(label,key));
mode.value=Object.hasOwn(modes,params.get("mode"))?params.get("mode"):"sandbox";
let seed=Number(params.get("seed"))>>>0;
let task, cube, history, face, hint, feedback, done, back, busy, drag;
const view=()=>back?"bottomBack":"front";
const opposite=()=>back?"front":"bottomBack";
const locked=()=>busy || Boolean(drag);
const nextMode=()=>Object.keys(modes)[Object.keys(modes).indexOf(mode.value)+1];
const parts=["","センター（1色）","エッジ（2色）","コーナー（3色）"];
const label=id=>[...id].map(c=>colors[c]).join("と");
const faces=[..."UFRLBD"];
const suffixes=["'","2",""];
$("#faces").innerHTML=faces.map(f=>'<button data-face="'+f+'"><i></i>'+sides[f]+' '+f+'</button>').join("");
$("#turns").innerHTML=["↶ 反時計回り","180° 半回転","↷ 時計回り"].map(text=>'<button><strong></strong>'+text+'</button>').join("");

function start() {
  task=lesson(mode.value,seed);
  cube=task.cube;
  history=[];
  face="F";
  back=busy=done=false;
  feedback="";
  hint=task.mode==="guide" || task.actions ? guide(task,cube,0) : null;
  sync();
}
function draw(camera=view(),token,fraction=0) {
  const focus=task.id && !hint ? [cube.locate(task.id)] : task.part && done ? [task.part] : [];
  const pieceMarks=hint ? {source:hint.source,destination:token?[]:hint.destination} : {};
  const options={focus,pieceMarks,token,fraction,showCue:false,tight:true,shadow:false};
  stage.innerHTML=cubeSvg(cube,{...options,view:camera});
  $("#flip span").innerHTML=cubeSvg(cube,{...options,view:opposite()});
  $("#flip small").textContent=back?"表を見る":"裏を見る";
}
function message() {
  if(done) {
    const success={
      parts:parts[task.part?.length]+"を発見", edge:"白が上を向いたよ。", guide:"白が上を向いたよ。",
      cross:"裏を見て、白十字と横の色を確認しよう。", daisy:"花びらが4枚そろったよ。",
    };
    return "できました！ "+(success[task.mode] ?? "工程が完成しました");
  }
  if(feedback) return feedback;
  if(hint) return "実線から点線へ ｜ "+describe(hint.token)+"（"+hint.token+"）";
  if(task.part) return "色の数は、ひとつのパーツについている色の数だよ。";
  if(task.id) return "枠で囲んだ辺を探そう。見えないときは裏を見よう。";
  if(task.mode==="cross") return "花びらの横の色とセンターを合わせてから、下へ移そう。";
  if(task.mode==="daisy") return [
    "白い角は数えないよ。先に置いた白い辺を残そう。",
    "上の空きを探そう。入れたい所に白があれば、上の段でよけよう。",
    "上で横を向いた白は、中段に出してから上げよう。",
  ][seed] ?? "初めての配置で、白い辺を4枚集めてみよう。";
  return "回す面を正面から見た向きが基準。ドラッグで周りを確認できます。";
}

function sync() {
  const n=history.length;
  const {actions,part,id}=task;
  Object.assign(root.dataset,{mode:mode.value,done,busy,board:JSON.stringify(cube.snapshot()),moves:n});
  const cross=task.mode==="cross";
  const guarded=cross && recoverCross(cube,history.at(-1)?.cube);
  const goal=part ? parts[part.length]+"をタップしよう" :
    id ? label(id)+"の辺の白を、黄色の隣で上向きに" :
    actions ? modes[mode.value].replace("のお手本","")+"のお手本" :
    cross ? "横の色も合わせて、下に白十字を作ろう" :
    task.mode==="daisy" ? "黄色の周りに白い辺を4枚集めよう" : "面を選んで回してみよう";
  $("#goal").textContent=goal;
  let progress=n+"手";
  if(actions) progress=n+"/"+actions.length;
  if(cross) progress=crossEdges(cube).length+"/4";
  if(task.mode==="daisy") progress=flowers(cube).length+"/4";
  if(part) progress=done?"1/1":"0/1";
  $("#progress").textContent=progress;
  $("#note").textContent=message();
  $("#faces").hidden=$("#turns").hidden=Boolean(actions || part);
  $("#walk").hidden=!actions;
  $("#walk p").textContent=actions?.[n]?.reason ?? "";
  $("#step").textContent=hint ? describe(hint.token)+"  "+hint.token : "完了";
  $("#step").disabled=done;
  for(const button of $("#faces").children) {
    const f=button.dataset.face;
    button.setAttribute("aria-pressed",String(f===face));
    button.firstChild.style.background=palette[cube.center(f)];
    button.classList.toggle("suggest",hint?.token[0]===f);
    button.disabled=done || guarded;
  }
  [...$("#turns").children].forEach((button,i)=>{
    const token=face+suffixes[i];
    button.dataset.move=token;
    button.firstChild.textContent=token;
    button.classList.toggle("suggest",hint?.token===token);
    button.disabled=done || guarded;
  });
  $("#undo").disabled=!n;
  $("#hint").disabled=Boolean(actions || done || task.mode==="sandbox");
  $("#next").textContent=advanceMode()?"次の練習":"別の問題";
  $("#undo").classList.toggle("suggest",cross && recoverCross(cube,history.at(-1)?.cube));
  $("#grips").hidden=Boolean(actions || part);
  for(const b of $("#grips").children) b.disabled=done || guarded;
  draw();
}
function animate(ms,render,finish) {
  busy=true;
  root.dataset.busy="true";
  const start=performance.now();
  function tick(now) {
    const t=Math.min(1,Math.max(0,(now-start)/ms));
    if(t<1) {
      render(t*t*(3-2*t));
      requestAnimationFrame(tick);
    } else {
      busy=false;
      finish();
      sync();
    }
  }
  requestAnimationFrame(tick);
}
function play(token) {
  if(locked() || done) return;
  if(task.mode==="cross" && recoverCross(cube,history.at(-1)?.cube)) return;
  const previous={cube,face,back,hint,feedback};
  if(hint?.token!==token) hint=null;
  animate(token.endsWith("2")?520:360,t=>draw(view(),token,t),()=>{
    const before=cube;
    history.push(previous);
    cube=cube.turn(token);
    done=complete(task,cube,history.length);
    hint=!done && (task.actions || task.mode==="guide") ? guide(task,cube,history.length) : null;
    feedback="";
    if(task.mode==="cross") {
      if(recoverCross(cube,history.at(-1)?.cube)) feedback="花びらか白十字が外れたよ。「戻す」で元に戻そう。";
      else if(crossEdges(cube).length>crossEdges(before).length) feedback="横の色もそろったよ。次の花びらを探そう。";
    }
    if(task.mode==="daisy") {
      const lost=flowers(before).filter(id=>!flowers(cube).includes(id));
      if(lost.length) feedback=label(lost[0])+"の花びらが外れたよ。「戻す」でやり直せます。";
      else if(flowers(cube).length>flowers(before).length) feedback="白い辺が増えたよ。次の空きを探そう。";
    }
    if(task.mode==="edge" && !done) feedback="白はまだ上向きになっていないよ。枠の位置を確認しよう。";
  });
}
function advanceMode() {
  if(!nextMode()) return false;
  if(task.mode==="sandbox" || task.actions) return true;
  return done && (task.part ? seed%3===2 : task.mode==="guide" || seed>=(task.mode==="daisy"?3:2));
}
function change(newMode,newSeed) {
  mode.value=newMode;
  seed=newSeed>>>0;
  window.history.replaceState(null,"","?mode="+mode.value+"&seed="+seed);
  start();
}
mode.onchange=()=>locked()?mode.value=task.mode:change(mode.value,0);
root.addEventListener("click",event=>{
  const b=event.target.closest("button");
  if(!b || locked()) return;
  if(b.dataset.face) face=b.dataset.face;
  if(b.dataset.move) return play(b.dataset.move);
  if(b.id==="step") return play(hint.token);
  if(b.id==="reset") return start();
  if(b.id==="next") return advanceMode()?change(nextMode(),0):change(task.mode,seed+1);
  if(b.id==="flip") back=!back;
  if(b.id==="undo" && history.length) {
    ({cube,face,back,hint,feedback}=history.pop());
    done=false;
  }
  if(b.id==="hint") {
    feedback="";
    if(task.mode==="cross" && recoverCross(cube,history.at(-1)?.cube)) feedback="「戻す」で直前の盤面に戻ろう。";
    else if(task.part) { back=false; feedback="正面の"+[null,"真ん中","上の中央","右上"] [task.part.length]+"を見てみよう。"; }
    else hint=guide(task,cube,history.length);
  }
  sync();
});
stage.onpointerdown=e=>{
  if(locked() || !e.isPrimary) return;
  drag={x:e.clientX,y:e.clientY,pointer:e.pointerId,position:e.target.dataset.sticker?.split(":")[0]};
  stage.setPointerCapture(e.pointerId);
};
stage.onpointermove=e=>{
  if(drag?.pointer!==e.pointerId) return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(drag.camera || Math.hypot(dx,dy)>6) {
    drag.camera=dragView(view(),dx,dy);
    draw(drag.camera);
  }
};
stage.onpointercancel=stage.onpointerup=e=>{
  if(drag?.pointer!==e.pointerId) return;
  const {camera,position}=drag;
  drag=null;
  if(camera) return animate(250,t=>draw(orbitView(camera,view(),t)),()=>{});
  if(task.part && !done && position && e.type==="pointerup") {
    done=position.length===task.part.length;
    if(done) task.part=position;
    feedback="それは"+parts[position.length]+"だよ。もう一度探そう。";
    sync();
  }
};
start();
