import { FACES, faceNormals, moveGeometry, pieceKey, stickerGeometry } from "../engine/cube.js";

export const palette = { W: "#fff9e9", Y: "#f8cf46", G: "#3d9d69", B: "#5786c9", R: "#e87059", O: "#f4a04d" };
const shades = { U: 1.05, D: .96, F: 1, B: .95, R: .91, L: .97 };
const cameras = { front: [1.55, 1.45, 2.55], left: [-1.55, 1.45, 2.55],
  back: [-1.55, 1.45, -2.55], backRight: [1.55, 1.45, -2.55], bottom: [2.1, -2.1, 2.1], top: [0, 2.7, .001],
  goalBottom: [1.4, -2.35, 1.4],
  bottomLeft: [-2.1, -2.1, 2.1], bottomBack: [-2.1, -2.1, -2.1], bottomRight: [2.1, -2.1, -2.1],
  FR: [2.1, 1.45, 2.1], FL: [-2.1, 1.45, 2.1], BL: [-2.1, 1.45, -2.1], BR: [2.1, 1.45, -2.1] };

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

function regripArrow(project, camera, move, token) {
  const axis = [0, 1, 2].map(i => Number(i === move.axis));
  const normal = Object.values(faceNormals).reduce((best, face) =>
    !dot(axis, face) && dot(camera, face) > dot(camera, best) ? face : best, [0, 0, 0]);
  const center = scale(normal, 1.502);
  const along = scale(cross(axis, normal), -Math.sign(move.turns));
  const screen = [-.78, .78].map(step => project(add(center, scale(along, step))).split(",").map(Number));
  const end = screen.at(-1);
  const previous = screen.at(-2);
  const length = Math.hypot(end[0] - previous[0], end[1] - previous[1]);
  const heading = end.map((value, i) => (value - previous[i]) / length);
  const base = end.map((value, i) => value - 16 * heading[i]);
  const corners = [-1, 1].map(side => [base[0] - 8 * side * heading[1], base[1] + 8 * side * heading[0]]);
  const line = `M${previous.join(",")} L${base.join(",")}`;
  const head = `M${end.join(",")} L${corners[0].join(",")} L${corners[1].join(",")} Z`;
  return `<g data-direction="${token}" data-cue="regrip" aria-hidden="true"><path d="${line}" fill="none" stroke="#fffdf3" stroke-width="9" stroke-linecap="round"/><path d="${head}" fill="#fffdf3" stroke="#fffdf3" stroke-width="5" stroke-linejoin="round"/><path d="${line}" fill="none" stroke="#173d33" stroke-width="4.5" stroke-linecap="round"/><path d="${head}" fill="#173d33" stroke="#173d33" stroke-width="1.4" stroke-linejoin="round"/></g>`;
}

const faceNames = { U: "上面", D: "下面", F: "正面", B: "背面", R: "右面", L: "左面" };

function layerCue(cube, project, camera, move, token, miniature = false) {
  const axis = [0, 1, 2].map(i => Number(i === move.axis));
  const sides = FACES.filter(face => !dot(axis, faceNormals[face]));
  const visible = sides.filter(face => dot(faceNormals[face], camera) >= (miniature ? .16 : .28));
  if (miniature && !visible.length) visible.push(...FACES.filter(face =>
    dot(faceNormals[face],camera) >= .16 && stickerGeometry.some(sticker => sticker.face === face && move.includes(sticker.point))));
  const insetFace = visible.length ? null : sides.reduce((best, face) =>
    dot(camera, faceNormals[face]) > dot(camera, faceNormals[best]) ? face : best, sides[0]);
  const inset = (point, right, up) => `${number(49 + 19 * dot(point, right))},${number(53 - 19 * dot(point, up))}`;
  const panel = insetFace ? '<rect x="10" y="18" width="78" height="85" rx="8" fill="#fffdf3" stroke="#b1c6b8"/><rect x="20" y="24" width="58" height="58" rx="4" fill="#29302d"/>' : "";
  const faces = (insetFace ? [insetFace] : visible).map(face => {
    const normal = faceNormals[face];
    const right = normal[1] ? [1, 0, 0] : cross([0, 1, 0], normal);
    const up = cross(normal, right);
    const projectCue = insetFace ? point => inset(point, right, up) : project;
    const stickers = stickerGeometry.filter(sticker => sticker.face === face);
    const surface = insetFace ? stickers.map(({ position, point }) =>
      `<path d="${plate(projectCue, point, right, up, .438, .10)}" fill="${palette[cube.sticker(position, face)]}"/>`).join("") +
      `<text x="49" y="95" text-anchor="middle" fill="#173d33" font-family="sans-serif" font-size="10" font-weight="700">${faceNames[face]}</text>` : "";
    const triangles = stickers.filter(({ point }) => move.includes(point)).map(({ position, point }) => {
      const tangent = cross(axis, dot(axis,normal) ? point : normal);
      if (!Math.hypot(...tangent)) return "";
      const direction = scale(unit(tangent), -Math.sign(move.turns));
      const wing = cross(normal, direction);
      const center = add(point, scale(normal, .502));
      const halfTurn = Math.abs(move.turns) === 2;
      const mark = offset => {
        const tip = projectCue(add(center, scale(direction, offset + (halfTurn ? .15 : miniature ? .35 : .30))));
        const base = add(center, scale(direction, offset - (halfTurn ? .13 : .22)));
        const corners = [-1, 1].map(side =>
          projectCue(add(base, scale(wing, side * (halfTurn ? .16 : miniature ? .27 : .22)))));
        return `<polygon points="${tip} ${corners.join(" ")}" fill="#173d33" stroke="#fffdf3" stroke-width="${insetFace ? 1 : miniature ? 3.2 : 2.1}" stroke-linejoin="round"/>`;
      };
      return `<g data-cue-sticker="${position}:${face}">${halfTurn ? mark(-.17) + mark(.17) : mark(0)}</g>`;
    }).join("");
    return surface + triangles;
  }).join("");
  return `<g data-direction="${token}" data-cue="${/^[xyz]/.test(token) ? "regrip" : "face"}" data-cue-placement="${insetFace ? "inset" : "surface"}" aria-hidden="true">${panel}${faces}</g>`;
}

export function slotView(positions, fallback = "front") {
  const edge = positions.find(position => position.length === 2 && !/[UD]/.test(position));
  return edge ? pieceKey(edge) : fallback;
}

const visible = (view, faces) => faces.some(face => dot(unit(cameras[view]), faceNormals[face]) >= .28);

// Keep as close to the teaching angle as possible while showing the moving face.
export function turnView(view, token) {
  const face = token?.[0];
  if (!faceNormals[face] || visible(view, [face])) return view;
  const from = unit(cameras[view]);
  const candidates = Object.keys(cameras).filter(candidate => visible(candidate, [face]));
  const proximity = candidate => dot(from, unit(cameras[candidate]));
  return candidates.reduce((best, candidate) => proximity(candidate) > proximity(best) ? candidate : best);
}

// Each item is a set of faces on which an annotation can be read.
export function teachingViews(items, work = []) {
  const candidates = ["front", "left", "back", "backRight", "bottom", "bottomLeft", "bottomBack", "bottomRight", "top"];
  const bestView = pending => {
    const score = view => pending.filter(faces => visible(view, faces)).length * 2 +
      Number(Boolean(pending.length && visible(view, pending[0])));
    return candidates.reduce((best, view) => score(view) > score(best) ? view : best);
  };
  const main = work.length ? slotView(work) : bestView(items);
  const views = [main];
  let pending = items.filter(faces => !visible(main, faces));
  while (pending.length) {
    const next = bestView(pending);
    views.push(next);
    pending = pending.filter(faces => !visible(next, faces));
  }
  return views;
}

const cameraVector = view => Array.isArray(view) ? view : cameras[view] ?? cameras.front;

function cameraAngles(view) {
  const [x, y, z] = cameraVector(view);
  return [Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z))];
}

function cameraAt(azimuth, elevation) {
  return [Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth)];
}

export function mirisView(view) {
  // The inverse camera rotation shows the same left-front angle as a y' regrip.
  const elevation = Math.max(-.8, Math.min(.8, cameraAngles(view)[1]));
  return cameraAt(cameraAngles("front")[0] - Math.PI / 2,elevation);
}

export function orbitView(from, to, fraction) {
  const [azimuth, elevation] = cameraAngles(from);
  const [endAzimuth, endElevation] = cameraAngles(to);
  const offset = endAzimuth - azimuth;
  const around = azimuth + Math.atan2(Math.sin(offset), Math.cos(offset)) * fraction;
  return cameraAt(around, elevation + (endElevation - elevation) * fraction);
}

export function dragView(from, dx, dy) {
  const [azimuth, elevation] = cameraAngles(from);
  const maxTilt = Math.PI * .42;
  return cameraAt(azimuth - dx * .012, Math.max(-maxTilt,Math.min(maxTilt,elevation + dy * .012)));
}

export function transitionView(source, destination, preferred) {
  if (!source || !destination) return preferred;
  const score = view => {
    const current = [...source].filter(face => visible(view,[face])).length;
    const landing = [...destination].filter(face => visible(view,[face])).length;
    return (current && landing ? 10 : 0) + current * 2 + landing;
  };
  return Object.keys(cameras).reduce((best, view) => score(view) > score(best) ? view : best, preferred);
}

function destinationCue([x, y], [baseX, baseY], facing, focusCenters, source = false) {
  const dx = baseX - x;
  const dy = baseY - y;
  const projectedHeight = Math.hypot(dx, dy);
  const ux = dx / (projectedHeight || 1);
  const uy = dy / (projectedHeight || 1);
  const limitX = (ux > 0 ? 345 - x : x - 15) / (Math.abs(ux) || Number.EPSILON);
  const limitY = (uy > 0 ? 280 - y : y - 15) / (Math.abs(uy) || Number.EPSILON);
  const height = Math.min(projectedHeight, Math.min(limitX, limitY) - 6);
  const mark = source ? "data-source-pointer" : "data-watch-destination";
  const clearance = Math.min(...focusCenters.map(([fx, fy]) => {
    const along = Math.max(0, Math.min(height + 6, (fx - x) * ux + (fy - y) * uy));
    return Math.hypot(x + ux * along - fx, y + uy * along - fy);
  }));
  if (height < 12 || clearance < 17) {
    return `<g ${mark} aria-hidden="true"><circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#fffdf3" stroke-width="6"/>
      <circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#b22031" stroke-width="3"/></g>`;
  }
  const turn = number(Math.atan2(-dx, dy) * 180 / Math.PI);
  const end = number(height);
  const cap = number(8 * facing);
  return `<g ${mark} transform="translate(${x} ${y}) rotate(${turn})" aria-hidden="true">
    <circle cx="0" cy="0" r="4" fill="#b22031" stroke="#fffdf3" stroke-width="2"/>
    <g data-watch-cone>
      <path d="M0 0 L-8 ${end} A8 ${cap} 0 0 0 8 ${end} Z" fill="#cf303d" stroke="#fffdf3" stroke-width="3.5" stroke-linejoin="round"/>
      <path d="M0 1 L0 ${end} H8 Z" fill="#991828"/>
      <path d="M-8 ${end} a8 ${cap} 0 1 0 16 0 a8 ${cap} 0 1 0 -16 0 Z" fill="#ee6d70" stroke="#fffdf3" stroke-width="1.5"/>
    </g></g>`;
}

// Project a quarter or half turn onto the face seen in the miniature.
// Using the outward normal keeps the winding correct on L, B and D as well.
function faceArrow(project, camera, token) {
  const normal = faceNormals[token[0]];
  if (dot(normal, camera) <= 0) return "";
  const up = normal[1] ? [0,0,-normal[1]] : [0,1,0];
  const right = cross(up,normal);
  const point = angle => project(add(scale(normal,1.49),
    add(scale(up,1.03*Math.cos(angle)),scale(right,1.03*Math.sin(angle))))).split(",").map(Number);
  const angle = token.endsWith("2") ? Math.PI : token.endsWith("'") ? -Math.PI/2 : Math.PI/2;
  const points = Array.from({length:17},(_,i)=>point(angle*i/16));
  const [x,y] = points.at(-1);
  const [a,b] = points.at(-3);
  const heading = Math.atan2(y-b,x-a)*180/Math.PI;
  const path = "M"+points.join(" L");
  return `<g aria-hidden="true" data-turn-arc="${token}">
    <path d="${path}" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round"/>
    <path d="${path}" fill="none" stroke="#112f31" stroke-width="10" stroke-linecap="round"/>
    <path transform="translate(${x} ${y}) rotate(${heading})" d="M14 0 L-14 -16 V16 Z" fill="#112f31" stroke="white" stroke-width="4" stroke-linejoin="round"/>
  </g>`;
}

export function cubeSvg(cube, {
  view, focus = [], work = [], fixedWork = false, focusStickers = [], destination, blocked, token, fraction = 0, dim = false, shadow = true,
  label = "キューブの立体図", compact = false, showCue = true, tight = false, previewDestination = false, pieceMarks = {}, miniature = false,
  sourceSticker, shortCues = false, selectedFace, lessonPointers = false, turnArc = false,
} = {}) {
  view = view ?? slotView(work);
  const camera = unit(cameraVector(view));
  const screenRight = unit(cross([0, 1, 0], camera));
  const screenUp = cross(camera, screenRight);
  const factor = compact ? 63 : 57;
  const project = point => `${number(180 + factor * dot(point, screenRight))},${number(149 - factor * dot(point, screenUp))}`;
  const screenPoint = point => project(point).split(",").map(Number);
  const chosen = new Set(focus.map(pieceKey));
  const working = new Set(work.map(pieceKey));
  const marksFor = value => new Set((Array.isArray(value) ? value : value ? [value] : []).map(pieceKey));
  const sources = marksFor(pieceMarks.source);
  const landings = marksFor(pieceMarks.destination);
  const focusedStickers = new Set(focusStickers.map(([position, face]) => `${pieceKey(position)}:${face}`));
  const move = token && moveGeometry(token);
  const angle = move ? move.turns * Math.PI / 2 * fraction : 0;
  const planes = [];
  const workOutline = [];
  const focusCenters = [];
  let landing;
  let sourcePointer;
  let obstruction;
  for (const { point, face, normal, tangent, vertical, sticker } of cubieFaces) {
    if (miniature && !sticker) continue;
    const active = Boolean(move?.includes(point));
    const rotate = vector => active && angle ? rotatePoint(vector, move.axis, angle) : vector;
    const outward = rotate(normal);
    const center = add(point, scale(normal, .475));
    const reserved = sticker && working.has(pieceKey(sticker.position));
    if (fixedWork && reserved && !normal[1] && dot(normal, camera) >= .02) {
      const outline = plate(project, add(center, scale(normal, .015)), tangent, vertical, .394, .052);
      workOutline.push(`<path d="${outline}" fill="none" stroke="#fffdf4" stroke-width="5"/><path d="${outline}" fill="none" stroke="#173d33" stroke-width="2.5" stroke-dasharray="5 3" data-work-slot="true"/>`);
    }
    if (dot(outward, camera) < .02) continue;
    const body = plate(project, rotate(center), rotate(tangent), rotate(vertical), .48, .062);
    let surface = "";
    if (sticker) {
      const pos = sticker.position;
      const focused = focusedStickers.has(`${pieceKey(pos)}:${face}`);
      const highlighted = focused || chosen.has(pieceKey(pos));
      const outlined = reserved && !fixedWork;
      const color = cube.sticker(pos, face);
      const dimmed = dim && !active && !highlighted && !reserved && !(miniature && pos.length === 1);
      const fill = dimmed ? "#8d9594" : tone(palette[color], shades[face]);
      const stickerCenter = add(center, scale(normal, .015));
      if (focused && destination) focusCenters.push(screenPoint(rotate(stickerCenter)));
      const path = plate(project, rotate(stickerCenter), rotate(tangent), rotate(vertical), .406, .068);
      const ring = highlighted || outlined ? ' stroke="#fffdf4" stroke-width="3.5"' : '';
      surface = `<path d="${path}" fill="${fill}"${ring} data-sticker="${pos}:${face}" data-color="${color}"${dimmed ? " data-dimmed" : ""}${focused ? " data-watch-focus" : ""}/>`;
      if (selectedFace && pos.includes(selectedFace)) {
        surface += `<path data-layer="${selectedFace}" data-layer-sticker="${pos}:${face}" d="${path}" fill="none" stroke="#faffff" stroke-width="5" pointer-events="none"/>
          <path d="${path}" fill="none" stroke="#02645c" stroke-width="2.5" pointer-events="none"/>`;
      }
      if (highlighted || outlined) {
        const inner = plate(project, rotate(stickerCenter), rotate(tangent), rotate(vertical), .394, .052);
        const style = outlined ? ' stroke-width="2.5" stroke-dasharray="5 3" data-work-slot="true"' :
          focused ? ' stroke-width="2.5" data-watch-focus-ring' : ' stroke-width="1.4"';
        surface += `<path d="${inner}" fill="none" stroke="#173d33"${style}/>`;
        if (focused && outlined) {
          surface += `<path d="${path}" fill="none" stroke="#fffdf4" stroke-width="2.5" data-watch-focus-ring/>`;
        }
      }
      const key = pieceKey(pos);
      if (sources.has(key) || landings.has(key)) {
        const landingMark = landings.has(key);
        const markColor = landingMark ? "#14785c" : "#aa4c0e";
        const dash = landingMark ? ' stroke-dasharray="9 5"' : "";
        surface += `<g aria-hidden="true" data-piece-mark="${landingMark ? "destination" : "source"}" data-marked-sticker="${pos}:${face}">
          <path d="${path}" fill="none" stroke="#fffdf3" stroke-width="9"/>
          <path d="${path}" fill="none" stroke="${markColor}"${dash} stroke-width="5" stroke-linejoin="round"/>
        </g>`;
      }
      if (blocked && pieceKey(pos) === pieceKey(blocked[0]) && face === blocked[1]) {
        obstruction = screenPoint(rotate(stickerCenter));
      }
      if (destination && pieceKey(pos) === pieceKey(destination[0]) && face === destination[1]) {
        const tip = rotate(stickerCenter);
        const base = add(tip, scale(outward, shortCues ? .40 : .72));
        landing = [screenPoint(tip), screenPoint(base), dot(outward, camera)];
      }
      if (sourceSticker && pieceKey(pos) === pieceKey(sourceSticker[0]) && face === sourceSticker[1]) {
        const tip = rotate(stickerCenter);
        sourcePointer = [screenPoint(tip),screenPoint(add(tip,scale(outward,lessonPointers ? .74 : .43))),dot(outward,camera)];
      }
    }
    planes.push({ depth: dot(rotate(center), camera), markup: `<path d="${body}" fill="#29302d" stroke="#202924" stroke-width="1"/>${surface}` });
  }
  planes.sort((a, b) => a.depth - b.depth);
  const shade = shadow && view !== "top" ? '<ellipse cx="180" cy="267" rx="98" ry="12" fill="#40402d" opacity=".08"/><ellipse cx="180" cy="267" rx="73" ry="7" fill="#40402d" opacity=".06"/>' : "";
  const cue = !showCue || !move || fraction ? "" : /^[xyz]/.test(token) && !miniature ?
    regripArrow(project, camera, move, token) : layerCue(cube, project, camera, move, token, miniature);
  function pointer(point, sticker, source) {
    if (!point) return "";
    const cue = destinationCue(...point,source ? [] : focusCenters,source);
    if (!lessonPointers) return cue;
    return `<g data-pointer="${source ? "source" : "destination"}" data-at="${sticker.join(":")}">${cue}</g>`;
  }
  const marker = pointer(landing,destination,false) + pointer(sourcePointer,sourceSticker,true);
  const blockedMark = obstruction ? `<g transform="translate(${obstruction.join(" ")})" data-watch-blocked aria-hidden="true">
    <path d="M-7 -7 L7 7 M7 -7 L-7 7" fill="none" stroke="#fffdf3" stroke-width="8" stroke-linecap="round"/>
    <path d="M-7 -7 L7 7 M7 -7 L-7 7" fill="none" stroke="#b22031" stroke-width="4.5" stroke-linecap="round"/>
  </g>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg"${previewDestination ? ` data-watch-preview="${previewDestination}"` : ""}${landing ? ` data-watch-destination-face="${destination[1]}"` : ""} viewBox="${tight ? "42 18 276 262" : "0 0 360 295"}" role="img" aria-label="${label}">${shade}${planes.map(item => item.markup).join("")}${workOutline.join("")}${cue}${turnArc && token ? faceArrow(project,camera,token) : ""}${marker}${blockedMark}</svg>`;
}
