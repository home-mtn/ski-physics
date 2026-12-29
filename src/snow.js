/**
 * How the weather changes the snow, from ice to deep powder.
 *
 * @module
 */

import { DEFAULT_SNOW } from "./params.js";

/** @typedef {import("./params.js").Snow} Snow */
/** @typedef {import("./params.js").SurfaceName} SurfaceName */

/**
 * - `packed`: firm, dry snow. On the trails, this is the default snow
 * - `packedPowder`: packed, with a little loose snow on top
 * - `powder`: fresh and deep
 * - `manmade`: dense snow from snow guns
 * - `icy`: fast, and hard to hold an edge on. Off trail it's a crust that breaks
 * - `spring`: soft and slow on the trails, firm and smooth off them
 * - `wet`: rained on, with the most friction
 * - `thin`: barely covered
 *
 * @typedef {"packed" | "packedPowder" | "powder" | "manmade" | "icy" | "spring" | "wet" | "thin"} Condition
 */

// These multiply the plain snow's numbers, except drag on the trails, which is added
const TRAIL = {
  packed: {}, packedPowder: { drag: 0.03, safeSpeed: 1.05 }, powder: { drag: 0.22, hold: 0.92 }, manmade: { hold: 0.9 },
  icy: { mu: 0.8, hold: 0.77, safeSpeed: 0.95 }, spring: { mu: 1.2, drag: 0.12, hold: 0.9 }, wet: { mu: 1.3, drag: 0.1, hold: 0.85 },
  thin: { mu: 1.2, hold: 0.85, safeSpeed: 0.9 },
};
// Grooming breaks up ice, so it's worse where nobody has groomed
const UNGROOMED = { ...TRAIL, icy: { mu: 0.7, hold: 0.62, safeSpeed: 0.92 } };
// Off the trails. Conditions that aren't here only depend on how much fresh snow there is
const WILD = {
  icy: { mu: 0.9, sink: 0.7, drag: 0.7, hold: 0.8, safeSpeed: 0.8 }, spring: { mu: 1.1, sink: 0.4, drag: 0.6, hold: 1.2, safeSpeed: 1.15 },
  wet: { mu: 1.3, sink: 1.2, hold: 0.9, safeSpeed: 0.9 },
};

/**
 * Works out how every surface skis today. Pass the result to `new SkierParams({ snow })`, or to `params.setSnow`
 * while skiing.
 *
 * @param {object} [day]
 * @param {Condition} [day.condition]
 * @param {number} [day.temperature] In °C. Skis slow down as it gets colder than -4.
 * @param {number} [day.fresh] Snow that fell in the last few days, in cm. More than 30 makes no difference.
 * @param {Readonly<Record<SurfaceName, Readonly<Snow>>>} [plain] How the surfaces ski on a plain day.
 * @returns {Record<SurfaceName, Snow>}
 */
export function snowConditions({ condition = "packed", temperature = -4, fresh = 0 } = {}, plain = DEFAULT_SNOW) {
  if (!Object.hasOwn(TRAIL, condition)) throw new Error(`Unknown condition: ${condition}. Use one of ${Object.keys(TRAIL).join(", ")}.`);
  const cold = Math.min(1.6, 1 + 0.045 * Math.max(0, -4 - temperature)), deep = Math.min(1, Math.max(0, fresh) / 30);
  const trail = (/** @type {Readonly<Snow>} */ s, change) => ({
    mu: s.mu * (change.mu ?? 1) * cold, sink: s.sink * (1 + deep), drag: s.drag * (1 + 0.5 * deep) + (change.drag ?? 0),
    hold: s.hold * (change.hold ?? 1), safeSpeed: s.safeSpeed * (change.safeSpeed ?? 1),
  });
  const wild = (/** @type {Readonly<Snow>} */ s, change = WILD[condition] ?? {}) => ({
    mu: s.mu * (change.mu ?? 1) * cold, sink: s.sink * (change.sink ?? 0.8 + 0.6 * deep), drag: s.drag * (change.drag ?? 0.85 + 0.45 * deep),
    hold: s.hold * (change.hold ?? 1 + 0.12 * deep), safeSpeed: s.safeSpeed * (change.safeSpeed ?? 1 + 0.15 * deep),
  });
  return {
    GROOMED: trail(plain.GROOMED, TRAIL[condition]), UNGROOMED: trail(plain.UNGROOMED, UNGROOMED[condition]),
    OFF_TRAIL: wild(plain.OFF_TRAIL), TREES: wild(plain.TREES), OUT_OF_BOUNDS: wild(plain.OUT_OF_BOUNDS),
  };
}
