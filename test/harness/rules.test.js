import test from "node:test";
import assert from "node:assert/strict";
import {Cube} from "../../src/engine/cube.js";
import {checkArc, checkGuide, layout, turn, petals} from "./rules.js";

test("face cycles independently predict every sticker",()=>{
  const cube = new Cube().apply("F2 U B' R D2 L");
  for(const face of [..."URFDLBxyz","Dw","Uw"]) for(const suffix of ["","'","2"]) {
    const token=face+suffix;
    assert.deepEqual(turn(cube.snapshot(),token),cube.turn(token).snapshot(),token);
  }
});
test("a stale or reversed marker fails even when present",()=>{
  const guide={source:"DR",destination:"UR",token:"R2"};
  checkGuide(guide);
  for(const destination of ["UF","DR",null]) assert.throws(()=>checkGuide({...guide,destination}));
  assert.throws(()=>checkGuide({source:"FR",destination:"UR",token:"R'"}));
});
test("white corners are not petals",()=>{
  const board=new Cube().apply("x2 F2").snapshot();
  board.U.UFR="W";
  assert.deepEqual(petals(board),["UF"]);
});
test("reject occlusion, small targets, shifts, overlap and missing controls",()=>{
  const a={id:"A",x:0,y:0,w:48,h:48,hit:true};
  const b={...a,x:56,id:"B"};
  const base={width:320,height:568,scroll:[320,568],boxes:[a,b]};
  layout(base);
  for(const patch of [{hit:false},{w:47},{x:58},{x:55},{x:300}])
    assert.throws(()=>layout({...base,boxes:[a,{...b,...patch}]},base));
  assert.throws(()=>layout({...base,boxes:[]}));
});

test("miniature arrow geometry distinguishes quarter, inverse and half turns",()=>{
  const clockwise=[[0,-50],[30,10]];
  checkArc("F",clockwise);
  checkArc("F2",[[0,-50],[0,50]]);
  assert.throws(()=>checkArc("F'",clockwise),/winding/);
  assert.throws(()=>checkArc("F2",clockwise),/half turn/);
  assert.throws(()=>checkArc("F",[[0,0],[10,50]]),/collapsed/);
});
