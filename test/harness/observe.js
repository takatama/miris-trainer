// Serialize plain observations so rules can also run on saved traces.
function read() {
  const root=document.querySelector("main");
  const {mode,board,busy,moves,done}=root.dataset;
  const stickers=[...document.querySelectorAll("#cube [data-sticker],#flip [data-sticker]")].map(s=>[s.dataset.sticker,s.dataset.color,getComputedStyle(s).fill]);
  const marker=kind=>document.querySelector('[data-piece-mark="'+kind+'"]')?.dataset.markedSticker.split(":")[0];
  const source=marker("source"), destination=marker("destination");
  const note=document.querySelector("#note").textContent;
  const token=note.match(/（([A-Za-z]+['2]?)）/)?.[1];
  const boxes=[...document.querySelectorAll("button,select")].filter(b=>b.getClientRects().length).map(b=>{
    const {x,y,width:w,height:h}=b.getBoundingClientRect();
    const hit=[.2,.5,.8].every(u=>[.2,.5,.8].every(v=>b.contains(document.elementFromPoint(x+w*u,y+h*v))));
    return {id:b.id||(b.dataset.face?"face-"+b.dataset.face:"turn-"+b.dataset.move),x,y,w,h,hit};
  });
  return {mode,board:JSON.parse(board),busy:busy==="true",moves:Number(moves),done:done==="true",
    progress:document.querySelector("#progress").textContent,note,stickers,
    guide:source || destination || token ? {source,destination,token}:null,
    width:innerWidth,height:innerHeight,scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],boxes};
}
export const observe=evaluate=>evaluate("("+read.toString()+")()");
