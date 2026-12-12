import test from "node:test";
import assert from "node:assert/strict";
import {lesson, guide, complete, edgeRoute, flowers, recoverCross} from "../../src/lab/lesson.js";
import {checkGuide, petals, turn} from "./rules.js";
import {Cube} from "../../src/engine/cube.js";

test("single target only, including alternative routes and regrips",()=>{
  for(let seed=0;seed<8;seed++) {
    const task=lesson("edge",seed);
    assert.equal(complete(task,task.cube),false);
    assert.equal(edgeRoute(task.cube,task.id).length,1);
    for(const move of ["U","R","F","L","D","B","y","y'","F2","R2"]) {
      const cube=task.cube.turn(move);
      const route=edgeRoute(cube,task.id);
      const final=cube.apply(route);
      const position=final.locate(task.id);
      assert.ok(position.startsWith("U") && final.sticker(position,"U")==="W");
      assert.ok(complete(task,final));
    }
  }
  const task=lesson("edge");
  assert.equal(complete(task,task.cube.turn("F2")),false);
  assert.equal(complete(task,task.cube.apply("R' R' R'")),true);
});
test("15 partial daisies and unseen scrambles, no stale destination",()=>{
  const task=lesson("daisy");
  const boards=Array.from({length:15},(_,i)=>task.cube.apply(["F2","R2","B2","L2"].filter((_,j)=>i>>j&1)));
  for(let seed=3;seed<103;seed++) boards.push(lesson("daisy",seed).cube);
  for(let cube of boards) {
    for(let i=0;i<32 && !complete(task,cube);i++) {
      const g=guide(task,cube,i);
      checkGuide(g);
      const previous=flowers(cube);
      const after=turn(cube.snapshot(),g.token);
      cube=cube.turn(g.token);
      assert.deepEqual(cube.snapshot(),after);
      assert.ok(previous.every(id=>flowers(cube).includes(id)));
      assert.equal(flowers(cube).length,petals(after).length);
    }
    assert.equal(petals(cube.snapshot()).length,4);
    assert.ok(complete(task,cube));
  }
});
for(const mode of ["white-cross","three-slots","yellow-cross","yellow-alignment","three-more-corners","final-corners"]) {
  test(mode+" tracked pieces and stage boundary",()=>{
    for(let seed=0;seed<8;seed++) {
      const task=lesson(mode,seed);
      assert.ok(task.actions.length);
      let cube=task.cube;
      for(const [index,step] of task.actions.entries()) {
        const g=guide(task,cube,index);
        checkGuide(g);
        assert.equal(g.token,step.token);
        const next=cube.turn(step.token);
        assert.deepEqual(next.snapshot(),turn(cube.snapshot(),step.token));
        cube=next;
      }
      assert.ok(complete(task,cube,task.actions.length));
      if(mode==="final-corners") for(const face of Object.values(cube.snapshot()))
        assert.equal(new Set(Object.values(face)).size,1);
    }
  });
}
test("white cross hints keep aligned white edges and finish with matching sides",()=>{
  for(let seed=0;seed<64;seed++) {
    const task=lesson("cross",seed);
    let cube=task.cube;
    assert.equal(petals(cube.snapshot()).length,4);
    const solved=c=>["F","R","B","L"].filter(f=>c.D["D"+f]==="W" && c[f]["D"+f]===c[f][f]);
    for(let i=0;i<8 && !complete(task,cube);i++) {
      const g=guide(task,cube,i);
      checkGuide(g);
      const before=solved(cube.snapshot());
      cube=cube.turn(g.token);
      assert.ok(before.every(f=>solved(cube.snapshot()).includes(f)));
    }
    assert.equal(solved(cube.snapshot()).length,4);
    assert.ok(complete(task,cube));
  }
});

test("the sideways example actually starts with a sideways white edge",()=>{
  const {cube}=lesson("daisy",2);
  assert.equal(petals(cube.snapshot()).length,3);
  assert.ok(["UF","UR","UB","UL"].some(p=>cube.sticker(p,p[1])==="W"));
});

test("a cross edge cannot silently become a petal again",()=>{
  const solved=new Cube().turn("x2");
  assert.equal(recoverCross(solved.turn("y"),solved),false);
  assert.equal(recoverCross(solved.turn("F2"),solved),true);
});
