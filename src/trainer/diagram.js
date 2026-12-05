import { FACES, faceNormals, moveGeometry, pieceKey, stickerGeometry } from "../engine/cube.js";

const palette = { W: "#fff9e9", Y: "#f8cf46", G: "#3d9d69", B: "#5786c9", R: "#e87059", O: "#f4a04d" };
const shades = { U: 1.05, D: .88, F: 1, B: .95, R: .91, L: .97 };
const cameras = { front: [1.55, 1.45, 2.55], left: [-1.55, 1.45, 2.55],
  back: [-1.55, 1.45, -2.55], backRight: [1.55, 1.45, -2.55], bottom: [1.55, -1.4, 2.55], top: [0, 2.7, .001] };

const add = (a, b) => a.map((n, i) => n + b[i]);
const scale = (a, factor) => a.map(n => n * factor);
const dot = (a, b) => a.reduce((sum, n, i) => sum + n * b[i], 0);
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const unit = v => scale(v, 1 / (Math.hypot(...v) || 1));
const number = value => value.toFixed(2);

export function rotatePoint([x, y, z], axis, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 0) return [x, y * c + z * s, z * c - y * s];
  if (axis === 1) return [x * c - z * s, y, z * c + x * s];
  return [x * c + y * s, y * c - x * s, z];
}

const stickerIndex = new Map(stickerGeometry.map(sticker => [
  `${sticker.point.join(",")}:${sticker.face}`, sticker,
]));
const cubieFaces = [];
for (const x of [-1, 0, 1]) {
  for (const y of [-1, 0, 1]) {
    for (const z of [-1, 0, 1]) {
      const point = [x, y, z];
      for (const face of FACES) {
        const normal = faceNormals[face];
        const tangent = normal[1] ? [1, 0, 0] : [0, 1, 0];
        cubieFaces.push({ point, face, normal, tangent, vertical: cross(normal, tangent),
          sticker: stickerIndex.get(`${point.join(",")}:${face}`) });
      }
    }
  }
}

export function stickerPlacement(cube) {
  return stickerGeometry.map(({ position, face, point, normal }) => ({
    position, face, point, normal, color: cube.sticker(position, face),
  }));
}

function tone(hex, brightness) {
  const channel = i => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * brightness));
  return `rgb(${channel(1)},${channel(3)},${channel(5)})`;
}

function plate(project, center, tangent, vertical, radius, corner) {
  const p = (a, b) => project(add(center, add(scale(tangent, a), scale(vertical, b))));
  const r = radius;
  const q = r - corner;
  return `M${p(-q,-r)} L${p(q,-r)} Q${p(r,-r)} ${p(r,-q)} L${p(r,q)} Q${p(r,r)} ${p(q,r)} L${p(-q,r)} Q${p(-r,r)} ${p(-r,q)} L${p(-r,-q)} Q${p(-r,-r)} ${p(-q,-r)} Z`;
}

// One continuous cue per move. Its head follows the same rotation as the pieces.
function turnArrow(project, camera, move, token) {
  const axis = [0, 1, 2].map(i => Number(i === move.axis));
  const axialFace = scale(axis, Math.sign(dot(camera, axis)));
  const tipAngle = Math.sign(move.turns) * Math.PI / 2;
  let points;
  if (dot(camera, axialFace) > .33 && move.includes(axialFace) &&
      (!token.includes("w") && !/^[xyz]/.test(token))) {
    const near = unit(add(camera, scale(axialFace, -dot(camera, axialFace))));
    const plane = scale(axialFace, 1.502);
    const sweep = Math.abs(move.turns) === 2 ? 2.9 : 1.45;
    points = Array.from({ length: 17 }, (_, i) => {
      const angle = tipAngle / Math.abs(tipAngle) * sweep * (i / 16 - .5);
      return add(plane, scale(rotatePoint(near, move.axis, angle), .98));
    });
  } else {
    const normal = Object.values(faceNormals).reduce((best, face) =>
      !dot(axis, face) && dot(camera, face) > dot(camera, best) ? face : best, [0, 0, 0]);
    // Arrow along the visible side of the moving layer, with the same tangent
    // as the first increment of the engine rotation.
    const layers = [-1, 0, 1].filter(layer => move.includes(scale(axis, layer)));
    const layer = layers.reduce((sum, value) => sum + value, 0) / layers.length;
    const center = add(scale(normal, 1.502), scale(axis, layer));
    const along = scale(cross(axis, normal), -Math.sign(move.turns));
    points = [add(center, scale(along, -.78)), add(center, scale(along, .78))];
  }
  const screen = points.map(point => project(point).split(",").map(Number));
  const tail = screen.slice(0, -1).map(point => point.join(","));
  const end = screen.at(-1);
  const previous = screen.at(-2);
  const length = Math.hypot(end[0] - previous[0], end[1] - previous[1]);
  const heading = end.map((value, i) => (value - previous[i]) / length);
  const base = end.map((value, i) => value - 16 * heading[i]);
  const corners = [-1, 1].map(side => [base[0] - 8 * side * heading[1], base[1] + 8 * side * heading[0]]);
  const line = `M${tail.join(" L")} L${base.join(",")}`;
  const head = `M${end.join(",")} L${corners[0].join(",")} L${corners[1].join(",")} Z`;
  return `<g data-direction="${token}" aria-hidden="true"><path d="${line}" fill="none" stroke="#fffdf3" stroke-width="9" stroke-linecap="round"/><path d="${head}" fill="#fffdf3" stroke="#fffdf3" stroke-width="5" stroke-linejoin="round"/><path d="${line}" fill="none" stroke="#173d33" stroke-width="4.5" stroke-linecap="round"/><path d="${head}" fill="#173d33" stroke="#173d33" stroke-width="1.4" stroke-linejoin="round"/></g>`;
}

export function slotView(positions, fallback = "front") {
  const edge = positions.find(position => position.length === 2);
  return edge ? { FR: "front", FL: "left", BL: "back", BR: "backRight" }[pieceKey(edge)] ?? fallback : fallback;
}

export function cubeSvg(cube, {
  view, focus = [], work = [], token, fraction = 0, dim = false, shadow = true,
  label = "キューブの立体図", compact = false,
} = {}) {
  view = view ?? slotView(work);
  const camera = unit(cameras[view] ?? cameras.front);
  const screenRight = unit(cross([0, 1, 0], camera));
  const screenUp = cross(camera, screenRight);
  const factor = compact ? 63 : 57;
  const project = point => `${number(180 + factor * dot(point, screenRight))},${number(149 - factor * dot(point, screenUp))}`;
  const chosen = new Set(focus.map(pieceKey));
  const working = new Set(work.map(pieceKey));
  const move = token && moveGeometry(token);
  const angle = move ? move.turns * Math.PI / 2 * fraction : 0;
  const planes = [];
  for (const { point, face, normal, tangent, vertical, sticker } of cubieFaces) {
    const active = Boolean(move?.includes(point));
    const rotate = vector => active && angle ? rotatePoint(vector, move.axis, angle) : vector;
    const outward = rotate(normal);
    if (dot(outward, camera) < .02) continue;
    const center = add(point, scale(normal, .475));
    const body = plate(project, rotate(center), rotate(tangent), rotate(vertical), .48, .062);
    let surface = "";
    if (sticker) {
      const pos = sticker.position;
      const highlighted = chosen.has(pieceKey(pos));
      const reserved = working.has(pieceKey(pos));
      const color = cube.sticker(pos, face);
      const fill = dim && !active && !highlighted && !reserved ? "#8d9594" : tone(palette[color], shades[face]);
      const stickerCenter = add(center, scale(normal, .015));
      const path = plate(project, rotate(stickerCenter), rotate(tangent), rotate(vertical), .406, .068);
      const ring = highlighted || reserved ? ' stroke="#fffdf4" stroke-width="3.5"' : '';
      surface = `<path d="${path}" fill="${fill}"${ring} data-sticker="${pos}:${face}" data-color="${color}"/>`;
      if (highlighted || reserved) {
        const inner = plate(project, rotate(stickerCenter), rotate(tangent), rotate(vertical), .394, .052);
        const style = reserved ? ' stroke-width="2.5" stroke-dasharray="5 3" data-work-slot="true"' : ' stroke-width="1.4"';
        surface += `<path d="${inner}" fill="none" stroke="#173d33"${style}/>`;
      }
    }
    planes.push({ depth: dot(rotate(center), camera), markup: `<path d="${body}" fill="#29302d" stroke="#202924" stroke-width="1"/>${surface}` });
  }
  planes.sort((a, b) => a.depth - b.depth);
  const shade = shadow && view !== "top" ? '<ellipse cx="180" cy="267" rx="98" ry="12" fill="#40402d" opacity=".08"/><ellipse cx="180" cy="267" rx="73" ry="7" fill="#40402d" opacity=".06"/>' : "";
  const arrow = move && !fraction ? turnArrow(project, camera, move, token) : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 295" role="img" aria-label="${label}">${shade}${planes.map(item => item.markup).join("")}${arrow}</svg>`;
}
