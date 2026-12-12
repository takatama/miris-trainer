import assert from "node:assert/strict";
import test from "node:test";
import { Cube, FACES, IS, MIRIS, moveGeometry } from "../src/engine/cube.js";
import { STEPS, finalCornersDone, slotAt, workSlots } from "../src/engine/conditions.js";
import { solveScramble } from "../src/engine/solver.js";
import { course, focusedPositions, guides, practice, observation, observationCount, observationScene, yellowSideMatches } from "../src/trainer/fixtures.js";
import { cubeSvg, rotatePoint, slotView, stickerPlacement, teachingViews } from "../src/trainer/diagram.js";
import { moveWords, repetitionFrames } from "../src/trainer/player.js";
import { ruby } from "../src/trainer/reading.js";
import { originalUrl } from "../src/trainer/sources.js";
import { faceAt, prepare, shortest } from "../src/scenarios/model.js";

test("持ち替え後も、同じ色の面を回すと同じクエストのゴールになる", () => {
  const setup = {inverseMoves:["R","x2"]};
  const controls = ["U","U'","R","R'"];
  for (const id of ["state","pieces"]) {
    const quest = {setup, controls, mechanic:"mission", guard:{id:"none"},
      goal:{id,params:{moves:["R"],positions:["UR"]}}};
    const board = prepare(quest);
    const gripped = board.cube.turn("y'");
    const move = faceAt(board.cube,gripped,"R");
    assert.notEqual(move,"R");
    assert.equal(board.keeps(gripped),false);
    assert.equal(board.keeps(gripped.turn(move)),true);
    assert.deepEqual(shortest(quest,board,gripped,1,[move]),[move]);
  }
  const quest = {setup, controls, mechanic:"mission", guard:{id:"none"},
    goal:{id:"front-center",params:{moves:["y'"]}}};
  const board = prepare(quest);
  assert.equal(board.keeps(board.cube),false);
  assert.equal(board.keeps(board.cube.turn("y'")),true);
});

test("35の教材例は合法な履歴由来で前後の状態・注目ピース・適用ルールを再現する", () => {
  const scenarios = course.flatMap(chapter => chapter.cases);
  assert.equal(scenarios.length, 35);
  assert.equal(new Set(scenarios.map(item => `${item.step}/${item.id}`)).size, scenarios.length);
  const traces = new Map();
  for (const scenario of scenarios) {
    if (!traces.has(scenario.source)) traces.set(scenario.source, solveScramble(scenario.source));
    const original = traces.get(scenario.source).history[scenario.index];
    assert.equal(original.step, scenario.step);
    assert.ok(scenario.rules.includes(original.rule));
    assert.equal(original.reason, scenario.reason);
    assert.deepEqual(scenario.cube.snapshot(), original.before);
    assert.deepEqual(scenario.beforeSnapshot, original.before);
    assert.deepEqual(scenario.afterSnapshot, original.after);
    assert.deepEqual(scenario.cube.apply(scenario.moves).snapshot(), original.after);
    assert.deepEqual(scenario.after.snapshot(), original.after);
    assert.ok(scenario.focus.length && focusedPositions(scenario.cube, scenario.focus).length);
    assert.ok(scenario.identify && scenario.instruction && scenario.check);
  }
});

test("すべての終了条件の図をエンジンの条件で確認する", () => {
  for (const [i, chapter] of course.entries()) {
    const { cube, workSlot } = chapter.target;
    assert.ok(STEPS[i].end(cube, workSlot), chapter.id);
    if (i + 1 < course.length) assert.ok(STEPS[i + 1].start(cube, workSlot), chapter.id);
  }
  const reserve = course[2].cases.find(item => item.id === "reserve-all");
  assert.equal(workSlots(reserve.cube).filter(item => item.solved).length, 4);
  assert.equal(reserve.moves.length, 0);
  assert.ok(slotAt(reserve.cube, reserve.workSlot));
});

test("デイジーの向き別の例と、黄色十字の隣接・対向の図が説明に一致する", () => {
  const daisy = id => course[0].cases.find(item => item.id === id);
  for (const id of ["bottom-side", "bottom-down"]) {
    const { cube, focus } = daisy(id);
    assert.ok(focus[0].position.includes("D"));
    assert.equal(cube.sticker(focus[0].position, "D") === "W", id === "bottom-down");
  }
  const flipped = daisy("flipped");
  assert.ok(flipped.focus[0].position.includes("U"));
  assert.notEqual(flipped.cube.sticker(flipped.focus[0].position, "U"), "W");
  const ring = ["UF", "UR", "UB", "UL"];
  for (const { comparison, compare } of course[4].cases.filter(item => item.comparison)) {
    assert.deepEqual(ring.filter(position => comparison.cube.isSolved(position)), comparison.positions);
    const [first, second] = comparison.positions.map(position => ring.indexOf(position));
    assert.equal(second - first === 2, compare === "opposite");
  }
});

test("動く層と全ステッカーの3D座標がエンジンの回転後に一致する", () => {
  const cube = new Cube().apply("x2 R F2 L' D2 U'");
  const geometryKey = (point, normal) => [...point, ...normal].map(value => Math.round(value)).join(",");
  const base = stickerPlacement(cube);
  for (const turn of ["U", "D", "R", "L", "F", "B", "Dw", "Uw", "x", "y", "z"]) {
    for (const suffix of ["", "'", "2"]) {
      const token = turn + suffix;
      const move = moveGeometry(token);
      const angle = move.turns * Math.PI / 2;
      const result = new Map(stickerPlacement(cube.turn(token)).map(item => [geometryKey(item.point, item.normal), item.color]));
      for (const { point, normal, color } of base) {
        const rotate = value => move.includes(point) ? rotatePoint(value, move.axis, angle) : value;
        assert.equal(result.get(geometryKey(rotate(point), rotate(normal))), color, token);
      }
    }
  }
  assert.equal(stickerPlacement(cube).length, 54);
  const back = cubeSvg(cube, { view: "back" });
  const bottom = cubeSvg(cube, { view: "bottom" });
  assert.ok(back.includes(`data-sticker="B:B" data-color="${cube.center("B")}"`));
  assert.ok(bottom.includes(`data-sticker="D:D" data-color="${cube.center("D")}"`));
  assert.notEqual(cubeSvg(cube, { token: "Dw", dim: true }), cubeSvg(cube, { token: "Dw" }));
  assert.ok(cubeSvg(cube, { token: "R" }).includes('data-direction="R"'));
});

test("基礎の配色と左右の回転説明をエンジンと共有する", () => {
  const base = new Cube();
  for (const topic of [...guides, ...practice]) {
    const centerColors = FACES.map(face => topic.cube.center(face)).sort();
    assert.deepEqual(centerColors, FACES.map(face => base.center(face)).sort());
    for (const turn of topic.moves) assert.ok(moveWords(turn).name);
  }
  const orientation = guides.find(item => item.id === "orientation");
  assert.ok(orientation.focus[0].piece.includes("W"));
  assert.ok(orientation.cube.apply(orientation.moves).isSolved("DR"));
  assert.deepEqual(practice[0].moves, ["U", "R", "U'", "R'"]);
  assert.deepEqual(practice[1].moves, ["U'", "L'", "U", "L"]);
  assert.equal(moveWords("L'").direction, "反時計回りに90°");
  assert.equal(moveWords("Dw'").name, "下の2段を一緒に回す");
});


test("観戦用の全スクランブルが実際の履歴に従い、工程をまたいで全面完成する", () => {
  assert.ok(observation().stages.every(stage => stage.end > stage.start));
  for (let index = 0; index < observationCount; index++) {
    const movie = observation(index);
    const trace = solveScramble(movie.source);
    assert.equal(movie.frames.length, movie.moves.length);
    const original = trace.history.flatMap(action => action.operations.map(move => move.token));
    const states = original.reduce((states, token) => {
      states.push(states.at(-1).turn(token));
      return states;
    }, [movie.cube]);
    let replay = movie.cube;
    for (const [i, token] of movie.moves.entries()) {
      replay = replay.turn(token);
      assert.equal(replay.key, states[movie.originalIndices[i + 1]].key, token);
    }
    assert.equal(movie.cube.key, new Cube().apply(movie.source).key);
    assert.ok(finalCornersDone(movie.cube.apply(movie.moves)));
    for (const [i, stage] of movie.stages.entries()) {
      assert.equal(movie.originalIndices[stage.start], trace.history.slice(0, stage.from).flatMap(action => action.operations).length);
      const cube = movie.cube.apply(movie.moves.slice(0, stage.end));
      assert.ok(STEPS[i].end(cube, stage.workSlot), stage.id);
    }
  }
});

test("観戦する各判断のピースと行き先が主図または補助図で見える", () => {
  for (let sample = 0; sample < observationCount; sample++) {
    const movie = observation(sample);
    let cube = movie.cube;
    for (const start of new Set(movie.actionStarts)) {
      const action = movie.frames[start];
      const { positions, focusStickers, work, destination, detour } = observationScene(cube, action);
      const targets = positions.map(position =>
        focusStickers.filter(([piece]) => piece === position).map(([, face]) => face));
      if (destination) targets.push([destination[1]]);
      const images = teachingViews(targets, work).map(view =>
        cubeSvg(cube, { view, focusStickers, work, destination, shadow: false })).join("");
      for (const position of positions) {
        const marked = focusStickers.some(([piece, face]) => piece === position &&
          [...images.matchAll(/data-sticker="([^"]+)"[^>]* data-watch-focus/g)].some(match => {
            const [drawn, side] = match[1].split(":");
            return side === face && [...drawn].sort().join("") === [...piece].sort().join("");
          }));
        assert.ok(marked, `${sample}/${action.rule}/${position}`);
      }
      if (action.rule.startsWith("extract-")) {
        assert.ok(work.some(position => [...position].sort().join("") === [...positions[0]].sort().join("")));
      }
      const before = cube;
      const moves = action.operations.map(move => move.token);
      cube = cube.apply(moves);
      if (detour) {
        const prepared = before.apply(moves.slice(0, detour.prepareAt));
        const clearing = before.apply(moves.slice(0, detour.clearAt));
        assert.equal(before.sticker(...detour.blocked), "Y");
        assert.equal(clearing.piece(detour.landing[0]), detour.piece);
        assert.notEqual(prepared.sticker(...detour.landing), "Y");
        assert.equal(cube.sticker(cube.locate(detour.piece), "U"), "Y", "よけた黄色は上向きのまま");
      }
      if (["lift-from-bottom", "half-from-bottom"].includes(action.rule)) {
        assert.ok(positions[0].includes("D"));
        assert.equal(destination[1], "U");
        assert.equal(cube.sticker(...destination), "W");
        if (action.rule === "half-from-bottom") {
          assert.match(action.operations.at(-1).token, /^[FRBL]2$/);
          assert.equal(movie.originalIndices[start + action.operations.length] - movie.originalIndices[start], action.operations.length + 1);
        } else {
          assert.equal(movie.frames[action.lookFrom], action);
        }
      }
      if (action.step === "yellow-cross" && destination) {
        const face = FACES.find(face => cube.center(face) === before.center(destination[0][1]));
        assert.equal(cube.sticker(`U${face}`, "U"), "Y");
        assert.equal(cube.piece(`U${face}`), action.focus[0].piece);
      } else if (destination) {
        if (action.step === "white-cross") {
          assert.equal(destination[1], "D");
          assert.equal(cube.sticker(...destination), "W");
        }
        assert.equal(cube.piece(destination[0]), action.focus[0].piece);
        assert.ok(images.includes("data-watch-destination"));
      }
      assert.ok(!images.includes("<ellipse"));
    }
  }
});

test("黄色十字の横の色から隣り合う一致と向かい合う一致を見分ける", () => {
  const patterns = new Set();
  for (let sample = 0; sample < observationCount; sample++) {
    const movie = observation(sample);
    const cube = movie.cube.apply(movie.moves.slice(0, movie.stages[4].start));
    const { current, token, sides, pattern } = yellowSideMatches(cube);
    const actual = token ? cube.turn(token) : cube;
    for (const side of current) assert.equal(side.matches, cube.sticker(`U${side.face}`, side.face) === cube.center(side.face));
    for (const side of sides) assert.equal(side.matches, actual.sticker(`U${side.face}`, side.face) === actual.center(side.face));
    const matched = sides.filter(side => side.matches).map(side => side.face).join("");
    if (pattern === "opposite") assert.match(matched, /^(FB|RL)$/);
    if (pattern === "adjacent") assert.match(matched, /^(FR|RB|BL|FL)$/);
    if (pattern === "all") assert.equal(matched.length, 4);
    patterns.add(pattern);
  }
  assert.deepEqual(patterns, new Set(["adjacent", "opposite", "all"]));
});

test("STEP 3 の開始と4手の直前に、使うスロットと注目ピースが同じ図に見える", () => {
  for (let sample = 0; sample < observationCount; sample++) {
    const movie = observation(sample);
    const groups = repetitionFrames(movie);
    for (const start of new Set(movie.actionStarts)) {
      const shot = movie.frames[start];
      if (shot.step !== "three-slots") continue;
      const hand = groups.slice(start, start + shot.operations.length).find(Boolean);
      for (const index of new Set([start, hand?.start ?? start])) {
        const cube = movie.cube.apply(movie.moves.slice(0, index));
        const { positions, work } = observationScene(cube, shot, false);
        const focusStickers = positions.flatMap(position => [...position].map(face => [position, face]));
        const image = cubeSvg(cube, { view: slotView(work), work, focusStickers });
        assert.equal((image.match(/data-work-slot/g) ?? []).length, 4, shot.rule);
        const visible = [...image.matchAll(/data-sticker="([^:]+):[^"]+"[^>]* data-watch-focus/g)]
          .map(match => [...match[1]].sort().join(""));
        for (const position of positions) {
          assert.ok(visible.includes([...position].sort().join("")), `${shot.rule}: ${position}`);
        }
      }
    }
  }
});

test("STEP 3 のエッジの行き先は横の色が合うセンターの上に表示される", () => {
  for (let sample = 0; sample < observationCount; sample++) {
    const movie = observation(sample);
    const hands = repetitionFrames(movie);
    for (const start of new Set(movie.actionStarts)) {
      const shot = movie.frames[start];
      if (!shot.rule.startsWith("pair-")) continue;
      const cube = movie.cube.apply(movie.moves.slice(0, start));
      const { pairAlignment, pairCorner, work } = observationScene(cube, shot);
      const hand = hands.slice(start).find(Boolean);
      const beforeHand = movie.cube.apply(movie.moves.slice(0, hand.start));
      const [cornerDestination, faceUp] = pairCorner;
      assert.equal(beforeHand.apply(movie.moves.slice(hand.start, hand.start + 4)).locate(shot.focus[1].piece), cornerDestination);
      assert.ok(cornerDestination.includes(faceUp));
      const cornerImage = cubeSvg(beforeHand, {
        view: slotView(observationScene(beforeHand, shot, false).work), destination: pairCorner,
      });
      assert.ok(cornerImage.includes("data-watch-destination"));
      const edge = shot.focus[0].piece;
      const source = cube.locate(edge);
      const side = [...source].find(face => face !== "U");
      if (hands[start] || !movie.moves[start].startsWith("U")) {
        assert.equal(pairAlignment, undefined);
        continue;
      }
      const [target, face] = pairAlignment;
      assert.equal(cube.turn(movie.moves[start]).locate(edge), target);
      assert.equal(cube.sticker(source, side), cube.center(face));
      const focusStickers = [...source].map(face => [source, face]);
      const image = cubeSvg(cube, { view: slotView(work), work, focusStickers, destination: pairAlignment });
      assert.match(image, /data-watch-destination(?:[ >])/);
      assert.match(image, /data-watch-focus(?:[ />])/);
      assert.match(image, /data-work-slot/);
    }
  }
});

test("行き先の円錐は下面・正面・右面それぞれの法線に沿う", () => {
  const cube = new Cube();
  for (const [face, angle] of [["D", 0], ["F", 120], ["R", -120]]) {
    const image = cubeSvg(cube, { view: "bottom", destination: [face, face] });
    const [, turn] = image.match(/data-watch-destination transform="translate\([^)]*\) rotate\(([^)]*)\)"/);
    assert.ok(Math.abs(Number(turn) - angle) < 0.05, face);
  }
  const headOn = cubeSvg(cube, { view: "top", destination: ["U", "U"] });
  assert.ok(headOn.includes("data-watch-destination") && !headOn.includes("data-watch-cone"));
});

test("STEP 6 の円錐は、下段を回したあとに囲んだ角が来る場所を指す", () => {
  for (let sample = 0; sample < observationCount; sample++) {
    const movie = observation(sample);
    let cube = movie.cube;
    for (const start of new Set(movie.actionStarts)) {
      const shot = movie.frames[start];
      if (shot.rule.startsWith("place-yellow-") && shot.operations[0].token.startsWith("D")) {
        const { positions, focusStickers, cornerSetup } = observationScene(cube, shot);
        assert.deepEqual(positions, [cube.locate(cornerSetup.piece)]);
        assert.notEqual(positions[0], "DFR");
        const aligned = cube.turn(shot.operations[0].token);
        assert.equal(aligned.piece(cornerSetup.destination[0]), cornerSetup.piece);
        assert.equal(aligned.piece("UFR"), cube.piece("UFR"));
        assert.match(cubeSvg(cube, { view: "FR", focusStickers, destination: cornerSetup.destination }), /data-watch-cone/);
      }
      cube = cube.apply(shot.operations.map(({ token }) => token));
    }
  }
});

test("IS / MirIS の連続回数を数え、準備の手や履歴上の判断の境界で区切る", () => {
  const moves = ["D", ...IS, ...IS, "U", ...MIRIS, ...IS, ...IS];
  const action = {};
  const frames = moves.map((_, i) => i < 18 ? action : {});
  const groups = repetitionFrames({ moves, frames });
  assert.equal(groups[0], undefined);
  assert.deepEqual(groups[1], { name: "右の4手", start: 1, size: 4, count: 2 });
  assert.equal(groups[1], groups[8]);
  assert.equal(groups[9], undefined);
  assert.deepEqual(groups[10], { name: "左の4手", start: 10, size: 4, count: 1 });
  assert.deepEqual(groups[14], { name: "右の4手", start: 14, size: 4, count: 1 });
  assert.equal(groups[18], undefined);
  assert.equal(repetitionFrames({ moves })[18].count, 2);
  assert.equal(repetitionFrames({ moves: IS.slice(0, -1) }).filter(Boolean).length, 0);
});

test("持ち替えには矢印、層の回転には側面の動くシールに三角形を表示する", () => {
  const cube = new Cube();
  const marks = markup => [...markup.matchAll(/data-cue-sticker="([^"]+)"/g)].map(match => match[1]);
  const front = token => cubeSvg(cube, { view: "front", token });
  for (const view of ["front", "left", "back", "backRight", "bottom", "top"]) {
    for (const token of ["U", "R'", "F2", "D", "L2", "B'", "x", "y'", "z2", "Dw", "Uw'"]) {
      const markup = cubeSvg(cube, { view, token });
      assert.equal((markup.match(/data-direction=/g) ?? []).length, 1);
      assert.ok(!markup.includes("NaN"), `${view}/${token}`);
      if (/^[xyz]/.test(token)) {
        assert.ok(markup.includes('data-cue="regrip"'));
        assert.ok(!markup.includes("<polygon"));
      } else {
        assert.ok(marks(markup).length >= 3, `${view}/${token}`);
        const move = moveGeometry(token);
        const placements = stickerPlacement(cube);
        for (const mark of marks(markup)) {
          const [position, face] = mark.split(":");
          const sticker = placements.find(sticker => sticker.position === position && sticker.face === face);
          assert.ok(move.includes(sticker.point) && sticker.normal[move.axis] === 0, mark);
        }
        assert.equal((markup.match(/<polygon/g) ?? []).length, marks(markup).length * (token.endsWith("2") ? 2 : 1));
      }
      assert.ok(!cubeSvg(cube, { view, token, fraction: .25 }).includes("data-direction="));
    }
  }
  assert.deepEqual(marks(front("U")).sort(), ["UF:F", "UFR:F", "UFR:R", "ULF:F", "UR:R", "URB:R"]);
  assert.equal(marks(front("Dw")).length, 12);
  assert.ok(front("B").includes('data-cue-placement="surface"'));
  const top = cubeSvg(cube, { view: "top", token: "U" });
  assert.ok(top.includes('data-cue-placement="inset"'));
  assert.equal(marks(top).length, 3);
  const heading = (markup, sticker) => {
    const points = markup.split(`data-cue-sticker="${sticker}"><polygon points="`)[1].split('"')[0];
    const [tip, a, b] = points.split(" ").map(point => point.split(",").map(Number));
    return tip.map((value, i) => value - (a[i] + b[i]) / 2);
  };
  assert.ok(heading(front("U"), "UF:F")[0] < 0);
  assert.ok(heading(front("U'"), "UF:F")[0] > 0);
  assert.ok(heading(front("R"), "FR:F")[1] < 0);
  assert.ok(heading(front("L"), "LF:F")[1] > 0);

  for (const edge of ["FR", "RB", "BL", "LF"]) {
    const work = [edge, "D" + edge];
    const view = slotView(work);
    const markup = cubeSvg(cube, { view, work, focus: [edge] });
    for (const face of edge) assert.ok(markup.includes(`data-sticker="${edge}:${face}"`), view);
    const outlineX = [...markup.matchAll(/<path d="([^"]+)"[^>]*data-work-slot/g)].flatMap(match =>
      [...match[1].matchAll(/(-?[\d.]+),-?[\d.]+/g)].map(point => Number(point[1])));
    assert.equal((markup.match(/data-work-slot/g) ?? []).length, 4);
    assert.equal((Math.min(...outlineX) + Math.max(...outlineX)) / 2, 180, edge);
  }
});

test("ルビは長い語を優先し、原典リンクを工程と左右の手順に対応づける", () => {
  assert.equal(ruby("右手前 & 反時計回り"), "<ruby>右手前<rt>みぎてまえ</rt></ruby> &amp; <ruby>反時計回り<rt>はんとけいまわり</rt></ruby>");
  assert.equal(ruby("回して、3回ずつ回す"), "<ruby>回<rt>まわ</rt></ruby>して、3<ruby>回<rt>かい</rt></ruby>ずつ<ruby>回<rt>まわ</rt></ruby>す");
  assert.equal(ruby("<script>"), "&lt;script&gt;");
  assert.deepEqual(course.map(chapter => new URL(originalUrl(chapter.id)).hash),
    ["#daisy", "#cross", "#thCE", "#tco", "#tcp", "#thMC", "#f2c"]);
  assert.equal(originalUrl("is"), "https://cube.rider.biz/#is");
  assert.equal(originalUrl("miris"), "https://cube.rider.biz/#miris");
});

test("ルビは送り仮名・初出・非表示の指定を尊重する", () => {
  assert.equal(ruby("移動 選択 周囲 残念 閉会"), "移動 選択 周囲 残念 閉会");
  for (const word of ["囲んだ", "移す", "選び", "閉じる", "残り"]) {
    assert.match(ruby(word), /<ruby>/);
  }
  assert.equal(ruby("上段と上段 & <白>", { firstOnly: true }),
    "<ruby>上段<rt>じょうだん</rt></ruby>と上段 &amp; &lt;<ruby>白<rt>しろ</rt></ruby>&gt;");
  assert.equal(ruby("3回回す", { firstOnly: true }), ruby("3回回す"));
  assert.equal(ruby("上段 & <白>", { enabled: false }), "上段 &amp; &lt;白&gt;");
});
