import { STAGES, MOVE_TEXT } from "./lessons.js";
import { createMirisAnimationAdapter } from "./animation-adapter.js";

const state = {
  stageId: "daisy",
  cardIndex: 0,
  hand: "right",
  sixMode: false,
  rightSixDone: false,
  leftSixDone: false,
  visitedStages: new Set(),
  playedCards: new Set(),
  thumbnailCache: new Map(),
  currentSequenceName: "",
  animation: null,
  animationState: null,
};

const els = {
  shell: document.querySelector(".app-shell"),
  homeView: document.getElementById("home-view"),
  lessonView: document.getElementById("lesson-view"),
  cubeStage: document.getElementById("cube-stage"),
  stageButtons: [...document.querySelectorAll("[data-stage]")],
  startButtons: [...document.querySelectorAll("[data-start-stage]")],
  chapterTree: document.getElementById("chapter-tree"),
  stageKicker: document.getElementById("stage-kicker"),
  lessonTitle: document.getElementById("lesson-title"),
  stageSummary: document.getElementById("stage-summary"),
  checkpointText: document.getElementById("checkpoint-text"),
  startOver: document.getElementById("start-over"),
  entryStatus: document.getElementById("entry-status"),
  prevCard: document.getElementById("prev-card"),
  nextCard: document.getElementById("next-card"),
  cardCount: document.getElementById("card-count"),
  cardTitle: document.getElementById("card-title"),
  cardLook: document.getElementById("card-look"),
  cardAction: document.getElementById("card-action"),
  cardNote: document.getElementById("card-note"),
  cardTry: document.getElementById("card-try"),
  playCardAnimation: document.getElementById("play-card-animation"),
  practicePanel: document.getElementById("practice-panel"),
  handButtons: [...document.querySelectorAll("[data-hand]")],
  sixMode: document.getElementById("six-mode"),
  speedControl: document.getElementById("speed-control"),
  speedLabel: document.getElementById("speed-label"),
  completionMessage: document.getElementById("completion-message"),
  playPause: document.getElementById("play-pause"),
  prevStep: document.getElementById("prev-step"),
  nextStep: document.getElementById("next-step"),
  resetSequence: document.getElementById("reset-sequence"),
  sequenceTitle: document.getElementById("sequence-title"),
  moveTitle: document.getElementById("move-title"),
  moveCaption: document.getElementById("move-caption"),
  stepProgress: document.getElementById("step-progress"),
};

function getStage() {
  return STAGES.find(stage => stage.id === state.stageId) || STAGES[0];
}

function getCard() {
  const stage = getStage();
  return stage.cards[state.cardIndex] || stage.cards[0];
}

function getFirstCaseIndex(stage) {
  const index = stage.cards.findIndex(card => card.kind === "case");
  return index >= 0 ? index : 0;
}

function getCardKey() {
  return `${state.stageId}:${state.cardIndex}`;
}

function showLesson(stageId) {
  const wasVisited = state.visitedStages.has(stageId);
  state.stageId = stageId;
  state.cardIndex = wasVisited ? getFirstCaseIndex(getStage()) : 0;
  state.visitedStages.add(stageId);
  els.homeView.hidden = true;
  els.lessonView.hidden = false;
  els.shell.dataset.screen = "lesson";
  render();
}

function sequenceForCurrentView() {
  const card = getCard();
  if (state.stageId !== "sexy") return card.animation;
  if (state.sixMode) return `${state.hand}-six`;
  return `${state.hand}-single`;
}

function applySequence() {
  const sequenceName = sequenceForCurrentView();
  if (state.currentSequenceName === sequenceName) return;
  state.currentSequenceName = sequenceName;
  state.animation.setSequence(sequenceName);
  updateHandFromSequence(sequenceName);
}

function updateHandFromSequence(sequenceName) {
  if (sequenceName.startsWith("left")) state.hand = "left";
  if (sequenceName.startsWith("right")) state.hand = "right";
}

function render() {
  const stage = getStage();
  const card = getCard();
  syncPracticeStateFromCard(card);

  els.stageKicker.textContent = stage.kicker;
  els.lessonTitle.textContent = stage.title;
  els.stageSummary.textContent = stage.summary;
  els.checkpointText.textContent = stage.checkpoint || "いまのキューブに近い説明を選びましょう。";
  els.entryStatus.textContent = state.cardIndex === 0 ? "ゴールから順に確認中" : "ケースからすぐ確認中";
  els.cardTitle.textContent = card.title;
  els.cardLook.textContent = card.look;
  els.cardAction.textContent = card.action;
  els.cardNote.textContent = card.note;
  els.cardTry.textContent = card.try;
  els.cardCount.textContent = `${state.cardIndex + 1} / ${stage.cards.length}`;
  els.prevCard.disabled = state.cardIndex === 0;
  els.nextCard.disabled = state.cardIndex === stage.cards.length - 1;
  els.playCardAnimation.textContent = state.playedCards.has(getCardKey()) ? "もう一度見る" : "この動きを見る";

  const isPractice = stage.id === "sexy";
  els.practicePanel.hidden = !isPractice;
  els.handButtons.forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.hand === state.hand ? "true" : "false");
  });
  els.sixMode.checked = state.sixMode;
  els.speedLabel.textContent = `${Number(els.speedControl.value).toFixed(2)}倍`;

  renderChapterTree();
  applySequence();
  renderAnimationState(state.animation.getState());
}

function renderChapterTree() {
  els.chapterTree.innerHTML = "";
  STAGES.forEach((stage, stageIndex) => {
    const isActiveStage = stage.id === state.stageId;
    const group = document.createElement("section");
    group.className = "chapter-group";

    const stageButton = document.createElement("button");
    stageButton.type = "button";
    stageButton.className = "chapter-button";
    stageButton.dataset.stage = stage.id;
    stageButton.setAttribute("aria-current", isActiveStage ? "step" : "false");
    stageButton.setAttribute("aria-expanded", isActiveStage ? "true" : "false");
    stageButton.setAttribute("aria-label", `${stage.title}を開く`);
    stageButton.innerHTML = `
      <span class="chapter-goal-thumb" data-kind="${stage.goal?.visual || stage.id}" aria-hidden="true"></span>
      <span>
        <small>Stage ${stageIndex + 1}</small>
        <strong>${stage.title}</strong>
        <em>${stage.goal?.title || stage.summary}</em>
      </span>
    `;
    renderStageThumbnail(stageButton.querySelector(".chapter-goal-thumb"), stage.goal?.thumbnailSequence);
    stageButton.addEventListener("click", () => setStage(stage.id));
    group.appendChild(stageButton);

    if (isActiveStage) {
      const list = document.createElement("div");
      list.className = "chapter-items";
      stage.cards.forEach((card, index) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "chapter-item";
        item.dataset.cardIndex = String(index);
        item.setAttribute("aria-pressed", index === state.cardIndex ? "true" : "false");
        item.setAttribute("aria-label", `${card.title}を開く`);
        item.innerHTML = `
          <span class="thumb-cube" data-kind="${card.kind || "case"}">${card.thumbnail || index + 1}</span>
          <span>
            <strong>${card.title}</strong>
            <small>${card.kind === "goal" ? "ゴール説明" : "ケース"}</small>
          </span>
        `;
        item.addEventListener("click", () => {
          state.cardIndex = index;
          state.currentSequenceName = "";
          render();
        });
        list.appendChild(item);
      });
      group.appendChild(list);
    }

    els.chapterTree.appendChild(group);
  });
}

function getRenderedThumbnail(sequenceName) {
  if (!sequenceName) return "";
  if (state.thumbnailCache.has(sequenceName)) {
    return state.thumbnailCache.get(sequenceName);
  }

  const host = document.createElement("div");
  host.className = "thumbnail-render-host";
  host.setAttribute("aria-hidden", "true");
  document.body.appendChild(host);

  const thumbnailAnimation = createMirisAnimationAdapter({ container: host, preserveDrawingBuffer: true });
  thumbnailAnimation.setSequence(sequenceName);
  const dataUrl = thumbnailAnimation.toDataURL("image/png");
  thumbnailAnimation.destroy();
  host.remove();

  state.thumbnailCache.set(sequenceName, dataUrl);
  return dataUrl;
}

function renderStageThumbnail(container, sequenceName) {
  if (!container || !sequenceName) return;
  const src = getRenderedThumbnail(sequenceName);
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.loading = "lazy";
  container.classList.add("is-rendered-thumbnail");
  container.replaceChildren(img);
}

function syncPracticeStateFromCard(card) {
  if (state.stageId !== "sexy" || !card?.animation) return;
  if (card.animation.startsWith("left")) state.hand = "left";
  if (card.animation.startsWith("right")) state.hand = "right";
  state.sixMode = card.animation.endsWith("-six");
}

function selectPracticeCardFromControls() {
  const stage = getStage();
  const target = `${state.hand}-${state.sixMode ? "six" : "single"}`;
  const index = stage.cards.findIndex(card => card.animation === target);
  if (index >= 0) state.cardIndex = index;
}

function renderAnimationState(nextState) {
  state.animationState = nextState;
  const total = nextState.totalSteps || 0;
  const done = Math.min(nextState.currentIndex || 0, total);
  const currentMove = nextState.currentMove || nextState.previousMove || "";
  const moveNumber = nextState.isComplete ? total : Math.min(done + 1, total);

  els.sequenceTitle.textContent = nextState.sequenceTitle || "全体表示";
  els.moveTitle.textContent = currentMove ? `${moveNumber}手目 / ${total}手中: ${currentMove}` : "全体表示";
  els.moveCaption.textContent = currentMove ? MOVE_TEXT[currentMove] || "動く層を見ます" : "次に動く層を明るく表示します。";
  els.stepProgress.textContent = `${done}手目 / ${total}手中`;
  els.playPause.textContent = nextState.isPlaying ? "一時停止" : "再生";

  const completedSix = nextState.isComplete && total === 24;
  if (completedSix) {
    if (state.hand === "right") state.rightSixDone = true;
    if (state.hand === "left") state.leftSixDone = true;
  }

  if (completedSix && state.hand === "right" && !state.leftSixDone) {
    els.completionMessage.textContent = "元に戻りました。次は左手でも試してみましょう。";
  } else if (completedSix && state.hand === "left") {
    els.completionMessage.textContent = "元に戻りました。右手と左手の動きが、次の白面づくりにつながります。";
  } else if (state.stageId === "sexy" && state.sixMode) {
    els.completionMessage.textContent = "同じ動きを6回行うと元に戻ります。ゆっくりで大丈夫です。";
  } else {
    els.completionMessage.textContent = "";
  }
}

function changeCard(delta) {
  const stage = getStage();
  state.cardIndex = Math.max(0, Math.min(stage.cards.length - 1, state.cardIndex + delta));
  state.currentSequenceName = "";
  render();
}

function setStage(stageId) {
  const wasVisited = state.visitedStages.has(stageId);
  state.stageId = stageId;
  state.cardIndex = wasVisited ? getFirstCaseIndex(getStage()) : 0;
  state.visitedStages.add(stageId);
  state.currentSequenceName = "";
  if (stageId !== "sexy") {
    state.sixMode = false;
  }
  render();
}

function bindEvents() {
  els.startButtons.forEach(button => {
    button.addEventListener("click", () => showLesson(button.dataset.startStage));
  });

  els.prevCard.addEventListener("click", () => changeCard(-1));
  els.nextCard.addEventListener("click", () => changeCard(1));
  els.playCardAnimation.addEventListener("click", () => {
    state.playedCards.add(getCardKey());
    els.playCardAnimation.textContent = "もう一度見る";
    applySequence();
    state.animation.reset();
    state.animation.play();
  });
  els.startOver.addEventListener("click", () => {
    state.cardIndex = 0;
    state.currentSequenceName = "";
    render();
  });

  els.handButtons.forEach(button => {
    button.addEventListener("click", () => {
      state.hand = button.dataset.hand;
      selectPracticeCardFromControls();
      state.currentSequenceName = "";
      render();
    });
  });

  els.sixMode.addEventListener("change", () => {
    state.sixMode = els.sixMode.checked;
    selectPracticeCardFromControls();
    state.currentSequenceName = "";
    render();
  });

  els.speedControl.addEventListener("input", () => {
    const value = Number(els.speedControl.value);
    els.speedLabel.textContent = `${value.toFixed(2)}倍`;
    state.animation.setSpeed(value);
  });

  els.playPause.addEventListener("click", () => {
    const current = state.animation.getState();
    if (current.isPlaying) state.animation.pause();
    else state.animation.play();
  });

  els.prevStep.addEventListener("click", () => state.animation.prevStep());
  els.nextStep.addEventListener("click", () => state.animation.nextStep());
  els.resetSequence.addEventListener("click", () => state.animation.reset());

  window.addEventListener("keydown", (event) => {
    if (els.lessonView.hidden) return;
    const tag = event.target?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;

    if (event.code === "Space") {
      event.preventDefault();
      const current = state.animation.getState();
      if (current.isPlaying) state.animation.pause();
      else state.animation.play();
    }

    if (event.code === "ArrowRight") {
      event.preventDefault();
      state.animation.nextStep();
    }

    if (event.code === "ArrowLeft") {
      event.preventDefault();
      state.animation.prevStep();
    }
  });
}

function init() {
  state.animation = createMirisAnimationAdapter({
    container: els.cubeStage,
    onStateChange: renderAnimationState,
  });
  bindEvents();
  render();
}

init();
