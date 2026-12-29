/**
 * Turns a pose into bones that a 3D model can follow.
 *
 * Every bone is placed on its own in the skier's axes, not inside a parent. A limb's bone sits at its joint, with its
 * y axis pointing back up the limb. Next to the joints there are helper bones, such as `elbow` and `hip`, that turn
 * only part of the way, so clothes bend smoothly.
 *
 * @module
 */

import { BODY, mat, twoBone, vec } from "./pose.js";
const { add, sub, mul, dot, cross, norm, len } = vec, { mm, mv } = mat;

const SIDES = ["L", "R"];

/** The names of all 28 bones. `.L` is the skier's left and `.R` is their right. */
export const BONES = Object.freeze(["pelvis", "chest", "neck", "head",
  ...SIDES.flatMap(s => ["shoulder", "upperarm", "elbow", "forearm", "hand", "pole", "hip", "thigh", "knee", "shin", "boot", "ski"].map(b => `${b}.${s}`))]);

/** @typedef {{ p: number[], m: number[], stretch: number }} Bone Position, rotation row by row, and scale along its y axis. */

const column = (m, k) => [m[k], m[3 + k], m[6 + k]];
const columns = (x, y, z) => [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
const transpose = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const square = (a, y) => norm(sub(a, mul(y, dot(a, y)))); // a, turned to be square to y
// A rotation with y along the bone and x as close as it can be to `left`
function along(up, left) { const y = norm(up), x = square(left, y); return columns(x, y, cross(x, y)); }
// The smallest turn that takes the direction a to b
function swing(a, b) {
  const [x, y, z] = cross(a, b), k = 1 / Math.max(1 + dot(a, b), 1e-3);
  return [1 - k * (y * y + z * z), k * x * y - z, k * x * z + y, k * x * y + z, 1 - k * (x * x + z * z), k * y * z - x, k * x * z - y, k * y * z + x, 1 - k * (x * x + y * y)];
}

const ARM = norm([1, -1, 0]), LEG = [0, -1, 0]; // how the limbs lie when the helper bones haven't turned
const WRIST = 0.084; // m from the middle of the fist back to the wrist
const WRIST_BEND = 0.95; // rad, the most it bends

/**
 * @param {import("./pose.js").Pose} pose
 * @returns {Record<string, Bone>} One for each name in {@link BONES}.
 */
export function bonesOf(pose) {
  /** @type {Record<string, Bone>} */
  const bones = {}, put = (name, p, m, stretch = 1) => { bones[name] = { p, m, stretch }; };
  const { pelvis, chest, head } = pose, hipLeft = column(pelvis.m, 0), chestLeft = column(chest.m, 0);
  put("pelvis", pelvis.p, pelvis.m); put("chest", chest.p, chest.m); put("head", head.p, head.m);
  put("neck", pose.neck[0], along(sub(pose.neck[1], pose.neck[0]), add(chestLeft, column(head.m, 0))));

  SIDES.forEach((s, k) => {
    const foot = pose.skis[k];
    put(`boot.${s}`, foot.p, foot.m); put(`ski.${s}`, foot.p, foot.m);

    const { hip, knee, ankle } = pose.legs[k], t = norm(sub(knee, hip)), c = norm(sub(ankle, knee));
    const hinge = cross(t, c); // points left, and shrinks to nothing as the leg straightens
    const kneeLeft = add(mul(hinge, 0.5), add(mul(hipLeft, 0.3), mul(column(foot.m, 0), 0.4)));
    put(`hip.${s}`, hip, mm(pelvis.m, swing(LEG, mv(transpose(pelvis.m), t))));
    put(`thigh.${s}`, hip, along(mul(t, -1), add(mul(hinge, 0.7), mul(hipLeft, 0.5))));
    put(`knee.${s}`, knee, along(mul(norm(add(t, c)), -1), kneeLeft));
    put(`shin.${s}`, knee, along(mul(c, -1), add(mul(hinge, 0.4), column(foot.m, 0))));

    // The pole goes up through the fist with the forearm behind it. The wrist bends a little so the pole lies
    // across the palm
    const { shoulder, elbow, hand, tip } = pose.arms[k];
    const pole = sub(hand, tip), y = norm(pole), reach = norm(sub(hand, elbow));
    const z = square(Math.abs(dot(reach, y)) > 0.97 ? column(chest.m, 2) : reach, y), x = cross(y, z);
    const off = Math.atan2(dot(reach, y), Math.max(dot(reach, z), 0.05));
    const bend = Math.sign(off) * Math.min(WRIST_BEND, Math.max(0.6 * Math.abs(off), Math.abs(off) - 0.44));
    const palm = add(mul(z, Math.cos(bend)), mul(y, Math.sin(bend))), wrist = sub(hand, mul(palm, WRIST));
    // The same elbow, moved so that the forearm ends at the wrist
    const hint = add(sub(elbow, mul(add(shoulder, hand), 0.5)), mv(chest.m, [k ? -0.0005 : 0.0005, -0.0008, -0.0004]));
    const crookAt = twoBone(shoulder, wrist, BODY.upperArm, BODY.forearm - WRIST, hint)[0];
    const u = norm(sub(crookAt, shoulder)), f = norm(sub(wrist, crookAt)), crook = add(cross(f, u), mul(chestLeft, 0.2));
    put(`shoulder.${s}`, shoulder, mm(chest.m, swing([k ? -ARM[0] : ARM[0], ARM[1], ARM[2]], mv(transpose(chest.m), u))));
    put(`upperarm.${s}`, shoulder, along(mul(u, -1), crook));
    put(`elbow.${s}`, crookAt, along(mul(norm(add(u, f)), -1), crook));
    put(`forearm.${s}`, crookAt, along(mul(f, -1), crook));
    put(`hand.${s}`, hand, columns(x, cross(palm, x), palm));
    put(`pole.${s}`, hand, columns(x, y, z), len(pole) / BODY.pole);
  });
  return bones;
}
