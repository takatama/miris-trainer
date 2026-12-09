import "./trainer.css";
import { course, guides, practice, focusedPositions, workPositions, observation, observationCount } from "./fixtures.js";
import { cubeSvg, slotView } from "./diagram.js";
import { connectPlayer, playerMarkup } from "./player.js";
import { icon } from "./ui.js";
import { sheetPage, connectSheet } from "./sheets.js";
import { uiRuby as ruby, setReadingMode } from "./reading.js";
import { DISCUSSION, originalLink, originalUrl } from "./sources.js";

const root = document.querySelector("#trainer");
const key = "miris-trainer-v1";
function load() {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; }
}
const progress = { players: {}, done: [], ...load() };
setReadingMode(progress.readingMode);
function save() {
  try { localStorage.setItem(key, JSON.stringify(progress)); } catch { /* The lesson also works without storage. */ }
}
const watchPath = "#watch/1";
const introPath = "#basics/pieces";
const startPath = "#daisy/middle";
const basicPaths = { basics: guides, practice };
let cleanup;
let pausePlayer;
const speeds = new Map([[.5, "ゆっくり"], [.75, "少しゆっくり"], [1, "標準"], [1.25, "速め"]]);
const playbackSpeed = () => speeds.has(progress.playbackSpeed) ? progress.playbackSpeed : 1;
let previousSection;
let navigationSource;

function route() {
  const hash = location.hash === "#lesson-content" ? progress.last : location.hash;
  const requested = hash || watchPath;
  const [section, detail] = requested.slice(1).split("/");
  if (section === "watch") {
    const index = Number(detail);
    return { section, detail: Number.isInteger(index) && index >= 1 && index <= observationCount ? index : 1 };
  }
  const chapter = course.find(item => item.id === section);
  if (chapter) return { section, chapter, detail: detail === "goal" ? detail : chapter.cases.find(item => item.id === detail)?.id ?? chapter.cases[0].id };
  if (section === "sheets" || section === "review" || section === "complete") return { section, detail };
  if (basicPaths[section]) return { section, detail: basicPaths[section].find(item => item.id === detail)?.id ?? basicPaths[section][0].id };
  return { section: "basics", detail: guides[0].id };
}

const href = (section, detail) => `#${section}${detail ? "/" + detail : ""}`;
const link = (url, label, className = "", graphic = "") =>
  `<a class="${className}" href="${url}">${graphic ? icon(graphic) : ""}${ruby(label)}</a>`;
const pad = n => String(n).padStart(2, "0");

function header(mode) {
  const nav = [[watchPath, "見てみる", "play", "watch"], ["#review", "手もとでやる", "book", "learn"],
    ["#sheets", "手順カード", "sheet", "sheets"]];
  return `<header class="site-header"><div class="site-bar">
    <a class="brand" href="./?game=1" aria-label="MirIS タップゲームへ"><span class="brand-mark">${icon("cube")}</span><span>My First<span class="brand-light"> Cube Solve</span></span></a>
    <nav aria-label="利用方法" class="top-nav">
      ${nav.map(([url, name, graphic, id]) => `<a href="${url}" ${mode === id ? 'aria-current="page"' : ""}>${icon(graphic)}<span>${ruby(name)}</span></a>`).join("")}
    </nav>
    <button class="settings-trigger" type="button" data-open-settings aria-haspopup="dialog">${ruby("設定")}</button>
  </div></header>`;
}

function playbackSettings() {
  return `<dialog class="settings-dialog" aria-labelledby="settings-title" data-settings>
    <h2 id="settings-title">${ruby("設定")}</h2>
    <label class="settings-speed">${ruby("再生速度")}<select data-speed>
      ${[...speeds].map(([value, label]) =>
        `<option value="${value}" ${value === playbackSpeed() ? "selected" : ""}>${label}（${value}×）</option>`).join("")}
    </select></label>
    <label class="settings-speed">ふりがな<select data-reading-mode>
      <option value="all">すべての語</option>
      <option value="first" ${progress.readingMode === "first" ? "selected" : ""}>同じ文章の最初だけ</option>
      <option value="off" ${progress.readingMode === "off" ? "selected" : ""}>非表示</option>
    </select></label>
    <form method="dialog"><button type="submit" class="primary-button" data-close-settings>${ruby("閉じる")}</button></form>
  </dialog>`;
}

function sideItem(url, label, active, marker, complete = false) {
  return `<a href="${url}" class="side-link" ${active ? 'aria-current="page"' : ""}>
    <span class="side-marker ${complete ? "done" : ""}">${complete ? icon("check") : marker}</span>
    <span>${ruby(label)}</span>${active ? icon("chevron") : ""}
  </a>`;
}

function sidebar(section, chapter) {
  return `<aside class="sidebar" aria-label="学習の順番">
    <div class="completion-track" aria-label="${progress.done.length}ステップ完了">${course.map(item => `<i class="${progress.done.includes(item.id) ? "done" : item.id === section ? "current" : ""}"></i>`).join("")}</div>
    <div class="side-links">
      ${sideItem(introPath, "キューブの基礎", section === "basics", icon("cube"))}
      ${sideItem("#practice/is", "基本の回転手順", section === "practice", icon("rotate"))}
    </div>
    <div class="side-rule"></div>
    <nav class="side-links" aria-label="7ステップ">${course.map(item => sideItem(href(item.id), item.short,
      item.id === section, pad(item.number), progress.done.includes(item.id))).join("")}</nav>
    <div class="side-rule"></div>
    ${link("#review", "全局面を探す", "side-secondary", "catalog")}
  </aside>
  <div class="mobile-chapters">
    <label><select aria-label="ステップを選ぶ" data-chapters>
      <option value="${introPath}" ${section === "basics" ? "selected" : ""}>キューブの基礎</option>
      <option value="#practice/is" ${section === "practice" ? "selected" : ""}>基本の回転手順</option>
      ${course.map(item => `<option value="#${item.id}" ${item.id === section ? "selected" : ""}>${item.number}　${item.short}</option>`).join("")}
    </select></label>${chapter ? `<a href="#${chapter.id}/goal" class="mobile-goal">${icon("check")} 終了条件</a>` : ""}
  </div>`;
}

function footer() {
  return `<footer class="site-footer">
    <p>${ruby("Conrad Riderさん考案のMirISメソッドを学べる、非公式の日本語教材です。")}</p>
    <div>${originalLink()}<a href="${DISCUSSION}" target="_blank" rel="noreferrer">考案者の補足 ↗</a></div>
  </footer>`;
}

function hero(label, title, intro, addition = "") {
  return `<header class="lesson-hero">${label ? `<div class="lesson-index">${label}</div>` : ""}<h1>${ruby(title)}</h1><p>${ruby(intro)}</p>${addition}</header>`;
}

function holdBand(text) {
  return `<div class="hold-band">${icon("cube")}<strong>${ruby(text)}</strong></div>`;
}

function progressNav(chapter) {
  const next = course[chapter.number];
  return `<div class="checkpoint-actions">
    ${link(href(chapter.id), "局面の見分け方に戻る", "plain-button", "back")}
    <button class="primary-button" type="button" data-complete="${chapter.id}">${next ? "確認できた・次のステップへ" : "全面完成を確認"}${icon("arrow")}</button>
  </div>`;
}

function checkpoint(chapter) {
  return `${hero("STEP " + pad(chapter.number), chapter.title, chapter.intro)}
    ${holdBand(chapter.hold)}
    <div class="lesson-grid">
      ${playerMarkup({ ...chapter.target, moves: [], view: chapter.goalView }, null)}
      <section class="checkpoint panel"><div class="section-label">${icon("check")} 終了条件</div>
        <h2>${ruby(chapter.goal)}</h2><p>${ruby(chapter.check)}</p><p class="caution">${icon("notice")}${ruby(chapter.mistake)}</p>
        ${progressNav(chapter)}
        ${originalLink(chapter.id)}
      </section>
    </div>`;
}

function goalStrip(chapter) {
  return `<section class="goal-strip">
    <div><div class="section-label">${icon("check")}終了条件</div><p>${ruby(chapter.goal)}</p></div>
    ${link(href(chapter.id, "goal"), "図で確かめる", "plain-button", "arrow")}
  </section>`;
}

function caseList(chapter, active) {
  const groups = new Map();
  for (const item of chapter.cases) {
    const name = item.group ?? "";
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(item);
  }
  const accordion = groups.size > 1;
  return [...groups].map(([name, items]) => {
    const links = items.map(item => `<a href="${href(chapter.id, item.id)}" data-case class="case-link"
      ${item.id === active.id ? 'aria-current="true"' : ""}>
      <span>${ruby(item.title)}</span>${icon("chevron")}
    </a>`).join("");
    return accordion ? `<details class="case-group" ${items.includes(active) ? "open" : ""}><summary>${name}${icon("down")}</summary>${links}</details>` : links;
  }).join("");
}

function mobileCaseSelect(section, items, selected) {
  const options = items.map(item => `<option value="${href(section, item.id)}" ${item === selected ? "selected" : ""}>${item.title}</option>`).join("");
  return `<label class="mobile-case-select">
    <select data-case-select aria-label="局面を選ぶ">${options}</select></label>`;
}

function compareSection(chapter, selected) {
  if (chapter.number !== 5) return "";
  return `<section class="compare-panel panel"><h2>合う2つの違いを見比べる</h2>
    <p>上から見た図です。枠のある2つは横のシールがセンターと合っています。</p>
    <div class="comparison">${chapter.cases.filter(item => item.comparison).map(item =>
      `<a href="${href(chapter.id, item.id)}" ${item === selected ? 'aria-current="true"' : ""}>
        ${cubeSvg(item.comparison.cube, { view: "top", focus: item.comparison.positions, shadow: false })}
        <strong>${ruby(item.title)}</strong><span>${item.compare === "adjacent" ? "中心をはさんで90°" : "中心をはさんで180°"}</span>
      </a>`).join("")}</div>
  </section>`;
}

function caseLesson(chapter, selected, saved) {
  const view = slotView(workPositions(selected.cube, selected.workSlot), selected.view);
  const nextBasics = chapter.number === 1 ? `<a class="intro-link" href="${introPath}">${icon("book")}はじめての方は基礎から${icon("arrow")}</a>` : "";
  return `${hero("STEP " + pad(chapter.number), chapter.title, chapter.intro, nextBasics)}
    ${holdBand(chapter.hold)}
    ${mobileCaseSelect(chapter.id, chapter.cases, selected)}
    <div class="lesson-grid">
      ${playerMarkup(selected, saved)}
      <section class="case-panel panel">
        <div class="case-head"><h2>${ruby("自分のキューブに近い絵を選ぼう")}</h2><p>${ruby(chapter.look)}</p></div>
        <div class="case-list">${caseList(chapter, selected)}</div>
        <div class="case-detail">
          <p class="case-identify">${ruby(selected.identify)}</p>
          <p class="case-instruction">${ruby(selected.instruction)}</p>
          <div class="case-confirm">${icon("check")}<p>${ruby(selected.check)}</p></div>
          ${selected.more ? `<p class="case-more">${ruby(selected.more)}</p>` : ""}
          ${originalLink(chapter.id)}
        </div>
      </section>
    </div>
    ${chapter.note ? `<p class="example-note">${icon("notice")}${ruby(chapter.note)}</p>` :
      `<p class="example-note">${icon("notice")}図は見本です。実物では、注目するピースの位置・向き・センターとの関係を手がかりにします。</p>`}
    ${compareSection(chapter, selected)}
    ${goalStrip(chapter)}
    <details class="under-note"><summary>${icon("notice")}よくある間違い${icon("down")}</summary><p>${ruby(chapter.mistake)}</p></details>
    ${selected.moves.length ? `<details class="under-note"><summary>${icon("layers")}見本の操作前後を比べる${icon("down")}</summary><div class="comparison static-comparison">
      <div>${cubeSvg(selected.cube, { view, focus: focusedPositions(selected.cube, selected.focus), work: workPositions(selected.cube, selected.workSlot) })}<span>操作前</span></div>
      <div>${cubeSvg(selected.after, { view, focus: focusedPositions(selected.after, selected.focus), work: workPositions(selected.after, selected.workSlot) })}<span>操作後</span></div>
    </div></details>` : ""}
  `;
}

function basicsLesson(section, selected, saved) {
  const basic = section === "basics";
  const page = basicPaths[section];
  const next = page[page.indexOf(selected) + 1];
  const title = basic ? "キューブの基礎" : "基本の回転手順";
  const intro = basic ? "まずは、手に持ったキューブの見方を覚えましょう。" :
    "右の4手と左の4手を練習しよう。";
  return `${hero("", title, intro)}
    <div class="lesson-grid">
      ${playerMarkup(selected, saved)}
      <section class="case-panel panel"><div class="case-head">
      <h2>${ruby(selected.title)}</h2></div>
        <div class="case-list">${page.map(item => `<a href="#${section}/${item.id}" data-case class="case-link" ${item === selected ? 'aria-current="true"' : ""}><span>${ruby(item.title)}</span>${icon("chevron")}</a>`).join("")}</div>
        <div class="case-detail">
          <p>${ruby(selected.text ?? selected.identify)}</p>
          ${selected.instruction ? `<p>${ruby(selected.instruction)}</p>` : ""}
          ${selected.legend ? `<ul class="terms-legend">${selected.legend.map(([pos, name]) => `<li>${name}<span>${{ U: "上面の中央", UF: "上段の手前", UFR: "上段の右手前" }[pos]}</span></li>`).join("")}</ul>` : ""}
          <div class="case-confirm">${icon("check")}<p>${ruby(selected.check)}</p></div>
          ${originalLink(basic ? "basics" : selected.id)}
        </div>
      </section>
    </div>
    ${basic ? "" : `<details class="under-note"><summary>${ruby("原典の呼び方")}${icon("down")}</summary>
      <p>右の4手（IS）= Inverse Sexy<br>左の4手（MirIS）= Mirrored Inverse Sexy<br>${originalLink("practice")}</p></details>`}
    <div class="intro-next">${link(next ? href(section, next.id) : basic ? "#practice/is" : startPath,
      next ? next.title + "へ" : basic ? "基本の回転手順へ" : "STEP 1へ進む", "primary-button", "arrow")}</div>
  `;
}

const watchGuides = [
  ["黄色のまわりに白を4つ", "まん中の1色のピースが「センター」。辺にある2色のピースが「エッジ」です。"],
  ["白十字を作り、横の色も合わせる", "白が十字に見えたら、横の色もまん中と合っているか確かめます。"],
  ["エッジとコーナーの組を3つそろえる", "上段で白いコーナーを探します。白以外の2色と同じセンターの間が、入れる「スロット」です。"],
  ["黄色のまわりに黄色を4つ", "残した1か所が「作業用スロット」。ここから黄色のエッジを上へ送ります。"],
  ["黄色十字の横の色を合わせる", "4方向のエッジとセンターを見比べます。✓が2つなら、隣り合うか向かい合うかを確かめます。"],
  ["エッジをそろえ、残りを角2つに", "白を上にし、手前の角を作業位置にします。"],
  ["残りの角を直して6面を完成", ""],
];

function watchGoal(chapter, number) {
  const [summary, guide] = watchGuides[number - 1];
  const { cube, positions } = chapter.target;
  let view = chapter.goalView;
  if (number === 1 || number === 4) view = "top";
  if (number === 2) view = "goalBottom";
  const focus = number <= 2 || number === 4 || number === 5 ? [...positions, number === 2 ? "D" : "U"] : positions;
  if (number === 2 || number === 5) focus.push("F", "R", "B", "L");
  return `<div><h2>${ruby(`${number}. ${chapter.short}`)}</h2><p>${ruby(summary)}</p>
      ${guide ? `<p class="watch-basis">${ruby(guide)}</p>` : ""}</div>
    <figure>${cubeSvg(cube, { view, focus, tight: true, dim: Boolean(focus.length), shadow: false, label: `${chapter.short}の完成見本` })}
      <figcaption>${ruby("完成見本")}</figcaption></figure>`;
}

function watchPage(movie, saved, number) {
  const next = number % observationCount + 1;
  const tokens = movie.source.split(" ").map(token => token.replace("'", "′")).join(" ");
  return `${hero("", "そろうまで見てみよう", "説明を読んだら「この動きを見る」を押そう。")}
    <div class="watch-grid">
      ${playerMarkup(movie, saved)}
      <aside class="watch-rail" aria-label="観戦するステップ">
        <ol>${movie.stages.map((stage, i) => `<li><button type="button" data-seek="${stage.start}" ${stage.start === stage.end ? "disabled" : ""}>
          <span>${i + 1}</span><strong>${ruby(stage.title)}</strong>${icon("chevron")}
        </button></li>`).join("")}</ol>
        <a class="plain-button" href="${href("watch", next)}" data-watch-next>${icon("rotate")}別のスクランブル</a>
        <details class="under-note"><summary>今回のスクランブル${icon("down")}</summary><p class="scramble">${tokens}</p></details>
        ${originalLink(undefined, "data-watch-source")}
      </aside>
    </div>
    <div class="watch-next">${link("#review", "手元のキューブと見比べる", "plain-button", "arrow")}</div>`;
}

function reviewPage() {
  return `${hero("", "手元のキューブと見比べる", "迷っているステップを開き、いまの局面を選びます。")}
    <div class="review-quick">${progress.last ? link(progress.last, "前回の続き", "primary-button", "arrow") : ""}${link(introPath, "キューブの基礎", "plain-button", "book")}${link("#practice/is", "右の4手", "plain-button", "rotate")}${link("#practice/miris", "左の4手", "plain-button", "rotate")}</div>
    <div class="review-index">${course.map(chapter => `<details class="panel review-entry">
      <summary><span class="step-mini">${pad(chapter.number)}</span><span>${ruby(chapter.title)}</span>${icon("down")}</summary>
      <div><p>${ruby(chapter.goal)}</p>${link(href(chapter.id, "goal"), "終了条件を見る", "plain-button", "check")}
      <ul>${chapter.cases.map(item => `<li><a href="#${chapter.id}/${item.id}">${ruby(item.title)}${icon("chevron")}</a></li>`).join("")}</ul></div>
    </details>`).join("")}</div>`;
}

function completed() {
  const final = course.at(-1).target.cube;
  return `<section class="completed panel">${cubeSvg(final, { label: "完成したキューブ" })}<h1>全面完成、おめでとう！</h1>
    <p>観察し、回し、確かめて、自分の手で6面を揃えました。</p>
    ${link("#review", "手順を復習する", "primary-button", "book")}</section>`;
}

function render() {
  cleanup?.();
  cleanup = undefined;
  pausePlayer = undefined;
  const { section, detail, chapter } = route();
  let content;
  let selected;
  let saved;
  const learn = Boolean(chapter || basicPaths[section]);
  const routingKey = href(section, detail);
  if (learn) {
    progress.last = routingKey;
    save();
  }
  if (chapter) {
    if (detail === "goal") {
      selected = { ...chapter.target, moves: [], view: chapter.goalView };
      content = checkpoint(chapter);
    } else {
      selected = chapter.cases.find(item => item.id === detail);
      saved = progress.players[routingKey];
      content = caseLesson(chapter, selected, saved);
    }
  } else if (basicPaths[section]) {
    selected = basicPaths[section].find(item => item.id === detail);
    saved = progress.players[routingKey];
    content = basicsLesson(section, selected, saved);
  } else if (section === "watch") {
    selected = observation(detail - 1);
    const watched = progress.players[routingKey];
    saved = watched?.source === selected.source ? watched : undefined;
    content = watchPage(selected, saved, detail);
  } else if (section === "review") {
    content = reviewPage();
  } else if (section === "sheets") {
    content = sheetPage(detail);
  } else {
    content = completed();
  }
  root.dataset.route = routingKey;
  root.innerHTML = `${header(learn || section === "complete" || section === "review" ? "learn" : section)}
    <div class="shell ${learn ? "shell-course" : "shell-index"}">
      ${learn ? sidebar(section, chapter) : ""}
      <main id="lesson-content" tabindex="-1">${content}</main>
    </div>${footer()}${playbackSettings()}`;
  if (selected) {
    const rail = root.querySelector(".watch-rail");
    const markers = rail ? [...rail.querySelectorAll("[data-seek]")] : [];
    const watchSource = rail?.querySelector("[data-watch-source]");
    const goal = root.querySelector("[data-watch-goal]");
    const update = rail ? index => {
      const step = selected.frames[index]?.step;
      const activeStage = selected.stages.findIndex(stage => stage.step === step);
      const goalIndex = activeStage >= 0 ? activeStage : index === selected.moves.length ? course.length - 1 : 0;
      if (goal.dataset.step !== course[goalIndex].id) {
        goal.dataset.step = course[goalIndex].id;
        goal.innerHTML = watchGoal(course[goalIndex], goalIndex + 1);
      }
      watchSource.href = originalUrl(course[goalIndex].id);
      markers.forEach((marker, i) => {
        const stage = selected.stages[i];
        const active = i === goalIndex && index < selected.moves.length;
        if (active) marker.setAttribute("aria-current", "step");
        else marker.removeAttribute("aria-current");
        marker.classList.toggle("passed", index >= stage.end);
      });
    } : undefined;
    const player = connectPlayer(root.querySelector(".player"), selected, saved, value => {
      progress.players[routingKey] = value;
      save();
    }, update, playbackSpeed);
    cleanup = player.stop;
    pausePlayer = player.pause;
    rail?.addEventListener("click", event => {
      const destination = event.target.closest("[data-seek]");
      if (destination) {
        player.seek(Number(destination.dataset.seek));
        if (matchMedia("(max-width: 650px)").matches) {
          root.querySelector(".movie-player").scrollIntoView({ block: "start" });
        }
      }
    });
  }
  if (section === "sheets") connectSheet(root, detail);
  if (navigationSource) {
    const target = navigationSource.matches("[data-case]") && previousSection === section
      ? root.querySelector(".case-link[aria-current]") : root.querySelector("main");
    target?.focus({ preventScroll: true });
  }
  if (previousSection !== section || detail === "goal" || section === "sheets" || section === "watch") window.scrollTo(0, 0);
  previousSection = section;
  navigationSource = null;
}

root.addEventListener("click", event => {
  if (event.target.closest("[data-open-settings]")) {
    pausePlayer?.();
    root.querySelector("[data-settings]").showModal();
    return;
  }
  const button = event.target.closest("[data-complete]");
  if (button) {
    const chapter = course.find(item => item.id === button.dataset.complete);
    if (!progress.done.includes(chapter.id)) progress.done.push(chapter.id);
    save();
    location.hash = course[chapter.number]?.id ?? "complete";
  }
  const anchor = event.target.closest('a[href^="#"]');
  if (anchor && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    navigationSource = anchor;
    if (anchor.hasAttribute("data-watch-next") && progress.players[anchor.hash]) {
      progress.players[anchor.hash].index = 0;
      save();
    }
    if (location.hash === anchor.hash) {
      event.preventDefault();
      const main = root.querySelector("main");
      main.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }
});
root.addEventListener("change", event => {
  if (event.target.matches("[data-reading-mode]")) {
    progress.readingMode = event.target.value;
    setReadingMode(progress.readingMode);
    save();
    render();
    root.querySelector("[data-settings]").showModal();
    root.querySelector("[data-reading-mode]").focus();
  }
  if (event.target.matches("[data-speed]")) {
    progress.playbackSpeed = Number(event.target.value);
    save();
  }
  if (event.target.matches("[data-chapters], [data-case-select]")) location.hash = event.target.value;
});
window.addEventListener("hashchange", () => {
  if (location.hash !== "#lesson-content") render();
});
// Paint the initial status before preparing the requested lesson.
requestAnimationFrame(() => setTimeout(render, 0));
