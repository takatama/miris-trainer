import assert from "node:assert/strict";
import test from "node:test";
import { Cube, FACES, moveGeometry } from "../src/engine/cube.js";
import { STEPS, finalCornersDone, slotAt, workSlots } from "../src/engine/conditions.js";
import { solveScramble } from "../src/engine/solver.js";
import { course, focusedPositions, guides, practice, observation, observationCount } from "../src/trainer/fixtures.js";
import { cubeSvg, rotatePoint, slotView, stickerPlacement } from "../src/trainer/diagram.js";
import { moveWords } from "../src/trainer/player.js";
import { ruby } from "../src/trainer/reading.js";
import { originalUrl } from "../src/trainer/sources.js";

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
    assert.deepEqual(movie.moves, trace.history.flatMap(action => action.operations.map(move => move.token)));
    assert.equal(movie.cube.key, new Cube().apply(movie.source).key);
    assert.ok(finalCornersDone(movie.cube.apply(movie.moves)));
    for (const [i, stage] of movie.stages.entries()) {
      assert.equal(stage.start, trace.history.slice(0, stage.from).flatMap(action => action.operations).length);
      const cube = movie.cube.apply(movie.moves.slice(0, stage.end));
      assert.ok(STEPS[i].end(cube, stage.workSlot), stage.id);
    }
  }
});

test("持ち替えには矢印、面の回転には三角形を表示し、裏側も見える", () => {
  const cube = new Cube();
  for (const view of ["front", "left", "back", "backRight", "bottom", "top"]) {
    for (const token of ["U", "R'", "F2", "D", "L2", "B'", "x", "y'", "z2", "Dw"]) {
      const markup = cubeSvg(cube, { view, token });
      assert.equal((markup.match(/data-direction=/g) ?? []).length, 1);
      assert.ok(!markup.includes("NaN"), `${view}/${token}`);
      if (/^[xyz]/.test(token)) {
        assert.ok(markup.includes('data-cue="regrip"'));
        assert.ok(!markup.includes("<polygon"));
      } else {
        assert.ok(markup.includes(`data-target-face="${token[0]}"`));
        assert.equal((markup.match(/<polygon/g) ?? []).length, 4);
      }
      assert.ok(!cubeSvg(cube, { view, token, fraction: .25 }).includes("data-direction="));
    }
  }
  const rear = cubeSvg(cube, { view: "front", token: "B" });
  const reversed = cubeSvg(cube, { view: "front", token: "B'" });
  assert.ok(rear.includes('data-target-face="B" data-cue-placement="inset"'));
  assert.ok(!rear.includes('data-sticker="B:B"'));
  assert.ok(cubeSvg(cube, { view: "back", token: "B" }).includes('data-cue-placement="surface"'));
  assert.ok(cubeSvg(cube, { view: "front", token: "Dw" }).includes('data-target-face="D" data-cue-placement="inset"'));
  const topTriangle = markup => {
    const [tip, a, b] = [...markup.matchAll(/<polygon points="([^"]+)"/g)]
      .map(match => match[1].split(" ").map(point => point.split(",").map(Number)))
      .find(points => points.every(([, y]) => y < 31));
    return tip[0] - (a[0] + b[0]) / 2;
  };
  assert.ok(topTriangle(rear) > 0);
  assert.ok(topTriangle(reversed) < 0);

  for (const edge of ["FR", "RB", "BL", "LF"]) {
    const work = [edge, "D" + edge];
    const view = slotView(work);
    const markup = cubeSvg(cube, { view, work, focus: [edge] });
    for (const face of edge) assert.ok(markup.includes(`data-sticker="${edge}:${face}"`), view);
    assert.equal((markup.match(/data-work-slot/g) ?? []).length, 4);
  }
});

test("ルビは長い語を優先し、原典リンクを工程と左右の手順に対応づける", () => {
  assert.equal(ruby("右手前 & 反時計回り"), "<ruby>右手前<rt>みぎてまえ</rt></ruby> &amp; <ruby>反時計回り<rt>はんとけいまわり</rt></ruby>");
  assert.equal(ruby("<script>"), "&lt;script&gt;");
  assert.deepEqual(course.map(chapter => new URL(originalUrl(chapter.id)).hash),
    ["#daisy", "#cross", "#thCE", "#tco", "#tcp", "#thMC", "#f2c"]);
  assert.equal(originalUrl("is"), "https://cube.rider.biz/#is");
  assert.equal(originalUrl("miris"), "https://cube.rider.biz/#miris");
});
