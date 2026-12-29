// Skis a recorded run again.
import { readFileSync } from "node:fs";
import { KeyboardControls, SkierParams, SkierSim, assistEdge, decodeTerrain } from "../src/index.js";

export async function loadRecorded() {
  const recorded = JSON.parse(readFileSync(new URL("./fixtures/runs.json", import.meta.url), "utf8"));
  return { recorded, hill: await decodeTerrain(recorded.terrain, recorded.coef, recorded.surface) };
}

export function replay(recorded, hill, run) {
  const params = new SkierParams(run.params), sim = new SkierSim(hill, params), keys = new KeyboardControls(), dt = recorded.dt;
  const { x, y, heading, speed, drop } = run.start, row = s => recorded.fields.map(f => Number(s[f]));
  let state = sim.reset(x, y, heading, speed, drop), n = 0, was = { airborne: state.airborne, fallen: state.fallen };
  const trace = [row(state)], events = [];
  for (const [steps, ...what] of run.segments) for (let i = 0; i < steps; i++) {
    const held = () => Object.fromEntries(recorded.keyBits.map((name, bit) => [name, !!(what[0] & 1 << bit)]));
    const controls = run.mode === "keys" ? keys.update(held(), dt)
      : { edge: what[0], pivot: what[1], tuck: what[2], brake: what[3], push: !!what[4], jump: !!what[5] && i === 0, crouch: what[6] || 0 };
    if (run.assist) controls.edge = assistEdge(controls.edge, state, params);
    state = sim.step(controls, dt); n++;
    for (const k of ["airborne", "fallen"]) if (state[k] !== was[k]) { events.push([n, k, Number(state[k])]); was[k] = state[k]; }
    if (n % recorded.every === 0) trace.push(row(state));
  }
  return { trace, events, state };
}
