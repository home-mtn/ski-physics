export { SURFACE, DEFAULTS, DEFAULT_SNOW, SkierParams } from "./params.js";
export { snowConditions } from "./snow.js";
export { KeyboardControls, assistEdge } from "./controls.js";
export { SplineTerrain, FunctionTerrain, decodeTerrain, loadTerrain } from "./terrain.js";
export { SkierSim } from "./sim.js";
export { SkierAnimator } from "./animator.js";
export { BODY, SkierPose, rootBasis } from "./pose.js";
export { BONES, bonesOf } from "./bones.js";

/** @typedef {import("./params.js").Snow} Snow */
/** @typedef {import("./snow.js").Condition} Condition */
/** @typedef {import("./params.js").SurfaceName} SurfaceName */
/** @typedef {import("./params.js").ParamOverrides} ParamOverrides */
/** @typedef {import("./controls.js").Controls} Controls */
/** @typedef {import("./controls.js").Held} Held */
/** @typedef {import("./terrain.js").Terrain} Terrain */
/** @typedef {import("./terrain.js").TerrainFile} TerrainFile */
/** @typedef {import("./sim.js").SkierState} SkierState */
/** @typedef {import("./sim.js").FallReason} FallReason */
/** @typedef {import("./animator.js").Frame} Frame */
/** @typedef {import("./pose.js").Pose} Pose */
/** @typedef {import("./pose.js").PoseInput} PoseInput */
/** @typedef {import("./bones.js").Bone} Bone */
