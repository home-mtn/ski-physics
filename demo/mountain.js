// The mountain as tiles that are detailed up close and rough far away.
import * as THREE from "three";

const TILE = 256; // m
const LEVELS = [[180, 2], [500, 4], [1200, 16], [Infinity, 32]]; // closer than this many meters, a point every so many
const SKIRT = 12; // m that the edges of a tile hang down, to hide gaps next to a rougher one

// Bright grains on a gray background, so you can tell how fast the snow goes by
function grain() {
  const size = 256, data = new Uint8Array(size * size * 4);
  const noise = cells => {
    const v = Float32Array.from({ length: cells * cells }, Math.random), s = t => t * t * (3 - 2 * t);
    return (x, y) => {
      const u = x / size * cells, w = y / size * cells, i = Math.floor(u), j = Math.floor(w), a = s(u - i), b = s(w - j);
      const at = (p, q) => v[(q % cells) * cells + p % cells];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const layers = [[noise(8), 12], [noise(32), 14], [noise(128), 18]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = 255 - layers.reduce((sum, [n, strength]) => sum + n(x, y) * strength, 0);
    data.set([v - 6, v - 2, v, 255], 4 * (y * size + x));
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

export class Mountain {
  constructor(terrain) {
    this.terrain = terrain;
    this.object = new THREE.Group();
    this.material = new THREE.MeshStandardMaterial({ map: grain(), vertexColors: true, roughness: 0.95 });
    this.tiles = [];
    const [west, south, east, north] = terrain.bounds;
    for (let y = south; y < north; y += TILE) for (let x = west; x < east; x += TILE)
      this.tiles.push({ x, y, w: Math.min(TILE, east - x), h: Math.min(TILE, north - y), step: 0, mesh: null });
  }

  // Remakes the tiles that are too rough or too detailed for how far away they are, nearest first and only a few per frame
  update(x, y, most = 1) {
    const due = [];
    for (const t of this.tiles) {
      const far = Math.hypot(Math.max(t.x - x, 0, x - t.x - t.w), Math.max(t.y - y, 0, y - t.y - t.h));
      const want = LEVELS.find(([reach]) => far < reach)[1], keep = LEVELS.find(([reach]) => far < reach * 1.15)[1];
      if (t.step !== want && t.step !== keep) due.push([far, t, want]);
    }
    due.sort((a, b) => a[0] - b[0]);
    for (const [, tile, step] of due.slice(0, most)) this.build(tile, step);
  }

  build(tile, step) {
    const nx = Math.max(1, Math.round(tile.w / step)), ny = Math.max(1, Math.round(tile.h / step)), row = nx + 3;
    const count = row * (ny + 3), pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
    for (let j = 0, k = 0; j < ny + 3; j++) for (let i = 0; i < row; i++, k++) {
      // The first and last rows and columns are the skirt
      const ii = Math.min(Math.max(i - 1, 0), nx), jj = Math.min(Math.max(j - 1, 0), ny), skirt = ii !== i - 1 || jj !== j - 1;
      const x = tile.x + ii / nx * tile.w, y = tile.y + jj / ny * tile.h, [h, hx, hy] = this.terrain.sample(x, y), n = Math.hypot(hx, hy, 1);
      pos.set([x - tile.x, h - (skirt ? SKIRT + step : 0), -(y - tile.y)], 3 * k);
      nor.set([-hx / n, 1 / n, hy / n], 3 * k);
      // Snow doesn't stick where it's too steep, so the rock shows
      const rock = Math.min(1, Math.max(0, (Math.hypot(hx, hy) - 1.0) / 0.5));
      col.set([1 - 0.62 * rock, 1 - 0.6 * rock, 1 - 0.56 * rock], 3 * k);
      uv.set([x / 7, y / 7], 2 * k);
    }
    const index = [];
    for (let j = 0; j < ny + 2; j++) for (let i = 0; i < nx + 2; i++) { const a = j * row + i; index.push(a, a + 1, a + row + 1, a, a + row + 1, a + row); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(index);
    if (tile.mesh) { tile.mesh.geometry.dispose(); tile.mesh.geometry = g; } else {
      tile.mesh = new THREE.Mesh(g, this.material);
      tile.mesh.position.set(tile.x, 0, -tile.y); tile.mesh.receiveShadow = true;
      this.object.add(tile.mesh);
    }
    tile.step = step;
  }
}
