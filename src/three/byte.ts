import * as THREE from "three";
import { PAD, STROKE, fingerprint, resample } from "@/lib/mark";
import { hoodGeometry, hoodGrip, reach, shapeHood } from "./hood";
import { hoodieKit } from "./hoodie";
import { loft, panel, rim, skin, superellipsoid, type Patch } from "./surfaces";
import { createTurn } from "./turn";

/**
 * Byte, the society's robot, from the DSCS website (github.com/Yashwantgokul/dscs, src/three). Built in code, with no model
 * files. Left out are the opening film, the logo that leaves the hoodie, and the body under the clothes, which never shows here.
 * New here: it looks at the field being filled in, and hides in its hood while someone types a password.
 */
export type Pose = "idle" | "wave" | "think" | "hold";
export type Robot = { pose: (next: Pose) => void; flip: () => void; stop: () => void };

/* ---------- Form ---------- */

const headShape = superellipsoid(0.45, 0.385, 0.41, 2.32, 0.06);
const hipShape = loft([[0.0, -0.62, 1, 0], [0.07, -0.61, 1, 0], [0.12, -0.54, 0.98, 0], [0.22, -0.3, 0.88, 0], [0.3, -0.06, 0.82, 0], [0.28, 0.06, 0.82, 0], [0.16, 0.1, 0.85, 0], [0.0, 0.1, 0.85, 0]], 2.4);
const palmShape = superellipsoid(0.066, 0.078, 0.036, 3);
const VISOR: Patch = { v: 0.5, ru: 0.152, rv: 0.15, corner: 3 };
/** How much of the printed square the logo fills. */
const INK = 0.711;

function logoTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  // Kept in ordinary memory, so the logo survives a reset of the graphics driver.
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.translate(512, 512);
  g.scale(512 * INK, -512 * INK);
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = g.fillStyle = "#fff";
  g.lineWidth = STROKE;
  for (const ridge of fingerprint()) {
    const points = resample(ridge.points, 160);
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    if (!ridge.pad) continue;
    g.beginPath();
    g.arc(...points[159], STROKE * PAD, 0, 7);
    g.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Byte's eyes: light behind glass, drawn as distance fields so they can change shape. */
const faceMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uLook: { value: new THREE.Vector2() }, uOpen: { value: 1 }, uSmile: { value: 0 }, uPower: { value: 0 }, uTime: { value: 0 }, uHacked: { value: 0 }, uTear: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform vec2 uLook; uniform float uOpen, uSmile, uPower, uTime, uHacked, uTear;
      float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      float eye(vec2 p){
        float h = mix(0.012, 0.19, uOpen);
        float open = box(p, vec2(0.092, h), min(0.09, h));
        vec2 q = p + vec2(0.0, 0.10);
        float arc = abs(length(q) - 0.15) - 0.034;
        arc = max(arc, -q.y + 0.03);
        return mix(open, arc, uSmile);
      }
      float chance(vec2 n){ return fract(sin(dot(n, vec2(12.9898, 78.233))) * 43758.5453); }
      // The hacker: slanted eyes and a crooked grin full of teeth.
      float hacker(vec2 p){
        vec2 q = vec2(abs(p.x) - 0.33, p.y - 0.1);
        float lid = (q.y - 0.02 - 0.46 * q.x) / 1.1;
        float eyes = max(box(q, vec2(0.2, 0.13), 0.05), lid);
        float x = p.x / 0.4;
        float lip = -0.36 + 0.17 * x * x + 0.03 * x;
        float bite = 0.13 * (1.0 - x * x) * abs(fract(p.x * 8.75) * 2.0 - 1.0);
        float mouth = max(max(p.y - lip, lip - bite - 0.03 - p.y) * 0.45, abs(p.x) - 0.4);
        return min(eyes, mouth);
      }
      void main(){
        vec2 p = ((vUv * 2.0 - 1.0) * vec2(1.32, 1.0) - uLook) / 1.42;
        float unit = fwidth(p.x) + fwidth(p.y);
        // The picture tears into rows, which slip sideways and change over one by one.
        float row = floor(vUv.y * 22.0);
        float tick = floor(uTime * 12.0);
        float slip = (chance(vec2(row, tick)) - 0.5) * step(0.45, chance(vec2(tick, row + 7.0)));
        p.x += slip * 0.5 * uTear;
        float d = min(eye(p - vec2(-0.33, 0.0)), eye(p - vec2(0.33, 0.0)));
        if (chance(vec2(row, 3.0)) < uHacked) d = hacker(p);
        float aa = min(fwidth(d), unit) + 0.004;
        float core = 1.0 - smoothstep(-aa, aa, d);
        float glow = exp(-max(d, 0.0) * 9.0) * 0.28;
        vec2 edge = abs(vUv * 2.0 - 1.0);
        float mask = 1.0 - smoothstep(0.72, 0.94, max(edge.x, edge.y));
        gl_FragColor = vec4(vec3(1.0), clamp((core + glow) * mask, 0.0, 1.0) * uPower);
      }`,
  });

/* ---------- Poses ---------- */

type Arm = { lift: number; out: number; bend: number; fold: number };
const rest: Arm = { lift: 0.06, out: 0.17, bend: 0.32, fold: 0 };
/** near: the arm on the viewer's left. far: the viewer's right. */
const POSES: Record<Pose, { near: Arm; far: Arm; nod: number; tilt: number }> = {
  idle: { near: rest, far: rest, nod: 0, tilt: 0 },
  wave: { near: rest, far: { lift: 0.3, out: 0.38, bend: 0.25, fold: 2.3 }, nod: -0.03, tilt: 0.11 },
  think: { near: { lift: 0.62, out: 0.12, bend: 1.72, fold: -0.42 }, far: { lift: 0.42, out: 0.16, bend: 1.3, fold: -0.95 }, nod: 0.1, tilt: -0.13 },
  // Its hands are put on the edge in `grab`.
  hold: { near: rest, far: rest, nod: 0.06, tilt: 0.05 },
};

/* ---------- Putting it together ---------- */

type Place = { at?: [number, number, number]; turn?: [number, number, number]; size?: number | [number, number, number] };
function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, { at, turn, size }: Place = {}, solid = false) {
  const made = new THREE.Mesh(geometry, material);
  if (at) made.position.set(...at);
  if (turn) made.rotation.set(...turn);
  if (typeof size === "number") made.scale.setScalar(size);
  else if (size) made.scale.set(...size);
  made.castShadow = made.receiveShadow = solid;
  parent.add(made);
  return made;
}
function group(parent: THREE.Object3D, { at, turn, size = 1 }: { at?: [number, number, number]; turn?: [number, number, number]; size?: number } = {}) {
  const made = new THREE.Group();
  if (at) made.position.set(...at);
  if (turn) made.rotation.set(...turn);
  made.scale.setScalar(size);
  parent.add(made);
  return made;
}

function build() {
  const ceramic = new THREE.MeshPhysicalMaterial({ color: "#f1f1f1", roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.82 });
  const glass = new THREE.MeshPhysicalMaterial({ color: "#020202", roughness: 0.07, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1 });
  const silver = new THREE.MeshStandardMaterial({ color: "#b4b4b4", metalness: 1, roughness: 0.24 });
  const joint = new THREE.MeshStandardMaterial({ color: "#3a3a3a", metalness: 0.9, roughness: 0.42 });
  const face = faceMaterial();
  const wear = hoodieKit(logoTexture());
  wear.print.emissiveIntensity = 0.45;
  const sphere = new THREE.SphereGeometry(1, 32, 24);
  const ring = new THREE.TorusGeometry(1, 0.13, 16, 64);
  const disc = new THREE.CylinderGeometry(1, 1, 1, 48);
  const bone = new THREE.CapsuleGeometry(0.0155, 0.05, 6, 14);
  const palm = skin(palmShape, 32, 24);
  const flat: [number, number, number] = [Math.PI / 2, 0, 0];

  const root = new THREE.Group();
  const float = group(root);
  const torso = group(float);

  mesh(torso, wear.body, wear.fabric, {}, true);
  mesh(torso, wear.hem, wear.rib, {}, true);
  mesh(torso, wear.pocket, wear.fabric).receiveShadow = true;
  mesh(torso, wear.pocketSeam, wear.seam);
  mesh(torso, wear.emblem, wear.print);
  mesh(torso, wear.name, wear.nameInk);
  mesh(torso, wear.hood, wear.lined, {}, true).frustumCulled = false;
  const collar = mesh(torso, wear.collar, wear.fabric, {}, true);
  for (const cord of wear.cords) {
    mesh(torso, cord.string, wear.lace).castShadow = true;
    const tip = mesh(torso, wear.aglet, wear.metal);
    tip.position.copy(cord.tip);
    tip.quaternion.copy(cord.turn);
  }

  const finger = (hand: THREE.Object3D, x: number, y: number, spread: number, curl: number, size: number) => {
    const base = group(hand, { at: [x, y, 0], turn: [-curl, 0, spread], size });
    mesh(base, bone, ceramic, { at: [0, -0.032, 0] }, true);
    const end = group(base, { at: [0, -0.072, 0], turn: [-curl * 1.3, 0, 0] });
    mesh(end, sphere, joint, { size: 0.0135 });
    mesh(end, bone, ceramic, { at: [0, -0.032, 0], size: [0.92, 0.82, 0.92] }, true);
  };
  const arm = (side: 1 | -1) => {
    const shoulder = group(group(torso, { at: [side * 0.6, 0.3, 0] }));
    mesh(shoulder, wear.upper, wear.fabric, { at: [0, -0.1, 0] }, true);
    const elbow = group(shoulder, { at: [0, -0.56, 0] });
    mesh(elbow, wear.lower, wear.fabric, {}, true);
    mesh(elbow, wear.cuff, wear.cuffRib, {}, true);
    mesh(elbow, ring, silver, { at: [0, -0.482, 0], turn: flat, size: 0.062 });
    mesh(elbow, sphere, joint, { at: [0, -0.52, 0], size: 0.046 });
    const hand = group(elbow, { at: [0, -0.62, 0], turn: [0, -side * 0.9, 0], size: 1.25 });
    mesh(hand, palm, ceramic, {}, true);
    [-0.047, -0.016, 0.016, 0.047].forEach((x, i) => finger(hand, x, -0.072, x * 2.2, 0.2 + i * 0.02, i === 0 || i === 3 ? 0.88 : 1));
    finger(group(hand, { at: [-side * 0.052, 0.025, 0.012], turn: [-0.25, 0, -side * 0.75] }), 0, 0, 0, 0.16, 0.95);
    return { shoulder, elbow, hand };
  };
  const near = arm(-1);
  const far = arm(1);

  mesh(torso, disc, joint, { at: [0, 0.58, 0], size: [0.112, 0.2, 0.112] });
  for (const y of [0.555, 0.6, 0.645]) mesh(torso, ring, silver, { at: [0, y, 0], turn: flat, size: [0.122, 0.122, 0.11] });
  const neck = group(torso, { at: [0, 0.66, 0] });
  const head = group(neck, { at: [0, 0.4, 0.02] });
  mesh(head, skin(headShape, 96, 72), ceramic, {}, true);
  mesh(head, panel(headShape, VISOR, 0.012, 0.03), glass);
  mesh(head, rim(headShape, VISOR, 0.0085, 0.001), silver);
  mesh(head, panel(headShape, { ...VISOR, ru: VISOR.ru * 0.96, rv: VISOR.rv * 0.96 }, 0.0145), face).renderOrder = 2;
  for (const side of [-1, 1]) {
    const ear = group(head, { at: [side * 0.445, 0, -0.02], turn: [0, 0, Math.PI / 2] });
    mesh(ear, disc, silver, { size: [0.115, 0.05, 0.115] });
    mesh(ear, disc, ceramic, { size: [0.088, 0.075, 0.088] });
  }
  mesh(float, skin(hipShape), ceramic, { at: [0, -0.76, 0] }, true);
  mesh(float, ring, silver, { at: [0, -1.3, 0], turn: flat, size: 0.125 });

  return { root, skin: [ceramic, joint], float, torso, neck, near, far, collar, hood: wear.hood as ReturnType<typeof hoodGeometry>, face: face.uniforms };
}

/** A photographic studio in greyscale: soft boxes against a dark room, for crisp chrome. */
function studio(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color("#3b3b3b");
  const plane = new THREE.PlaneGeometry();
  const boxes: [number, [number, number, number], [number, number]][] = [
    [3.2, [0, 6, 1], [9, 6]], [2.6, [-6, 1.5, 3], [3, 7]], [1.5, [6, 0.5, 2], [1.4, 7]], [1.1, [2.5, 2.5, 7], [3, 1.2]], [0, [0, -5, 0], [12, 12]],
  ];
  for (const [light, at, [w, h]] of boxes) {
    const box = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(light), side: THREE.DoubleSide }));
    box.position.set(...at);
    box.scale.set(w, h, 1);
    box.lookAt(0, 0, 0);
    room.add(box);
  }
  const camera = new THREE.PMREMGenerator(renderer);
  const { texture } = camera.fromScene(room);
  camera.dispose();
  plane.dispose();
  return texture;
}

/* ---------- Behaviour ---------- */

const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));
const inOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const limit = (x: number) => Math.min(1, Math.max(-1, x));

/** Seconds: putting the hood up or taking it down, the greeting, and how long the hacker looks out and takes to break through. */
const HOOD = 1.7;
const GREETING = 3.2;
const HACKER = { shown: 1.7, breaks: 0.32 };
const SHOULDER = { near: new THREE.Vector3(-0.6, 0.3, 0), far: new THREE.Vector3(0.6, 0.3, 0) };
const NECK = 0.66;
/** Holding the edge of a card: how far in front of Byte the card is, where the wrists are from the middle of its edge, and how the hands lie over it. */
const CARD = { z: 0.56, wrist: new THREE.Vector3(0.8, 0.1, 0.09), below: 0.62, elbows: new THREE.Vector3(0, -1, -0.25), lean: -0.42, spread: 0.12 };
/** Byte's size when the shorter side of its place is 1, with room for the hood and a raised hand. The still pictures in public/byte are framed the same way. */
const SIZE = 0.3;

/**
 * Starts Byte on a canvas that fills `host`. It rests while it can't be seen.
 * With `edge` it stands behind a card and holds it: the card's top is that far down the canvas, from 0 to 1. The card itself is the page's own.
 * Throws when this browser has no graphics card to draw it with, and the still picture stays.
 */
export function startByte(host: HTMLElement, canvas: HTMLCanvasElement, { pose: first, facing, greets, edge: cardAt, onReady }: { pose: Pose; facing: number; greets: boolean; edge?: number; onReady: () => void }): Robot {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  const sun = new THREE.DirectionalLight("#fff", 1.25);
  sun.position.set(-3, 5.5, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 6;
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 90);
  camera.position.z = 12;
  const tall = 2 * 12 * Math.tan((12 * Math.PI) / 180);

  const byte = build();
  scene.add(byte.root);
  const turn = createTurn();
  // Can't be seen, and hides whatever is behind it, so the page's card shows through there.
  const card = cardAt === undefined ? null : mesh(scene, new THREE.PlaneGeometry(40, 20).translate(0, -10, 0), new THREE.MeshBasicMaterial({ colorWrite: false }));
  /** The sleeves come up from behind the card, and would show through the front of it: clothes end at its edge, and hands don't. */
  const above = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  if (card) {
    card.renderOrder = -1;
    renderer.localClippingEnabled = true;
    const bare = new Set<unknown>(byte.skin);
    byte.root.traverse((part) => {
      if (part instanceof THREE.Mesh && !bare.has(part.material)) (part.material as THREE.Material).clippingPlanes = [above];
    });
    // These hands have their thumbs on the outside when the palms face Byte.
    for (const { hand } of [byte.near, byte.far]) hand.scale.x *= -1;
  }
  const wrist = new THREE.Vector3();
  const [flat, held] = [new THREE.Quaternion(), new THREE.Quaternion()];
  const lie = new THREE.Euler();
  /** Both hands on the card, wherever breathing and looking around have moved the shoulders. */
  function grab(edge: THREE.Object3D) {
    byte.root.updateMatrixWorld(true);
    for (const [side, sign] of [["near", -1], ["far", 1]] as const) {
      const { shoulder, elbow, hand } = byte[side];
      wrist.copy(CARD.wrist).multiplyScalar(byte.root.scale.x);
      wrist.x *= sign;
      byte.torso.worldToLocal(wrist.add(edge.position));
      reach(shoulder, elbow, SHOULDER[side], wrist, sign, 1, CARD.below, CARD.elbows);
      shoulder.updateWorldMatrix(false, true);
      flat.setFromEuler(lie.set(CARD.lean, Math.PI, sign * CARD.spread, "XYZ"));
      hand.quaternion.copy(elbow.getWorldQuaternion(held).invert().multiply(flat));
    }
  }

  let pose = first;
  const arms = { near: { ...POSES[first].near }, far: { ...POSES[first].far } };
  let [nod, tilt] = [POSES[first].nod, POSES[first].tilt];
  let [time, power, blinkAt, hacked, greeting] = [0, 0, 2, -1, greets ? GREETING : 0];
  const look = { x: 0, y: 0 };
  const pointer = { x: 0, y: 0, at: -Infinity };
  /** `up`: 0 on its back, 1 worn. `clock`: how far through moving it, or -1. */
  const hood = { up: 0, goingUp: true, clock: -1, neck: new THREE.Matrix4(), shaped: "" };
  const pivot = new THREE.Matrix4();
  const edge = new THREE.Vector3();

  /** Where to look, from -1 to 1 each way, seen from its own place on the page. */
  const towards = (x: number, y: number) => {
    const box = host.getBoundingClientRect();
    return { x: limit((x - box.left - box.width / 2) / (window.innerWidth / 2)), y: limit(-(y - box.top - box.height * 0.3) / (window.innerHeight / 2)) };
  };
  const field = () => (document.activeElement instanceof HTMLInputElement ? document.activeElement : null);

  function advance(dt: number) {
    time += dt;
    const typing = field();
    const shy = typing?.type === "password";
    if (greeting > 0 && power > 0.6) greeting -= dt;
    const now = shy ? "idle" : greeting > 0 ? "wave" : pose;
    const to = POSES[now];
    for (const side of ["near", "far"] as const) for (const key of ["lift", "out", "bend", "fold"] as const) arms[side][key] = damp(arms[side][key], to[side][key], 4.2, dt);
    nod = damp(nod, to.nod, 4.2, dt);
    tilt = damp(tilt, to.tilt, 4.2, dt);
    power = damp(power, 1, 5, dt);

    // It turns away from a password. Otherwise it follows the pointer, then whatever is being filled in, and else lets its gaze wander.
    let gaze = { x: Math.sin(time * 0.43) * 0.45 + Math.sin(time * 0.17) * 0.25, y: Math.sin(time * 0.31) * 0.2 };
    const recent = performance.now() - pointer.at;
    if (typing) {
      const box = typing.getBoundingClientRect();
      gaze = towards(box.left + box.width / 2, box.top + box.height / 2);
      if (shy) gaze = { x: -0.8 * Math.sign(gaze.x || 1), y: -0.5 };
    }
    if (!shy && recent < (typing ? 1200 : 6000)) gaze = towards(pointer.x, pointer.y);
    look.x = damp(look.x, gaze.x, 5, dt);
    look.y = damp(look.y, gaze.y, 5, dt);

    const turned = card ? 0 : turn.advance(dt, false, shy);
    byte.root.rotation.set(turn.tilt, facing + turned, 0);
    const breath = Math.sin(time * 1.35);
    byte.float.position.y = breath * 0.022;
    byte.float.rotation.z = Math.sin(time * 0.7) * 0.008;
    // Eyes lead, head follows, body last. Seen from behind, what is to the visitor's right is to Byte's left.
    const lookX = look.x * Math.cos(turned);
    byte.torso.rotation.set(-look.y * 0.03, lookX * 0.13, 0);
    byte.torso.scale.set(1 + breath * 0.004, 1, 1 + breath * 0.012);
    byte.neck.rotation.set(nod - look.y * 0.24, lookX * 0.46 - facing * 0.35 - Math.sin(turned) * 0.5, tilt - lookX * 0.05);
    const waving = now === "wave" ? Math.sin(time * 8.5) * 0.24 : 0;
    for (const [side, sign] of [["near", -1], ["far", 1]] as const) {
      const arm = arms[side];
      byte[side].shoulder.rotation.set(-arm.lift, 0, sign * arm.out + breath * 0.018 * sign);
      byte[side].elbow.rotation.set(-arm.bend, 0, sign * (arm.fold + (sign > 0 ? waving : 0)));
    }

    if (card) grab(card);

    // Hood: reach for its edge, carry it over, let go.
    if (hood.clock < 0 && shy !== hood.up > 0.5) Object.assign(hood, { clock: 0, goingUp: shy });
    let holding = 0;
    if (hood.clock >= 0) {
      hood.clock += dt / HOOD;
      holding = inOut(span(hood.clock, 0, 0.3)) * (1 - inOut(span(hood.clock, 0.74, 1)));
      const carried = inOut(span(hood.clock, 0.28, 0.76));
      hood.up = hood.goingUp ? carried : 1 - carried;
      if (hood.clock >= 1) hood.clock = -1;
    }
    byte.neck.rotation.x += holding * 0.12;
    byte.neck.updateMatrix();
    // The head's movement away from where it rests, for the cloth to follow.
    hood.neck.copy(byte.neck.matrix).multiply(pivot.makeTranslation(0, -NECK, 0));
    const r = byte.neck.rotation;
    const shaped = hood.up === 0 ? "down" : [hood.up, r.x, r.y, r.z].map((n) => n.toFixed(3)).join();
    if (shaped !== hood.shaped) {
      hood.shaped = shaped;
      shapeHood(byte.hood, hood.up, hood.neck);
      if (byte.collar.morphTargetInfluences) byte.collar.morphTargetInfluences[0] = hood.up;
    }
    if (holding > 0) for (const [side, sign] of [["near", -1], ["far", 1]] as const) reach(byte[side].shoulder, byte[side].elbow, SHOULDER[side], hoodGrip(hood.up, sign, hood.neck, edge), sign, holding);

    // Face
    const since = time - blinkAt;
    let open = since > 0 && since < 0.2 ? Math.abs(since / 0.1 - 1) : 1;
    if (since >= 0.2) blinkAt = time + (Math.random() < 0.18 ? 0.12 : 2.2 + Math.random() * 3.8);
    if (shy) open = 0;
    if (hacked >= 0 && (hacked += dt) >= HACKER.shown) hacked = -1;
    const broken = hacked < 0 ? 0 : Math.min(1, hacked / HACKER.breaks, (HACKER.shown - hacked) / HACKER.breaks);
    const { face } = byte;
    face.uOpen.value = damp(face.uOpen.value, open, shy ? 9 : 60, dt);
    face.uSmile.value = damp(face.uSmile.value, turn.held || now === "wave" ? 1 : 0, 8.4, dt);
    face.uLook.value.set(lookX * 0.2, look.y * 0.16);
    face.uPower.value = power;
    face.uTime.value = time;
    face.uHacked.value = broken;
    face.uTear.value = hacked < 0 ? 0 : Math.max(0.06, 1 - broken);
  }

  /* ---------- On screen ---------- */

  let [frame, last, seen, stopped, ready, lost] = [0, 0, false, false, false, false];
  const draw = (now: number) => {
    frame = 0;
    advance(Math.min(0.05, (now - last) / 1000));
    last = now;
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      onReady();
    }
    wake();
  };
  const wake = () => {
    if (frame || stopped || lost || !seen || document.hidden) return;
    frame = requestAnimationFrame(draw);
  };
  const resume = () => {
    if (!frame) last = performance.now();
    wake();
  };
  const fit = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const side = (Math.min(w, h) / h) * tall;
    byte.root.scale.setScalar(side * SIZE);
    byte.root.position.set(0, side * -0.02, 0.4);
    if (card && cardAt !== undefined) {
      const z = byte.root.position.z + CARD.z * byte.root.scale.x;
      card.position.set(0, (0.5 - cardAt) * tall * (1 - z / camera.position.z), z);
      above.constant = -card.position.y;
    }
    if (ready) renderer.render(scene, camera);
  };

  /* ---------- Taking hold of it ---------- */

  const ray = new THREE.Raycaster();
  const ball = new THREE.Sphere();
  const at = new THREE.Vector2();
  /** Whether the pointer is on Byte. `more` widens it, for hands that are not that exact. */
  const touches = (e: MouseEvent, more = 1) => {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(at.set(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const hit = (part: THREE.Object3D, y: number, size: number) => {
      part.localToWorld(ball.center.set(0, y, 0));
      ball.radius = size * more * byte.root.scale.x;
      return ray.ray.intersectsSphere(ball);
    };
    return hit(byte.neck, 0.4, 0.5) || hit(byte.torso, 0.1, 0.55) || (more > 1 && hit(byte.torso, -0.75, 0.45));
  };
  let grip: { id: number; x: number; y: number; at: number } | null = null;
  const on = new AbortController();
  const listen = { signal: on.signal };
  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "touch") Object.assign(pointer, { x: e.clientX, y: e.clientY, at: performance.now() });
  }, { ...listen, passive: true });
  host.addEventListener("pointerdown", (e) => {
    turn.dragged = false;
    if (card || !e.isPrimary || e.button || !touches(e, 1.45)) return;
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp };
    host.setPointerCapture(e.pointerId);
  }, listen);
  host.addEventListener("pointermove", (e) => {
    if (!grip) {
      host.style.cursor = !card && touches(e, 1.45) ? "grab" : "";
      return;
    }
    const [dx, dy] = [e.clientX - grip.x, e.clientY - grip.y];
    // A press may tremble, and a finger going up or down is scrolling.
    if (!turn.dragged && (Math.hypot(dx, dy) < 4 || (e.pointerType === "touch" && Math.abs(dx) < Math.abs(dy)))) return;
    host.style.cursor = "grabbing";
    // Its chest keeps up with the pointer.
    const pixels = (host.clientHeight / tall) * byte.root.scale.x * 0.5;
    turn.drag(dx / pixels, dy / pixels / 2, (e.timeStamp - grip.at) / 1000);
    grip = { id: grip.id, x: e.clientX, y: e.clientY, at: e.timeStamp };
  }, listen);
  const letGo = (e: PointerEvent) => {
    if (grip?.id !== e.pointerId) return;
    if (turn.held) turn.release(e.timeStamp - grip.at > 90);
    grip = null;
    host.style.cursor = "";
  };
  host.addEventListener("pointerup", letGo, listen);
  host.addEventListener("pointercancel", letGo, listen);
  // A secret: something else looks out of the visor for a moment.
  host.addEventListener("click", (e) => {
    if (!turn.dragged && hacked < 0 && touches(e)) hacked = 0;
  }, listen);
  document.addEventListener("visibilitychange", resume, listen);
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    lost = true;
  }, listen);
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    scene.environment = studio(renderer);
    resume();
  }, listen);

  const size = new ResizeObserver(fit);
  const view = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    resume();
  });
  fit();
  // Shaders are compiled in the background first, so the page stays quick meanwhile.
  void renderer.compileAsync(scene, camera).catch(() => {}).then(() => {
    if (stopped) return;
    size.observe(host);
    view.observe(host);
  });

  return {
    pose: (next) => void (pose = next),
    flip: turn.flip,
    stop: () => {
      stopped = true;
      cancelAnimationFrame(frame);
      on.abort();
      size.disconnect();
      view.disconnect();
      host.style.cursor = "";
      scene.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        part.geometry.dispose();
        for (const value of Object.values(part.material)) if (value instanceof THREE.Texture) value.dispose();
        part.material.dispose();
      });
      scene.environment?.dispose();
      sun.dispose();
      renderer.dispose();
    },
  };
}
