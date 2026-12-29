/**
 * Everything you can tune: the skier, the skis and the snow.
 *
 * Units are meters, kilograms and seconds. Names ending in `Deg` are in degrees.
 *
 * Definitions:
 * - Sidecut radius: the radius of the curve cut into a ski's side. A smaller radius makes tighter turns.
 * - Drag area: how much air something catches, as its drag coefficient times its frontal area.
 *
 * @module
 */

/** What the ground is covered with. The numbers match the surface codes in `ski-terrain` exports. */
export const SURFACE = Object.freeze({ OFF_TRAIL: 0, GROOMED: 1, UNGROOMED: 2, TREES: 3, OUT_OF_BOUNDS: 255 });

const rad = degrees => degrees * Math.PI / 180;

/**
 * How one kind of snow skis.
 *
 * @typedef {object} Snow
 * @property {number} mu Friction along the ski.
 * @property {number} sink Extra friction from plowing through soft snow. It fades as you speed up and float.
 * @property {number} drag Resistance that grows with the square of speed, in N per (m/s)².
 * @property {number} hold How well an edge grips, where 1 is firm groomed snow.
 * @property {number} safeSpeed Above this speed, in m/s, the chatter alone will eventually knock you over.
 */

/** @typedef {"OFF_TRAIL" | "GROOMED" | "UNGROOMED" | "TREES" | "OUT_OF_BOUNDS"} SurfaceName */

/** @type {Readonly<Record<SurfaceName, Readonly<Snow>>>} */
export const DEFAULT_SNOW = Object.freeze({
  OFF_TRAIL: { mu: 0.06, sink: 0.08, drag: 0.8, hold: 0.7, safeSpeed: 17.0 },
  GROOMED: { mu: 0.05, sink: 0.0, drag: 0.0, hold: 1.0, safeSpeed: 30.0 },
  UNGROOMED: { mu: 0.06, sink: 0.02, drag: 0.3, hold: 0.85, safeSpeed: 21.0 },
  TREES: { mu: 0.07, sink: 0.08, drag: 3.0, hold: 0.6, safeSpeed: 8.0 },
  OUT_OF_BOUNDS: { mu: 0.06, sink: 0.08, drag: 0.8, hold: 0.7, safeSpeed: 17.0 },
});

export const DEFAULTS = Object.freeze({
  // The skier and the air
  mass: 80.0, // kg, with gear
  g: 9.81, // gravity, m/s²
  rhoAir: 1.2, // air density, kg/m³
  cdaUpright: 0.6, // drag area standing up, m²
  cdaTuck: 0.25, // in a tuck
  cdaFallen: 0.8, // sliding after a fall

  // Edging and carving
  sidecutRadius: 15.0, // m
  maxEdgeAngleDeg: 65.0, // how far the skis tip at full edge
  edgeTimeConstant: 0.12, // s, how quickly the skis tip toward the angle you ask for
  edgeEngageDeg: 15.0, // past this angle the edge is fully in the snow
  carveWiden: 1.35, // a real carved arc is this much wider than the sidecut alone predicts
  edgeBendDeg: 45.0, // at this angle the ski is bent all the way into its arc
  carveSlipLockDeg: 6.0, // slip sideways more than this and the ski stops following its arc
  carveGripShare: 0.9, // how much of the grip a carved turn may use

  // Steering with the legs while the skis are too flat to carve
  steerRate: 1.2, // rad/s
  steerShare: 0.8, // how much of that is left at speed
  steerSlipDeg: 10.0, // how far across your path you can steer
  steerSlowSpeed: 3.0, // m/s, full steering below this
  steerFastSpeed: 10.0, // m/s, and only `steerShare` of it above this

  // Grip and friction
  floatSpeed: 6.0, // m/s, where skis start to float in soft snow
  muFlatLateral: 0.15, // sideways friction of a flat ski
  maxGripRatio: 2.5, // the most sideways force an edge can hold, as a multiple of the load on it
  slipAngleSatDeg: 2.0, // the slip angle where the grip is nearly all used
  brakeMu: 0.35, // extra friction at full brake
  muFallen: 0.6, // friction while sliding after a fall

  // Twisting the skis
  pivotRateMax: 2.5, // rad/s
  pivotSlipMaxDeg: 85.0, // how far across your path you can twist them
  flatSkiTracking: 3.0, // 1/s, how fast a flat ski swings back to point where it's going

  // Pushing with the poles
  pushDv: 1.5, // m/s gained by one push from standing
  pushMaxSpeed: 8.0, // m/s, above this a push does nothing
  pushCooldown: 0.6, // s between pushes

  // Legs
  lookTime: 0.36, // s of ground ahead and behind that the legs smooth out
  legRate: 6.0, // 1/s, how fast the body settles back to its normal height
  legUp: 0.15, // m the knees extend into a dip
  legDown: 0.28, // m they fold over a bump
  legReach: 0.17, // m above normal height when the legs are straight
  legFold: 0.35, // m below it when they can't fold any further
  legStrength: 4.0, // the hardest the legs push, as a multiple of gravity
  crouchDepth: 0.28, // m, winding up for a jump

  // Jumping
  jumpPop: 2.8, // m/s off the snow from a normal stance
  jumpLoad: 1.2, // m/s more from a full crouch
  jumpLate: 0.15, // s after leaving a lip when a jump still counts
  jumpCooldown: 0.5, // s between jumps

  // Leaning over too far
  leanToleranceDeg: 30.0, // how much further than the turn can support, at speed
  leanToleranceSlowDeg: 60.0, // and at a crawl
  leanSlowSpeed: 3.0, // m/s
  leanFastSpeed: 7.0, // m/s
  leanCheckMinEdgeDeg: 10.0, // edge angles below this never count
  fallHoldTime: 0.5, // s of leaning too far before you fall

  // Losing your balance. `balance` in the state goes from 0 to 1, and at 1 you fall
  stability: 1.0, // scales everything that upsets you, 0 turns it off
  balanceRecovery: 2.5, // 1/s
  balanceRecoveryAir: 0.5, // 1/s
  tuckStability: 0.3, // a tuck raises the safe speed by this share
  joltSpeed: 4.5, // m/s, how fast the legs have to hit their limit for a jolt of `joltKick`
  joltKick: 0.8,
  skidFreeDeg: 15.0, // skidding at less than this angle is free
  skidRefSpeed: 20.0, // m/s
  skidGain: 3.0, // 1/s

  // Landing and crashing
  landingImpactLimit: 7.0, // m/s into the snow
  landingCrossFreeDeg: 15.0, // how far across your path the skis can be when you land
  landingCrossGain: 1.5,
  treeCrashSpeed: 5.5, // m/s
});

/** @typedef {typeof DEFAULTS} Defaults */
/** @typedef {{ -readonly [K in keyof Defaults]?: number } & { snow?: Partial<Record<SurfaceName, Partial<Snow>>> }} ParamOverrides */

// Tells TypeScript that every default is also a property
const Settings = /** @type {new () => { -readonly [K in keyof Defaults]: number }} */ (class {});

/**
 * One skier's settings. Start from the defaults and change what you need:
 *
 *     new SkierParams({ mass: 65, sidecutRadius: 12, snow: { GROOMED: { mu: 0.03 } } })
 */
export class SkierParams extends Settings {
  /** @param {ParamOverrides} [overrides] */
  constructor(overrides = {}) {
    super();
    const { snow = {}, ...rest } = overrides;
    for (const name of Object.keys(rest)) if (!(name in DEFAULTS)) throw new Error(`Unknown parameter: ${name}`);
    Object.assign(this, DEFAULTS, rest);
    /** @type {Record<number, Snow>} By surface code. */
    this.snow = {};
    for (const [name, code] of Object.entries(SURFACE)) this.snow[code] = { ...DEFAULT_SNOW[name] };
    this.setSnow(snow);
  }

  /**
   * Changes the snow, even in the middle of a run. What you leave out stays as it is.
   *
   * @param {Partial<Record<SurfaceName, Partial<Snow>>>} snow Your own numbers, or the result of `snowConditions`.
   */
  setSnow(snow) {
    for (const [name, change] of Object.entries(snow)) {
      if (!(name in SURFACE)) throw new Error(`Unknown surface: ${name}`);
      Object.assign(this.snow[SURFACE[name]], change);
    }
    return this;
  }

  get maxEdgeAngle() { return rad(this.maxEdgeAngleDeg); }
  get edgeEngage() { return rad(this.edgeEngageDeg); }
  get edgeBend() { return rad(this.edgeBendDeg); }
  get steerSlip() { return rad(this.steerSlipDeg); }
  get pivotSlipMax() { return rad(this.pivotSlipMaxDeg); }
  get carveSlipLock() { return rad(this.carveSlipLockDeg); }
  get slipAngleSat() { return rad(this.slipAngleSatDeg); }
  get leanCheckMinEdge() { return rad(this.leanCheckMinEdgeDeg); }
  get skidFree() { return rad(this.skidFreeDeg); }
  get landingCrossFree() { return rad(this.landingCrossFreeDeg); }

  /**
   * How much further you can lean than the turn supports, in radians.
   *
   * @param {number} speed In m/s.
   */
  leanToleranceAt(speed) {
    const span = Math.max(this.leanFastSpeed - this.leanSlowSpeed, 1e-6);
    const x = Math.min(Math.max((speed - this.leanSlowSpeed) / span, 0.0), 1.0);
    const w = x * x * (3.0 - 2.0 * x);
    return rad(this.leanToleranceSlowDeg + (this.leanToleranceDeg - this.leanToleranceSlowDeg) * w);
  }

  /**
   * How far the ski is bent into its arc, from 0 to 1.
   *
   * @param {number} edge Edge angle in radians.
   */
  bend(edge) {
    const x = Math.min(Math.abs(edge) / this.edgeBend, 1.0);
    return x * x * (3.0 - 2.0 * x);
  }

  /**
   * The radius of the arc the ski carves, in meters.
   *
   * @param {number} edge Edge angle in radians.
   */
  carveRadius(edge) {
    return this.carveWiden * this.sidecutRadius * Math.cos(edge) / Math.max(this.bend(edge), 1e-6);
  }
}
