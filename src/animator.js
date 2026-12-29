/**
 * Connects the simulation to the animation.
 *
 * @module
 */

import { SkierPose, rootBasis } from "./pose.js";
import { bonesOf } from "./bones.js";

/**
 * How to draw the skier in one frame.
 *
 * @typedef {object} Frame
 * @property {number[]} position Where the skier is: x east, y north and z up.
 * @property {import("./pose.js").Root} root The skier's axes: left, up and forward.
 * @property {import("./pose.js").Pose} pose The joints, in those axes.
 * @property {Record<string, import("./bones.js").Bone>} bones The bones, in those axes.
 */

const TIP = 0.85; // m from the boot to each end of the ski
const DROOP = 0.35; // m the snow can fall away under a tip before the ski stops following it
const EVEN_OUT = 0.35; // s before landing when the skis start to line up with the snow

/** Animates one skier. */
export class SkierAnimator {
  /** @param {import("./terrain.js").Terrain} terrain The same one the simulation uses. */
  constructor(terrain) {
    this.terrain = terrain;
    this.solver = new SkierPose();
    this.reset();
  }

  /** Forgets how the skier was moving. Call it after you reset the simulation. */
  reset() {
    this.solver.reset();
    /** @type {number[] | null} */ this.normal = null;
    this.wasAirborne = false;
    this.jumps = 0; this.pushes = 0;
  }

  /**
   * Call it once a frame, after the simulation.
   *
   * @param {import("./sim.js").SkierState} state
   * @param {import("./controls.js").Controls} controls The ones you gave the simulation.
   * @param {number} dt Seconds since the last frame.
   * @returns {Frame}
   */
  update(state, controls, dt) {
    const { x, y, z, vx, vy, heading, airborne, fallen } = state;
    const [ground, hx, hy] = this.terrain.sample(x, y);
    const [want, land] = airborne ? this._inAir(state, ground, hx, hy) : [this._onSnow(state, hx, hy), 0.0];
    if (!this.normal) this.normal = want;
    const k = 1 - Math.exp(-(airborne ? 9 : 40) * dt), mixed = this.normal.map((v, i) => v + (want[i] - v) * k);
    const size = Math.hypot(...mixed);
    this.normal = mixed.map(v => v / size);

    const landed = this.wasAirborne && !airborne ? state.landingImpact : 0.0;
    this.wasAirborne = airborne;
    const sprung = state.jumps > this.jumps, pushed = state.pushes > this.pushes;
    this.jumps = state.jumps; this.pushes = state.pushes;

    const position = [x, y, z], root = rootBasis(heading, this.normal);
    const pose = this.solver.update({
      dt, root, pos: position, heading, speed: state.speed, travel: Math.atan2(vy, vx), fallLine: Math.atan2(-hy, -hx),
      edge: state.edgeAngle, lean: state.leanRequired, gLoad: state.gLoad, leg: state.leg, balance: state.balance,
      airborne, fallen, landed, sprung, pushed, land, tuck: controls.tuck ?? 0, brake: controls.brake ?? 0, crouch: controls.crouch ?? 0,
    });
    return { position, root, pose, bones: bonesOf(pose) };
  }

  // The skis rest on the snow at their tips and tails, not just under the boots
  _onSnow({ x, y, z, heading }, hx, hy) {
    const fx = Math.cos(heading), fy = Math.sin(heading), climb = hx * fx + hy * fy;
    const under = d => Math.max(this.terrain.sample(x + fx * d, y + fy * d)[0], z + climb * d - DROOP);
    const more = (under(TIP) - under(-TIP)) / (2 * TIP) - climb, gx = hx + more * fx, gy = hy + more * fy, n = Math.hypot(gx, gy, 1);
    return [-gx / n, -gy / n, 1 / n];
  }

  // The skis follow the flight, then line up with the snow just before landing
  _inAir({ z, vx, vy, vz }, ground, hx, hy) {
    const g = 9.81, sink = hx * vx + hy * vy - vz, land = (Math.sqrt(Math.max(0, sink * sink + 2 * g * Math.max(0, z - ground))) - sink) / g;
    const flat = Math.hypot(vx, vy) || 1, pitch = Math.min(0.35, Math.max(-0.6, vz / flat)), n = Math.hypot(1, pitch);
    const flight = [-pitch * vx / flat / n, -pitch * vy / flat / n, 1 / n], s = Math.hypot(hx, hy, 1), snow = [-hx / s, -hy / s, 1 / s];
    const near = Math.min(1, Math.max(0, 1 - land / EVEN_OUT));
    return /** @type {[number[], number]} */ ([flight.map((v, i) => v + (snow[i] - v) * near), land]);
  }
}
