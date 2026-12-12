import "./style.css";
import {edgeCamera,edgePointers,pointSequence} from "./guidance.js";
import {cubeSvg, palette, dragView, orbitView} from "../trainer/diagram.js";
import {lesson, modes, sides, colors, guide, complete, flowers, describe, crossEdges, recoverCross} from "./lesson.js";

const $=selector=>document.querySelector(selector);
const root=$("main"), stage=$("#cube"), mode=$("#mode");
const params=new URLSearchParams(location.search);
for(const [key,label] of Object.entries(modes)) mode.add(new Option(label,key));
mode.value=Object.hasOwn(modes,params.get("mode"))?params.get("mode"):"sandbox";
let seed=Number(params.get("seed"))>>>0;
let task, cube, history, face, hint, feedback, done, back, busy, drag;
let camera, pointers;
const sequence=pointSequence($("#stage"));
const view=()=>back?camera.map(v=>-v):camera;
const opposite=()=>view().map(v=>-v);
const locked=()=>busy || Boolean(drag);
const nextMode=()=>Object.keys(modes)[Object.keys(modes).indexOf(mode.value)+1];
const parts=["","センター（1色）","エッジ（2色）","コーナー（3色）"];
const label=id=>[...id].map(c=>colors[c]).join("と");
const faces=[..."UFRLBD"];
const suffixes=["'","2",""];
$("#faces").innerHTML=faces.map(f=>'<button data-face="'+f+'"><i></i>'+sides[f]+' '+f+'</button>').join("");
$("#turns").innerHTML=["反時計回り","半回転","時計回り"].map(text=>
  '<button><span aria-hidden="true"></span><strong></strong><small>'+text+'</small></button>').join("");

function start() {
  sequence.stop();
  task=lesson(mode.value,seed);
  cube=task.cube;
  history=[];
  face=null;
  camera=task.id ? edgeCamera(task,cube) : [1.55,1.45,2.55];
  back=busy=done=false;
  feedback="";
  hint=task.mode==="guide" || task.actions ? guide(task,cube,0) : null;
  sync();
}
function draw(angle=view(),token,fraction=0) {
  const focus=task.part && done ? [task.part] : [];
  const pieceMarks=hint && !task.id ? {source:hint.source,destination:token?[]:hint.destination} : {};
  const options={focus,pieceMarks,token,fraction,showCue:false,tight:true,shadow:false,
    selectedFace:token?.startsWith("y") ? null : face,
    ...(pointers && !token ? {...pointers,lessonPointers:true} : {})};
  stage.innerHTML=cubeSvg(cube,{...options,view:angle});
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
  if(hint) return (task.id?"白い辺を移そう ｜ ":"実線から点線へ ｜ ")+describe(hint.token)+"（"+hint.token+"）";
  if(task.part) return "色の数は、ひとつのパーツについている色の数だよ。";
  if(task.id) return face ? sides[face]+"面を選択中。下の見本から回し方を選ぼう。" : "白い辺を動かす面を選ぼう。";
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
  pointers=task.id && !done ? edgePointers(task,cube,hint) : null;
  $("#note").textContent=message();
  if(pointers) {
    const phase=document.createElement("span");
    phase.className="sequence";
    phase.innerHTML="<span>① 今の位置</span><span>② "+(hint?"次の位置":"行き先")+"</span>";
    $("#note").prepend(phase);
  }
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
    const token=face && face+suffixes[i];
    if(token) button.dataset.move=token;
    else delete button.dataset.move;
    button.querySelector("strong").textContent=token ?? ["↶","180°","↷"][i];
    button.querySelector("span").innerHTML=token ? cubeSvg(cube,{
      view:view(),token,turnArc:true,miniature:true,tight:true,dim:true,shadow:false,label:describe(token)
    }) : "";
    button.classList.toggle("suggest",Boolean(token && hint?.token===token));
    button.disabled=!token || done || guarded;
  });
  $("#undo").disabled=!n;
  $("#hint").disabled=Boolean(actions || done || task.mode==="sandbox");
  $("#next").textContent=advanceMode()?"次の練習":"別の問題";
  $("#undo").classList.toggle("suggest",cross && recoverCross(cube,history.at(-1)?.cube));
  $("#grips").hidden=Boolean(actions || part);
  for(const b of $("#grips").children) b.disabled=done || guarded;
  draw();
  if(!pointers) sequence.stop();
  else if(!$("#stage").dataset.phase) sequence.start();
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
  sequence.stop();
  const previous={cube,face,back,hint,feedback};
  if(hint?.token!==token) hint=null;
  animate(token.endsWith("2")?520:360,t=>draw(view(),token,t),()=>{
    const before=cube;
    history.push(previous);
    cube=cube.turn(token);
    face=null;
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
    if(task.mode==="edge" && !done) feedback="白はまだ上向きになっていないよ。印を見てみよう。";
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
// Chromium may suppress the synthetic click immediately after a touch drag.
// Handle touch releases directly, leaving mouse and keyboard activation to click.
root.addEventListener("pointerup",event=>{
  if(event.pointerType!=="touch" || !event.isPrimary) return;
  const button=event.target.closest("button");
  if(button?.contains(document.elementFromPoint(event.clientX,event.clientY))) activate(event);
});
root.addEventListener("click",event=>{
  if(event.pointerType!=="touch" && !event.sourceCapabilities?.firesTouchEvents) activate(event);
});
function activate(event) {
  const b=event.target.closest("button");
  if(!b || b.disabled || locked()) return;
  if(b.dataset.face) {
    face=b.dataset.face;
    const [axis,sign]=({R:[0,1],L:[0,-1],U:[1,1],D:[1,-1],F:[2,1],B:[2,-1]})[face];
    if(view()[axis]*sign<0) back=!back;
    feedback="";
  }
  if(b.dataset.move) return play(b.dataset.move);
  if(b.id==="step") return play(hint.token);
  if(b.id==="reset") return start();
  if(b.id==="next") return advanceMode()?change(nextMode(),0):change(task.mode,seed+1);
  if(b.id==="flip") back=!back;
  if(b.id==="undo" && history.length) {
    sequence.stop();
    ({cube,face,back,hint,feedback}=history.pop());
    done=false;
  }
  if(b.id==="hint") {
    sequence.stop();
    feedback="";
    if(task.mode==="cross" && recoverCross(cube,history.at(-1)?.cube)) feedback="「戻す」で直前の盤面に戻ろう。";
    else if(task.part) { back=false; feedback="正面の"+[null,"真ん中","上の中央","右上"] [task.part.length]+"を見てみよう。"; }
    else hint=guide(task,cube,history.length);
  }
  sync();
}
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
