/**
 * What the skier is trying to do, and a way to get it from a keyboard.
 *
 * @module
 */

/**
 * What the skier is doing at one moment. Leave out anything you don't need.
 *
 * @typedef {object} Controls
 * @property {number} [edge] Tip the skis to turn: 1 is hard left, -1 is hard right.
 * @property {number} [pivot] Twist the skis without tipping them: 1 is left, -1 is right.
 * @property {number} [tuck] 0 is standing, 1 is a full tuck.
 * @property {number} [brake] 0 to 1.
 * @property {boolean} [push] Push with the poles.
 * @property {number} [crouch] 0 to 1, winding up for a jump.
 * @property {boolean} [jump] True on the step you jump, and false again after it.
 */

/**
 * Which keys are down.
 *
 * @typedef {object} Held
 * @property {boolean} [left]
 * @property {boolean} [right]
 * @property {boolean} [pivotLeft]
 * @property {boolean} [pivotRight]
 * @property {boolean} [tuck]
 * @property {boolean} [brake]
 * @property {boolean} [push]
 * @property {boolean} [jump] Hold it to crouch. Letting go jumps.
 * @property {boolean} [fine] Makes left, right and the pivots more gentle.
 */

function approach(value, target, rate, dt) {
  const step = rate * dt;
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}
const axis = (negative, positive) => (positive ? 1.0 : 0.0) - (negative ? 1.0 : 0.0);
const copysign = (a, b) => (b < 0 || Object.is(b, -0) ? -Math.abs(a) : Math.abs(a));

/** Turns keys, which are either up or down, into controls that move smoothly. */
export class KeyboardControls {
  /** @param {Partial<typeof KeyboardControls.RATES>} [rates] How fast each control moves, per second. */
  constructor(rates = {}) {
    this.rates = { ...KeyboardControls.RATES, ...rates };
    this.reset();
  }

  static RATES = {
    edge: 2.5, edgeReturn: 6.0, pivot: 5.0, pivotReturn: 8.0, tuck: 4.0, tuckReturn: 4.0,
    brake: 4.0, brakeReturn: 6.0, crouch: 3.0, fine: 0.4,
  };

  reset() {
    this.edge = 0.0; this.pivot = 0.0; this.tuck = 0.0; this.brake = 0.0; this.crouch = 0.0;
    this.wasJump = false;
  }

  /**
   * @param {Held} held
   * @param {number} dt Seconds since the last call.
   * @returns {Required<Controls>}
   */
  update(held, dt) {
    const r = this.rates, fine = held.fine ? r.fine : 1.0;
    const edge = axis(held.right, held.left), pivot = axis(held.pivotRight, held.pivotLeft);
    this.edge = approach(this.edge, edge, edge !== 0.0 ? r.edge * fine : r.edgeReturn, dt);
    this.pivot = approach(this.pivot, pivot, pivot !== 0.0 ? r.pivot * fine : r.pivotReturn, dt);
    this.tuck = approach(this.tuck, held.tuck ? 1.0 : 0.0, held.tuck ? r.tuck : r.tuckReturn, dt);
    this.brake = approach(this.brake, held.brake ? 1.0 : 0.0, held.brake ? r.brake : r.brakeReturn, dt);
    const jump = this.wasJump && !held.jump;
    this.wasJump = !!held.jump;
    this.crouch = held.jump ? approach(this.crouch, 1.0, r.crouch, dt) : 0.0;
    return { edge: this.edge, pivot: this.pivot, tuck: this.tuck, brake: this.brake, push: !!held.push, crouch: this.crouch, jump };
  }
}

/**
 * Holds the edge back so the skier doesn't lean over further than the turn can support. Without it, holding
 * down a key at low speed tips you over.
 *
 * @param {number} edge The edge you want, from -1 to 1.
 * @param {import("./sim.js").SkierState} state The state after the last step.
 * @param {import("./params.js").SkierParams} params
 * @returns {number} The edge to use.
 */
export function assistEdge(edge, state, params) {
  if (edge === 0.0 || state.fallen) return edge;
  const margin = 8.0 * Math.PI / 180;
  const lean = Math.max(0.0, copysign(1.0, edge) * state.leanRequired); // the last turn's lean doesn't help this one
  const cap = Math.max(lean + params.leanToleranceAt(state.speed) - margin, params.leanCheckMinEdge);
  return copysign(Math.min(Math.abs(edge), Math.min(1.0, cap / params.maxEdgeAngle)), edge);
}
