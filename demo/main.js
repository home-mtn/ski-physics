// Ski Whiteface Mountain. Everything about skiing is in the few lines between "The skier" and "Drawing".
import * as THREE from "three";
import { KeyboardControls, SURFACE, SkierAnimator, SkierParams, SkierSim, assistEdge, loadTerrain, snowConditions } from "../src/index.js";
import { loadSkier, toThree } from "../src/three.js";
import { Mountain } from "./mountain.js";
import { Spray, Tracks } from "./snow.js";

const $ = id => document.getElementById(id);
const START = { x: 1072, y: 1683 }; // just below the summit

const [terrain, skier] = await Promise.all([loadTerrain(new URL("whiteface/terrain.json", document.baseURI)), loadSkier()]).catch(error => {
  $("message").textContent = `Couldn't load the demo. ${error.message}`;
  throw error;
});

// ---- The skier ----
const params = new SkierParams({ stability: 0.5 }); // easier to stay up
const SNOW = {
  "Groomed": { condition: "packed" }, "Packed powder": { condition: "packedPowder", fresh: 5 }, "Icy": { condition: "icy" },
  "Very cold": { condition: "packed", temperature: -20 }, "Spring": { condition: "spring", temperature: 8 }, "Wet": { condition: "wet", temperature: 2 },
  "Powder, off trail": { condition: "powder", fresh: 30, surface: SURFACE.OFF_TRAIL },
};
function pickSnow(name) {
  const { surface = SURFACE.GROOMED, ...day } = SNOW[name];
  params.setSnow(snowConditions(day));
  // The elevation doesn't say where the trails are, so the whole mountain is one surface
  terrain.surface.forEach((code, k) => { if (code !== SURFACE.OUT_OF_BOUNDS) terrain.surface[k] = surface; });
}
pickSnow("Groomed");
const sim = new SkierSim(terrain, params), keys = new KeyboardControls(), animator = new SkierAnimator(terrain);
let state = sim.state, down = 0;

function start(x, y, speed = 2) {
  const [, hx, hy] = terrain.sample(x, y);
  state = sim.reset(x, y, Math.atan2(-hy, -hx), speed); // facing downhill
  keys.reset(); animator.reset(); down = 0;
}

function ski(dt) {
  const slow = state.speed < 5;
  const controls = keys.update({ left: held.left, right: held.right, brake: held.brake, jump: held.jump, push: held.go && slow, tuck: held.go && !slow }, dt);
  controls.edge = assistEdge(controls.edge, state, params);
  state = sim.advance(controls, dt);
  if (state.fallen && (down += dt) > 2.5) start(state.x, state.y);
  if (state.outOfBounds) restart();
  return animator.update(state, controls, dt);
}

// ---- Drawing ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.02;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.3, 6000);
const sky = new THREE.Color("#c3d8ee");
scene.background = sky; scene.fog = new THREE.FogExp2(sky, 0.00022);
scene.add(new THREE.HemisphereLight("#c4dcff", "#a8c0dc", 1.7));
const sun = new THREE.DirectionalLight("#fff4e6", 3.4), SUN = new THREE.Vector3(-0.68, 0.46, 0.57).multiplyScalar(60);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 130 });
scene.add(sun, sun.target, skier.object);
const mountain = new Mountain(terrain), tracks = new Tracks(terrain), spray = new Spray();
scene.add(mountain.object, tracks.object, spray.object);

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 70 : 55;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

const at = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3(), way = new THREE.Vector2();
function follow(dt, jump = false) {
  toThree([state.x, state.y, state.z + 1.1], at);
  // Behind where the skier is going, or where they're facing when they're nearly stopped
  const angle = state.speed > 1.5 ? Math.atan2(state.vy, state.vx) : state.heading;
  const ease = jump ? 1 : 1 - Math.exp(-2.5 * dt);
  way.x += (Math.cos(angle) - way.x) * ease; way.y += (Math.sin(angle) - way.y) * ease;
  const n = way.length() || 1, back = 6.5 + 0.08 * state.speed, x = state.x - way.x / n * back, y = state.y - way.y / n * back;
  eye.set(x, Math.max(at.y + 1.6, terrain.height(x, y) + 1.4), -y);
  if (jump) camera.position.copy(eye); else { camera.position.x = eye.x; camera.position.z = eye.z; camera.position.y += (eye.y - camera.position.y) * (1 - Math.exp(-8 * dt)); }
  look.set(at.x + way.x / n * 4, at.y - 0.2, at.z - way.y / n * 4);
  camera.lookAt(look);
  sun.target.position.copy(at); sun.position.copy(at).add(SUN);
}

function restart() {
  start(START.x, START.y); tracks.clear(); spray.clear();
  follow(0, true); mountain.update(state.x, state.y, Infinity);
}

// ---- Keys and touch ----
const held = { left: false, right: false, go: false, brake: false, jump: false };
const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "go", KeyW: "go", ArrowDown: "brake", KeyS: "brake", Space: "jump" };
for (const type of ["keydown", "keyup"]) addEventListener(type, e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target === $("snow")) return;
  if (KEYS[e.code]) { held[KEYS[e.code]] = type === "keydown"; e.preventDefault(); }
  if (type === "keydown" && e.code === "KeyR") restart();
});
$("snow").append(...Object.keys(SNOW).map(name => new Option(name)));
$("snow").addEventListener("change", () => { pickSnow($("snow").value); $("snow").blur(); }); // so the arrow keys ski again
const letGo = () => Object.keys(held).forEach(k => { held[k] = false; });
addEventListener("blur", letGo);
const touches = new Map(), touched = () => {
  const sides = [...touches.values()], left = sides.includes("left"), right = sides.includes("right");
  held.brake = left && right; held.left = left && !right; held.right = right && !left;
};
renderer.domElement.addEventListener("pointerdown", e => { touches.set(e.pointerId, e.clientX < innerWidth / 2 ? "left" : "right"); touched(); });
for (const type of ["pointerup", "pointercancel"]) addEventListener(type, e => { touches.delete(e.pointerId); touched(); });

// ---- Every frame ----
const WHY = {
  speed: "You were going too fast for the snow", terrain: "A bump threw you", skid: "You caught an edge", balance: "You landed off balance",
  landing: "You landed too hard", overlean: "You leaned over too far", trees: "You hit a tree",
};
let last = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1); last = now;
  const f = ski(dt);
  skier.show(f);
  tracks.update(state, f); spray.update(state, dt);
  follow(dt); mountain.update(state.x, state.y);
  $("mph").textContent = String(Math.round(state.speed * 2.237));
  $("drop").textContent = `${Math.max(0, Math.round((top - state.z) * 3.281)).toLocaleString("en-US")} ft down`;
  $("message").hidden = !state.fallen;
  if (state.fallen) $("message").textContent = WHY[state.fallReason];
  renderer.render(scene, camera);
}
const top = terrain.height(START.x, START.y);
restart();
renderer.setAnimationLoop(now => { last ||= now; frame(now); });
globalThis.demo = { sim, camera, held, restart, get state() { return state; } }; // to try things from the console
