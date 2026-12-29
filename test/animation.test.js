import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BONES, FunctionTerrain, SkierAnimator, SkierParams, SkierSim } from "../src/index.js";
import { Skier, toThree } from "../src/three.js";

const bytes = readFileSync(new URL("../assets/skier.glb", import.meta.url));
const file = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), "");
const hill = new FunctionTerrain((x, y) => -0.25 * x + 0.8 * Math.sin(x / 9) + 0.3 * Math.sin(y / 7));

// Skis a bumpy hill with every control and calls look() on each frame
function ski(look, seconds = 25) {
  const sim = new SkierSim(hill, new SkierParams({ stability: 0.3 })), animator = new SkierAnimator(hill);
  let state = sim.reset(0, 0, 0, 3);
  for (let k = 0; k < seconds * 60; k++) {
    const t = k / 60, controls = { edge: 0.5 * Math.sin(t * 2), tuck: t % 10 > 7 ? 1 : 0, brake: t % 8 > 7 ? 1 : 0, push: t < 2, crouch: t % 5 > 4.5 ? 1 : 0, jump: k % 300 === 299 };
    state = sim.advance(controls, 1 / 60);
    look(animator.update(state, controls, 1 / 60), state);
    if (state.fallen) { state = sim.reset(state.x, state.y, 0, 5); animator.reset(); }
  }
}

test("every bone stays a proper rotation, whatever the skier does", () => {
  let jumps = 0;
  ski((frame, state) => {
    jumps = Math.max(jumps, state.jumps);
    assert.deepEqual(Object.keys(frame.bones).sort(), [...BONES].sort());
    for (const [name, { p, m, stretch }] of Object.entries(frame.bones)) {
      const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
      assert.ok(Math.abs(det - 1) < 1e-6, `${name}: ${det}`);
      assert.ok(p.every(v => Math.abs(v) < 2.5) && stretch > 0.5 && stretch < 1.6, `${name}: ${p}, ${stretch}`);
    }
  });
  assert.ok(jumps > 1);
});

test("the model is about as tall as a person and faces forward", () => {
  const skier = new Skier(file.scene.clone()), low = new Vector3(Infinity, Infinity, Infinity), high = low.clone().negate();
  file.scene.updateMatrixWorld(true);
  file.scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const at = new Vector3(), position = node.geometry.attributes.position;
    for (let k = 0; k < position.count; k++) { at.fromBufferAttribute(position, k); low.min(at); high.max(at); }
  });
  assert.ok(high.y > 1.55 && high.y < 1.95 && low.y > -0.1, `${low.y} to ${high.y} m`);
  assert.ok(high.z > 0.7, "ski tips ahead of the boots");
  assert.ok(skier.object.children.length === 1);
});

test("the model follows the bones on the hill", () => {
  const skier = new Skier(file.scene), at = new Vector3();
  ski((frame, state) => {
    skier.show(frame);
    skier.object.updateMatrixWorld(true);
    assert.ok(skier.object.position.distanceTo(toThree([state.x, state.y, state.z])) < 1e-9);
    for (const side of ["L", "R"]) {
      at.setFromMatrixPosition(skier.object.getObjectByName(`boot${side}`).matrixWorld);
      assert.ok(at.distanceTo(skier.object.position) < 0.6, `boot.${side} is ${at.distanceTo(skier.object.position)} m away`);
    }
  }, 6);
});

test("each skier has their own colors", () => {
  const skier = new Skier(file.scene).setColors({ jacket: "#ff0000" }), other = skier.clone();
  other.setColors({ jacket: "#00ff00" });
  assert.equal(skier._materials.get("jacket").color.getHexString(), "ff0000");
  assert.equal(other._materials.get("jacket").color.getHexString(), "00ff00");
  assert.throws(() => skier.setColors(/** @type {any} */ ({ cape: "red" })), /Unknown part: cape/);
});
