import { STAGES, MOVE_TEXT } from "./lessons.js";
import { createMirisAnimationAdapter } from "./animation-adapter.js";

const state = {
  stageId: "daisy",
  cardIndex: 0,
  hand: "right",
  sixMode: false,
  rightSixDone: false,
  leftSixDone: false,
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
  stageKicker: document.getElementById("stage-kicker"),
  lessonTitle: document.getElementById("lesson-title"),
  stageSummary: document.getElementById("stage-summary"),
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
  repeatProgress: document.getElementById("repeat-progress"),
};

function getStage() {
  return STAGES.find(stage => stage.id === state.stageId) || STAGES[0];
}

function getCard() {
  const stage = getStage();
  return stage.cards[state.cardIndex] || stage.cards[0];
}

function showLesson(stageId) {
  state.stageId = stageId;
  state.cardIndex = 0;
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

  els.stageButtons.forEach(button => {
    const active = button.dataset.stage === stage.id;
    button.setAttribute("aria-current", active ? "step" : "false");
  });

  els.stageKicker.textContent = stage.kicker;
  els.lessonTitle.textContent = stage.title;
  els.stageSummary.textContent = stage.summary;
  els.cardTitle.textContent = card.title;
  els.cardLook.textContent = card.look;
  els.cardAction.textContent = card.action;
  els.cardNote.textContent = card.note;
  els.cardTry.textContent = card.try;
  els.cardCount.textContent = `${state.cardIndex + 1} / ${stage.cards.length}`;
  els.prevCard.disabled = state.cardIndex === 0;
  els.nextCard.disabled = state.cardIndex === stage.cards.length - 1;

  const isPractice = stage.id === "sexy";
  els.practicePanel.hidden = !isPractice;
  els.handButtons.forEach(button => {
    button.setAttribute("aria-pressed", button.dataset.hand === state.hand ? "true" : "false");
  });
  els.sixMode.checked = state.sixMode;
  els.speedLabel.textContent = `${Number(els.speedControl.value).toFixed(2)}倍`;

  applySequence();
  renderAnimationState(state.animation.getState());
}

function renderAnimationState(nextState) {
  state.animationState = nextState;
  const total = nextState.totalSteps || 0;
  const done = Math.min(nextState.currentIndex || 0, total);
  const currentMove = nextState.currentMove || nextState.previousMove || "";
  const moveNumber = nextState.isComplete ? total : Math.min(done + 1, total);
  const repeatNow = total ? Math.ceil(Math.max(1, moveNumber) / 4) : 0;
  const repeatTotal = total ? Math.ceil(total / 4) : 0;

  els.sequenceTitle.textContent = nextState.sequenceTitle || "全体表示";
  els.moveTitle.textContent = currentMove ? `${moveNumber}手目 / ${total}手中: ${currentMove}` : "全体表示";
  els.moveCaption.textContent = currentMove ? MOVE_TEXT[currentMove] || "動く層を見ます" : "次に動く層を明るく表示します。";
  els.stepProgress.textContent = `${done}手目 / ${total}手中`;
  els.repeatProgress.textContent = `練習 ${repeatNow} / ${repeatTotal}`;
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
  render();
}

function setStage(stageId) {
  state.stageId = stageId;
  state.cardIndex = 0;
  if (stageId !== "sexy") {
    state.sixMode = false;
  }
  render();
}

function bindEvents() {
  els.startButtons.forEach(button => {
    button.addEventListener("click", () => showLesson(button.dataset.startStage));
  });

  els.stageButtons.forEach(button => {
    button.addEventListener("click", () => setStage(button.dataset.stage));
  });

  els.prevCard.addEventListener("click", () => changeCard(-1));
  els.nextCard.addEventListener("click", () => changeCard(1));
  els.playCardAnimation.addEventListener("click", () => {
    applySequence();
    state.animation.reset();
  });

  els.handButtons.forEach(button => {
    button.addEventListener("click", () => {
      state.hand = button.dataset.hand;
      render();
    });
  });

  els.sixMode.addEventListener("change", () => {
    state.sixMode = els.sixMode.checked;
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
