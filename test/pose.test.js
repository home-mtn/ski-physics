// The skier has to face forward, lean the right way, keep every limb the same length and plant the right pole.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SkierPose, rootBasis, BODY, vec, mat } from "../src/pose.js";

const { sub, len, dot, cross } = vec;
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
const FLAT = [0, 0, 1];

function settle(inp, secs = 2.5) {
  const p = new SkierPose();
  let out;
  const root = rootBasis(inp.heading ?? 0, inp.normal ?? FLAT);
  for (let t = 0; t < secs; t += 1 / 60) {
    out = p.update({ heading: 0, edge: 0, lean: 0, speed: 10, travel: inp.heading ?? 0, fallLine: inp.heading ?? 0,
      tuck: 0, brake: 0, pivot: 0, airborne: false, fallen: false, gLoad: 1, landed: 0, pushed: false,
      pos: [0, 0, 0], root, dt: 1 / 60, ...inp });
  }
  return { out, p, root };
}
const skiAxis = (ski, axis) => mat.mv(ski.m, axis);

test("the skier's axes are right-handed and face the heading", () => {
  for (const h of [0, 0.7, 2.2, -1.9]) {
    const n = vec.norm([0.2, -0.3, 1]); // on a slope
    const { l, u, f } = rootBasis(h, n);
    assert.ok(near(dot(cross(l, u), f), 1, 1e-9), "det(l, u, f) = +1");
    assert.ok(near(dot(f, u), 0, 1e-9) && near(dot(l, u), 0, 1e-9) && near(len(f), 1, 1e-9));
    // forward points along the heading (horizontally)
    const fh = Math.atan2(f[1], f[0]);
    assert.ok(near(Math.atan2(Math.sin(fh - h), Math.cos(fh - h)), 0, 1e-9), `heading ${h}`);
    // left is a quarter turn counterclockwise from forward, seen from above
    assert.ok(cross([f[0], f[1], 0], [l[0], l[1], 0])[2] > 0);
  }
});

test("ski tips point forward and the skier faces them", () => {
  const { out } = settle({});
  for (const ski of out.skis) {
    const tip = skiAxis(ski, [0, 0, 1]);
    assert.ok(tip[2] > 0.99, "ski tip along +z (forward)");
  }
  const faceFwd = mat.mv(out.head.m, [0, 0, 1]);
  assert.ok(faceFwd[2] > 0.8, "head faces forward");
  assert.ok(out.chest.p[2] > out.pelvis.p[2], "chest leans forward over the hips");
  for (const g of out.legs) assert.ok(g.knee[2] > g.hip[2] && g.knee[2] > g.ankle[2], "knees bend forward");
  // left leg on the left (+x)
  assert.ok(out.legs[0].ankle[0] > 0 && out.legs[1].ankle[0] < 0);
});

test("a left turn leans the body and tilts the skis to the left", () => {
  const { out } = settle({ edge: 0.6, lean: 0.55 });
  assert.ok(out.pelvis.p[0] > 0.2, `pelvis inside the turn: ${out.pelvis.p[0]}`);
  for (const ski of out.skis) assert.ok(skiAxis(ski, [0, 1, 0])[0] > 0.4, "ski base tilted onto its left edges");
  // The chest is more upright than the legs
  const shin = vec.norm(sub(out.legs[1].knee, out.legs[1].ankle));
  const chestUp = mat.mv(out.chest.m, [0, 1, 0]);
  assert.ok(Math.atan2(chestUp[0], chestUp[1]) < Math.atan2(shin[0], shin[1]));
  // The inside (left) leg bends more than the outside one
  const ext = g => len(sub(g.hip, g.ankle));
  assert.ok(ext(out.legs[0]) < ext(out.legs[1]));
  // mirror image for a right turn
  const r = settle({ edge: -0.6, lean: -0.55 }).out;
  assert.ok(near(r.pelvis.p[0], -out.pelvis.p[0], 1e-6));
});

test("limbs keep their lengths", () => {
  for (const inp of [{}, { edge: 0.8, lean: 0.7 }, { tuck: 1 }, { brake: 1, speed: 3 }, { fallen: true }]) {
    const { out } = settle(inp);
    for (const g of out.legs) {
      assert.ok(near(len(sub(g.knee, g.hip)), BODY.thigh, 1e-6));
      assert.ok(near(len(sub(g.ankle, g.knee)), BODY.shin, 1e-6));
    }
    for (const a of out.arms) {
      assert.ok(near(len(sub(a.elbow, a.shoulder)), BODY.upperArm, 1e-6));
      assert.ok(near(len(sub(a.hand, a.elbow)), BODY.forearm, 1e-6));
    }
  }
});

test("tucking, braking and falling change the pose", () => {
  const up = settle({}).out, tuck = settle({ tuck: 1 }).out;
  assert.ok(up.pelvis.p[1] - tuck.pelvis.p[1] > 0.15, "tuck lowers the hips");
  const w = settle({ brake: 1, speed: 3 }).out;
  assert.ok(skiAxis(w.skis[0], [0, 0, 1])[0] < -0.1 && skiAxis(w.skis[1], [0, 0, 1])[0] > 0.1, "tips together");
  const f = settle({ fallen: true }).out;
  assert.ok(f.pelvis.p[1] < up.pelvis.p[1] - 0.2 && f.chest.p[1] < up.chest.p[1] - 0.4, "on the snow");
});

test("the poles are planted in the snow ahead of the boots", () => {
  const { p, root } = settle({ speed: 1 });
  const base = { heading: 0, edge: 0, lean: 0, speed: 1, travel: 0, fallLine: 0, tuck: 0, brake: 0, pivot: 0,
    airborne: false, fallen: false, gLoad: 1, landed: 0, pos: [0, 0, 0], root, dt: 1 / 60 };
  p.update({ ...base, pushed: true });
  const out = p.update({ ...base, pushed: false });
  for (const a of out.arms) {
    assert.ok(Math.abs(a.tip[1]) < 0.02, `tip on the snow: ${a.tip[1]}`);
    assert.ok(a.tip[2] > 0.2, "ahead of the boots");
  }
  // a new left turn plants the left (inside) pole only
  const q = settle({ speed: 12, edge: -0.4, lean: -0.3 }).p;
  let o;
  for (let k = 0; k < 6; k++) o = q.update({ ...base, speed: 12, edge: 0.05 + 0.08 * k, lean: 0.1, pushed: false });
  assert.ok(o.arms[0].tip[1] < 0.03 && o.arms[1].tip[1] > 0.04, "left pole down, right pole up");
});

// How high the hips are above the boots and how far ahead of them, in meters, and how far a knee bends, in degrees
const up = out => out.pelvis.p[1] - (out.legs[0].ankle[1] + out.legs[1].ankle[1]) / 2;
const ahead = out => out.pelvis.p[2] - (out.legs[0].ankle[2] + out.legs[1].ankle[2]) / 2;
const bent = leg => 180 - Math.acos(Math.max(-1, Math.min(1, dot(vec.norm(sub(leg.hip, leg.knee)), vec.norm(sub(leg.ankle, leg.knee)))))) * 180 / Math.PI;
const bones = out => out.legs.flatMap(g => [len(sub(g.hip, g.knee)), len(sub(g.knee, g.ankle))]);

test("the legs fold over a bump and stretch into a dip, as the physics says", () => {
  const stand = settle({ leg: 0 }).out, folded = settle({ leg: -0.2 }).out, long = settle({ leg: 0.12 }).out;
  assert.ok(up(folded) < up(stand) - 0.14 && up(long) > up(stand) + 0.05, `${up(folded)} < ${up(stand)} < ${up(long)}`);
  assert.ok(bent(folded.legs[0]) > bent(stand.legs[0]) + 20 && bent(long.legs[0]) < bent(stand.legs[0]) - 10, "the knees bend");
  assert.ok(ahead(folded) < ahead(stand) - 0.03, "the hips go back");
  assert.ok(mat.mv(folded.chest.m, [0, 1, 0])[2] > mat.mv(stand.chest.m, [0, 1, 0])[2] + 0.08, "the chest goes forward to balance them");
  for (const out of [folded, long, settle({ leg: -0.35 }).out, settle({ leg: 0.28 }).out, settle({ leg: -0.35, tuck: 1 }).out, settle({ leg: -0.3, edge: 1.1, lean: 1.0, gLoad: 2.2 }).out]) {
    assert.ok(up(out) > 0.25 && up(out) < 0.9, `the hips stay above the snow and within reach of the boots: ${up(out)}`);
    bones(out).forEach((l, k) => assert.ok(near(l, bones(stand)[k], 1e-3), "the bones keep their length"));
  }
});

test("the arms go back before a jump and swing up during it", () => {
  const hands = out => out.arms.reduce((s, a) => { const h = sub(a.hand, out.pelvis.p); return [s[0] + h[1] / 2, s[1] + h[2] / 2]; }, [0, 0]); // up, ahead
  const stand = settle({ leg: 0 }).out, low = settle({ leg: -0.28, crouch: 1 }), [h0, a0] = hands(stand), [, a1] = hands(low.out);
  assert.ok(a1 < a0 - 0.12, `the hands go behind their usual place: ${a1.toFixed(2)} m, not ${a0.toFixed(2)}`);
  let top = -1;
  for (let k = 0; k < 24; k++) { const out = low.p.update({ heading: 0, edge: 0, lean: 0, speed: 10, travel: 0, fallLine: 0, tuck: 0, brake: 0, pivot: 0, airborne: k > 2, fallen: false, gLoad: 1, landed: 0, pushed: false, pos: [0, 0, 0], root: low.root, dt: 1 / 60, leg: 0.17, crouch: 0, sprung: k === 0, land: 1 }); top = Math.max(top, hands(out)[0]); }
  assert.ok(top > h0 + 0.1, `the hands go above their usual place: ${top.toFixed(2)} m, not ${h0.toFixed(2)}`);
});

test("in the air the knees come up, then the legs stretch out for a smooth landing", () => {
  const { p, root, out } = settle({ leg: 0.1 }), T = 1.2; let was = up(out), high = 1, last = 0, jerk = 0;
  for (let t = 0; t < T + 0.6; t += 1 / 60) {
    const air = t < T, since = t - T, o = p.update({ heading: 0, edge: 0, lean: 0, speed: 14, travel: 0, fallLine: 0, tuck: 0, brake: 0, pivot: 0, airborne: air, fallen: false, gLoad: air ? 0 : 1.5, landed: !air && since < 1 / 60 ? 3 : 0, pushed: false,
      pos: [0, 0, 0], root, dt: 1 / 60, leg: air ? 0.17 : 0.17 - 0.3 * Math.min(1, since / 0.12) * Math.exp(-since / 0.5), crouch: 0, sprung: t === 0, land: air ? T - t : 0 });
    const h = up(o); if (air && t > 0.5 && t < 0.8) high = Math.min(high, h); if (air) last = h;
    jerk = Math.max(jerk, Math.abs(h - was)); was = h;
  }
  assert.ok(high < up(settle({ leg: 0, speed: 14 }).out) - 0.06, `the knees come up: ${high.toFixed(2)} m from hips to boots`);
  assert.ok(last > high + 0.12, `the legs are ${last.toFixed(2)} m long just before landing`);
  assert.ok(jerk < 0.06, `${(100 * jerk).toFixed(1)} cm at most from one frame to the next`);
});

test("without `leg`, the legs bend by themselves", () => {
  const plain = settle({}).out;
  for (const same of [settle({ crouch: 1 }).out, settle({ land: 0.1 }).out]) assert.deepEqual(same.pelvis.p, plain.pelvis.p);
  assert.ok(near(up(plain), 0.72, 0.05), `${up(plain)}`);
});
