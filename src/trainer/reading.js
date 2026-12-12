const readings = {
  全面完成: "ぜんめんかんせい", 作業用: "さぎょうよう", 右手前: "みぎてまえ", 左手前: "ひだりてまえ",
  反時計回り: "はんとけいまわり", 時計回り: "とけいまわり", 半回転: "はんかいてん",
  回避: "かいひ", 回数: "かいすう", 横: "よこ", 色: "いろ", 一致: "いっち",
  回目: "かいめ", 回: "かい",
  白十字: "しろじゅうじ", 黄色十字: "きいろじゅうじ", 黄色: "きいろ", 上段: "じょうだん", 中段: "ちゅうだん", 下段: "げだん",
  上面: "じょうめん", 下面: "かめん", 正面: "しょうめん", 背面: "はいめん", 側面: "そくめん", 右面: "みぎめん", 左面: "ひだりめん",
  持ち替え: "もちかえ", 持ち方: "もちかた", 回転: "かいてん", 全体: "ぜんたい", 手順: "てじゅん", 手前: "てまえ",
  未完成: "みかんせい", 完成: "かんせい", 位置: "いち", 確認: "かくにん", 条件: "じょうけん", 対角: "たいかく",
  隣り合う: "となりあう", 真上: "まうえ", 全部: "ぜんぶ", 交換: "こうかん", 復元: "ふくげん", 準備: "じゅんび",
  実物: "じつぶつ", 反対: "はんたい", 中央: "ちゅうおう", 最後: "さいご", 最初: "さいしょ",
  印: "しるし", 赤: "あか",
  行き先: "いきさき",
  交互: "こうご", 取り出す: "とりだす",
  破線: "はせん", 表示: "ひょうじ", 対象: "たいしょう", 場所: "ばしょ", 辺: "へん", 囲む: "かこむ", 囲んだ: "かこんだ", 囲み: "かこみ",
  移す: "うつす", 移し: "うつし", 移る: "うつる", 移り: "うつり", 移った: "うつった", 角: "かど", 白: "しろ",
  説明: "せつめい", 読ん: "よん", 動き: "うごき", 見る: "みる", 押そう: "おそう", 続き: "つづき", 戻る: "もどる",
  再生: "さいせい", 一時停止: "いちじていし", 保存: "ほぞん", 印刷: "いんさつ", 原典: "げんてん", 英語: "えいご",
  設定: "せってい", 再生速度: "さいせいそくど", 閉じる: "とじる", 閉じ: "とじ",
  局面: "きょくめん", 選ぶ: "えらぶ", 選び: "えらび", 選ぼう: "えらぼう",
  残る: "のこる", 残り: "のこり", 残す: "のこす", 残し: "のこし", 残った: "のこった", 残って: "のこって", 次: "つぎ", 右手: "みぎて", 左手: "ひだりて", 一緒: "いっしょ", 終了: "しゅうりょう",
  考案: "こうあん", 種類: "しゅるい", 基礎: "きそ", 基本: "きほん", 方向: "ほうこう", 比較: "ひかく",
  右: "みぎ", 左: "ひだり", 面: "めん", 段: "だん", 手: "て", 奥: "おく", 軸: "じく", 鏡: "かがみ",
};
const words = Object.keys(readings).sort((a, b) => b.length - a.length).join("|");
const tokens = new RegExp(`(?<colorCount>(?<=[0-9０-９])色)|(?<turn>(?<![0-9０-９])回(?=[さしすせそるっ]))|${words}`, "g");
const escape = text => text.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

export function ruby(text, { firstOnly = false, enabled = true } = {}) {
  if (!enabled) return escape(text);
  const seen = firstOnly ? new Set() : null;
  let html = "";
  let end = 0;
  for (const match of text.matchAll(tokens)) {
    const word = match[0];
    const reading = match.groups.colorCount ? "しょく" : match.groups.turn ? "まわ" : readings[word];
    const key = word + reading;
    html += escape(text.slice(end, match.index));
    html += seen?.has(key) ? word : `<ruby>${word}<rt>${reading}</rt></ruby>`;
    seen?.add(key);
    end = match.index + word.length;
  }
  return html + escape(text.slice(end));
}

let uiOptions;
export function setReadingMode(mode) {
  uiOptions = { firstOnly: mode === "first", enabled: mode !== "off" };
}

export const uiRuby = text => ruby(text, uiOptions);
