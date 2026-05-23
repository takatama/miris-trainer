import { createMirisCubeAnimation } from "./cube-animation.js";

const SEQUENCES = {
  "make-space": { mode: "right", moves: ["U"], style: "color", title: "上面を回して空き場所を作る" },
  "middle-edge-daisy": { mode: "right", moves: ["R"], style: "color", title: "中段の白エッジをデイジーへ入れる" },
  "bottom-edge-out": { mode: "right", moves: ["R'"], style: "color", title: "下面の白エッジを中段へ出す" },
  "top-wrong-edge-out": { mode: "left", moves: ["L"], style: "color", title: "向き違いの白エッジを中段へ出す" },
  "daisy-cross-entry": { mode: "right", moves: ["U", "R", "R"], style: "color", title: "色を合わせて白面へ下ろす" },
  "right-single": { mode: "right", moves: ["U", "R", "U'", "R'"], style: "gray", title: "右手の逆セクシー" },
  "right-six": { mode: "right", moves: repeat(["U", "R", "U'", "R'"], 6), style: "gray", title: "右手の逆セクシー 6回" },
  "left-single": { mode: "left", moves: ["U'", "L'", "U", "L"], style: "gray", title: "左手の逆セクシー" },
  "left-six": { mode: "left", moves: repeat(["U'", "L'", "U", "L"], 6), style: "gray", title: "左手の逆セクシー 6回" },
  "white-cross-from-daisy": { mode: "right", moves: ["U", "R", "R"], style: "color", title: "デイジーから白十字へ" },
  "corner-place": { mode: "right", moves: ["U"], style: "color", title: "白コーナーの場所を確認する" },
  "right-corner-in": { mode: "right", moves: ["U", "R", "U'", "R'"], style: "color", title: "右手で白コーナーを入れる入口" },
  "left-corner-in": { mode: "left", moves: ["U'", "L'", "U", "L"], style: "color", title: "左手で白コーナーを入れる入口" },
};

function repeat(moves, count) {
  return Array.from({ length: count }, () => moves).flat();
}

export function createMirisAnimationAdapter(options) {
  const animation = createMirisCubeAnimation(options);
  let sequenceName = "right-single";

  function applySequence(name) {
    const next = SEQUENCES[name] || SEQUENCES["right-single"];
    sequenceName = SEQUENCES[name] ? name : "right-single";
    animation.setMode(next.mode);
    animation.setColorMode(next.style);
    animation.setSequence(next.moves, next.title);
  }

  applySequence(sequenceName);

  return {
    setSequence(name) {
      applySequence(name);
    },
    setMode(mode) {
      const current = SEQUENCES[sequenceName];
      const base = mode === "left" ? "left" : "right";
      if (sequenceName.endsWith("-six") || current.moves.length === 24) {
        applySequence(`${base}-six`);
      } else if (sequenceName.includes("corner")) {
        applySequence(`${base}-corner-in`);
      } else {
        applySequence(`${base}-single`);
      }
    },
    play() {
      return animation.play();
    },
    pause() {
      animation.pause();
    },
    reset() {
      animation.reset();
    },
    nextStep() {
      return animation.nextStep();
    },
    prevStep() {
      return animation.prevStep();
    },
    setSpeed(speed) {
      animation.setSpeed(speed);
    },
    getState() {
      return { ...animation.getState(), sequenceName };
    },
    destroy() {
      animation.destroy();
    },
  };
}
