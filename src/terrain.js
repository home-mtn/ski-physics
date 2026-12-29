/**
 * The ground: a mountain exported by `ski-terrain`, or any slope you can write as a function.
 *
 * x is east, y is north and z is up, in meters.
 *
 * Definitions:
 * - B-spline: a smooth curve or surface built from polynomial pieces. Its shape is set by numbers called
 *   coefficients.
 *
 * @module
 */

import { SURFACE } from "./params.js";

/**
 * What the simulation needs from the ground. Anything with these two methods works.
 *
 * @typedef {object} Terrain
 * @property {(x: number, y: number) => Float64Array | number[]} sample
 *   Height, then its slope in x and y, then its second derivatives in xx, xy and yy. The array may be reused by
 *   the next call, so copy it if you need to keep it.
 * @property {(x: number, y: number) => number} surfaceType One of the codes in `SURFACE`.
 */

/**
 * The contents of `terrain.json` in a `ski-terrain` export.
 *
 * @typedef {object} TerrainFile
 * @property {number} format
 * @property {{ x0: number, y0: number, dx: number, dy: number, nx: number, ny: number }} grid
 * @property {{ rows: number, cols: number, z0: number, scale: number, r00: number, pad: number }} coef
 * @property {{ coef: string, surface: string }} files
 * @property {string} [attribution]
 */

// Rounds halves to the nearest even number, like NumPy
function roundHalfEven(v) {
  const f = Math.floor(v), d = v - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

/** A grid of B-spline coefficients. Height, slope and curvature are smooth everywhere, which the physics relies on. */
export class SplineTerrain {
  /**
   * @param {object} grid
   * @param {Float64Array} grid.coef Coefficients, `(ny + 2 * pad)` rows of `(nx + 2 * pad)`, southernmost row first.
   * @param {Uint8Array} grid.surface Surface codes, `ny` rows of `nx`.
   * @param {number} grid.nx
   * @param {number} grid.ny
   * @param {number} grid.x0 Center of the first cell.
   * @param {number} grid.y0
   * @param {number} grid.dx Distance between cells.
   * @param {number} grid.dy
   * @param {number} [grid.pad] Extra rows and columns of coefficients on each side.
   * @param {string} [grid.attribution] Credit to show wherever you use the terrain.
   */
  constructor({ coef, surface, nx, ny, x0, y0, dx, dy, pad = 12, attribution = "" }) {
    if (coef.length !== (ny + 2 * pad) * (nx + 2 * pad)) throw new Error("The coefficients don't match the size of the grid.");
    if (surface.length !== nx * ny) throw new Error("The surface codes don't match the size of the grid.");
    this.coef = coef; this.surface = surface;
    this.nx = nx; this.ny = ny; this.x0 = x0; this.y0 = y0; this.dx = dx; this.dy = dy;
    this.pad = pad; this.attribution = attribution;
    this.xMax = x0 + (nx - 1) * dx;
    this.yMax = y0 + (ny - 1) * dy;
    this._width = nx + 2 * pad;
    this._perX = 1.0 / dx; this._perY = 1.0 / dy;
    this._out = new Float64Array(6);
  }

  /** `[west, south, east, north]` */
  get bounds() { return [this.x0, this.y0, this.xMax, this.yMax]; }

  _cell(x, y) {
    const nx1 = this.nx - 1, ny1 = this.ny - 1;
    const ux = Math.min(Math.max((x - this.x0) * this._perX, 0.0), nx1);
    const uy = Math.min(Math.max((y - this.y0) * this._perY, 0.0), ny1);
    const i = Math.min(Math.trunc(ux), nx1 - 1), j = Math.min(Math.trunc(uy), ny1 - 1);
    this._row = j + this.pad - 1; this._col = i + this.pad - 1;
    this._tx = ux - i; this._ty = uy - j;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @returns {Float64Array} See {@link Terrain}. The next call reuses this array.
   */
  sample(x, y) {
    this._cell(x, y);
    const tx = this._tx, ty = this._ty, C = this.coef;
    // Weights of the four nearest columns, and their first and second derivatives
    const sx = 1.0 - tx, tx2 = tx * tx, tx3 = tx2 * tx;
    const wx0 = sx * sx * sx / 6.0, wx1 = (3.0 * tx3 - 6.0 * tx2 + 4.0) / 6.0, wx2 = (-3.0 * tx3 + 3.0 * tx2 + 3.0 * tx + 1.0) / 6.0, wx3 = tx3 / 6.0;
    const dx0 = -0.5 * sx * sx, dx1 = 0.5 * (3.0 * tx2 - 4.0 * tx), dx2 = 0.5 * (-3.0 * tx2 + 2.0 * tx + 1.0), dx3 = 0.5 * tx2;
    const ex0 = sx, ex1 = 3.0 * tx - 2.0, ex2 = 1.0 - 3.0 * tx, ex3 = tx;
    // The same for the rows
    const sy = 1.0 - ty, ty2 = ty * ty, ty3 = ty2 * ty;
    const wy = [sy * sy * sy / 6.0, (3.0 * ty3 - 6.0 * ty2 + 4.0) / 6.0, (-3.0 * ty3 + 3.0 * ty2 + 3.0 * ty + 1.0) / 6.0, ty3 / 6.0];
    const dy = [-0.5 * sy * sy, 0.5 * (3.0 * ty2 - 4.0 * ty), 0.5 * (-3.0 * ty2 + 2.0 * ty + 1.0), 0.5 * ty2];
    const ey = [sy, 3.0 * ty - 2.0, 1.0 - 3.0 * ty, ty];
    let h = 0.0, hx = 0.0, hy = 0.0, hxx = 0.0, hxy = 0.0, hyy = 0.0;
    for (let k = 0; k < 4; k++) {
      const o = (this._row + k) * this._width + this._col;
      const a0 = C[o], a1 = C[o + 1], a2 = C[o + 2], a3 = C[o + 3];
      const w = wx0 * a0 + wx1 * a1 + wx2 * a2 + wx3 * a3;
      const d = dx0 * a0 + dx1 * a1 + dx2 * a2 + dx3 * a3;
      const e = ex0 * a0 + ex1 * a1 + ex2 * a2 + ex3 * a3;
      h += wy[k] * w; hx += wy[k] * d; hxx += wy[k] * e;
      hy += dy[k] * w; hxy += dy[k] * d; hyy += ey[k] * w;
    }
    const out = this._out, px = this._perX, py = this._perY;
    out[0] = h; out[1] = hx * px; out[2] = hy * py; out[3] = hxx * px * px; out[4] = hxy * px * py; out[5] = hyy * py * py;
    return out;
  }

  /**
   * Just the height, for about half the work.
   *
   * @param {number} x
   * @param {number} y
   */
  height(x, y) {
    this._cell(x, y);
    const tx = this._tx, ty = this._ty, C = this.coef;
    const sx = 1.0 - tx, tx2 = tx * tx, tx3 = tx2 * tx, sy = 1.0 - ty, ty2 = ty * ty, ty3 = ty2 * ty;
    const wx0 = sx * sx * sx / 6.0, wx1 = (3.0 * tx3 - 6.0 * tx2 + 4.0) / 6.0, wx2 = (-3.0 * tx3 + 3.0 * tx2 + 3.0 * tx + 1.0) / 6.0, wx3 = tx3 / 6.0;
    const row = k => { const o = (this._row + k) * this._width + this._col; return wx0 * C[o] + wx1 * C[o + 1] + wx2 * C[o + 2] + wx3 * C[o + 3]; };
    return sy * sy * sy / 6.0 * row(0) + (3.0 * ty3 - 6.0 * ty2 + 4.0) / 6.0 * row(1)
      + (-3.0 * ty3 + 3.0 * ty2 + 3.0 * ty + 1.0) / 6.0 * row(2) + ty3 / 6.0 * row(3);
  }

  /**
   * @param {number} x
   * @param {number} y
   * @returns {number} One of the codes in `SURFACE`.
   */
  surfaceType(x, y) {
    if (!(this.x0 <= x && x <= this.xMax && this.y0 <= y && y <= this.yMax)) return SURFACE.OUT_OF_BOUNDS;
    const i = roundHalfEven((x - this.x0) * this._perX), j = roundHalfEven((y - this.y0) * this._perY);
    return this.surface[j * this.nx + i];
  }
}

/** Ground from a function you write. It should be smooth, because a sharp corner throws the skier into the air. */
export class FunctionTerrain {
  /**
   * @param {(x: number, y: number) => number} height In meters.
   * @param {object} [options]
   * @param {number | ((x: number, y: number) => number)} [options.surface] A code from `SURFACE`, or a function that
   *   returns one. Groomed everywhere by default.
   * @param {[number, number, number, number]} [options.bounds] `[west, south, east, north]`. No limit by default.
   * @param {number} [options.step] How far apart to measure the slope, in meters.
   */
  constructor(height, { surface = SURFACE.GROOMED, bounds = [-Infinity, -Infinity, Infinity, Infinity], step = 0.05 } = {}) {
    this.height = height; this.bounds = bounds; this.step = step;
    this._surface = typeof surface === "function" ? surface : () => surface;
    this._out = new Float64Array(6);
  }

  /**
   * @param {number} x
   * @param {number} y
   * @returns {Float64Array} See {@link Terrain}. The next call reuses this array.
   */
  sample(x, y) {
    const f = this.height, d = this.step, h = f(x, y), e = f(x + d, y), w = f(x - d, y), n = f(x, y + d), s = f(x, y - d);
    const out = this._out;
    out[0] = h; out[1] = (e - w) / (2 * d); out[2] = (n - s) / (2 * d);
    out[3] = (e - 2 * h + w) / (d * d); out[5] = (n - 2 * h + s) / (d * d);
    out[4] = (f(x + d, y + d) - f(x + d, y - d) - f(x - d, y + d) + f(x - d, y - d)) / (4 * d * d);
    return out;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @returns {number} One of the codes in `SURFACE`.
   */
  surfaceType(x, y) {
    const [west, south, east, north] = this.bounds;
    return x >= west && x <= east && y >= south && y <= north ? this._surface(x, y) : SURFACE.OUT_OF_BOUNDS;
  }
}

async function unpack(text) {
  const bytes = Uint8Array.from(atob(text.trim()), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Decodes the three files of a `ski-terrain` export.
 *
 * @param {TerrainFile} file The parsed `terrain.json`.
 * @param {string} coefText The contents of `coef.b64.txt`.
 * @param {string} surfaceText The contents of `surface.b64.txt`.
 * @returns {Promise<SplineTerrain>}
 */
export async function decodeTerrain(file, coefText, surfaceText) {
  if (file.format !== 1) throw new Error(`Can't read terrain format ${file.format}. Try a newer version of ski-physics.`);
  const { rows, cols, z0, scale, r00, pad } = file.coef;
  const [raw, surface] = await Promise.all([unpack(coefText), unpack(surfaceText)]);
  if (raw.byteLength !== rows * cols * 2) throw new Error("The coefficients are the wrong size. The file may be incomplete.");
  // Each value is stored as a difference, so add them up along the rows and then the columns
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const coef = new Float64Array(rows * cols), column = new Float64Array(cols);
  for (let j = 0, k = 0; j < rows; j++) {
    let sum = 0;
    for (let i = 0; i < cols; i++, k++) {
      sum += k === 0 ? r00 : view.getInt16(k * 2, true);
      column[i] += sum;
      coef[k] = column[i] * scale + z0;
    }
  }
  return new SplineTerrain({ ...file.grid, coef, surface, pad, attribution: file.attribution });
}

/**
 * Downloads and decodes a `ski-terrain` export. In Node, read the files yourself and use {@link decodeTerrain}.
 *
 * @param {string | URL} url Where `terrain.json` is. The other two files have to be next to it.
 * @returns {Promise<SplineTerrain>}
 */
export async function loadTerrain(url) {
  const base = new URL(url, globalThis.document?.baseURI);
  const get = async at => {
    const response = await fetch(at);
    if (!response.ok) throw new Error(`Couldn't download ${at} (${response.status}).`);
    return response;
  };
  const file = await (await get(base)).json();
  const [coef, surface] = await Promise.all([file.files.coef, file.files.surface].map(async name => (await get(new URL(name, base))).text()));
  return decodeTerrain(file, coef, surface);
}
