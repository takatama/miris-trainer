import { createMirisCubeAnimation } from "./cube-animation.js";

const SEQUENCES = {
  "daisy-goal": { mode: "right", moves: [], style: "daisy-pieces", setup: "daisy-goal", title: "デイジーのゴール" },
  "find-yellow-center": { mode: "right", moves: ["Y", "Y", "Y", "X_FIND_YELLOW", "X"], style: "centers", title: "黄色センターを探して上面にする" },
  "find-white-edges": { mode: "right", moves: ["FOCUS_WHITE_UR_R", "FOCUS_WHITE_FR_R", "y", "FOCUS_WHITE_FR_R", "z'", "FOCUS_WHITE_UR_R", "z"], style: "daisy-pieces", setup: "find-white-edges", title: "上段・中段・下段の白エッジを探す" },
  "top-white-ready": { mode: "right", moves: ["FOCUS_WHITE_UR_U"], style: "daisy-pieces", setup: "top-white-ready", title: "上段で白がU面の白エッジ" },
  "top-white-side": { mode: "right", moves: ["FOCUS_WHITE_UR_R", "R'", "U", "F'", "FOCUS_WHITE_UF_U"], style: "daisy-pieces", setup: "top-white-side", title: "上段で白がR面の白エッジ" },
  "middle-right": { mode: "right", moves: ["FOCUS_WHITE_FR_R", "F'", "FOCUS_WHITE_UF_U"], style: "daisy-pieces", setup: "middle-right", title: "中段・右側に白エッジ" },
  "middle-right-occupied": { mode: "right", moves: ["FOCUS_WHITE_FR_R", "FOCUS_WHITE_UF_U", "U", "F'", "FOCUS_WHITE_UF_U"], style: "daisy-pieces", setup: "middle-right-occupied", title: "中段・右側に白エッジ（退避あり）" },
  "middle-left": { mode: "right", moves: ["FOCUS_WHITE_FR_F", "R", "FOCUS_WHITE_UR_U"], style: "daisy-pieces", setup: "middle-left", title: "中段・左側に白エッジ" },
  "bottom-right": { mode: "right", moves: ["FOCUS_WHITE_DR_R", "R", "F'", "FOCUS_WHITE_UF_U"], style: "daisy-pieces", setup: "bottom-right", title: "下段・右側に白エッジ" },
  "bottom-down": { mode: "right", moves: ["z'", "FOCUS_WHITE_UR_R", "z", "R", "R", "FOCUS_WHITE_UR_U"], style: "daisy-pieces", setup: "bottom-down", title: "下段・下側に白エッジ" },
  "make-space": { mode: "right", moves: ["U"], style: "daisy-pieces", title: "上面を回して空き場所を作る" },
  "middle-edge-daisy": { mode: "right", moves: ["R", "F'"], style: "daisy-pieces", title: "中段の白エッジをデイジーへ入れる" },
  "bottom-edge-out": { mode: "right", moves: ["R'"], style: "daisy-pieces", title: "下面の白エッジを中段へ出す" },
  "bottom-white-down": { mode: "right", moves: ["X", "X'", "R", "R"], style: "daisy-pieces", title: "下面で白が下向きの白エッジ" },
  "bottom-white-side": { mode: "right", moves: ["R", "F'"], style: "daisy-pieces", title: "下面で白が横向きの白エッジ" },
  "top-wrong-edge-out": { mode: "left", moves: ["L"], style: "color", title: "向き違いの白エッジを中段へ出す" },
  "occupied-target-daisy": { mode: "right", moves: ["U", "F'"], style: "daisy-pieces", title: "空き場所を作ってから白エッジを入れる" },
  "daisy-cross-entry": { mode: "right", moves: ["U", "R", "R"], style: "daisy-pieces", title: "色を合わせて白面へ下ろす" },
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
    animation.setDemoSetup(next.setup || "default");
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
    toDataURL(type) {
      return animation.toDataURL(type);
    },
    getState() {
      return { ...animation.getState(), sequenceName };
    },
    destroy() {
      animation.destroy();
    },
  };
}
