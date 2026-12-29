/**
 * The 3D skier, for three.js.
 *
 * In three.js, y points up. A place at (x, y, z) in the simulation is at (x, z, -y) here.
 *
 * @module
 */

import { Color, Group, Matrix4, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { BONES } from "./bones.js";

/**
 * @typedef {"jacket" | "trim" | "pants" | "gloves" | "helmet" | "lens" | "boots" | "skis" | "graphics" | "poles" | "metal" | "rubber" | "skin" | "hair"} Part
 */

/**
 * Converts a place in the simulation to one in three.js.
 *
 * @param {ArrayLike<number>} p x east, y north and z up.
 * @param {Vector3} [target] Written to and returned, if you give one.
 */
export function toThree(p, target = new Vector3()) { return target.set(p[0], p[2], -p[1]); }

/** Get one from {@link loadSkier}, add its `object` to your scene and call `show` every frame. */
export class Skier {
  /** @param {import("three").Object3D} model The scene inside `skier.glb`. */
  constructor(model) {
    this.object = new Group();
    this.object.name = "skier";
    this.object.add(model);
    this._model = model;
    /** @type {Map<string, import("three").MeshStandardMaterial>} */
    this._materials = new Map();
    model.traverse(node => {
      const mesh = /** @type {import("three").SkinnedMesh} */ (node);
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false; // three.js checks the pose in the file, not the one on the screen
      const material = /** @type {import("three").MeshStandardMaterial} */ (mesh.material).clone();
      mesh.material = material;
      this._materials.set(material.name, material);
    });
    // three.js takes dots out of names
    this._bones = BONES.map(name => {
      const bone = model.getObjectByName(name) ?? model.getObjectByName(name.replace(".", ""));
      if (!bone) throw new Error(`The model has no bone called ${name}.`);
      bone.matrixAutoUpdate = false;
      return bone;
    });
    this._basis = new Matrix4(); this._l = new Vector3(); this._u = new Vector3(); this._f = new Vector3();
  }

  /**
   * Moves the skier to where they are in this frame.
   *
   * @param {import("./animator.js").Frame} frame From `SkierAnimator.update`.
   */
  show({ position, root, bones }) {
    toThree(position, this.object.position);
    this._basis.makeBasis(toThree(root.l, this._l), toThree(root.u, this._u), toThree(root.f, this._f));
    this.object.quaternion.setFromRotationMatrix(this._basis);
    BONES.forEach((name, k) => {
      const { p, m, stretch: s } = bones[name];
      this._bones[k].matrix.set(m[0], m[1] * s, m[2], p[0], m[3], m[4] * s, m[5], p[1], m[6], m[7] * s, m[8], p[2], 0, 0, 0, 1);
      this._bones[k].matrixWorldNeedsUpdate = true;
    });
  }

  /**
   * Changes the color of any part, such as `{ jacket: "crimson", skis: "#ffd400" }`.
   *
   * @param {Partial<Record<Part, import("three").ColorRepresentation>>} colors
   */
  setColors(colors) {
    for (const [part, color] of Object.entries(colors)) {
      const material = this._materials.get(part);
      if (!material) throw new Error(`Unknown part: ${part}. The parts are ${[...this._materials.keys()].join(", ")}.`);
      material.color = new Color(color);
    }
    return this;
  }

  /** Another skier with the same model, without downloading it again. */
  clone() { return new Skier(clone(this._model)); }

  /** Frees the memory the skier uses on the graphics card. Clones share the model, so do this once they're all gone. */
  dispose() {
    this._model.traverse(node => { const mesh = /** @type {import("three").Mesh} */ (node); if (mesh.isMesh) mesh.geometry.dispose(); });
    for (const material of this._materials.values()) material.dispose();
  }
}

/**
 * Downloads the skier.
 *
 * @param {object} [options]
 * @param {string | URL} [options.url] Where `skier.glb` is. You need this with Vite, or if you host the file yourself.
 * @param {Partial<Record<Part, import("three").ColorRepresentation>>} [options.colors] See {@link Skier.setColors}.
 * @returns {Promise<Skier>}
 */
export async function loadSkier({ url = new URL("../assets/skier.glb", import.meta.url), colors = {} } = {}) {
  const { scene } = await new GLTFLoader().loadAsync(String(url)).catch(cause => {
    throw new Error(`Couldn't load the skier from ${url}. If you use Vite, pass the url option, as the ski-physics README shows.`, { cause });
  });
  return new Skier(scene).setColors(colors);
}
