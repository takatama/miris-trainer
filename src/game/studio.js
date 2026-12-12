import "./studio.css";
import initialCampaign from "../scenarios/campaign.json";
import { parseMoves } from "../engine/cube.js";
import { scramble } from "../engine/scramble.js";
import { actions, goalIds, goalPositions, guardIds, hasIntroduction, lessonSteps, mechanics, prepare, promptIssue, promptLimit, solverHistory, stickerIds, textFields, verifyCampaign, verifyLesson, verifyQuest, views } from "../scenarios/model.js";
import { ruby } from "../trainer/reading.js";

const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const button = (id, label, extra = "") => `<button type="button" data-${id}${extra}>${label}</button>`;
const options = (items, current) => items.map(item => {
  const [value,label] = Array.isArray(item) ? item : [item,item];
  return `<option value="${escape(value)}"${value === current ? " selected" : ""}>${escape(label)}</option>`;
}).join("");
const select = (name, items, current) => `<select name="${name}">${options(items,current)}</select>`;
const text = (name, value, attrs = "") => `<input name="${name}" value="${escape(value)}" ${attrs}>`;
const check = (name,label,checked = false) => `<label class="ms-check"><input type="checkbox" name="${name}"${checked ? " checked" : ""}>${label}</label>`;
const field = (label, markup) => `<label class="ms-field"><span>${label}</span>${markup}</label>`;
const block = (title, markup) => `<details><summary>${title}</summary><div class="ms-fields">${markup}</div></details>`;
const copyLabels = {prompt:"ゴールの説明",tip:"コツ",success:"クリア文言",guardTriggered:"ガード発動文言"};
const examples = initialCampaign.chapters.flatMap(chapter => chapter.quests).filter(quest => quest.mechanic === "combo");
const goalLabels = {sticker:"正解ステッカー",choice:"正解カード",combo:"コンボ完了",state:"指定した状態",pieces:"指定したピース",daisy:"デイジー",
  "front-center":"指定した色を正面に",
  "white-cross":"白十字","three-slots":"3スロット","yellow-cross":"黄色十字","yellow-alignment":"黄色十字の側面一致",
  "three-more-corners":"エッジと6コーナー","final-corners":"全面完成"};
const guardLabels = {none:"なし",petals:"花びら","white-cross":"白十字","three-slots":"白十字と3スロット"};

function auditPreview(doc, quest) {
  const win = doc.defaultView;
  const rect = node => node?.getBoundingClientRect();
  const fits = box => Boolean(box) && box.left >= -.1 && box.top >= -.1 &&
    box.right <= win.innerWidth + .1 && box.bottom <= win.innerHeight + .1;
  const standard = win.innerHeight >= 740;
  const insidePage = box => Boolean(box) && box.left >= -.1 && box.right <= win.innerWidth + .1;
  const visible = ["[data-game-header]","[data-cube] svg","[data-dock]"].every(selector => (standard ? fits : insidePage)(rect(doc.querySelector(selector))));
  const range = doc.createRange();
  range.selectNodeContents(doc.querySelector("[data-prompt]"));
  const lines = new Set([...range.getClientRects()].map(line => Math.round(line.top)));
  const buttons = [...doc.querySelectorAll("[data-dock] button")];
  const areas = buttons.map(rect);
  const controls = areas.every((box,i) => {
    const large = (standard ? fits : insidePage)(box) && box.width >= 48 && box.height >= 48 && box.top >= win.innerHeight/2;
    buttons[i].classList.toggle("hit-too-small", !large);
    return large && areas.slice(0,i).every(other =>
      Math.hypot(Math.max(other.left-box.right,box.left-other.right,0),Math.max(other.top-box.bottom,box.top-other.bottom,0)) >= 7.99);
  });
  const stickers = quest.mechanic === "spot" && (quest.targetStickers ?? []).length > 0 ?
    quest.targetStickers.every(id => {
      const node = doc.querySelector(`[data-cube] [data-sticker="${id.replace(/[^A-Z:]/g,"")}"]`);
      const box = rect(node);
      return fits(box) && box.width*box.height >= 400 &&
        doc.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest("[data-sticker]") === node;
    }) : quest.mechanic !== "spot";
  const goal = doc.querySelector("[data-goal-preview] svg");
  const preview = insidePage(rect(goal)) && Boolean(goal.querySelector("[data-sticker]:not([data-dimmed])")) &&
    Boolean(doc.querySelector("[data-subgoal-progress]")?.textContent);
  return {layout:visible && controls && (!standard || lines.size <= 8 && doc.documentElement.scrollHeight <= win.innerHeight) &&
    doc.documentElement.scrollWidth <= win.innerWidth, stickers, preview};
}

export function mountStudio(root) {
  let campaign = structuredClone(initialCampaign);
  let chapter = campaign.chapters[0];
  let quest = chapter.quests[0];
  let sandbox = false;
  let heatmap = false;
  let pending = 0;
  const fieldErrors = new Map();
  let extraction = {seed:1,index:0,count:1,skipTaps:0,takeTaps:undefined,yOffset:0,randomColor:false};
  root.innerHTML = `<main class="studio" data-studio>
    <header class="ms-header"><a href="./">Mir<span>IS</span></a><h1>シナリオ・スタジオ</h1><a href="./">ゲームを開く ↗</a></header>
    <div class="ms-workspace">
      <section class="ms-pane ms-editor"><h2>クエスト編集</h2><div data-form></div></section>
      <section class="ms-pane ms-simulation"><div class="ms-sim-head"><h2>スマホ実寸プレビュー</h2>
        <div class="ms-row">${button("frame-size","390 × 844",'="390" aria-pressed="true"')}${button("frame-size","375 × 620",'="375" aria-pressed="false"')}</div>
        <div class="ms-row">${button("heatmap","ヒット領域",' aria-pressed="false"')}${button("sandbox","盤面を作る",' aria-pressed="false"')}${button("capture","初期盤面に取り込む")}${button("demo","お手本を再生", " hidden")}</div>
      </div><div class="ms-frame"><iframe title="操作できるゲームの実寸プレビュー" data-preview src="?preview=1" width="390" height="844"></iframe></div></section>
      <aside class="ms-pane ms-validation"><h2>リアルタイム検証</h2>
        <div class="ms-audits" aria-live="polite">
          <p data-tutorial-copy>ゴールの伝え方を検証中</p><p data-tutorial-curve>難易度曲線を検証中</p>
          <p data-goal-audit>完成見本を検証中</p><p data-proof>到達可能性を検証中</p><p data-ux>画面収まりを検証中</p><p data-visibility>ステッカーの視認性を検証中</p>
        </div>
        <h2>シナリオファイル</h2>
        <div class="ms-file-actions">${button("save","ファイルに保存",import.meta.env.DEV ? ' class="ms-primary"' : ' disabled title="ローカル開発サーバーで利用できます"')}
          ${button("download","JSONをダウンロード")}
          <label class="ms-upload">JSONをインポート<input type="file" data-import accept=".json,application/json"></label>
        </div>
        <p class="ms-note" role="status" data-file-status>${import.meta.env.DEV ? "保存先 src/scenarios/campaign.json" : "ファイルへの直接保存はローカル開発時に利用できます。"}</p>
      </aside>
    </div></main>`;
  const get = field => root.querySelector(`[data-${field}]`);
  const form = get("form");
  const frame = get("preview");

  const toolboxSelection = () => solverHistory(scramble({seed:extraction.seed}).moves).steps;
  function extractionOptions() {
    try { return toolboxSelection().map((action,index) => [String(index), `${action.step} / ${action.rule}`]); }
    catch { return []; }
  }

  function renderForm() {
    const open = [...form.querySelectorAll("details")].map(item => item.open);
    const params = quest.goal.params;
    const history = quest.setup.history;
    const stickers = quest.targetStickers ?? [];
    let mask = [];
    try { mask = prepare(quest).previewStickers; } catch { /* The board validation explains incomplete edits. */ }
    form.innerHTML = `<div class="ms-fields">
      ${field("チャプター", select("chapter",campaign.chapters.map(item => [String(item.id),`${item.id} · ${item.title}`]),String(chapter.id)))}
      ${field("章のタイトル",text("chapter-title",chapter.title))}
      ${field("章のゴール紹介",`<textarea name="chapter-intro" rows="2">${escape(chapter.intro)}</textarea>`)}
      <div class="ms-row">${button("add-chapter","章を追加")}${button("duplicate-chapter","章を複製")}${button("chapter-up","↑",' aria-label="章を上へ"')}${button("chapter-down","↓",' aria-label="章を下へ"')}</div>
      ${field("クエスト",select("quest",chapter.quests.map(item => [item.id,item.title]),quest.id))}
      <div class="ms-row">${button("add-quest","追加")}${button("duplicate-quest","複製")}${button("quest-up","↑",' aria-label="クエストを上へ"')}${button("quest-down","↓",' aria-label="クエストを下へ"')}</div>
      ${field("タイトル",text("title",quest.title))}
      ${textFields.map(name => field(copyLabels[name] + (name === "prompt" ? ' <output data-counter></output>' : ""),
        `<textarea name="${name}" rows="${name === "tip" ? 3 : 2}"${name === "prompt" ? ' aria-describedby="ms-prompt-warning"' : ""}>${escape(quest.copy[name])}</textarea>`)).join("")}
      <p id="ms-prompt-warning" data-prompt-warning hidden></p>
      <div class="ms-ruby"><span>ルビ表示</span><p data-ruby></p></div>
      ${field("メカニクス",select("mechanic",mechanics,quest.mechanic))}
      ${quest.mechanic === "spot" ? block("観察ガイド",field("最初に表示する説明",`<textarea name="spot-intro" rows="3">${escape(quest.intro)}</textarea>`)) : ""}
      ${quest.mechanic === "mission" ? field("スモールステップ",select("stage",["",...lessonSteps],quest.stage ?? "")) : ""}
      ${block("完成見本の色と向き",
        field("進捗バッジの名前",text("goal-label",quest.goalPreview.label)) +
        field("見本のアングル",select("goal-view",views,quest.goalPreview.view)) +
        `<p class="ms-note">チェックしたシールだけ色を残します。</p><div class="ms-controls">
          ${stickerIds.map(id => check("mask:"+id,id,mask.includes(id))).join("")}</div>` +
        button("reset-mask","自動の色分けに戻す"))}
      ${quest.demo ? block("コンボのお手本",
        field("お手本の説明",text("demo-text",quest.demo.text)) +
        field("お手本の初期盤面（逆手順）",text("demo-setup",quest.demo.inverseMoves.join(" "))) +
        field("お手本の回転手順",text("demo-moves",quest.demo.moves.join(" ")))) : ""}
      ${["mission","combo"].includes(quest.mechanic) ? block("やってみようガイド",
        check("guide-enabled","ガイドと作業場所を表示",Boolean(quest.guide)) +
        (quest.guide ? field("ガイドの説明",`<textarea name="guide-text" rows="3">${escape(quest.guide.text)}</textarea>`) +
          check("guide-slot:DFR","右手前下",quest.guide.slots.includes("DFR")) +
          check("guide-slot:DLF","左手前下",quest.guide.slots.includes("DLF")) +
          check("guide-underside","底から見た白い角を表示",quest.guide.underside) +
          field("お手本で見せるタップ数",text("guide-taps",quest.guide.taps,'type="number" min="1" max="5" placeholder="空欄なら最後まで"')) : "")) : ""}
      ${field("ゴール",select("goal",goalIds.map(id => [id,goalLabels[id]]),quest.goal.id))}
      ${field("保護条件",select("guard",guardIds.map(id => [id,guardLabels[id]]),quest.guard.id))}
      ${check("gauge","安心ゲージ",quest.guard.reassuranceGauge)}
      ${field("マクロ",select("macro-mode",[["locked","1手ずつ"],["unlocked","4手を1タップ"]],quest.macroMode))}
      ${block("親指ドック · 基本の手を最大6個",`<p class="ms-note">持ち替えは常設です。ミッションでは単発回転の正逆ペアも展開できます。</p><div class="ms-controls">${actions.map(token => check(`control:${token}`,token,quest.controls.includes(token))).join("")}</div>`)}
      ${block("カメラと目印",field("基準アングル",select("view",views,quest.camera.view)) +
        check("showWorkSlot","作業用スロット",quest.camera.showWorkSlot) + check("showFocus","注目位置",quest.camera.showFocus) +
        field("持ち上げる白い辺",select("source-sticker",["",...stickerIds.filter(id => id.split(":")[0].length === 2)],quest.camera.sourceSticker ?? "")) +
        field("行き先の目印",select("cue-mode",[["always","いつも"],["hint","ヒント時"],["never","非表示"]],quest.camera.destinationCueMode)) +
        field("行き先のステッカー",select("destination",["",...stickerIds],quest.camera.destinationSticker ?? "")))}
      ${block("クリア判定の詳細",quest.mechanic === "spot" ?
        `<div class="ms-controls">${stickerIds.map(id => check("sticker:"+id,id,stickers.includes(id))).join("")}</div>` :
        quest.mechanic === "choice" ? `<div data-cards>${quest.choices.map((card,index) => `<div class="ms-card">
          ${field("選択肢 "+(index+1),text("label:"+index,card.label))}
          ${field("回転手順",text("moves:"+index,card.moves.join(" ")))}
          <label class="ms-check"><input type="radio" name="correct" value="${index}"${card.correct ? " checked" : ""}>正解</label>
          ${button("remove-card","削除",`="${index}"${quest.choices.length <= 2 ? " disabled" : ""}`)}
        </div>`).join("")}</div>${button("add-card","選択肢を追加",quest.choices.length >= 6 ? " disabled" : "")}` :
        quest.mechanic === "combo" ?
          field("4手の種類",select("combo-macro",["IS","MIRIS"],params.macro)) + field("セット数",text("repeats",params.repeats,'type="number" min="1" max="6"')) :
          field("ゴールまでの回転手順",text("goal-moves",params.moves?.join(" ") ?? "",'placeholder="空欄で解法履歴の手順を使う"')) +
          field("見本にそろえるピース",text("target-positions",params.positions?.join(" ") ?? "",'placeholder="例 UF UR"')) +
          field("作業場所の色",text("work",params.work ?? "",'placeholder="例 BR"')))}
      ${block("初期盤面・解法履歴から抽出",
        `<p class="ms-note">${history ? escape(`${history.step} / ${history.rule} · シード ${history.seed}`) : "完成盤面に対する逆手順を指定中"}</p>` +
        field("完成盤面へ戻す手順",text("inverse",quest.setup.inverseMoves?.join(" ") ?? "")) +
        field("スクランブルのシード",text("history-seed",extraction.seed,'type="number" min="0" max="4294967295"')) +
        field("解法履歴のルール",select("history-index",extractionOptions(),String(extraction.index))) +
        field("続けて含める操作数",text("history-count",extraction.count,'type="number" min="1" max="20"')) +
        field("先に済ませるタップ数",text("history-skip",extraction.skipTaps,'type="number" min="0" max="100"')) +
        field("ゴール見本までのタップ数",text("history-take",extraction.takeTaps,'type="number" min="1" max="100" placeholder="空欄なら最後まで"')) +
        field("y回転オフセット",select("y-offset",["0","1","2","3"],String(extraction.yOffset))) +
        check("random-color","キャンペーン開始時に色をランダム化",extraction.randomColor) + button("extract","履歴から抽出"))}
    </div>`;
    [...form.querySelectorAll("details")].forEach((item,index) => { item.open = Boolean(open[index]); });
    updateCopy();
  }

  function updateCopy() {
    const count = [...quest.copy.prompt].length;
    const issue = promptIssue(quest.copy.prompt,quest.mechanic);
    get("counter").textContent = `${count} / ${promptLimit}`;
    get("counter").dataset.over = count > promptLimit;
    get("prompt-warning").hidden = !issue;
    get("prompt-warning").textContent = issue;
    get("ruby").innerHTML = ruby(quest.copy.prompt);
  }

  function badge(name, valid, label) {
    const target = get(name);
    target.dataset.valid = String(valid);
    target.textContent = (valid ? "✓ " : "× ") + label;
  }
  function validate({reset = true} = {}) {
    clearTimeout(pending);
    pending = setTimeout(() => {
      const issue = promptIssue(quest.copy.prompt,quest.mechanic);
      badge("tutorial-copy",!issue,issue || "ゴールの説明に操作命令なし");
      try {
        const curve = verifyLesson(chapter);
        badge("tutorial-curve",true,(chapter.id === 0 ? "回転・持ち替えの練習 · " : "基本の手で最短 A → D · ") + curve.join(" → "));
      } catch (error) {
        badge("tutorial-curve",false,error.message);
      }
      get("demo").hidden = sandbox || !hasIntroduction(quest);
      try {
        if (fieldErrors.size) throw new Error(fieldErrors.values().next().value);
        const result = verifyQuest(quest);
        if (quest.setup.history?.randomColor) for (let offset=1; offset<4; offset++) verifyQuest(quest,offset);
        badge("proof",true,`クリア可能 · 基本の手で最短 ${result.path.length}タップ`);
      } catch (error) {
        badge("proof",false,error.message);
      }
      if (typeof frame.contentWindow.mirisCapture !== "function") return;
      try {
        if (reset || !frame.contentDocument.querySelector("[data-game]")) {
          const selected = structuredClone(quest);
          if (selected.mechanic === "combo") {
            const repeats = selected.goal.params.repeats;
            selected.goal.params.repeats = Number.isInteger(repeats) && repeats >= 1 && repeats <= 6 ? repeats : 1;
            selected.goal.params.macro = selected.goal.params.macro === "MIRIS" ? "MIRIS" : "IS";
          }
          prepare(selected);
          frame.contentWindow.dispatchEvent(new frame.contentWindow.CustomEvent("miris-preview", {detail:{quest:selected,sandbox,heatmap}}));
        }
        const {layout,stickers,preview} = auditPreview(frame.contentDocument,quest);
        badge("goal-audit",preview,preview ? "完成見本と進捗を確認" : "見本の色が見える向きを選んでください");
        badge("ux",layout,layout ? "画面内に収まっています" : "はみ出し・操作領域・指示文の行数を確認");
        badge("visibility",stickers,quest.mechanic !== "spot" ? "ステッカー回答なし" : stickers ? "正解ステッカーがタップ可能" : "死角またはタップ領域不足");
      } catch {
        badge("goal-audit",false,"完成見本を表示できません");
        badge("ux",false,"盤面を表示できる設定を入力してください");
        badge("visibility",false,"判定できません");
      }
    },90);
  }
  function rerender() {
    fieldErrors.clear();
    sandbox = false;
    get("sandbox").setAttribute("aria-pressed","false");
    renderForm();
    validate();
  }

  function chapterId() { return Math.max(...campaign.chapters.map(item => item.id))+1; }
  function unique(base) {
    const ids = new Set(campaign.chapters.flatMap(item => item.quests.map(q => q.id)));
    let id = base;
    for (let i=2; ids.has(id); i++) id = `${base}-${i}`;
    return id;
  }
  function blank(id, number) {
    const source = structuredClone(initialCampaign.chapters[0].quests.find(item => item.mechanic === "spot"));
    source.id = id;
    source.chapterId = number;
    source.title = "新しいクエスト";
    return source;
  }
  function shift(items, item, delta) {
    const at = items.indexOf(item);
    const to = at+delta;
    if (to < 0 || to >= items.length) return;
    [items[at],items[to]] = [items[to],items[at]];
  }

  function updateField(element) {
    const {name,value,checked} = element;
    if (!name) return;
    const [kind, key] = name.split(/:(.*)/s);
    fieldErrors.delete(name);
    if (name === "chapter" || name === "quest") {
      if (name === "chapter") chapter = campaign.chapters.find(item => String(item.id) === value);
      quest = chapter.quests.find(item => item.id === value) ?? chapter.quests[0];
      return rerender();
    }
    if (name === "chapter-title") {
      chapter.title = value;
      form.querySelector('[name="chapter"]').selectedOptions[0].textContent = `${chapter.id} · ${value}`;
    } else if (name === "chapter-intro") chapter.intro = value;
    else if (name === "title") {
      quest.title = value;
      form.querySelector('[name="quest"]').selectedOptions[0].textContent = value;
    }
    else if (textFields.includes(name)) { quest.copy[name] = value; updateCopy(); }
    else if (name === "spot-intro") {
      if (value.trim()) quest.intro = value;
      else delete quest.intro;
    }
    else if (name === "mechanic") {
      quest.mechanic = value;
      delete quest.macroGrip;
      if (value !== "mission") delete quest.stage;
      if (value !== "combo") delete quest.demo;
      if (value !== "spot") delete quest.intro;
      if (!["mission","combo"].includes(value)) delete quest.guide;
      quest.controls = [];
      quest.macroMode = "locked";
      if (value === "spot") { quest.goal = {id:"sticker",params:{}}; quest.targetStickers ??= ["UF:U"]; }
      if (value === "choice") {
        quest.goal = {id:"choice",params:{}};
        quest.choices ??= [{label:"右へ",correct:false,moves:["U'"]},{label:"左へ",correct:true,moves:["U"]}];
      }
      if (value === "combo") {
        quest.goal = {id:"combo",params:{macro:"IS",repeats:6}};
        quest.demo ??= structuredClone(examples.find(item => item.id === "combo-right").demo);
        quest.controls = ["U","R","U'","R'"];
      }
      if (value === "mission") { quest.goal = {id:"state",params:{moves:["U"]}}; quest.controls = ["U","U'","R","R'"]; }
      return rerender();
    } else if (name === "stage") {
      if (value) quest.stage = value;
      else delete quest.stage;
    } else if (name === "goal-label") quest.goalPreview.label = value;
    else if (name === "goal-view") quest.goalPreview.view = value;
    else if (kind === "mask") {
      const mask = new Set(prepare(quest).previewStickers);
      if (checked) mask.add(key);
      else mask.delete(key);
      quest.goalPreview.stickers = [...mask];
    } else if (name === "demo-text") quest.demo.text = value;
    else if (name === "guide-enabled") {
      if (checked) quest.guide = {text:quest.copy.tip,slots:["DFR"]};
      else delete quest.guide;
      return rerender();
    } else if (name === "guide-text") quest.guide.text = value;
    else if (kind === "guide-slot") quest.guide.slots = checked ? [...quest.guide.slots,key] : quest.guide.slots.filter(pos => pos !== key);
    else if (name === "guide-underside") quest.guide.underside = checked;
    else if (name === "guide-taps") {
      if (value) quest.guide.taps = Number(value);
      else delete quest.guide.taps;
    }
    else if (name === "target-positions") {
      const positions = value.toUpperCase().trim().split(/\s+/).filter(Boolean);
      if (positions.every(pos => goalPositions.includes(pos))) quest.goal.params.positions = positions;
      else fieldErrors.set(name,"対象のピース位置を確認してください");
    } else if (name === "goal") quest.goal.id = value;
    else if (name === "guard") quest.guard.id = value;
    else if (name === "gauge") quest.guard.reassuranceGauge = checked;
    else if (name === "macro-mode") {
      quest.macroMode = value;
      if (value === "locked") quest.controls = quest.controls.filter(token => token !== "IS" && token !== "MIRIS");
      return rerender();
    } else if (kind === "control") quest.controls = checked ? [...quest.controls,key] : quest.controls.filter(token => token !== key);
    else if (kind === "sticker") quest.targetStickers = checked ? [...quest.targetStickers,key] : quest.targetStickers.filter(token => token !== key);
    else if (name === "view") quest.camera.view = value;
    else if (["showFocus","showWorkSlot"].includes(name)) quest.camera[name] = checked;
    else if (name === "cue-mode") quest.camera.destinationCueMode = value;
    else if (name === "source-sticker") {
      if (value) quest.camera.sourceSticker = value;
      else delete quest.camera.sourceSticker;
    }
    else if (name === "destination") {
      if (value) quest.camera.destinationSticker = value;
      else delete quest.camera.destinationSticker;
    } else if (kind === "label") quest.choices[Number(key)].label = value;
    else if (name === "correct") quest.choices.forEach((card,index) => { card.correct = index === Number(value); });
    else if (name === "combo-macro") {
      quest.goal.params.macro = value;
      const example = examples.find(item => item.goal.params.macro === value);
      quest.demo = structuredClone(example.demo);
      quest.controls = [...example.controls];
      if (example.macroGrip) quest.macroGrip = example.macroGrip;
      else delete quest.macroGrip;
      return rerender();
    } else if (name === "repeats") quest.goal.params.repeats = Number(value);
    else if (name === "work") {
      if (value) quest.goal.params.work = value.toUpperCase();
      else delete quest.goal.params.work;
    } else if (["goal-moves","inverse","demo-setup","demo-moves"].includes(name) || kind === "moves") {
      try {
        const moves = parseMoves(value);
        if (name === "inverse") quest.setup = {inverseMoves:moves};
        else if (name === "demo-setup") quest.demo.inverseMoves = moves;
        else if (name === "demo-moves") quest.demo.moves = moves;
        else if (kind === "moves") quest.choices[Number(key)].moves = moves;
        else if (moves.length) quest.goal.params.moves = moves;
        else delete quest.goal.params.moves;
      } catch (error) { fieldErrors.set(name,error.message); }
    } else if (name === "history-seed") {
      extraction.seed = Number(value);
      extraction.index = 0;
      form.querySelector('[name="history-index"]').innerHTML = options(extractionOptions(),"0");
      return;
    } else if (name === "history-count") { extraction.count = Number(value); return; }
    else if (name === "history-skip") { extraction.skipTaps = Number(value); return; }
    else if (name === "history-take") { extraction.takeTaps = value ? Number(value) : undefined; return; }
    else if (name === "history-index") { extraction.index = Number(value); return; }
    else if (name === "y-offset") { extraction.yOffset = Number(value); return; }
    else if (name === "random-color") { extraction.randomColor = checked; return; }
    validate();
  }

  async function fileAction(action) {
    try {
      if (fieldErrors.size) throw new Error(fieldErrors.values().next().value);
      verifyCampaign(campaign);
      const body = JSON.stringify(campaign,null,2)+"\n";
      if (action === "save") {
        const response = await fetch("/__api/scenarios",{method:"POST",headers:{"Content-Type":"application/json"},body});
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        get("file-status").textContent = "campaign.json に保存しました。";
      } else {
        const href = URL.createObjectURL(new Blob([body],{type:"application/json"}));
        const link = document.createElement("a");
        link.href = href;
        link.download = "campaign.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(href),1000);
        get("file-status").textContent = "campaign.json をダウンロードしました。";
      }
    } catch (error) { get("file-status").textContent = error.message; }
  }

  root.addEventListener("click", event => {
    const data = event.target.closest("button")?.dataset;
    if (!data) return;
    if ("frameSize" in data) {
      const width = Number(data.frameSize);
      frame.width = width;
      frame.height = width === 390 ? 844 : 620;
      for (const item of root.querySelectorAll("[data-frame-size]")) item.setAttribute("aria-pressed",String(item.dataset.frameSize === data.frameSize));
      return validate({reset:false});
    }
    if ("heatmap" in data) {
      heatmap = !heatmap;
      get("heatmap").setAttribute("aria-pressed",String(heatmap));
      frame.contentWindow.dispatchEvent(new frame.contentWindow.CustomEvent("miris-preview",{detail:{heatmap}}));
      return validate({reset:false});
    }
    if ("demo" in data) {
      frame.contentWindow.dispatchEvent(new frame.contentWindow.CustomEvent("miris-preview",{detail:{introduction:true}}));
      return;
    }
    if ("sandbox" in data) {
      sandbox = !sandbox;
      get("sandbox").setAttribute("aria-pressed",String(sandbox));
      return validate();
    }
    if ("resetMask" in data) delete quest.goalPreview.stickers;
    else if ("capture" in data) {
      const moves = frame.contentWindow.mirisCapture?.();
      if (!moves) return;
      quest.setup = {inverseMoves:moves};
      get("file-status").textContent = "プレビューの盤面を初期局面に取り込みました。";
    } else if ("extract" in data) {
      let steps;
      try { steps = toolboxSelection(); }
      catch (error) { get("file-status").textContent = error.message; return; }
      const action = steps[extraction.index];
      if (!action) return;
      const occurrence = steps.slice(0,extraction.index).filter(item => item.step === action.step && item.rule === action.rule).length;
      quest.setup = {history:{seed:extraction.seed,step:action.step,rule:action.rule,occurrence,count:extraction.count,skipTaps:extraction.skipTaps,takeTaps:extraction.takeTaps,yOffset:extraction.yOffset,randomColor:extraction.randomColor}};
    } else if ("addChapter" in data || "duplicateChapter" in data) {
      const id = chapterId();
      const duplicate = "duplicateChapter" in data;
      const created = duplicate ? structuredClone(chapter) : structuredClone(initialCampaign.chapters[0]);
      if (!duplicate) created.title = "新しいチャプター";
      created.id = id;
      if (duplicate) created.title += "（複製）";
      for (const item of created.quests) { item.id = unique(item.id); item.chapterId = id; }
      campaign.chapters.splice(campaign.chapters.indexOf(chapter)+1,0,created);
      chapter = created;
      quest = chapter.quests[0];
    } else if ("addQuest" in data || "duplicateQuest" in data) {
      const created = "duplicateQuest" in data ? {...structuredClone(quest),id:unique(quest.id),title:quest.title+"（複製）"} : blank(unique("quest"),chapter.id);
      chapter.quests.splice(chapter.quests.indexOf(quest)+1,0,created);
      quest = created;
    } else if ("chapterUp" in data || "chapterDown" in data) shift(campaign.chapters,chapter,"chapterUp" in data ? -1 : 1);
    else if ("questUp" in data || "questDown" in data) shift(chapter.quests,quest,"questUp" in data ? -1 : 1);
    else if ("addCard" in data) quest.choices.push({label:"新しい作戦",correct:false,moves:["U2"]});
    else if ("removeCard" in data) {
      const [removed] = quest.choices.splice(Number(data.removeCard),1);
      if (removed.correct) quest.choices[0].correct = true;
    } else if ("save" in data || "download" in data) return void fileAction("save" in data ? "save" : "download");
    else return;
    rerender();
  });
  form.addEventListener("input", event => {
    if (event.target.matches("textarea, input:not([type=checkbox],[type=radio])")) updateField(event.target);
  });
  form.addEventListener("change", event => {
    if (event.target.matches("select, input[type=checkbox], input[type=radio]")) updateField(event.target);
  });
  get("import").addEventListener("change", async event => {
    try {
      const file = event.target.files[0];
      if (!file) return;
      const incoming = JSON.parse(await file.text());
      verifyCampaign(incoming);
      campaign = incoming;
      chapter = campaign.chapters[0];
      quest = chapter.quests[0];
      get("file-status").textContent = "シナリオを読み込みました。";
      rerender();
    } catch (error) { get("file-status").textContent = error.message; }
    finally { event.target.value = ""; }
  });
  frame.addEventListener("load",() => validate());
  rerender();
}
