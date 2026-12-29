/**
 * The skier as a physics simulation.
 *
 * The skier is a point mass on two legs over one ski, and the ski has its own heading. Tip the ski on edge and
 * its curved side pulls it around an arc. Ask for more than the edge can hold and it skids. The legs soak up
 * bumps, push off for jumps and take the landing. Lean, skid or land badly enough and the skier falls.
 *
 * x is east, y is north and z is up, in meters. Angles are in radians. A heading of 0 faces east and grows
 * counterclockwise, so left turns are positive.
 *
 * Definitions:
 * - Edge angle: how far the skis are tipped onto their sides.
 * - Slip angle: the angle between where the skis point and where they're going.
 * - g-load: how heavy you feel, as a multiple of your weight.
 * - Normal: the direction straight out of the snow.
 *
 * @module
 */

import { SURFACE } from "./params.js";

/**
 * Why the skier fell, or an empty string.
 *
 * - `speed`: too fast for the snow
 * - `terrain`: thrown by a bump
 * - `skid`: skidding too hard, too fast
 * - `balance`: landed with the skis crossways, or too hard for the legs
 * - `landing`: hit the snow too hard to stay up at all
 * - `overlean`: leaned over further than the turn could support
 * - `trees`: skied into the trees
 *
 * @typedef {"" | "speed" | "terrain" | "skid" | "balance" | "landing" | "overlean" | "trees"} FallReason
 */

/**
 * Where the skier is, how they're moving and what the snow is doing to them.
 *
 * @typedef {object} SkierState
 * @property {number} t Seconds since the last reset.
 * @property {number} x
 * @property {number} y
 * @property {number} z The height of the skis.
 * @property {number} vx Velocity, in m/s.
 * @property {number} vy
 * @property {number} vz
 * @property {number} speed In m/s.
 * @property {number} heading Where the skis point.
 * @property {number} edgeAngle Positive on the left edges.
 * @property {number} edgeCmd The edge angle the controls asked for.
 * @property {number} slipAngle
 * @property {number} leanRequired How far the body has to lean to balance the turn.
 * @property {number} overlean How much further than that the skis are tipped over.
 * @property {number} overleanTimer Seconds spent leaning too far.
 * @property {number} leg How far the body is above its normal height over the skis, in meters. Negative is crouched.
 * @property {number} balance 0 is steady. At 1 the skier falls.
 * @property {boolean} airborne
 * @property {number} airtime Total seconds in the air since the last reset.
 * @property {number} jumps How many jumps since the last reset. Riding off a drop doesn't count.
 * @property {number} pushes How many pushes with the poles.
 * @property {number} landingImpact How fast the skier hit the snow on the last landing, in m/s.
 * @property {boolean} fallen
 * @property {FallReason} fallReason
 * @property {boolean} outOfBounds The skier left the terrain and has stopped.
 * @property {number} surface One of the codes in `SURFACE`.
 * @property {number} slope Steepness of the ground.
 * @property {number} gLoad
 * @property {number} normalForce How hard the snow pushes up, in N.
 * @property {number} latForce The most the edge can push sideways right now, in N.
 * @property {number} longForce Friction along the skis, in N.
 * @property {number} dragForce Air and soft snow, in N.
 * @property {number} gripRatio Sideways grip, as a multiple of the load.
 * @property {number} gripUse How much of it is in use, from 0 to 1.
 * @property {number} carveRadius Radius of the arc the ski wants, in meters. 0 when flat.
 * @property {number} carveEngage How far the edge is in the snow, from 0 to 1.
 * @property {number} carveGroove 1 while the ski follows its own track, less as it skids.
 * @property {number} yawCarve How fast the skis turn because of the carve, in rad/s.
 * @property {number} yawPivot Because of the pivot control.
 * @property {number} yawSteer Because the legs steer them.
 * @property {number} yawTrack Because flat skis swing back to where they're going.
 * @property {number} pathCurvature 1 / the radius of the path, in 1/m.
 * @property {number} legPush How hard the legs push on the snow, as a multiple of gravity.
 * @property {number[]} accel Acceleration in x, y and z, in m/s².
 */

/** @typedef {import("./controls.js").Controls} Controls */

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const smoothstep = x => (x <= 0.0 ? 0.0 : x >= 1.0 ? 1.0 : x * x * (3.0 - 2.0 * x));
const copysign = (a, b) => (b < 0 || Object.is(b, -0) ? -Math.abs(a) : Math.abs(a));
const NEAR_90 = 89.0 * Math.PI / 180;

// Zero in the air
const ON_SNOW = ["gripRatio", "gripUse", "latForce", "longForce", "dragForce", "carveEngage", "carveGroove", "yawCarve",
  "yawPivot", "yawSteer", "yawTrack", "carveRadius", "overlean", "legPush"];

// How much each of the three spots ahead and behind counts next to the one you're on (a raised cosine), and how
// many steps pass before looking again
const LOOK_WEIGHTS = [0.8535533905932737, 0.5, 0.14644660940672624], LOOK_EVERY = 4;

const LONGEST_STEP = 1 / 200; // s

/** Simulates one skier. */
export class SkierSim {
  /**
   * @param {import("./terrain.js").Terrain} terrain
   * @param {import("./params.js").SkierParams} params
   */
  constructor(terrain, params) {
    this.terrain = terrain;
    this.params = params;
    /** @type {SkierState} */
    this.state = /** @type {any} */ ({});
    this.reset(0, 0, 0);
  }

  /**
   * Puts the skier somewhere, upright.
   *
   * @param {number} x
   * @param {number} y
   * @param {number} heading
   * @param {number} [speed] In m/s.
   * @param {number} [dropHeight] Meters above the snow.
   * @returns {SkierState}
   */
  reset(x, y, heading, speed = 0.0, dropHeight = 0.0) {
    const [h, hx, hy, hxx, hxy, hyy] = this.terrain.sample(x, y);
    this.x = x; this.y = y; this.z = h + Math.max(0.0, dropHeight);
    this.psi = heading;
    this.theta = 0.0; // edge angle
    const c = Math.cos(heading), s = Math.sin(heading), climb = hx * c + hy * s, n = Math.sqrt(1.0 + climb * climb);
    this.vx = speed * c / n; this.vy = speed * s / n; this.vz = speed * climb / n;
    this.grad = [hx, hy]; this.hess = [hxx, hxy, hyy];
    this.t = 0.0;
    this.airborne = dropHeight > 0.0;
    this.fallen = false; /** @type {FallReason} */ this.fallReason = "";
    this.outOfBounds = false;
    this.overleanTimer = 0.0; this.pushTimer = 0.0; this.jumpTimer = 0.0;
    this.balance = 0.0;
    this.kicks = [0.0, 0.0]; // sudden upsets still to count: from the terrain, from a landing
    this.upsets = [0.0, 0.0, 0.0, 0.0]; // where the balance error came from: speed, terrain, skid, landing
    this.leg = 0.0; this.legV = 0.0;
    this.pushA = 0.0; this.popLeft = 0.0; // a jump underway: how hard the legs push, and the speed still to gain
    this.wound = 0.0; // how wound up they are for one, 0 to 1
    this.up = [0.0, 0.0, 1.0]; // the way the last takeoff pointed
    this.look = [0.0, 0.0, 0.0, 0.0]; this.lookIn = 0;
    this.sinceAir = 1e3; this.aloft = dropHeight > 0.0 ? 1e3 : 0.0; // s on the snow, s in the air
    this.airtime = 0.0; this.landingImpact = 0.0; this.jumps = 0; this.pushes = 0;
    this.surface = this.terrain.surfaceType(x, y);
    this.edgeCmd = 0.0;
    this.diag = { normalForce: this.params.mass * this.params.g / Math.sqrt(1 + hx * hx + hy * hy), slipAngle: 0.0, leanRequired: 0.0,
      gLoad: 1.0, pathCurvature: 0.0, accel: [0, 0, 0], slope: Math.atan(Math.hypot(hx, hy)) };
    for (const k of ON_SNOW) this.diag[k] = 0.0;
    return this._snapshot();
  }

  /**
   * Moves the skier forward by any length of time, in as many small steps as it takes. Call it once a frame.
   *
   * To get the same run every time on every computer, call {@link step} with a fixed `dt` instead.
   *
   * @param {Controls} controls
   * @param {number} seconds
   * @returns {SkierState} The same object every time, updated in place.
   */
  advance(controls, seconds) {
    if (!(seconds > 0.0)) return this.state;
    const n = Math.ceil(seconds / LONGEST_STEP - 1e-9);
    this.step(controls, seconds / n);
    if (n > 1) {
      const held = controls.jump ? { ...controls, jump: false } : controls; // one press, one jump
      for (let i = 1; i < n; i++) this.step(held, seconds / n);
    }
    return this.state;
  }

  /**
   * Moves the skier forward by one step.
   *
   * @param {Controls} controls
   * @param {number} dt In seconds. The physics was tuned at 1/200, and longer steps get less accurate.
   * @returns {SkierState} The same object every time, updated in place.
   */
  step({ edge = 0.0, pivot = 0.0, tuck = 0.0, brake = 0.0, push = false, crouch = 0.0, jump = false }, dt) {
    const p = this.params;
    if (this.outOfBounds) { this.t += dt; return this._snapshot(); }
    const c = { pivot: clamp(pivot, -1.0, 1.0), tuck: clamp(tuck, 0.0, 1.0), brake: clamp(brake, 0.0, 1.0), push, crouch: clamp(crouch, 0.0, 1.0), jump };
    this.pushDv = [0.0, 0.0, 0.0];

    this.edgeCmd = this.fallen ? 0.0 : clamp(edge, -1.0, 1.0) * p.maxEdgeAngle;
    this.theta = this.edgeCmd + (this.theta - this.edgeCmd) * Math.exp(-dt / p.edgeTimeConstant);
    this.pushTimer = Math.max(0.0, this.pushTimer - dt);
    this.jumpTimer = Math.max(0.0, this.jumpTimer - dt);

    this.sinceAir = this.airborne ? 0.0 : this.sinceAir + dt;
    if (!this.airborne) this.aloft = 0.0;
    if (this.airborne) this._stepAir(c, dt); else this._stepGround(c, dt);

    this.t += dt;
    if (!this.airborne) {
      this.surface = this.terrain.surfaceType(this.x, this.y);
      if (this.surface === SURFACE.OUT_OF_BOUNDS) {
        this.outOfBounds = true;
        this.vx = this.vy = this.vz = 0.0;
      } else if (this.surface === SURFACE.TREES && !this.fallen && this._speed() > p.treeCrashSpeed) {
        this._fall("trees");
        this.vx *= 0.1; this.vy *= 0.1; this.vz *= 0.1;
      }
    }
    if (!this.fallen && !this.outOfBounds && p.stability > 0.0) this._updateBalance(c, dt);
    return this._snapshot();
  }

  _speed() { return Math.sqrt(this.vx * this.vx + this.vy * this.vy + this.vz * this.vz); }

  _fall(/** @type {FallReason} */ reason) { this.fallen = true; this.fallReason = reason; }

  // Speed, bumps, skids and bad landings upset the skier, and time settles them again
  _updateBalance(c, dt) {
    const p = this.params, v = this._speed();
    let chatter = 0.0, skid = 0.0, recovery = p.balanceRecoveryAir;
    if (!this.airborne) {
      recovery = p.balanceRecovery;
      const safe = (p.snow[this.surface] || p.snow[SURFACE.OFF_TRAIL]).safeSpeed * (1.0 + p.tuckStability * c.tuck);
      chatter = recovery * (v / safe) ** 4 * p.stability;
      skid = p.skidGain * Math.max(0.0, Math.abs(this.diag.slipAngle) - p.skidFree) * (v / p.skidRefSpeed) ** 2 * p.stability;
    }
    const thrown = this.kicks[0] * p.stability, landed = this.kicks[1] * p.stability;
    this.kicks = [0.0, 0.0];
    const decay = Math.exp(-recovery * dt), u = this.upsets;
    this.balance = (this.balance + thrown + landed + (chatter + skid) * dt) * decay;
    u[0] = (u[0] + chatter * dt) * decay; u[1] = (u[1] + thrown) * decay;
    u[2] = (u[2] + skid * dt) * decay; u[3] = (u[3] + landed) * decay;
    if (this.balance >= 1.0) this._fall(/** @type {FallReason[]} */ (["speed", "terrain", "skid", "balance"])[u.indexOf(Math.max(...u))]);
  }

  // Compares the ground just ahead and behind with a flat plane under the skis. Sets `look` to how far the average
  // is above that plane, how fast that's changing, how much it curves, and whether the ground drops away further
  // than the knees can follow (0 to 1), which means riding off it into the air
  _lookAhead(vx, vy, s) {
    const p = this.params, [hx, hy] = this.grad, [hxx, hxy, hyy] = this.hess, h0 = this.z, rise0 = hx * vx + hy * vy;
    const bend0 = hxx * vx * vx + 2.0 * hxy * vx * vy + hyy * vy * vy;
    let off = 0.0, rise = 0.0, bend = 0.0, all = 1.0, gap = 0.0;
    for (let i = 1; i <= 3; i++) {
      const w = LOOK_WEIGHTS[i - 1], t = p.lookTime * i / 3.0;
      for (let side = 1.0; side >= -1.0; side -= 2.0) {
        const tau = side * t, a = this.terrain.sample(this.x + vx * tau, this.y + vy * tau);
        const dz = a[0] - h0 - rise0 * tau;
        off += w * dz;
        if (side > 0.0) gap = Math.max(gap, (-dz - 0.5 * p.g * tau * tau) / s); // how far below a free fall the snow is
        rise += w * (a[1] * vx + a[2] * vy - rise0);
        bend += w * (a[3] * vx * vx + 2.0 * a[4] * vx * vy + a[5] * vy * vy - bend0);
        all += w;
      }
    }
    const knees = p.legReach + p.legDown;
    this.look = [off / (all * s), rise / (all * s), bend / (all * s), smoothstep((gap - 0.75 * knees) / knees)];
  }

  // The body follows the average of the ground and the knees take up the difference, as far as they go. `need` is
  // the push that would keep the body at the same height over the skis, in m/s². Returns the push the legs give
  _legs(need, crouch, dt) {
    const p = this.params, w = p.legRate;
    let f;
    if (this.pushA > 0.0) {
      f = Math.max(0.0, need + this.pushA);
      this.popLeft = Math.max(0.0, this.popLeft - (f - Math.max(0.0, need)) * dt);
    } else {
      const [off, rise, bend, ride] = this.look, most = off > 0.0 ? p.legUp : p.legDown;
      const soak = (1.0 - ride) * (1.0 - crouch); // legs that are wound up for a jump don't soak anything up
      const th = Math.tanh(off / most), give = 1.0 - th * th; // give: how much more the knees can take
      const at = soak * most * th - p.crouchDepth * crouch;
      f = need + soak * (give * bend - 2.0 * th * give * rise * rise / most) + w * w * (at - this.leg) + 2.0 * w * (soak * give * rise - this.legV);
      f = clamp(f, 0.0, p.legStrength * p.g);
      this.look[0] += rise * dt;
    }
    this.legV += (f - need) * dt;
    this.leg += this.legV * dt;
    if (this.leg < -p.legFold) { // fully folded, so the rest is a jolt
      this.kicks[this.sinceAir < 0.5 ? 1 : 0] += p.joltKick * (this.legV / p.joltSpeed) ** 2;
      this.leg = -p.legFold; this.legV = 0.0;
    }
    return f;
  }

  _stepGround(c, dt) {
    const p = this.params, m = p.mass, g = p.g, x = this.x, y = this.y;
    const [hx, hy] = this.grad, [hxx, hxy, hyy] = this.hess;
    const s = Math.sqrt(1.0 + hx * hx + hy * hy), nx = -hx / s, ny = -hy / s, nz = 1.0 / s; // the normal
    const vx = this.vx, vy = this.vy, vz = hx * vx + hy * vy, speed = Math.sqrt(vx * vx + vy * vy + vz * vz);

    // How hard the skier presses on the snow, in m/s²: gravity, plus what it takes to follow the ground's curve
    const need = (g + hxx * vx * vx + 2.0 * hxy * vx * vy + hyy * vy * vy) / s;
    let press;
    if (this.fallen) {
      press = Math.max(0.0, need);
      this.airborne = need < 0.0;
      this.vz = vz;
    } else {
      this.wound = Math.max(this.wound - dt / p.jumpLate, clamp(-this.leg / p.crouchDepth, 0.0, 1.0));
      if (c.jump && this.jumpTimer <= 0.0) {
        this.popLeft = p.jumpPop + p.jumpLoad * this.wound;
        this.pushA = this.popLeft * this.popLeft / (2.0 * Math.max(p.legReach - this.leg, 0.05));
        this.legV = Math.max(0.0, this.legV);
        this.jumpTimer = p.jumpCooldown; this.jumps++;
      }
      if (this.lookIn <= 0) { this._lookAhead(vx, vy, s); this.lookIn = LOOK_EVERY; }
      this.lookIn--;
      press = this._legs(need, c.crouch, dt);
      if (this.leg > p.legReach) { // the legs are straight and the body is still rising, so the skis leave the snow
        const up = this.legV + this.popLeft;
        this.vx = vx + up * nx; this.vy = vy + up * ny; this.vz = vz + up * nz;
        this.leg = p.legReach; this.pushA = 0.0; this.popLeft = 0.0; this.up = [nx, ny, nz];
        this.airborne = true;
      }
    }
    if (this.airborne) { this._stepAir(c, dt); return; }
    const snow = p.snow[this.surface] || p.snow[SURFACE.OFF_TRAIL];

    // Along the skis (t) and across them to the left (l), both lying on the snow
    const cos = Math.cos(this.psi), sin = Math.sin(this.psi), climb = hx * cos + hy * sin, tn = Math.sqrt(1.0 + climb * climb);
    const tx = cos / tn, ty = sin / tn, tz = climb / tn;
    const lx = ny * tz - nz * ty, ly = nz * tx - nx * tz, lz = nx * ty - ny * tx;

    // Gravity and drag
    const cda = this.fallen ? p.cdaFallen : p.cdaUpright + (p.cdaTuck - p.cdaUpright) * c.tuck;
    const k = 0.5 * p.rhoAir * cda + snow.drag;
    let vxs = vx + (need * nx - k * speed * vx / m) * dt, vys = vy + (need * ny - k * speed * vy / m) * dt;
    let vzs = hx * vxs + hy * vys;

    if (c.push && !this.fallen && this.pushTimer <= 0.0) {
      const along = vxs * tx + vys * ty + vzs * tz;
      const dv = p.pushDv * Math.max(0.0, 1.0 - Math.max(0.0, along) / p.pushMaxSpeed);
      if (dv > 0.0) {
        vxs += dv * tx; vys += dv * ty; vzs += dv * tz;
        this.pushDv = [dv * tx, dv * ty, dv * tz]; this.pushes++;
      }
      this.pushTimer = p.pushCooldown;
    }

    // Friction and grip. They can slow the skier to a stop but never push them backward
    let vLong = vxs * tx + vys * ty + vzs * tz, vLat = vxs * lx + vys * ly + vzs * lz;
    const jMax = press * dt;
    let slip = 0.0, ratio = 0.0, gripUse = 0.0, latShare = 0.0, longForce, side = 0.0; // side: the snow's push to the left, m/s²
    if (this.fallen) {
      const v = Math.hypot(vLong, vLat);
      if (v > 0.0) {
        const scale = Math.max(0.0, v - p.muFallen * jMax) / v;
        vLong *= scale; vLat *= scale;
      }
      longForce = p.muFallen * m * press;
    } else {
      const alpha = Math.atan2(Math.abs(vLat), Math.abs(vLong)), toward = vLat > 0.0 ? -1.0 : 1.0;
      slip = vLat !== 0.0 ? copysign(alpha, vLat) : 0.0;
      ratio = p.muFlatLateral;
      if (toward * this.theta > 0.0) ratio += snow.hold * Math.tan(Math.min(Math.abs(this.theta), NEAR_90));
      ratio = Math.min(ratio, p.maxGripRatio * snow.hold);
      gripUse = Math.tanh(alpha * snow.hold / p.slipAngleSat);
      latShare = ratio * gripUse;
      const jLat = Math.min(Math.abs(vLat), latShare * jMax);
      side = toward * jLat / dt;
      vLat -= copysign(jLat, vLat);
      const mu = snow.mu + snow.sink / (1.0 + (speed / p.floatSpeed) ** 2) + p.brakeMu * c.brake;
      const jLong = mu * Math.sqrt(jMax * jMax + jLat * jLat); // the turn presses the base into the snow too
      longForce = m * jLong / dt;
      vLong -= copysign(Math.min(Math.abs(vLong), jLong), vLong);
    }

    const vxn = vLong * tx + vLat * lx, vyn = vLong * ty + vLat * ly;
    this.x = x + vxn * dt; this.y = y + vyn * dt;
    const [h, ghx, ghy, gxx, gxy, gyy] = this.terrain.sample(this.x, this.y);
    this.z = h; this.grad = [ghx, ghy]; this.hess = [gxx, gxy, gyy];
    // The snow has tilted a little, so part of the body's up and down motion now points along it. That's how you
    // gain speed by pumping rollers
    const u = this.legV, gs = Math.sqrt(1.0 + ghx * ghx + ghy * ghy), mx = -ghx / gs, my = -ghy / gs, turn = nx * mx + ny * my + nz / gs;
    const kx = u * (nx - turn * mx), ky = u * (ny - turn * my);
    this.legV = u * turn;
    this.vx = vxn + kx; this.vy = vyn + ky;
    const vzn = ghx * vxn + ghy * vyn;
    this.vz = vzn + (ghx * kx + ghy * ky);

    let yawPivot = 0.0, yawCarve = 0.0, yawSteer = 0.0, yawTrack = 0.0, engage = 0.0, groove = 0.0, rCarve = 0.0;
    if (!this.fallen) {
      const th = this.theta, forward = copysign(1.0, vLong);
      // Twisting the skis gets harder the further across the path they are
      let room = 1.0;
      if (vLong > 0.0 && speed > 1.0) room = clamp((1.0 + copysign(1.0, c.pivot) * slip / p.pivotSlipMax) / 0.3, 0.0, 1.0);
      yawPivot = c.pivot * p.pivotRateMax * room;
      engage = smoothstep(Math.abs(th) / p.edgeEngage);
      groove = 1.0 / (1.0 + (slip * snow.hold / p.carveSlipLock) ** 4);
      if (th !== 0.0) {
        // The ski turns along the arc it's bent into, but never tighter than the edge can hold
        const into = copysign(1.0, th);
        rCarve = p.carveRadius(th);
        const grip = Math.min(p.muFlatLateral + snow.hold * Math.tan(Math.min(Math.abs(th), NEAR_90)), p.maxGripRatio * snow.hold);
        const held = Math.max(0.0, p.carveGripShare * grip * press - into * g * lz) / Math.max(speed, 0.5);
        yawCarve = into * forward * Math.min(groove * Math.abs(vLong) / rCarve, held);
      }
      if (this.edgeCmd !== 0.0) {
        // Until the skis are tipped enough to carve, the legs steer them into the turn. At a crawl they do all of it
        const into = copysign(1.0, this.edgeCmd), on = th * into, want = Math.min(Math.abs(this.edgeCmd) / p.edgeBend, 1.0);
        const slow = 1.0 - smoothstep((speed - p.steerSlowSpeed) / (p.steerFastSpeed - p.steerSlowSpeed));
        const free = on > 0.0 ? Math.max(slow, p.steerShare * (1.0 - p.bend(th))) : 1.0 - engage; // not while still on the other edge
        const left = clamp(1.0 + into * slip * Math.max(1.0, speed / p.steerFastSpeed) / p.steerSlip, 0.0, 1.0);
        yawSteer = into * forward * p.steerRate * want * free * left;
      }
      yawTrack = p.flatSkiTracking * slip * (1.0 - engage);
      const a = (yawPivot + yawCarve + yawSteer + yawTrack) * dt, ca = Math.cos(a), sa = Math.sin(a);
      this.psi = Math.atan2(ty * ca + ly * sa, tx * ca + lx * sa);
    }

    const ax = (vxn - vx - this.pushDv[0]) / dt, ay = (vyn - vy - this.pushDv[1]) / dt, az = (vzn - vz - this.pushDv[2]) / dt;
    const lean = press > 0.0 ? Math.atan(side / press) : 0.0, vv = vxn * vxn + vyn * vyn + vzn * vzn;
    const across = (vyn * az - vzn * ay) * nx + (vzn * ax - vxn * az) * ny + (vxn * ay - vyn * ax) * nz;
    Object.assign(this.diag, {
      normalForce: m * press, slipAngle: slip, leanRequired: lean, pathCurvature: vv > 1e-6 ? across / vv ** 1.5 : 0.0, accel: [ax, ay, az],
      gLoad: Math.sqrt(press * press + side * side + (longForce / m) ** 2) / g, slope: Math.atan(Math.hypot(ghx, ghy)),
      gripRatio: ratio, gripUse, latForce: latShare * m * press, longForce, dragForce: k * speed * speed,
      carveEngage: engage, carveGroove: groove, carveRadius: rCarve, yawCarve, yawPivot, yawSteer, yawTrack,
      overlean: this.theta ? copysign(1.0, this.theta) * (this.theta - lean) : 0.0, legPush: press / g,
    });

    if (!this.fallen) {
      const th = Math.abs(this.theta), supported = Math.max(0.0, copysign(1.0, this.theta) * lean);
      if (th > p.leanCheckMinEdge && th - supported > p.leanToleranceAt(Math.sqrt(vv))) {
        this.overleanTimer += dt;
        if (this.overleanTimer >= p.fallHoldTime) this._fall("overlean");
      } else this.overleanTimer = 0.0;
    }
  }

  _stepAir(c, dt) {
    const p = this.params;
    const cda = this.fallen ? p.cdaFallen : p.cdaUpright + (p.cdaTuck - p.cdaUpright) * c.tuck, k = 0.5 * p.rhoAir * cda / p.mass;
    let vx = this.vx, vy = this.vy, vz = this.vz;
    this.aloft += dt;
    this.wound = Math.max(0.0, this.wound - dt / p.jumpLate);
    if (c.jump && !this.fallen && this.jumpTimer <= 0.0 && this.aloft <= p.jumpLate) { // a moment late still counts
      const pop = p.jumpPop + p.jumpLoad * this.wound;
      vx += pop * this.up[0]; vy += pop * this.up[1]; vz += pop * this.up[2];
      this.jumpTimer = p.jumpCooldown; this.jumps++;
    }
    const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const ax = -k * speed * vx, ay = -k * speed * vy, az = -p.g - k * speed * vz;
    vx += ax * dt; vy += ay * dt; vz += az * dt;
    this.x += vx * dt; this.y += vy * dt; this.z += vz * dt;
    this.vx = vx; this.vy = vy; this.vz = vz;
    if (!this.fallen) this.psi += c.pivot * p.pivotRateMax * dt;
    this.airtime += dt;
    for (const name of ON_SNOW) this.diag[name] = 0.0;
    Object.assign(this.diag, { normalForce: 0.0, slipAngle: 0.0, leanRequired: 0.0, pathCurvature: 0.0, accel: [ax, ay, az], gLoad: k * speed * speed / p.g });
    const ground = this.terrain.sample(this.x, this.y);
    if (this.z <= ground[0]) this._land(ground);
  }

  _land(ground) {
    const [h, hx, hy, hxx, hxy, hyy] = ground;
    const p = this.params, s = Math.sqrt(1.0 + hx * hx + hy * hy), nx = -hx / s, ny = -hy / s, nz = 1.0 / s;
    const vn = this.vx * nx + this.vy * ny + this.vz * nz, impact = Math.max(0.0, -vn);
    this.vx -= vn * nx; this.vy -= vn * ny;
    this.z = h; this.vz = hx * this.vx + hy * this.vy;
    this.grad = [hx, hy]; this.hess = [hxx, hxy, hyy];
    this.airborne = false; this.landingImpact = impact;
    // The legs are stretched out when they meet the snow, and fold from there
    this.leg = p.legReach; this.legV = -impact; this.pushA = 0.0; this.popLeft = 0.0; this.wound = 0.0; this.lookIn = 0;
    this.surface = this.terrain.surfaceType(this.x, this.y);
    if (impact > p.landingImpactLimit && !this.fallen) this._fall("landing");
    // Skis that land across the path upset the balance. Backward is as good as forward
    const d = this.psi - Math.atan2(this.vy, this.vx), off = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    const r = Math.min(1.0, this._speed() / p.skidRefSpeed);
    this.kicks[1] += p.landingCrossGain * Math.max(0.0, Math.min(off, Math.PI - off) - p.landingCrossFree) * r * r;
  }

  _snapshot() {
    return Object.assign(this.state, {
      t: this.t, x: this.x, y: this.y, z: this.z, vx: this.vx, vy: this.vy, vz: this.vz, speed: this._speed(),
      heading: this.psi, edgeAngle: this.theta, edgeCmd: this.edgeCmd, overleanTimer: this.overleanTimer, leg: this.leg, balance: this.balance,
      airborne: this.airborne, airtime: this.airtime, jumps: this.jumps, pushes: this.pushes, landingImpact: this.landingImpact, fallen: this.fallen, fallReason: this.fallReason,
      outOfBounds: this.outOfBounds, surface: this.surface,
    }, this.diag);
  }
}
