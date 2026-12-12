// Serialize plain observations so rules can also run on saved traces.
function read() {
  const root=document.querySelector("main");
  const {mode,board,busy,moves,done}=root.dataset;
  const stickers=[...document.querySelectorAll("#cube [data-sticker],#flip [data-sticker]")].map(s=>[s.dataset.sticker,s.dataset.color,getComputedStyle(s).fill]);
  const marker=kind=>document.querySelector('[data-piece-mark="'+kind+'"]')?.dataset.markedSticker.split(":")[0];
  const source=marker("source"), destination=marker("destination");
  const note=document.querySelector("#note").textContent;
  const token=note.match(/（([A-Za-z]+['2]?)）/)?.[1];
  function pointerGeometry(node) {
    const marker=node.firstElementChild.transform.baseVal.getItem(0).matrix;
    const rotation=node.firstElementChild.transform.baseVal.getItem(1).matrix;
    const svg=node.ownerSVGElement;
    function center(id) {
      const {x,y,width,height}=svg.querySelector('[data-sticker="'+id+'"]').getBBox();
      return [x+width/2,y+height/2];
    }
    const f=node.dataset.at.split(":")[1];
    return {tip:[marker.e,marker.f],target:center(node.dataset.at),outward:[rotation.c,rotation.d],
      face:center(f+":"+f)};
  }
  const pointers=[...document.querySelectorAll("#stage [data-pointer]")].map(node=>({
    geometry:node.querySelector("[data-watch-cone]") ? pointerGeometry(node) : null,
    kind:node.dataset.pointer,at:node.dataset.at,cone:Boolean(node.querySelector("[data-watch-cone]")),
    visible:getComputedStyle(node).display!=="none",main:Boolean(node.closest("#cube"))
  }));
  const selected=document.querySelector("#faces [aria-pressed=true]")?.dataset.face;
  const layer=[...document.querySelectorAll("#stage [data-layer]")].map(node=>node.dataset.layerSticker);
  function arcGeometry(button) {
    const path=button.querySelector("[data-turn-arc] path");
    if(!path) return null;
    const face=button.dataset.move[0];
    const box=button.querySelector('[data-sticker="'+face+':'+face+'"]').getBBox();
    const points=path.getAttribute("d").match(/-?[\d.]+,-?[\d.]+/g).map(s=>s.split(",").map(Number));
    return [points[0],points.at(-1)].map(([x,y])=>[x-box.x-box.width/2,y-box.y-box.height/2]);
  }
  const previews=[...document.querySelectorAll("#turns button")].map(b=>({
    disabled:b.disabled, move:b.dataset.move, cue:b.querySelector("[data-cue]")?.dataset.direction,
    geometry:arcGeometry(b),arc:b.querySelector("[data-turn-arc]")?.dataset.turnArc,
    triangles:b.querySelectorAll("polygon").length,
    stickers:[...b.querySelectorAll("[data-sticker]")].map(n=>[n.dataset.sticker,n.dataset.color])
  }));
  const at=kind=>pointers.find(p=>p.kind===kind)?.at.split(":")[0];
  const boxes=[...document.querySelectorAll("button,select")].filter(b=>b.getClientRects().length).map(b=>{
    const {x,y,width:w,height:h}=b.getBoundingClientRect();
    const hit=[.2,.5,.8].every(u=>[.2,.5,.8].every(v=>b.contains(document.elementFromPoint(x+w*u,y+h*v))));
    return {id:b.id||(b.dataset.face?"face-"+b.dataset.face:b.closest("#turns")?"turn-"+[...b.parentNode.children].indexOf(b):b.dataset.move),x,y,w,h,hit};
  });
  return {mode,pointers,selected,layer,previews,board:JSON.parse(board),busy:busy==="true",moves:Number(moves),done:done==="true",
    progress:document.querySelector("#progress").textContent,note,stickers,
    guide:source || destination || token ? {source:source ?? at("source"),destination:destination ?? at("destination"),token}:null,
    width:innerWidth,height:innerHeight,scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],boxes};
}
export const observe=evaluate=>evaluate("("+read.toString()+")()");
