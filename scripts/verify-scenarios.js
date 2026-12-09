import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { verifyCampaign, textFields } from "../src/scenarios/model.js";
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
for (const {quest, path} of verifyCampaign(campaign)) {
  for (const copy of [quest.title, ...textFields.map(field => quest.copy[field]), ...(quest.choices ?? []).map(choice => choice.label)]) {
    for (const [, , kana] of spans(copy)) assert.match(kana, /^[ぁ-ゖー]+$/u, quest.id);
  }
  console.log(`${quest.id}  ${path.length} taps  ${path.join(" ")}`);
}
