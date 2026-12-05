// Coordinates are relative to the learner: +x right, +y up, +z front.
const normals = {
  U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1],
  D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1],
};
export const FACES = Object.freeze(Object.keys(normals));
const colors = { U: "W", R: "R", F: "G", D: "Y", L: "O", B: "B" };
const positions = [
  ...FACES,
  "UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "RB", "BL", "LF",
  "UFR", "URB", "UBL", "ULF", "DFR", "DRB", "DBL", "DLF",
];
export const EDGES = Object.freeze(positions.filter(name => name.length === 2));
export const CORNERS = Object.freeze(positions.filter(name => name.length === 3));
export const pieceKey = value => [...value].sort().join("");
const indices = new Map();
const stickers = positions.flatMap(position => {
  const point = [0, 0, 0];
  for (const face of position) normals[face].forEach((n, i) => { point[i] += n; });
  return [...position].map(face => ({ position, face, point, normal: normals[face] }));
});
const geometryKey = (point, normal) => `${point.join(",")}:${normal.join(",")}`;
const locationKey = (position, face) => `${pieceKey(position)}:${face}`;
const geometry = new Map(stickers.map(({ point, normal }, i) => [geometryKey(point, normal), i]));
stickers.forEach(({ position, face }, i) => indices.set(locationKey(position, face), i));

function quarter([x, y, z], axis) {
  if (axis === 0) return [x, z, -y];
  if (axis === 1) return [-z, y, x];
  return [y, -x, z];
}

const notation = /^(Uw|Dw|[URFDLBxyz])(2|')?$/;
function matchMove(token) {
  const match = notation.exec(token);
  if (!match) throw new RangeError(`未対応の回転記号: ${token}`);
  return match;
}

export function parseMoves(sequence) {
  const tokens = typeof sequence === "string" ? sequence.trim().split(/\s+/).filter(Boolean) : [...sequence];
  tokens.forEach(matchMove);
  return tokens;
}

export function inverse(sequence) {
  return parseMoves(sequence).reverse().map(token =>
    token.endsWith("2") ? token : token.endsWith("'") ? token.slice(0, -1) : `${token}'`);
}

export function operation(token) {
  const [, base] = matchMove(token);
  const kind = base.length === 2 ? "wideTurn" : "xyz".includes(base) ? "regrip" : "faceTurn";
  return { kind, token };
}

export const faceNormals = Object.freeze(Object.fromEntries(
  Object.entries(normals).map(([face, vector]) => [face, Object.freeze(vector)]),
));
export const stickerGeometry = Object.freeze(stickers.map(sticker => Object.freeze({
  ...sticker, point: Object.freeze(sticker.point),
})));

export function moveGeometry(token) {
  const [, base, suffix] = matchMove(token);
  const { kind } = operation(token);
  const vector = kind === "regrip" ? normals[{ x: "R", y: "U", z: "F" }[base]] : normals[base[0]];
  const axis = vector.findIndex(Boolean);
  const side = vector[axis];
  const turns = (suffix === "2" ? 2 : suffix === "'" ? -1 : 1) * side;
  const includes = point => kind === "regrip" ||
    (kind === "faceTurn" ? point[axis] === side : point[axis] !== -side);
  return { axis, turns, includes };
}

function permutation(token) {
  const { axis, turns, includes } = moveGeometry(token);
  return stickers.map(({ point, normal }) => {
    if (includes(point)) {
      for (let i = 0; i < (turns + 4) % 4; i++) {
        point = quarter(point, axis);
        normal = quarter(normal, axis);
      }
    }
    return geometry.get(geometryKey(point, normal));
  });
}

const permutations = Object.fromEntries(
  ["U", "R", "F", "D", "L", "B", "x", "y", "z", "Uw", "Dw"].flatMap(base =>
    ["", "'", "2"].map(suffix => [base + suffix, permutation(base + suffix)])),
);
const solved = stickers.map(({ face }) => colors[face]).join("");

export class Cube {
  #stickers;

  constructor() {
    this.#stickers = solved;
  }

  get key() {
    return this.#stickers;
  }

  turn(token) {
    matchMove(token);
    const result = new Cube();
    const next = [];
    permutations[token].forEach((destination, source) => { next[destination] = this.#stickers[source]; });
    result.#stickers = next.join("");
    return result;
  }

  apply(sequence) {
    return parseMoves(sequence).reduce((cube, token) => cube.turn(token), this);
  }

  sticker(position, face) {
    const index = indices.get(locationKey(position, face));
    if (index === undefined) throw new RangeError(`不明なステッカー位置: ${position}/${face}`);
    return this.#stickers[index];
  }

  center(face) {
    return this.sticker(face, face);
  }

  piece(position) {
    return pieceKey([...position].map(face => this.sticker(position, face)));
  }

  home(position) {
    return pieceKey([...position].map(face => this.center(face)));
  }

  locate(piece) {
    return (piece.length === 2 ? EDGES : CORNERS).find(position => this.piece(position) === pieceKey(piece));
  }

  isPlaced(position) {
    return this.piece(position) === this.home(position);
  }

  isSolved(position) {
    return [...position].every(face => this.sticker(position, face) === this.center(face));
  }

  snapshot() {
    const faces = {};
    for (const face of FACES) {
      faces[face] = {};
      for (const position of positions) {
        if (position.includes(face)) faces[face][position] = this.sticker(position, face);
      }
    }
    return faces;
  }
}

export const IS = Object.freeze(["U", "R", "U'", "R'"]);
export const MIRIS = Object.freeze(["U'", "L'", "U", "L"]);
