import assert from "node:assert/strict";
import { test } from "node:test";
import { FunctionTerrain, KeyboardControls, SURFACE, SkierParams, SkierSim, snowConditions } from "../src/index.js";
import { loadRecorded, replay } from "./replay.js";

const { recorded, hill } = await loadRecorded();
const off = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

test("the terrain has the recorded heights, slopes and surfaces", () => {
  for (const [x, y, ...want] of recorded.probes) {
    const got = hill.sample(x, y);
    for (let k = 0; k < 6; k++) assert.ok(off(got[k], want[k]) <= 1e-11, `sample(${x}, ${y})[${k}]: ${got[k]}, not ${want[k]}`);
    assert.ok(off(hill.height(x, y), want[0]) <= 1e-12);
    assert.equal(hill.surfaceType(x, y), want[6]);
  }
});

for (const run of recorded.scenarios) test(`recorded run: ${run.name.replaceAll("_", " ")}`, () => {
  const { trace, events, state } = replay(recorded, hill, run);
  assert.deepEqual(events, run.events);
  assert.equal(state.fallReason, run.fallReason);
  assert.equal(trace.length, run.trace.length);
  trace.forEach((got, r) => got.forEach((v, k) => assert.ok(off(v, run.trace[r][k]) <= 1e-7, `t=${got[0]} ${recorded.fields[k]}: ${v}, not ${run.trace[r][k]}`)));
});

const slope = (degrees, options) => new FunctionTerrain(x => -Math.tan(degrees * Math.PI / 180) * x, options);

test("carving left goes left, and right is its mirror image", () => {
  const run = edge => { const sim = new SkierSim(slope(12), new SkierParams()); sim.reset(0, 0, 0, 12); let s; for (let i = 0; i < 300; i++) s = sim.step({ edge }, 1 / 200); return { ...s }; };
  const left = run(0.6), right = run(-0.6);
  assert.ok(left.y > 3 && left.heading > 0.3, `${left.y} m, ${left.heading} rad`);
  assert.ok(Math.abs(left.y + right.y) < 1e-6 && Math.abs(left.x - right.x) < 1e-6);
});

test("going straight down settles at the speed where drag balances gravity", () => {
  const params = new SkierParams({ stability: 0 }), sim = new SkierSim(slope(15), params);
  sim.reset(0, 0, 0);
  let s; for (let i = 0; i < 200 * 90; i++) s = sim.step({}, 1 / 200);
  const a = 15 * Math.PI / 180, pull = params.mass * params.g * (Math.sin(a) - params.snow[SURFACE.GROOMED].mu * Math.cos(a));
  assert.ok(Math.abs(s.speed - Math.sqrt(pull / (0.5 * params.rhoAir * params.cdaUpright))) < 0.1, `${s.speed} m/s`);
});

test("one press is one jump, whatever the frame rate", () => {
  const airtime = frame => { const sim = new SkierSim(slope(5), new SkierParams()); sim.reset(0, 0, 0, 5); let s = sim.advance({ jump: true }, frame); while (s.t < 1.5) s = sim.advance({}, frame); return s.airtime; };
  const fast = airtime(1 / 240), slow = airtime(1 / 20);
  assert.ok(fast > 0.4 && Math.abs(fast - slow) < 0.03, `${fast} s and ${slow} s`);
});

test("holding the jump key crouches and letting go jumps once", () => {
  const keys = new KeyboardControls();
  let c; for (let i = 0; i < 60; i++) c = keys.update({ jump: true }, 1 / 60);
  assert.ok(c.crouch === 1 && !c.jump);
  assert.ok(keys.update({}, 1 / 60).jump);
  assert.ok(!keys.update({}, 1 / 60).jump);
});

test("skiing off the edge of the terrain stops the skier", () => {
  const sim = new SkierSim(slope(15, { bounds: [-10, -10, 10, 10] }), new SkierParams());
  sim.reset(0, 0, 0, 10);
  let s; for (let i = 0; i < 400; i++) s = sim.step({}, 1 / 200);
  assert.ok(s.outOfBounds && s.speed === 0 && s.x < 10.2);
});

// How far a skier coasts on the flat, in meters
const coast = (day, surface = SURFACE.GROOMED) => {
  const sim = new SkierSim(slope(0, { surface }), new SkierParams({ stability: 0, snow: snowConditions(day) }));
  sim.reset(0, 0, 0, 10);
  while (sim.state.speed > 0.05) sim.step({}, 1 / 200);
  return sim.state.x;
};

test("the day's snow changes how far you glide", () => {
  const plain = coast({});
  const farthest = ["icy", "packed", "packedPowder", "spring", "wet"].map(condition => coast({ condition: /** @type {any} */ (condition) }));
  farthest.reduce((a, b) => { assert.ok(b < a, `${farthest}`); return b; });
  assert.ok(coast({ temperature: -20 }) < 0.75 * plain, "cold snow is slow");
  assert.ok(coast({ condition: "powder", fresh: 30 }, SURFACE.OFF_TRAIL) < 0.6 * plain, "and so is deep powder");
});

test("a plain day is the default snow on the trails", () => {
  const { GROOMED, UNGROOMED } = snowConditions(), { snow } = new SkierParams();
  assert.deepEqual([GROOMED, UNGROOMED], [snow[SURFACE.GROOMED], snow[SURFACE.UNGROOMED]]);
  assert.throws(() => snowConditions({ condition: /** @type {any} */ ("slush") }), /Unknown condition: slush/);
});

test("an edge slips more on ice", () => {
  const slip = condition => { const sim = new SkierSim(slope(15), new SkierParams({ stability: 0, snow: snowConditions({ condition }) })); sim.reset(0, 0, 0, 15); let most = 0; for (let i = 0; i < 400; i++) most = Math.max(most, Math.abs(sim.step({ edge: 0.6 }, 1 / 200).slipAngle)); return most; };
  assert.ok(slip("icy") > 1.1 * slip("packed"), `${slip("icy")} and ${slip("packed")} rad`);
});

test("the snow can change in the middle of a run", () => {
  const params = new SkierParams(), sim = new SkierSim(slope(0), params);
  sim.reset(0, 0, 0, 10); sim.advance({}, 0.5);
  const before = sim.state.longForce;
  params.setSnow(snowConditions({ condition: "wet" })); sim.advance({}, 0.1);
  assert.ok(sim.state.longForce > 1.25 * before);
});

test("a typo in a setting is an error", () => {
  assert.throws(() => new SkierParams(/** @type {any} */ ({ mas: 70 })), /Unknown parameter: mas/);
  assert.throws(() => new SkierParams(/** @type {any} */ ({ snow: { POWDER: {} } })), /Unknown surface: POWDER/);
  const p = new SkierParams({ mass: 60, snow: { GROOMED: { mu: 0.03 } } });
  assert.deepEqual([p.mass, p.snow[1].mu, p.snow[1].hold, p.snow[0].mu], [60, 0.03, 1, 0.06]);
});
