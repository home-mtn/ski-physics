/**
 * Works out how a skier's body moves: leaning into turns, bending over bumps, planting poles, tucking and falling.
 *
 * It uses no motion capture and no graphics library. Everything here is in the skier's own axes: x is to their
 * left, y is up out of the snow and z is forward along the skis, in meters, from a point on the snow between the
 * boots.
 *
 * Further reading:
 * - Komissarov, "Modelling of carving turns in alpine skiing" (2018), arXiv:1812.02539
 *
 * @module
 */

/**
 * What the skier is doing in this frame. Angles are in radians.
 *
 * @typedef {object} PoseInput
 * @property {number} dt Seconds since the last frame.
 * @property {number} speed In m/s.
 * @property {number} heading Where the skis point.
 * @property {number} travel Where the skier is going.
 * @property {number} fallLine The way straight downhill.
 * @property {number} edge How far the skis are tipped. Positive is left.
 * @property {number} lean How far the turn makes the body lean. Positive is left.
 * @property {number} tuck 0 to 1.
 * @property {number} brake 0 to 1. Shows as a wedge at low speed.
 * @property {number} gLoad 1 is standing still.
 * @property {boolean} airborne
 * @property {boolean} fallen
 * @property {Root} root The skier's axes, from {@link rootBasis}.
 * @property {number[]} pos Where the skier is, so planted poles stay put.
 * @property {number} [landed] In the frame the skier lands, how fast they hit the snow in m/s.
 * @property {boolean} [pushed] True in the frame they push with the poles.
 * @property {boolean} [sprung] True in the frame they jump.
 * @property {number} [balance] 0 is steady and 1 is falling over.
 * @property {number} [leg] How far the legs have moved the body up or down, in meters. Leave it out to have the legs
 *   bend by themselves.
 * @property {number} [crouch] 0 to 1, winding up for a jump.
 * @property {number} [land] Seconds until the skier lands.
 */

/** @typedef {{ l: number[], u: number[], f: number[] }} Root Left, up and forward, as x east, y north and z up. */

/** @typedef {{ p: number[], m: number[] }} Placed A position, and a 3 by 3 rotation written row by row. */

/**
 * Where everything is. Pairs are left first, then right.
 *
 * @typedef {object} Pose
 * @property {Placed[]} skis
 * @property {Placed} pelvis
 * @property {Placed} chest
 * @property {Placed} head
 * @property {number[][]} neck Its two ends.
 * @property {number[][]} spine Its two ends.
 * @property {{ hip: number[], knee: number[], ankle: number[] }[]} legs
 * @property {{ shoulder: number[], elbow: number[], hand: number[], tip: number[] }[]} arms `tip` is the pole's.
 * @property {number} lean
 * @property {number} edge
 * @property {number} fall 0 is standing and 1 is lying on the snow.
 */

/** The size of the skeleton, in meters. */
export const BODY = Object.freeze({
  stance: 0.26, // between the boots
  ankle: 0.13, // above the snow, on a ski, binding and boot
  shin: 0.42, thigh: 0.43,
  hip: 0.095, // from the middle to a hip joint
  spine: 0.50, // from the hips to the shoulders
  shoulder: 0.19, // from the middle to a shoulder joint
  upperArm: 0.29, forearm: 0.28,
  neck: 0.11,
  pole: 1.12, // from the grip to the tip
});

// Vectors are [x, y, z] and matrices are nine numbers, row by row
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.sqrt(dot(a, a));
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const vec = { add, sub, mul, dot, cross, len, norm, lerp };

const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }; // pitch forward
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }; // turn left
const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }; // roll right
const mm = (a, b) => {
  const o = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return o;
};
const mv = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];
// Lean left by phi, turn left by psi and pitch forward by th. The pitch is applied first
const body = (phi, psi, th) => mm(rotZ(-phi), mm(rotY(psi), rotX(th)));
export const mat = { rotX, rotY, rotZ, mm, mv, body };

/**
 * Bends a two-part limb so its end reaches a target.
 *
 * @param {number[]} a Where the limb starts.
 * @param {number[]} t Where its end should be.
 * @param {number} l1 Length of the first part.
 * @param {number} l2 Length of the second part.
 * @param {number[]} hint The way the middle joint should point.
 * @returns {[number[], number[]]} The middle joint and the end, which falls short if the target is out of reach.
 */
export function twoBone(a, t, l1, l2, hint) {
  let d = sub(t, a);
  let dist = len(d);
  const dir = dist > 1e-9 ? mul(d, 1 / dist) : [0, -1, 0];
  dist = clamp(dist, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
  let b = sub(hint, mul(dir, dot(hint, dir)));
  if (len(b) < 1e-6) b = Math.abs(dir[1]) < 0.9 ? cross(dir, [0, 1, 0]) : cross(dir, [1, 0, 0]);
  b = norm(b);
  const mid = add(add(a, mul(dir, along)), mul(b, h));
  return [mid, add(a, mul(dir, dist))];
}

/**
 * The skier's own axes on the snow: left, up out of the snow, and forward along the skis.
 *
 * @param {number} heading In radians, counterclockwise from east.
 * @param {number[]} n The direction straight out of the snow.
 * @returns {Root}
 */
export function rootBasis(heading, n) {
  const c = Math.cos(heading), s = Math.sin(heading);
  const f = norm([c, s, -(n[0] * c + n[1] * s) / Math.max(n[2], 1e-6)]);
  const l = cross(n, f);
  return { l, u: n, f };
}

// Moves toward a target without jumping. w is how fast, and zeta is how much it's damped (1 doesn't overshoot)
class Spring {
  constructor(x = 0, w = 10, zeta = 1) { this.x = x; this.v = 0; this.w = w; this.z = zeta; }
  to(target, dt) {
    const n = Math.max(1, Math.ceil(dt * this.w / 0.25)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = this.w * this.w * (target - this.x) - 2 * this.z * this.w * this.v;
      this.v += a * h; this.x += this.v * h;
    }
    return this.x;
  }
  snap(x) { this.x = x; this.v = 0; }
}

// Places the hips, shoulders and head on the spine
function trunk(pelvis, pelvisM, chestM, headM) {
  const B = BODY, chest = add(pelvis, mv(chestM, [0, B.spine, 0])), neckBase = add(chest, mv(chestM, [0, 0.03, 0.02]));
  return {
    chest, neckBase, head: add(neckBase, mv(headM, [0, B.neck + 0.05, 0.03])),
    hips: [1, -1].map(s => add(pelvis, mv(pelvisM, [s * B.hip, -0.03, 0]))),
    shoulders: [1, -1].map(s => add(chest, mv(chestM, [s * B.shoulder, -0.04, 0]))),
  };
}

const NEUTRAL_HAND = [0.27, 0.22, 0.42]; // from the pelvis, turned with the chest
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const LEGS = { straight: 0.87, folded: 0.34 }; // m from the ankles to the hips, at the most and the least
const REACH = 0.45; // s before landing when the legs start to stretch out for the snow

/**
 * Works out a pose for every frame. Each instance remembers how the skier was moving, so use one per skier.
 *
 * {@link SkierAnimator} calls this for you. Use it directly to animate a skier that isn't in the simulation.
 */
export class SkierPose {
  constructor() {
    this.s = {
      lean: new Spring(0, 9), edge: new Spring(0, 16), height: new Spring(0.80, 11, 0.75),
      pitch: new Spring(0.35, 7), yaw: new Spring(0, 6), pelvisYaw: new Spring(0, 7), wedge: new Spring(0, 8),
      fall: new Spring(0, 5, 0.9), air: new Spring(0, 6), fore: new Spring(0, 6), headYaw: new Spring(0, 8),
      crunch: new Spring(0, 9, 0.8), wobble: new Spring(0, 6), leg: new Spring(0, 13), swing: new Spring(0, 7, 0.8),
    };
    this.gap = 0;
    this.clock = 0;
    this.poles = [this._pole(), this._pole()]; // left, right
    this.prevEdge = 0;
    this.fallSide = 1;
    /** @type {Pose | null} */ this.out = null;
  }
  _pole() { return { plant: 0, tipW: null, t: 0, lastTurn: 0 }; }

  /** Forgets how the skier was moving. Call it when you move them somewhere else. */
  reset() {
    for (const k in this.s) this.s[k].snap(k === "height" ? 0.80 : k === "pitch" ? 0.35 : 0);
    this.poles = [this._pole(), this._pole()];
    this.prevEdge = 0; this.gap = 0;
  }

  /**
   * @param {PoseInput} i
   * @returns {Pose}
   */
  update(i) {
    const S = this.s, dt = Math.max(i.dt, 1e-4), B = BODY;
    const fallen = !!i.fallen, air = !!i.airborne;
    this.clock += dt;
    // Losing balance shows from 0.3, and by 0.9 the skier is flailing
    const wob = S.wobble.to(fallen ? 0 : clamp(((i.balance ?? 0) - 0.3) / 0.6, 0, 1), dt);
    const shakeA = wob * Math.sin(this.clock * 14.5), shakeB = wob * Math.sin(this.clock * 19.3 + 1.3);
    const relTravel = i.speed > 0.6 ? wrap(i.travel - i.heading) : 0;
    const relFall = wrap(i.fallLine - i.heading);

    if (fallen && S.fall.x < 0.05) this.fallSide = Math.abs(i.edge) > 0.1 ? Math.sign(i.edge) : (relFall > 0 ? -1 : 1);
    const fallW = S.fall.to(fallen ? 1 : 0, dt);
    const airW = S.air.to(air ? 1 : 0, dt);
    const edge = S.edge.to(air || fallen ? 0 : i.edge, dt);
    let leanT = air ? 0 : clamp(i.lean, -1.25, 1.25);
    leanT = leanT * (1 - fallW) + this.fallSide * 1.25 * fallW;
    const lean = S.lean.to(leanT, dt) + 0.1 * shakeA;

    // How high the hips are: lower in a tuck, a hard turn, the moment between turns, or a fall
    const transition = i.speed > 5 ? 1 - Math.min(Math.abs(edge) / 0.3, 1) : 0;
    const load = clamp(i.gLoad - 1, 0, 1.5), works = i.leg != null, leg = works ? this._leg(i, dt) * (1 - fallW) : 0;
    let hT = 0.80 - 0.27 * i.tuck - (works ? 0.03 : 0.07) * load - 0.06 * transition + 0.03 * Math.min(Math.abs(edge) / 0.8, 1);
    if (works) hT -= 0.05 * clamp((i.speed - 3) / 9, 0, 1) * (1 - i.tuck); // lower with speed, so the legs have room to stretch
    hT -= (works ? 0 : 0.08 * airW) + 0.07 * wob;
    hT = hT * (1 - fallW) + 0.42 * fallW;
    if (i.landed > 0 && !works) S.height.v -= Math.min(i.landed * 0.35, 2.5);
    if (i.pushed) S.crunch.v += 5;
    if (i.sprung) S.swing.v += 14;
    const crunch = S.crunch.to(0, dt), swing = S.swing.to(0, dt), wind = works ? (i.crouch || 0) * (1 - fallW) : 0;
    let hgt = S.height.to(hT, dt);
    if (works) { const room = Math.max(0.02, leg > 0 ? LEGS.straight - hgt : hgt - LEGS.folded); hgt += room * Math.tanh(leg / room); }
    const fold = Math.max(0, -leg);

    // Forward as a turn starts, and back as it finishes
    const dEdge = (Math.abs(i.edge) - Math.abs(this.prevEdge)) / dt;
    const fore = S.fore.to(clamp(dEdge * 0.04, -0.06, 0.06) * (1 - fallW), dt);

    // The chest faces between where the skier is going and straight downhill, while the skis turn under it
    const wantYaw = i.speed > 1 ? 0.55 * relTravel + 0.45 * relFall : 0.3 * relFall;
    const yaw = S.yaw.to(clamp(wantYaw, -1.0, 1.0) * (1 - fallW), dt);
    const pelvisYaw = S.pelvisYaw.to(yaw * 0.45, dt);
    let pitchT = 0.38 + 0.75 * i.tuck - 0.12 * i.brake + 0.1 * load;
    pitchT = pitchT * (1 - fallW) + 0.15 * fallW;
    // Sitting back when off balance. The deeper the knees bend, the further the hips go back and the chest forward
    const pitch = S.pitch.to(pitchT, dt) + crunch * 0.35 - 0.22 * wob + 0.14 * shakeB + (0.9 * fold - 0.5 * Math.max(0, leg)) * (1 - 0.6 * i.tuck);
    const wedgeT = air || fallen ? 0 : i.brake * clamp(1.6 - i.speed / 9, 0.25, 1) * 0.28;
    const wedge = S.wedge.to(wedgeT, dt);
    this.prevEdge = i.edge;

    // Skis and ankles
    const skis = [];
    const ankles = [];
    for (const side of [1, -1]) { // left, right
      const spread = B.stance / 2 + Math.sin(wedge) * 0.75 + 0.05 * fallW;
      const yawS = -side * wedge; // tips together
      const rollS = -edge + side * wedge * 0.6; // a wedge is on both inside edges
      const m = mm(rotY(yawS), rotZ(rollS));
      const lift = Math.abs(Math.sin(rollS)) * 0.04;
      const p = [side * spread, lift, -0.04];
      skis.push({ p, m });
      ankles.push(add(p, mv(m, [0, B.ankle, -0.02])));
    }

    // The body leans into the turn from the feet
    const mid = lerp(ankles[0], ankles[1], 0.5);
    const pelvisM = body(lean * 0.85, pelvisYaw, 0.15 + pitch * 0.35);
    const comDir = mv(rotZ(-lean), [0, 1, 0]);
    const pelvis = add(add(mid, mul(comDir, hgt)), [0, 0, -0.02 + fore - 0.07 * i.tuck - 0.3 * fold]);

    // The upper body stays more upright than the legs
    const torsoLean = lean * 0.6 * (1 - fallW) + lean * fallW;
    const chestM = body(torsoLean, yaw, pitch);
    const headYaw = S.headYaw.to(clamp(relTravel * 0.8, -0.9, 0.9) * (1 - fallW), dt);
    // The head stays closer to level and looks ahead
    const headM = body(torsoLean * (1 - 0.5 * (1 - fallW)), headYaw, 0.12 + 0.6 * fallW);
    const { chest, neckBase, head, hips, shoulders } = trunk(pelvis, pelvisM, chestM, headM);

    // Knees bend forward and into the turn
    const legs = [0, 1].map(k => {
      const side = k === 0 ? 1 : -1;
      const hint = norm([edge * 0.3 + side * 0.04 * (1 - fallW) - side * wedge * 1.2, 0.0, 1]);
      const [knee, ankle] = twoBone(hips[k], ankles[k], B.thigh, B.shin, hint);
      return { hip: hips[k], knee, ankle };
    });

    const arms = [0, 1].map(k => this._arm(k, i, { chestM, shoulders, pelvis, edge, fallW, airW, wob, shakeA, wind, swing, dt, B }));

    this.out = {
      skis, pelvis: { p: pelvis, m: pelvisM }, chest: { p: chest, m: chestM }, head: { p: head, m: headM },
      neck: [neckBase, head], spine: [pelvis, chest], legs, arms,
      lean, edge, fall: fallW,
    };
    return this.out;
  }

  // On the snow the physics says how far the legs are bent. In the air the knees come up, then the legs stretch out
  // just before landing
  _leg(i, dt) {
    const S = this.s.leg;
    if (i.airborne) { S.to(-0.13 + 0.24 * smooth(1 - (i.land ?? 1) / REACH), dt); this.gap = S.x - i.leg; return S.x; }
    this.gap *= Math.exp(-14 * dt);
    S.snap(i.leg + this.gap);
    return S.x;
  }

  _arm(k, i, c) {
    const side = k === 0 ? 1 : -1, B = c.B, P = this.poles[k], dt = c.dt;
    // In front, wide apart and at waist height
    let hand = add(c.pelvis, mv(c.chestM, [side * NEUTRAL_HAND[0], NEUTRAL_HAND[1], NEUTRAL_HAND[2]]));
    if (i.tuck > 0.05) { // hands together in front of the knees
      const th = add(c.pelvis, mv(c.chestM, [side * 0.12, 0.42, 0.40]));
      hand = lerp(hand, th, clamp(i.tuck, 0, 1));
    }
    if (c.airW > 0.01) hand = add(hand, mul([side * 0.18, 0.12, -0.05], c.airW)); // arms out for balance
    if (c.wind > 0.01) hand = add(hand, mv(c.chestM, mul([side * 0.03, -0.12, -0.3], c.wind))); // back while winding up for a jump
    if (Math.abs(c.swing) > 0.01) hand = add(hand, mul([side * 0.05, 0.3, 0.12], clamp(c.swing, -0.3, 1))); // and up with it
    if (c.wob > 0.01) hand = add(hand, mul([side * (0.32 + 0.1 * c.shakeA), 0.3 - side * 0.12 * c.shakeA, -0.12], c.wob));
    if (c.fallW > 0.01) hand = lerp(hand, add(c.pelvis, [side * 0.55, -0.25, 0.25]), c.fallW);

    // Plant the pole on the inside of a new turn. It stays where it was planted until it swings forward again
    const turnSide = i.edge > 0.14 ? 1 : i.edge < -0.14 ? -1 : 0;
    if (turnSide !== 0 && turnSide !== P.lastTurn && turnSide === side && i.speed > 3 && !i.airborne && !i.fallen && i.tuck < 0.5) {
      P.plant = 1; P.t = 0;
      P.tipW = this._toWorld(i, [side * 0.42, 0.0, 0.55]);
    }
    if (i.pushed && !i.fallen) { // both poles, ahead of the boots
      P.plant = 1; P.t = 0;
      P.tipW = this._toWorld(i, [side * 0.38, 0.0, 0.35]);
    }
    if (turnSide !== 0) P.lastTurn = turnSide;

    let tip;
    const poleDirNeutral = norm(mv(c.chestM, [side * (0.12 + 0.34 * i.tuck), -1.0, -0.62 - 0.6 * i.tuck]));
    if (P.plant > 0 && P.tipW) {
      P.t += dt;
      const tipL = this._toLocal(i, P.tipW);
      tip = tipL;
      const onPole = add(tipL, mul(norm(sub(hand, tipL)), B.pole));
      const w = Math.min(P.t / 0.06, 1) * P.plant;
      hand = lerp(hand, onPole, w);
      const back = -norm(sub(tipL, hand))[2]; // more than 0 once the tip is behind the hand
      if (P.t > 0.55 || back > 0.55 || len(sub(tipL, [0, 0, 0])) > 2.2 || i.fallen) P.plant = 0;
    }
    if (P.plant <= 0) {
      let d = poleDirNeutral;
      // Keep the tip above the snow
      if (hand[1] + d[1] * B.pole < 0.06) {
        const dy = (0.06 - hand[1]) / B.pole;
        const hz = Math.sqrt(Math.max(1 - dy * dy, 0) / Math.max(d[0] * d[0] + d[2] * d[2], 1e-6));
        d = [d[0] * hz, dy, d[2] * hz];
      }
      tip = add(hand, mul(d, B.pole));
    }
    const sh = c.shoulders[k];
    const elbowHint = mv(c.chestM, [side * 0.8, -0.4, -0.6]);
    const [elbow, handR] = twoBone(sh, hand, B.upperArm, B.forearm, elbowHint);
    // If the hand can't reach, the pole moves with it
    const off = sub(handR, hand);
    return { shoulder: sh, elbow, hand: handR, tip: add(tip, P.plant > 0 ? [0, 0, 0] : off) };
  }

  _toWorld(i, p) { const r = i.root; return add(i.pos, add(add(mul(r.l, p[0]), mul(r.u, p[1])), mul(r.f, p[2]))); }
  _toLocal(i, w) { const r = i.root, d = sub(w, i.pos); return [dot(d, r.l), dot(d, r.u), dot(d, r.f)]; }
}
