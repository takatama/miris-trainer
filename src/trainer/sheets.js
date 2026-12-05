import { course, focusedPositions, practice } from "./fixtures.js";
import { cubeSvg } from "./diagram.js";
import { moveWords } from "./player.js";
import { icon } from "./ui.js";
import { ruby } from "./reading.js";
import { originalLink, originalUrl } from "./sources.js";

const sheets = [{ id: "practice", label: "基本の回転手順", title: "右手と左手の基本手順",
  goal: "手順を最後の1手まで行い、どの面がどう動くかを確認します。6回続けると元の配置に戻ります。", cases: practice },
  ...course.map(chapter => ({ ...chapter, label: chapter.short }))];
const getSheet = id => sheets.find(sheet => sheet.id === id) ?? sheets[0];
const keyImage = item => cubeSvg(item.comparison?.cube ?? item.cube, {
  view: item.comparison ? "top" : item.view,
  focus: item.comparison?.positions ?? focusedPositions(item.cube, item.focus),
  token: item.comparison ? undefined : item.moves[0], shadow: false, compact: true,
});
const src = sheet => `#sheets/${sheet.id}`;

export function sheetPage(id) {
  const sheet = getSheet(id);
  return `<header class="lesson-hero sheet-header"><div class="eyebrow">手元に残す</div><h1>${ruby("手順カード")}</h1>
    <p>見分け方と操作をステップごとにまとめて、画像で保存できます。</p></header>
    <div class="sheet-tools">
      <label><span>シート</span><select data-sheet-select>${sheets.map(item => `<option value="${src(item)}" ${item === sheet ? "selected" : ""}>${item.number ? `STEP ${item.number}　` : ""}${item.label}</option>`).join("")}</select></label>
      <button class="plain-button" data-print>${icon("print")}印刷・PDF</button>
      <button class="primary-button" data-download>${icon("download")}PNGを保存</button>
      <span class="sheet-status" data-sheet-status role="status"></span>
    </div>
    <article class="sheet-paper"><header><span>My First Cube Solve</span><h2>${ruby(sheet.title)}</h2><p>${ruby(sheet.hold ?? "時計回りは、回す面を正面から見たときの向きです。")}</p></header>
      <div class="sheet-cases">${sheet.cases.map(item => `<section>
        <div class="sheet-cube">${keyImage(item)}</div><div><h3>${ruby(item.title)}</h3>
          <p><strong>見分け方</strong> ${ruby(item.identify)}</p><p><strong>操作</strong> ${ruby(item.instruction)}</p>
          <p><strong>確認</strong> ${ruby(item.check)}</p>
          ${sheet.id === "practice" ? `<ol>${item.moves.map(token => {
            const move = moveWords(token);
            return `<li>${ruby(move.name)}　${ruby(move.direction)}（${token}）</li>`;
          }).join("")}</ol>` : ""}
        </div>
      </section>`).join("")}</div>
      <div class="sheet-goal">
        ${sheet.target ? `<div class="sheet-goal-cube">${cubeSvg(sheet.target.cube, { view: sheet.goalView, focus: sheet.target.positions, shadow: false })}</div>` : ""}
        <div><h3>終了条件</h3><p>${ruby(sheet.goal)}</p></div>
      </div>
      <footer>Conrad Riderさん考案のMirISメソッドを学べる非公式日本語教材 · ${originalLink(sheet.id)} <span class="print-source">${originalUrl(sheet.id)}</span></footer>
    </article>`;
}

function diagramImage(markup) {
  const uri = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(uri); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(uri); reject(new Error("図の生成に失敗しました")); };
    image.src = uri;
  });
}

const font = (weight, size) => `${weight} ${size}px "Noto Sans CJK JP","Hiragino Sans",Meiryo,sans-serif`;
function lines(ctx, text, max) {
  const result = [];
  let line = "";
  for (const character of text) {
    if (line && ctx.measureText(line + character).width > max) {
      result.push(line);
      line = "";
    }
    line += character;
  }
  if (line) result.push(line);
  return result;
}

export async function renderSheetImage(sheet) {
  const canvas = document.createElement("canvas");
  const width = 1080;
  const margin = 56;
  const bodyWidth = 594;
  const ctx = canvas.getContext("2d");
  ctx.font = font(400, 24);
  const rows = sheet.cases.map(item => {
    const copy = [`見分け方  ${item.identify}`, `操作  ${item.instruction}`, `確認  ${item.check}`];
    if (sheet.id === "practice") copy.push(item.moves.map((token, index) => {
      const move = moveWords(token);
      return `${index + 1}. ${move.name} ${move.direction}`;
    }).join("　"));
    const text = copy.flatMap(part => lines(ctx, part, bodyWidth));
    return { item, text, height: Math.max(284, 100 + 37 * text.length) };
  });
  const hold = lines(ctx, sheet.hold ?? "回す面を正面から見て、時計回りと反時計回りを確認します。", 968);
  const goal = lines(ctx, sheet.goal, sheet.target ? 620 : 890);
  const photos = await Promise.all(rows.map(row => diagramImage(keyImage(row.item))));
  const target = sheet.target && await diagramImage(cubeSvg(sheet.target.cube, { view: sheet.goalView, focus: sheet.target.positions, shadow: false }));
  const headHeight = 263 + 38 * (hold.length - 1);
  const goalHeight = Math.max(192, 107 + goal.length * 38);
  canvas.width = width;
  canvas.height = headHeight + rows.reduce((sum, row) => sum + row.height + 18, 0) + goalHeight + 96;
  ctx.fillStyle = "#f7f7f0";
  ctx.fillRect(0, 0, width, canvas.height);
  function write(text, x, y, size = 24, weight = 400, color = "#273933") {
    ctx.font = font(weight, size);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }
  write("My First Cube Solve", margin, 66, 29, 700, "#1b6253");
  write(sheet.title, margin, 150, 51, 700);
  hold.forEach((line, i) => write(line, margin, 205 + 38 * i));
  let y = headHeight;
  rows.forEach(({ item, text, height }, i) => {
    ctx.fillStyle = "#fffdf7";
    ctx.fillRect(margin, y, width - margin * 2, height);
    ctx.drawImage(photos[i], margin + 10, y + 28, 312, 256);
    write(item.title, 391, y + 53, 29, 700);
    text.forEach((line, j) => write(line, 391, y + 97 + j * 37));
    y += height + 18;
  });
  ctx.fillStyle = "#e7efe5";
  ctx.fillRect(margin, y, width - margin * 2, goalHeight);
  if (target) ctx.drawImage(target, margin + 10, y + 5, 230, 188);
  const goalX = target ? 320 : margin + 28;
  write("終了条件", goalX, y + 54, 29, 700, "#1b6253");
  goal.forEach((line, i) => write(line, goalX, y + 99 + i * 38));
  write(`MirIS考案 Conrad Rider · 原典 ${originalUrl(sheet.id)}`, margin, canvas.height - 46, 20);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("画像を保存できませんでした")), "image/png"));
}

export function connectSheet(root, id) {
  root.querySelector("[data-sheet-select]").addEventListener("change", event => { location.hash = event.target.value; });
  root.querySelector("[data-print]").addEventListener("click", () => window.print());
  const download = root.querySelector("[data-download]");
  const status = root.querySelector("[data-sheet-status]");
  download.addEventListener("click", async () => {
    download.disabled = true;
    status.textContent = "画像を作成しています…";
    try {
      const sheet = getSheet(id);
      const url = URL.createObjectURL(await renderSheetImage(sheet));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `miris-${sheet.id}.png`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status.textContent = "PNGの保存を開始しました。";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      download.disabled = false;
    }
  });
}
