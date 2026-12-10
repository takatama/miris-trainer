import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expandPath, regrips, verifyCampaign, verifyLesson, promptIssue, promptLimit, textFields } from "../src/scenarios/model.js";
import { whiteCrossDone } from "../src/engine/conditions.js";
import { ruby } from "../src/trainer/reading.js";

const campaign = JSON.parse(await readFile(new URL("../src/scenarios/campaign.json", import.meta.url)));
const readings = [
  ["回して", "回:まわ"], ["右の4手を1回", "右:みぎ 手:て 回:かい"],
  ["白十字と黄色十字", "白十字:しろじゅうじ 黄色十字:きいろじゅうじ"],
  ["手前の角を下段へ", "手前:てまえ 角:かど 下段:げだん"],
  ["全面完成", "全面完成:ぜんめんかんせい"], ["右手前上", "右手前:みぎてまえ"],
  ["回避と回数", "回避:かいひ 回数:かいすう"], ["横4色が一致", "横:よこ 色:しょく 一致:いっち"],
];
const spans = text => [...ruby(text).matchAll(/<ruby>(.*?)<rt>(.*?)<\/rt><\/ruby>/g)];
for (const [phrase, expected] of readings) {
  assert.equal(spans(phrase).map(([, base, kana]) => `${base}:${kana}`).join(" "), expected, phrase);
}
for (let id = 0; id <= 7; id++) assert.ok(campaign.chapters.some(chapter => chapter.id === id), `Chapter ${id} is missing`);
for (const prompt of ["Uを押そう", "R2で白を上へ", "Fw'から始めよう", "右のボタンを押そう",
  "タップして回そう", "先に上段を回してから白を合わせよう", "右の4手で角を入れよう"]) {
  assert.ok(promptIssue(prompt,"mission"), prompt);
  assert.ok(promptIssue(prompt,"choice"), prompt);
}
assert.equal(promptIssue("黄色のセンターを白い花びらで囲もう。角の白は数えないよ。","mission"),"");
assert.equal(promptIssue("U、Rの順にタップして練習。","combo"),"");
assert.ok(promptIssue("あ".repeat(promptLimit+1),"combo"));
const results = verifyCampaign(campaign);
for (const chapter of campaign.chapters) {
  console.log(`Chapter ${chapter.id}  ${chapter.id === 0 ? "turn & regrip" : "A → D"}  ${verifyLesson(chapter,results.filter(item => item.quest.chapterId === chapter.id)).join(" → ")} taps`);
}
for (const {quest, path, board} of results) {
  for (const grip of regrips) {
    assert.deepEqual(board.damage(board.cube.turn(grip)),[],quest.id + " preserves protected pieces on regrip");
    if (quest.mechanic === "mission" && quest.goal.id !== "front-center") {
      const finished = board.cube.apply(expandPath(path,quest,board.cube));
      assert.equal(board.keeps(finished.turn(grip)),true,quest.id + " keeps a completed goal on regrip");
    }
  }
  if (quest.mechanic === "combo" && quest.chapterId === 3) {
    assert.ok(whiteCrossDone(board.cube) && whiteCrossDone(board.target),quest.id + " starts and ends with the white cross");
  }
  for (const copy of [quest.title, ...textFields.map(field => quest.copy[field]), ...(quest.choices ?? []).map(choice => choice.label)]) {
    for (const [, , kana] of spans(copy)) assert.match(kana, /^[ぁ-ゖー]+$/u, quest.id);
  }
  console.log(`${quest.id}  ${path.length} taps  ${path.join(" ")}`);
}
