import { EDGES, FACES } from "./cube.js";
import { STEPS } from "./conditions.js";
import { planStep } from "./solver.js";

function petals(cube, color) {
  const face = FACES.find(face => cube.center(face) === "Y");
  return EDGES.filter(pos => pos.includes(face) && cube.sticker(pos, face) === color).length;
}

// Evaluate the boundary of one player decision. Compare physical pieces so a
// whole-cube regrip cannot break an invariant merely by renaming a position.
function brokenInvariants(before, after, stepId, workSlot) {
  const broken = [];
  if (stepId === "daisy" && petals(after, "W") < petals(before, "W")) broken.push("daisy-petals");
  if (["yellow-cross", "yellow-alignment"].includes(stepId) && petals(after, "Y") < petals(before, "Y")) {
    broken.push("yellow-cross-petals");
  }
  if (["white-cross", "three-slots", "yellow-cross", "yellow-alignment"].includes(stepId)) {
    for (const pos of EDGES) {
      const piece = before.piece(pos);
      if (piece.includes("W") && before.isSolved(pos) && !after.isSolved(after.locate(piece))) {
        broken.push(`white-cross:${piece}`);
      }
    }
  }
  if (["three-slots", "yellow-cross", "yellow-alignment"].includes(stepId)) {
    for (const pos of EDGES) {
      const edge = before.piece(pos);
      if (/[WY]/.test(edge) || !before.isSolved(pos) || (edge === workSlot && stepId !== "three-slots")) continue;
      const corner = `W${edge}`;
      if (before.isSolved(before.locate(corner)) && [edge, corner].some(piece => !after.isSolved(after.locate(piece)))) {
        broken.push(`slot:${edge}`);
      }
    }
  }
  return broken;
}

function hintFrom(action) {
  if (!action) return null;
  const { step, rule, focus, operations, reason, workSlot } = action;
  return { step, rule, focus, operations, reason, workSlot };
}

export function nextHint(cube, stepId, workSlot = null) {
  const plan = planStep(cube, stepId, workSlot);
  return hintFrom(plan.find(action => action.operations.length || action.rule.startsWith("reserve-")));
}

export function evaluateMoves(cube, stepId, workSlot, moves) {
  const step = STEPS.find(step => step.id === stepId);
  if (!step) throw new RangeError(`不明なステップ: ${stepId}`);
  const after = cube.apply(moves);
  const completed = step.end(after, workSlot);
  const hint = completed ? null : nextHint(after, stepId, workSlot);
  const broken = brokenInvariants(cube, after, stepId, workSlot);
  if (["three-more-corners", "final-corners"].includes(stepId) && !completed && hint?.step !== stepId &&
      (step.end(cube, workSlot) || nextHint(cube, stepId, workSlot)?.step === stepId)) {
    broken.push(`${stepId}:restoration`);
  }
  return { cube: after, completed, brokenInvariants: broken, hint };
}
