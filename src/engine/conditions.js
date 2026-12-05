import { CORNERS, EDGES, pieceKey } from "./cube.js";

export const SIDE_FACES = Object.freeze(["F", "R", "B", "L"]);
export const U_EDGES = Object.freeze(EDGES.filter(position => position.includes("U")));
export const D_EDGES = Object.freeze(EDGES.filter(position => position.includes("D")));
export const U_CORNERS = Object.freeze(CORNERS.filter(position => position.includes("U")));
export const D_CORNERS = Object.freeze(CORNERS.filter(position => position.includes("D")));
export const MIDDLE = Object.freeze(EDGES.filter(position => !/[UD]/.test(position)));

export function workSlots(cube) {
  const white = cube.center("U") === "W" ? "U" : "D";
  if (cube.center(white) !== "W") return [];
  return MIDDLE.map(edge => ({
    id: cube.home(edge),
    edge,
    corner: `${white}${edge}`,
    solved: cube.isSolved(edge) && cube.isSolved(`${white}${edge}`),
  }));
}

export const yellowUp = cube => cube.center("U") === "Y";
export const daisyDone = cube => yellowUp(cube) && U_EDGES.every(pos => cube.sticker(pos, "U") === "W");
export function whiteCrossDone(cube) {
  const layer = cube.center("U") === "W" ? U_EDGES : cube.center("D") === "W" ? D_EDGES : [];
  return layer.length > 0 && layer.every(pos => cube.isSolved(pos));
}
export function threeSlotsDone(cube, work) {
  const slots = workSlots(cube);
  return whiteCrossDone(cube) && slots.some(slot => slot.id === work) &&
    slots.every(slot => slot.id === work || slot.solved);
}
export const yellowCrossDone = (cube, work) => yellowUp(cube) && threeSlotsDone(cube, work) &&
  U_EDGES.every(pos => cube.sticker(pos, "U") === "Y");
export const yellowAlignmentDone = (cube, work) => threeSlotsDone(cube, work) &&
  EDGES.every(pos => cube.isSolved(pos));
export const threeMoreCornersDone = cube => EDGES.every(pos => cube.isSolved(pos)) &&
  CORNERS.filter(pos => cube.isSolved(pos)).length >= 6;
export const finalCornersDone = cube => threeMoreCornersDone(cube) &&
  CORNERS.every(pos => cube.isSolved(pos));

export const STEPS = Object.freeze([
  { id: "daisy", start: yellowUp, end: daisyDone },
  { id: "white-cross", start: daisyDone, end: whiteCrossDone },
  { id: "three-slots", start: whiteCrossDone, end: threeSlotsDone },
  { id: "yellow-cross", start: (cube, work) => yellowUp(cube) && threeSlotsDone(cube, work), end: yellowCrossDone },
  { id: "yellow-alignment", start: yellowCrossDone, end: yellowAlignmentDone },
  { id: "three-more-corners", start: yellowAlignmentDone, end: threeMoreCornersDone },
  { id: "final-corners", start: threeMoreCornersDone, end: finalCornersDone },
].map(Object.freeze));

export function slotAt(cube, work) {
  return workSlots(cube).find(slot => slot.id === pieceKey(work));
}
