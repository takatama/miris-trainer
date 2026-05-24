import * as THREE from "three";

const CUBE_SIZE = 0.92;
const GAP = 0.06;
const STEP = CUBE_SIZE + GAP;
const QUARTER_TURN = Math.PI / 2;
const LEFT_MODE_Y_OFFSET_DEG = 90;

const BASE_TIMING = {
  arrowOn: 260,
  arrowOff: 180,
  betweenMoves: 140,
  layerTurn: 760,
  modeTurn: 620,
};

const ARROW_CONFIG = {
  duplicates: 1,
  surfaceOffset: CUBE_SIZE / 2 + 0.014,
  length: 0.26,
  halfWidth: 0.17,
  duplicateGap: 0.13,
  duplicateScale: 0.82,
  outlineOffset: 0.002,
};

const COLORS = {
  U: 0xffffff,
  D: 0xffd500,
  F: 0x22c55e,
  B: 0x2563eb,
  R: 0xef4444,
  L: 0xf97316,
  plastic: 0x111827,
  gray: 0x94a3b8,
  grayDark: 0x4b5563,
  grayLight: 0xe5e7eb,
  arrow: 0x020617,
  arrowStroke: 0xffffff,
  focusStroke: 0x0f766e,
};

const FACE_NORMALS = {
  U: new THREE.Vector3(0, 1, 0),
  D: new THREE.Vector3(0, -1, 0),
  F: new THREE.Vector3(0, 0, 1),
  B: new THREE.Vector3(0, 0, -1),
  R: new THREE.Vector3(1, 0, 0),
  L: new THREE.Vector3(-1, 0, 0),
};

const MATERIAL_FACE_ORDER = ["R", "L", "U", "D", "F", "B"];

const AXIS_VECTORS = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

const FACE_COORD_TESTS = {
  R: coord => coord.x === 1,
  L: coord => coord.x === -1,
  U: coord => coord.y === 1,
  D: coord => coord.y === -1,
  F: coord => coord.z === 1,
  B: coord => coord.z === -1,
};

const FACE_MATERIAL_INDEX = Object.fromEntries(
  MATERIAL_FACE_ORDER.map((face, index) => [face, index]),
);

const MOVE_DEFS = {
  U: { axis: "y", layer: 1, turns: -1, sideFaces: ["F", "R", "B", "L"] },
  "U'": { axis: "y", layer: 1, turns: 1, sideFaces: ["F", "R", "B", "L"] },
  R: { axis: "x", layer: 1, turns: -1, sideFaces: ["U", "F", "D", "B"] },
  "R'": { axis: "x", layer: 1, turns: 1, sideFaces: ["U", "F", "D", "B"] },
  R2: { axis: "x", layer: 1, turns: -2, sideFaces: ["U", "F", "D", "B"] },
  L: { axis: "x", layer: -1, turns: 1, sideFaces: ["U", "F", "D", "B"] },
  "L'": { axis: "x", layer: -1, turns: -1, sideFaces: ["U", "F", "D", "B"] },
  F: { axis: "z", layer: 1, turns: -1, sideFaces: ["U", "R", "D", "L"] },
  "F'": { axis: "z", layer: 1, turns: 1, sideFaces: ["U", "R", "D", "L"] },
};

const WHOLE_MOVE_DEFS = {
  X: { axis: "x", turns: -1 },
  "X'": { axis: "x", turns: 1 },
  Y: { axis: "y", turns: -1 },
  "Y'": { axis: "y", turns: 1 },
  x: { axis: "x", turns: -1, viewAxis: true },
  "x'": { axis: "x", turns: 1, viewAxis: true },
  y: { axis: "y", turns: -1, viewAxis: true },
  "y'": { axis: "y", turns: 1, viewAxis: true },
  z: { axis: "z", turns: -1, viewAxis: true },
  "z'": { axis: "z", turns: 1, viewAxis: true },
};

const SPECIAL_STEPS = {
  FOCUS_YELLOW: { label: "黄色センターを見つけます" },
  X_FIND_YELLOW: { label: "キューブ全体を回して黄色センターを見つけます", wholeMove: "X", focus: "yellow-center" },
  FOCUS_WHITE_UR_U: { label: "上段の正しい白エッジを見つけます", focus: { coord: { x: 1, y: 1, z: 0 }, face: "U", viewBased: true } },
  FOCUS_WHITE_UR_R: { label: "上段の白エッジを見つけます", focus: { coord: { x: 1, y: 1, z: 0 }, face: "R", viewBased: true } },
  FOCUS_WHITE_UF_U: { label: "デイジーに入った白エッジを見つけます", focus: { coord: { x: 0, y: 1, z: 1 }, face: "U", viewBased: true } },
  FOCUS_WHITE_FR_R: { label: "中段右側の白エッジを見つけます", focus: { coord: { x: 1, y: 0, z: 1 }, face: "R", viewBased: true } },
  FOCUS_WHITE_FR_F: { label: "中段左側の白エッジを見つけます", focus: { coord: { x: 1, y: 0, z: 1 }, face: "F", viewBased: true } },
  FOCUS_WHITE_UL_U: { label: "退避した白エッジを見つけます", focus: { coord: { x: -1, y: 1, z: 0 }, face: "U", viewBased: true } },
  FOCUS_WHITE_DR_R: { label: "下段右側の白エッジを見つけます", focus: { coord: { x: 1, y: -1, z: 0 }, face: "R", viewBased: true } },
  FOCUS_WHITE_DR_D: { label: "下段の下向き白エッジを見つけます", focus: { coord: { x: 1, y: -1, z: 0 }, face: "D", viewBased: true } },
  FOCUS_WHITE_BR_B: { label: "奥側の白エッジを見つけます", focus: { coord: { x: 1, y: 0, z: -1 }, face: "B" } },
  FOCUS_WHITE_DB_D: { label: "下段奥側の白エッジを見つけます", focus: { coord: { x: 0, y: -1, z: -1 }, face: "D" } },
};

const WHITE_EDGE_DISCOVERY_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: 1, z: 0 }, face: "R", color: COLORS.U },
  { coord: { x: 1, y: 1, z: 0 }, face: "U", color: COLORS.B },
  { coord: { x: 1, y: 0, z: 1 }, face: "R", color: COLORS.U },
  { coord: { x: 1, y: 0, z: 1 }, face: "F", color: COLORS.F },
  { coord: { x: 1, y: 0, z: -1 }, face: "B", color: COLORS.U },
  { coord: { x: 1, y: 0, z: -1 }, face: "R", color: COLORS.R },
  { coord: { x: 0, y: -1, z: -1 }, face: "D", color: COLORS.U },
  { coord: { x: 0, y: -1, z: -1 }, face: "B", color: COLORS.L },
];

const TOP_WHITE_READY_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: 1, z: 0 }, face: "U", color: COLORS.U },
  { coord: { x: 1, y: 1, z: 0 }, face: "R", color: COLORS.R },
];

const TOP_WHITE_SIDE_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: 1, z: 0 }, face: "R", color: COLORS.U },
  { coord: { x: 1, y: 1, z: 0 }, face: "U", color: COLORS.R },
];

const MIDDLE_RIGHT_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: 0, z: 1 }, face: "R", color: COLORS.U },
  { coord: { x: 1, y: 0, z: 1 }, face: "F", color: COLORS.F },
];

const MIDDLE_RIGHT_OCCUPIED_STICKERS = [
  ...MIDDLE_RIGHT_STICKERS,
  { coord: { x: -1, y: 1, z: 0 }, face: "U", color: COLORS.U },
  { coord: { x: -1, y: 1, z: 0 }, face: "L", color: COLORS.L },
];

const MIDDLE_LEFT_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: 0, z: 1 }, face: "F", color: COLORS.U },
  { coord: { x: 1, y: 0, z: 1 }, face: "R", color: COLORS.R },
];

const BOTTOM_RIGHT_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: -1, z: 0 }, face: "R", color: COLORS.U },
  { coord: { x: 1, y: -1, z: 0 }, face: "D", color: COLORS.R },
];

const BOTTOM_DOWN_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: -1, z: 0 }, face: "D", color: COLORS.U },
  { coord: { x: 1, y: -1, z: 0 }, face: "R", color: COLORS.R },
];

const DAISY_GOAL_STICKERS = [
  { coord: { x: 0, y: 1, z: 0 }, face: "U", color: COLORS.D },
  { coord: { x: 1, y: 1, z: 0 }, face: "U", color: COLORS.U },
  { coord: { x: 1, y: 1, z: 0 }, face: "R", color: COLORS.R },
  { coord: { x: -1, y: 1, z: 0 }, face: "U", color: COLORS.U },
  { coord: { x: -1, y: 1, z: 0 }, face: "L", color: COLORS.L },
  { coord: { x: 0, y: 1, z: 1 }, face: "U", color: COLORS.U },
  { coord: { x: 0, y: 1, z: 1 }, face: "F", color: COLORS.F },
  { coord: { x: 0, y: 1, z: -1 }, face: "U", color: COLORS.U },
  { coord: { x: 0, y: 1, z: -1 }, face: "B", color: COLORS.B },
];

const MODES = {
  right: {
    label: "右手",
    cubeY: 0,
  },
  left: {
    label: "左手",
    cubeY: THREE.MathUtils.degToRad(LEFT_MODE_Y_OFFSET_DEG),
  },
};

function getMoveAngle(moveDef) {
  return moveDef.turns * QUARTER_TURN;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function createMirisCubeAnimation({ container, onStateChange, preserveDrawingBuffer = false } = {}) {
  if (!container) {
    throw new Error("MirIS cube animation needs a container element.");
  }

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf8fafc);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(5.3, 4.4, 6.6);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x475569, 2.2));
  const dir = new THREE.DirectionalLight(0xffffff, 2.5);
  dir.position.set(6, 8, 5);
  scene.add(dir);

  const world = new THREE.Group();
  scene.add(world);

  const cubeRoot = new THREE.Group();
  world.add(cubeRoot);

  const cubies = [];
  let arrows = [];
  let focusFrames = [];
  let mode = "right";
  let colorMode = "gray";
  let demoSetup = "default";
  let sequence = ["U", "R", "U'", "R'"];
  let sequenceTitle = "右手の逆セクシー";
  let currentIndex = 0;
  let isPlaying = false;
  let stopRequested = false;
  let speed = 1;
  let frameId = 0;

  function duration(value) {
    return Math.max(80, value / speed);
  }

  function emit(extra = {}) {
    onStateChange?.({
      mode,
      modeLabel: MODES[mode].label,
      colorMode,
      demoSetup,
      sequenceTitle,
      sequence: [...sequence],
      currentIndex,
      totalSteps: sequence.length,
      currentMove: sequence[currentIndex] || "",
      previousMove: sequence[currentIndex - 1] || "",
      isPlaying,
      isComplete: currentIndex >= sequence.length,
      ...extra,
    });
  }

  function disposeObjectDeep(obj) {
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  }

  function setMaterialGray(mat, opacity = 1) {
    mat.color.setHex(COLORS.gray);
    mat.opacity = opacity;
    mat.transparent = opacity < 1;
  }

  async function animateRotation({ group, axis, angle, ms }) {
    const start = performance.now();
    const startRot = group.rotation[axis];
    return new Promise(resolve => {
      function frame(now) {
        const t = Math.min(1, (now - start) / ms);
        group.rotation[axis] = startRot + angle * easeInOut(t);
        if (t < 1) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  async function animateViewRotation({ group, axis, angle, ms }) {
    const axisVector = AXIS_VECTORS[axis].clone();
    const start = performance.now();
    let previousAngle = 0;
    return new Promise(resolve => {
      function frame(now) {
        const t = Math.min(1, (now - start) / ms);
        const nextAngle = angle * easeInOut(t);
        group.rotateOnWorldAxis(axisVector, nextAngle - previousAngle);
        previousAngle = nextAngle;
        if (t < 1) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  function makeFaceMaterial(color, opacity = 1) {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.64,
      metalness: 0.02,
      transparent: opacity < 1,
      opacity,
    });
  }

  function makeCubieMaterials(pos) {
    return [
      makeFaceMaterial(pos.x === 1 ? COLORS.R : COLORS.plastic),
      makeFaceMaterial(pos.x === -1 ? COLORS.L : COLORS.plastic),
      makeFaceMaterial(pos.y === 1 ? COLORS.U : COLORS.plastic),
      makeFaceMaterial(pos.y === -1 ? COLORS.D : COLORS.plastic),
      makeFaceMaterial(pos.z === 1 ? COLORS.F : COLORS.plastic),
      makeFaceMaterial(pos.z === -1 ? COLORS.B : COLORS.plastic),
    ];
  }

  function createCubies() {
    cubeRoot.clear();
    cubies.length = 0;
    arrows = [];

    const geometry = new THREE.BoxGeometry(CUBE_SIZE, CUBE_SIZE, CUBE_SIZE);
    geometry.groups.forEach((group, i) => {
      group.materialIndex = i;
    });

    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const pos = { x, y, z };
          const mesh = new THREE.Mesh(geometry, makeCubieMaterials(pos));
          mesh.position.set(x * STEP, y * STEP, z * STEP);
          mesh.userData.coord = { x, y, z };
          mesh.userData.originalMaterials = mesh.material.map(m => m.clone());
          mesh.userData.demoMaterials = mesh.material.map(m => m.clone());
          cubeRoot.add(mesh);
          cubies.push(mesh);
        }
      }
    }
    applyDemoSetup();
  }

  function findCubieAt(coord) {
    return cubies.find(cubie =>
      cubie.userData.coord.x === coord.x
      && cubie.userData.coord.y === coord.y
      && cubie.userData.coord.z === coord.z
    );
  }

  function roundCoord(vector) {
    return {
      x: Math.round(vector.x),
      y: Math.round(vector.y),
      z: Math.round(vector.z),
    };
  }

  function faceFromNormal(normal) {
    let bestFace = "U";
    let bestDot = -Infinity;
    for (const [face, faceNormal] of Object.entries(FACE_NORMALS)) {
      const dot = normal.dot(faceNormal);
      if (dot > bestDot) {
        bestDot = dot;
        bestFace = face;
      }
    }
    return bestFace;
  }

  function resolveFocusTarget(target) {
    if (!target.viewBased) return target;
    const inverseRotation = cubeRoot.quaternion.clone().invert();
    const localCoord = new THREE.Vector3(target.coord.x, target.coord.y, target.coord.z)
      .applyQuaternion(inverseRotation);
    const localNormal = FACE_NORMALS[target.face].clone().applyQuaternion(inverseRotation);
    return {
      coord: roundCoord(localCoord),
      face: faceFromNormal(localNormal),
    };
  }

  function resetDemoMaterials() {
    for (const cubie of cubies) {
      cubie.userData.demoMaterials = cubie.userData.originalMaterials.map(material => material.clone());
      cubie.userData.demoHighlightFaces = new Set();
    }
  }

  function setDemoSticker(coord, face, color) {
    const cubie = findCubieAt(coord);
    const materialIndex = FACE_MATERIAL_INDEX[face];
    if (!cubie || materialIndex === undefined) return;
    cubie.userData.demoMaterials[materialIndex].color.setHex(color);
    cubie.userData.demoHighlightFaces.add(face);
  }

  function applyDemoSetup() {
    resetDemoMaterials();
    const demoStickers = {
      "find-white-edges": WHITE_EDGE_DISCOVERY_STICKERS,
      "daisy-goal": DAISY_GOAL_STICKERS,
      "top-white-ready": TOP_WHITE_READY_STICKERS,
      "top-white-side": TOP_WHITE_SIDE_STICKERS,
      "middle-right": MIDDLE_RIGHT_STICKERS,
      "middle-right-occupied": MIDDLE_RIGHT_OCCUPIED_STICKERS,
      "middle-left": MIDDLE_LEFT_STICKERS,
      "bottom-right": BOTTOM_RIGHT_STICKERS,
      "bottom-down": BOTTOM_DOWN_STICKERS,
    };
    const stickers = demoStickers[demoSetup] || [];
    for (const sticker of stickers) {
      setDemoSticker(sticker.coord, sticker.face, sticker.color);
    }
  }

  function getLayerCubies(moveDef) {
    return cubies.filter(c => Math.round(c.userData.coord[moveDef.axis]) === moveDef.layer);
  }

  function hasStickerOnFace(coord, face) {
    return FACE_COORD_TESTS[face]?.(coord) ?? false;
  }

  function isCenterCubie(coord) {
    return Math.abs(coord.x) + Math.abs(coord.y) + Math.abs(coord.z) === 1;
  }

  function setCubieMuted(cubie, muted, highlighted = false) {
    cubie.material.forEach((mat, i) => {
      if (colorMode === "centers" || colorMode === "yellow-center" || colorMode === "daisy-pieces") {
        const face = MATERIAL_FACE_ORDER[i];
        const isCenter = isCenterCubie(cubie.userData.coord);
        const isDaisyDemo = [
          "find-white-edges",
          "daisy-goal",
          "top-white-ready",
          "top-white-side",
          "middle-right",
          "middle-right-occupied",
          "middle-left",
          "bottom-right",
          "bottom-down",
        ].includes(demoSetup);
        const isYellowCenter = isDaisyDemo
          ? isCenter && face === "U" && cubie.userData.coord.y === 1
          : isCenter && face === "D" && cubie.userData.coord.y === -1;
        const isWhiteEdge = cubie.userData.coord.y === 1
          && Math.abs(cubie.userData.coord.x) + Math.abs(cubie.userData.coord.z) === 1
          && face === "U";
        const isDemoSticker = isDaisyDemo
          && cubie.userData.demoHighlightFaces?.has(face);
        const shouldShowWhiteEdge = isDaisyDemo ? isDemoSticker : isWhiteEdge;
        const shouldShow = colorMode === "centers"
          ? isCenter && hasStickerOnFace(cubie.userData.coord, face)
          : colorMode === "yellow-center"
            ? isYellowCenter
            : isYellowCenter || shouldShowWhiteEdge;

        if (shouldShow) {
          mat.color.copy(cubie.userData.demoMaterials[i].color);
          mat.opacity = 1;
          mat.transparent = false;
        } else {
          setMaterialGray(mat, 1);
        }
        return;
      }

      if (colorMode === "gray") {
        mat.color.setHex(highlighted ? COLORS.grayLight : COLORS.grayDark);
        mat.opacity = 1;
        mat.transparent = false;
        return;
      }

      if (muted) {
        setMaterialGray(mat, 1);
      } else {
        mat.color.copy(cubie.userData.demoMaterials[i].color);
        mat.opacity = 1;
        mat.transparent = false;
      }
    });
  }

  function removeArrows() {
    for (const arrow of arrows) {
      if (arrow.parent) arrow.parent.remove(arrow);
      disposeObjectDeep(arrow);
    }
    arrows = [];
  }

  function removeFocusFrames() {
    for (const frame of focusFrames) {
      if (frame.parent) frame.parent.remove(frame);
      disposeObjectDeep(frame);
    }
    focusFrames = [];
  }

  function setWholeView() {
    removeArrows();
    removeFocusFrames();
    cubies.forEach(cubie => setCubieMuted(cubie, false, colorMode === "gray"));
  }

  function setLayerHighlight(moveName) {
    const moveDef = MOVE_DEFS[moveName];
    if (!moveDef) {
      setWholeView();
      return;
    }
    const layerSet = new Set(getLayerCubies(moveDef));
    cubies.forEach(cubie => setCubieMuted(cubie, !layerSet.has(cubie), layerSet.has(cubie)));
  }

  function previewMove(moveName) {
    if (MOVE_DEFS[moveName]) {
      setLayerHighlight(moveName);
      showArrows(moveName, true);
      return;
    }
    setWholeView();
  }

  function rotateCoord(coord, axis, turns) {
    let { x, y, z } = coord;

    const rotateOnce = () => {
      if (axis === "x") [y, z] = [-z, y];
      if (axis === "y") [x, z] = [z, -x];
      if (axis === "z") [x, y] = [-y, x];
    };
    const rotateInverseOnce = () => {
      if (axis === "x") [y, z] = [z, -y];
      if (axis === "y") [x, z] = [-z, x];
      if (axis === "z") [x, y] = [y, -x];
    };

    const steps = Math.abs(turns) % 4;
    for (let i = 0; i < steps; i++) {
      turns > 0 ? rotateOnce() : rotateInverseOnce();
    }
    return { x, y, z };
  }

  function snapCubieTransform(cubie) {
    cubie.position.set(
      Math.round(cubie.position.x / STEP) * STEP,
      Math.round(cubie.position.y / STEP) * STEP,
      Math.round(cubie.position.z / STEP) * STEP,
    );
    cubie.rotation.x = Math.round(cubie.rotation.x / QUARTER_TURN) * QUARTER_TURN;
    cubie.rotation.y = Math.round(cubie.rotation.y / QUARTER_TURN) * QUARTER_TURN;
    cubie.rotation.z = Math.round(cubie.rotation.z / QUARTER_TURN) * QUARTER_TURN;
  }

  function updateCubieCoordAfterMove(cubie, moveDef) {
    cubie.userData.coord = rotateCoord(cubie.userData.coord, moveDef.axis, moveDef.turns);
  }

  function getArrowPlacements(moveName) {
    const moveDef = MOVE_DEFS[moveName];
    const placements = [];
    for (const cubie of getLayerCubies(moveDef)) {
      for (const face of moveDef.sideFaces) {
        if (hasStickerOnFace(cubie.userData.coord, face)) {
          placements.push({ cubie, face });
        }
      }
    }
    return placements;
  }

  function getStickerCenter(cubie, face) {
    const normal = FACE_NORMALS[face];
    return cubie.position.clone().add(normal.clone().multiplyScalar(ARROW_CONFIG.surfaceOffset));
  }

  function getMoveDirectionOnFace(moveName, stickerCenter) {
    const moveDef = MOVE_DEFS[moveName];
    const axis = AXIS_VECTORS[moveDef.axis].clone();
    const tangent = axis.cross(stickerCenter.clone()).multiplyScalar(Math.sign(moveDef.turns));
    return tangent.lengthSq() < 1e-8 ? new THREE.Vector3(1, 0, 0) : tangent.normalize();
  }

  function getDuplicateOffset(side, duplicateIndex) {
    if (ARROW_CONFIG.duplicates !== 2) return new THREE.Vector3(0, 0, 0);
    return side.clone().multiplyScalar(duplicateIndex === 0 ? -ARROW_CONFIG.duplicateGap : ARROW_CONFIG.duplicateGap);
  }

  function makeTriangleGeometry(direction, faceNormal, duplicateIndex = 0) {
    const dir2 = direction.clone().normalize();
    const normal = faceNormal.clone().normalize();
    const side = new THREE.Vector3().crossVectors(normal, dir2).normalize();
    const scale = ARROW_CONFIG.duplicates === 2 ? ARROW_CONFIG.duplicateScale : 1;
    const lateralShift = getDuplicateOffset(side, duplicateIndex);
    const tip = dir2.clone().multiplyScalar(ARROW_CONFIG.length * scale).add(lateralShift);
    const baseCenter = dir2.clone().multiplyScalar(-ARROW_CONFIG.length * 0.72 * scale).add(lateralShift);
    const p1 = tip;
    const p2 = baseCenter.clone().add(side.clone().multiplyScalar(ARROW_CONFIG.halfWidth * scale));
    const p3 = baseCenter.clone().add(side.clone().multiplyScalar(-ARROW_CONFIG.halfWidth * scale));

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
      p3.x, p3.y, p3.z,
    ], 3));
    geometry.setIndex([0, 1, 2]);
    geometry.computeVertexNormals();
    return { geometry, points: [p1, p2, p3, p1] };
  }

  function makeTriangleArrowMesh(moveName, cubie, face, duplicateIndex = 0) {
    const center = getStickerCenter(cubie, face);
    const normal = FACE_NORMALS[face].clone();
    const direction = getMoveDirectionOnFace(moveName, center, face);
    direction.addScaledVector(normal, -direction.dot(normal));
    const { geometry, points } = makeTriangleGeometry(direction, normal, duplicateIndex);

    const group = new THREE.Group();
    group.position.copy(center);

    const fill = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: COLORS.arrow,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        depthTest: true,
        depthWrite: false,
      }),
    );
    fill.renderOrder = 2;
    group.add(fill);

    const outline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points.map(p => p.clone().add(normal.clone().multiplyScalar(ARROW_CONFIG.outlineOffset)))),
      new THREE.LineBasicMaterial({
        color: COLORS.arrowStroke,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        depthWrite: false,
      }),
    );
    outline.renderOrder = 3;
    group.add(outline);

    return group;
  }

  function makeStickerFrame(cubie, face) {
    const normal = FACE_NORMALS[face].clone();
    const center = getStickerCenter(cubie, face).add(normal.clone().multiplyScalar(0.012));
    const size = CUBE_SIZE * 0.78;
    const thickness = CUBE_SIZE * 0.045;
    let a = new THREE.Vector3(1, 0, 0);
    if (Math.abs(normal.dot(a)) > 0.9) a = new THREE.Vector3(0, 1, 0);
    const uDir = new THREE.Vector3().crossVectors(normal, a).normalize();
    const vDir = new THREE.Vector3().crossVectors(normal, uDir).normalize();
    const frame = new THREE.Group();
    const material = new THREE.MeshBasicMaterial({
        color: COLORS.focusStroke,
        side: THREE.DoubleSide,
        depthTest: true,
        depthWrite: false,
      });
    const pieces = [
      { position: vDir.clone().multiplyScalar(size / 2), width: size, height: thickness },
      { position: vDir.clone().multiplyScalar(-size / 2), width: size, height: thickness },
      { position: uDir.clone().multiplyScalar(size / 2), width: thickness, height: size },
      { position: uDir.clone().multiplyScalar(-size / 2), width: thickness, height: size },
    ];
    for (const piece of pieces) {
      const geometry = new THREE.PlaneGeometry(piece.width, piece.height);
      const mesh = new THREE.Mesh(geometry, material.clone());
      const basis = new THREE.Matrix4().makeBasis(uDir, vDir, normal);
      mesh.quaternion.setFromRotationMatrix(basis);
      mesh.position.copy(center).add(piece.position);
      mesh.renderOrder = 4;
      frame.add(mesh);
    }
    return frame;
  }

  function showYellowCenterFrame(visible = true) {
    removeFocusFrames();
    if (!visible) return;
    const cubie = cubies.find(c => c.userData.coord.y === -1 && c.userData.coord.x === 0 && c.userData.coord.z === 0);
    if (!cubie) return;
    const frame = makeStickerFrame(cubie, "D");
    cubeRoot.add(frame);
    focusFrames.push(frame);
  }

  function showFocusFrame(target, visible = true) {
    removeFocusFrames();
    if (!visible) return;
    if (target === "yellow-center") {
      showYellowCenterFrame(true);
      return;
    }
    const resolvedTarget = resolveFocusTarget(target);
    const cubie = findCubieAt(resolvedTarget.coord);
    if (!cubie) return;
    const frame = makeStickerFrame(cubie, resolvedTarget.face);
    cubeRoot.add(frame);
    focusFrames.push(frame);
  }

  async function blinkFocusFrame(target) {
    setWholeView();
    for (let i = 0; i < 2; i++) {
      showFocusFrame(target, true);
      await sleep(duration(BASE_TIMING.arrowOn));
      showFocusFrame(target, false);
      await sleep(duration(BASE_TIMING.arrowOff));
    }
  }

  async function blinkYellowCenterFrame() {
    await blinkFocusFrame("yellow-center");
  }

  function showArrows(moveName, visible = true) {
    removeArrows();
    for (const { cubie, face } of getArrowPlacements(moveName)) {
      for (let i = 0; i < ARROW_CONFIG.duplicates; i++) {
        const arrow = makeTriangleArrowMesh(moveName, cubie, face, i);
        arrow.visible = visible;
        cubeRoot.add(arrow);
        arrows.push(arrow);
      }
    }
  }

  function setArrowsVisible(visible) {
    arrows.forEach(arrow => {
      arrow.visible = visible;
    });
  }

  async function blinkArrows(moveName) {
    showArrows(moveName, true);
    await sleep(duration(BASE_TIMING.arrowOn));
    if (stopRequested) return;
    setArrowsVisible(false);
    await sleep(duration(BASE_TIMING.arrowOff));
    if (stopRequested) return;
    setArrowsVisible(true);
    await sleep(duration(BASE_TIMING.arrowOn));
  }

  function createTurnGroup(layerCubies) {
    const turnGroup = new THREE.Group();
    cubeRoot.add(turnGroup);
    layerCubies.forEach(cubie => turnGroup.attach(cubie));
    arrows.forEach(arrow => turnGroup.attach(arrow));
    return turnGroup;
  }

  function finalizeLayerTurn(turnGroup, layerCubies, moveDef) {
    for (const cubie of layerCubies) {
      cubeRoot.attach(cubie);
      updateCubieCoordAfterMove(cubie, moveDef);
      snapCubieTransform(cubie);
    }
    cubeRoot.remove(turnGroup);
    removeArrows();
  }

  async function rotateActiveLayer(moveName, animated = true) {
    const moveDef = MOVE_DEFS[moveName];
    if (!moveDef) return;
    const layerCubies = getLayerCubies(moveDef);
    const turnGroup = createTurnGroup(layerCubies);
    if (animated) {
      await animateRotation({
        group: turnGroup,
        axis: moveDef.axis,
        angle: getMoveAngle(moveDef),
        ms: duration(BASE_TIMING.layerTurn),
      });
    } else {
      turnGroup.rotation[moveDef.axis] += getMoveAngle(moveDef);
    }
    finalizeLayerTurn(turnGroup, layerCubies, moveDef);
  }

  async function rotateWholeCube(moveName, animated = true) {
    const moveDef = WHOLE_MOVE_DEFS[moveName];
    if (!moveDef) return;
    removeArrows();
    setWholeView();
    if (animated) {
      const animator = moveDef.viewAxis ? animateViewRotation : animateRotation;
      await animator({
        group: cubeRoot,
        axis: moveDef.axis,
        angle: getMoveAngle(moveDef),
        ms: duration(BASE_TIMING.layerTurn),
      });
    } else if (moveDef.viewAxis) {
      const axisVector = AXIS_VECTORS[moveDef.axis].clone();
      cubeRoot.rotateOnWorldAxis(axisVector, getMoveAngle(moveDef));
    } else {
      cubeRoot.rotation[moveDef.axis] += getMoveAngle(moveDef);
    }
  }

  async function playMove(moveName) {
    if (SPECIAL_STEPS[moveName]) {
      const special = SPECIAL_STEPS[moveName];
      emit({ currentMove: moveName });
      if (special.wholeMove) {
        await rotateWholeCube(special.wholeMove, true);
        if (stopRequested) return false;
      }
      if (special.focus) {
        await blinkFocusFrame(special.focus);
      }
      return !stopRequested;
    }

    if (WHOLE_MOVE_DEFS[moveName]) {
      setWholeView();
      emit({ currentMove: moveName });
      await sleep(duration(BASE_TIMING.arrowOn));
      if (stopRequested) return false;
      await rotateWholeCube(moveName, true);
      return !stopRequested;
    }

    setLayerHighlight(moveName);
    emit({ currentMove: moveName });
    await blinkArrows(moveName);
    if (stopRequested) return false;
    await rotateActiveLayer(moveName, true);
    return !stopRequested;
  }

  async function replayToIndex(index) {
    createCubies();
    cubeRoot.rotation.set(0, MODES[mode].cubeY, 0);
    for (let i = 0; i < index; i++) {
      if (SPECIAL_STEPS[sequence[i]]) {
        if (SPECIAL_STEPS[sequence[i]].wholeMove) await rotateWholeCube(SPECIAL_STEPS[sequence[i]].wholeMove, false);
        continue;
      }
      if (WHOLE_MOVE_DEFS[sequence[i]]) await rotateWholeCube(sequence[i], false);
      else await rotateActiveLayer(sequence[i], false);
    }
    currentIndex = index;
    const nextMove = sequence[currentIndex];
    if (nextMove) previewMove(nextMove);
    else setWholeView();
    emit();
  }

  function applyMode(nextMode) {
    if (!MODES[nextMode] || nextMode === mode) {
      emit();
      return;
    }
    mode = nextMode;
    currentIndex = 0;
    createCubies();
    cubeRoot.rotation.y = MODES[mode].cubeY;
    setWholeView();
    emit();
  }

  function resize() {
    const width = Math.max(320, container.clientWidth || 640);
    const height = Math.max(300, container.clientHeight || 420);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render() {
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(render);
  }

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  window.addEventListener("resize", resize);

  createCubies();
  cubeRoot.rotation.y = MODES[mode].cubeY;
  setWholeView();
  resize();
  render();
  emit();

  return {
    setSequence(moves, title = "手順") {
      stopRequested = true;
      isPlaying = false;
      sequence = moves.filter(move => MOVE_DEFS[move] || WHOLE_MOVE_DEFS[move] || SPECIAL_STEPS[move]);
      sequenceTitle = title;
      currentIndex = 0;
      createCubies();
      cubeRoot.rotation.set(0, MODES[mode].cubeY, 0);
      const nextMove = sequence[currentIndex];
      if (nextMove) previewMove(nextMove);
      else setWholeView();
      stopRequested = false;
      emit();
    },
    setMode(nextMode) {
      applyMode(nextMode);
    },
    setColorMode(nextMode) {
      colorMode = nextMode === "color" ? "color" : "gray";
      if (["centers", "yellow-center", "daisy-pieces"].includes(nextMode)) {
        colorMode = nextMode;
      }
      setWholeView();
      const nextMove = sequence[currentIndex];
      if (nextMove) previewMove(nextMove);
      emit();
    },
    setDemoSetup(nextSetup) {
      demoSetup = [
        "find-white-edges",
        "daisy-goal",
        "top-white-ready",
        "top-white-side",
        "middle-right",
        "middle-right-occupied",
        "middle-left",
        "bottom-right",
        "bottom-down",
      ].includes(nextSetup) ? nextSetup : "default";
      createCubies();
      cubeRoot.rotation.set(0, MODES[mode].cubeY, 0);
      currentIndex = 0;
      const nextMove = sequence[currentIndex];
      if (nextMove) previewMove(nextMove);
      else setWholeView();
      emit();
    },
    async play() {
      if (isPlaying) return;
      if (currentIndex >= sequence.length) {
        currentIndex = 0;
        await replayToIndex(0);
      }
      isPlaying = true;
      stopRequested = false;
      emit();
      while (currentIndex < sequence.length && !stopRequested) {
        const moveName = sequence[currentIndex];
        const completed = await playMove(moveName);
        if (!completed) break;
        currentIndex += 1;
        emit();
        await sleep(duration(BASE_TIMING.betweenMoves));
      }
      isPlaying = false;
      stopRequested = false;
      if (currentIndex >= sequence.length) {
        setWholeView();
      } else {
        const nextMove = sequence[currentIndex];
        previewMove(nextMove);
      }
      emit();
    },
    pause() {
      stopRequested = true;
      isPlaying = false;
      emit();
    },
    reset() {
      stopRequested = true;
      isPlaying = false;
      currentIndex = 0;
      createCubies();
      cubeRoot.rotation.set(0, MODES[mode].cubeY, 0);
      const nextMove = sequence[currentIndex];
      if (nextMove) previewMove(nextMove);
      else setWholeView();
      stopRequested = false;
      emit();
    },
    async nextStep() {
      if (isPlaying || currentIndex >= sequence.length) return;
      const moveName = sequence[currentIndex];
      await playMove(moveName);
      currentIndex += 1;
      if (currentIndex >= sequence.length) setWholeView();
      else previewMove(sequence[currentIndex]);
      emit();
    },
    async prevStep() {
      if (isPlaying || currentIndex <= 0) return;
      await replayToIndex(currentIndex - 1);
    },
    setSpeed(nextSpeed) {
      speed = Number.isFinite(Number(nextSpeed)) ? Number(nextSpeed) : 1;
      emit();
    },
    toDataURL(type = "image/png") {
      resize();
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL(type);
    },
    getState() {
      return {
        mode,
        modeLabel: MODES[mode].label,
        colorMode,
        demoSetup,
        sequenceTitle,
        sequence: [...sequence],
        currentIndex,
        totalSteps: sequence.length,
        currentMove: sequence[currentIndex] || "",
        previousMove: sequence[currentIndex - 1] || "",
        isPlaying,
        isComplete: currentIndex >= sequence.length,
      };
    },
    destroy() {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      removeArrows();
      removeFocusFrames();
      disposeObjectDeep(cubeRoot);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

window.MirisCubeAnimation = { createMirisCubeAnimation };
