// The tracks the skis leave, and the snow they throw up.
import * as THREE from "three";
import { toThree } from "../src/three.js";

const MOST = 1500; // pieces of track

export class Tracks {
  constructor(terrain) {
    this.terrain = terrain;
    this.pos = new Float32Array(MOST * 2 * 4 * 3);
    const index = [];
    for (let k = 0; k < MOST * 2; k++) index.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 1, 4 * k + 3, 4 * k + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setIndex(index);
    this.object = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: "#7d9bbd", transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.object.frustumCulled = false;
    this.clear();
  }

  clear() { this.pos.fill(0); this.next = 0; this.last = null; this.object.geometry.attributes.position.needsUpdate = true; }

  update(state, { root }) {
    if (state.airborne || state.fallen) { this.last = null; return; }
    if (this.last && Math.hypot(state.x - this.last.x, state.y - this.last.y) < 0.2) return;
    // Across the way the skier is going. A skidding ski leaves a wider track
    const n = Math.hypot(state.vx, state.vy) || 1, ax = -state.vy / n, ay = state.vx / n, wide = 0.04 + 0.5 * Math.abs(Math.sin(state.slipAngle));
    const edges = [1, -1].map(side => [1, -1].map(edge => {
      const x = state.x + root.l[0] * side * 0.13 + ax * edge * wide, y = state.y + root.l[1] * side * 0.13 + ay * edge * wide;
      return [x, this.terrain.height(x, y) + 0.015, -y];
    }));
    if (this.last) {
      edges.forEach((pair, ski) => [...this.last.edges[ski], ...pair].forEach((p, c) => this.pos.set(p, ((this.next * 2 + ski) * 4 + c) * 3)));
      this.next = (this.next + 1) % MOST;
      this.object.geometry.attributes.position.needsUpdate = true;
    }
    this.last = { x: state.x, y: state.y, edges };
  }
}

const GRAINS = 700;

export class Spray {
  constructor() {
    this.pos = new Float32Array(GRAINS * 3); this.vel = new Float32Array(GRAINS * 3); this.life = new Float32Array(GRAINS);
    this.next = 0; this.owed = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    const dot = document.createElement("canvas"); dot.width = dot.height = 32;
    const c = dot.getContext("2d"), fade = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    fade.addColorStop(0, "#ffff"); fade.addColorStop(1, "#fff0"); c.fillStyle = fade; c.fillRect(0, 0, 32, 32);
    this.object = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), color: "#ffffff", size: 0.28, transparent: true, opacity: 0.6, depthWrite: false }));
    this.object.frustumCulled = false;
    this.clear();
  }

  clear() { this.life.fill(0); this.pos.fill(-1e4); this.object.geometry.attributes.position.needsUpdate = true; }

  update(state, dt) {
    // More of it the harder the skis push sideways, and thrown toward the outside of the turn
    const rate = state.airborne || state.fallen ? 0 : Math.min(500, state.speed * (Math.abs(Math.sin(state.slipAngle)) * 90 + Math.max(0, state.gLoad - 1.1) * 25));
    const n = Math.hypot(state.vx, state.vy) || 1, out = -Math.sign(state.leanRequired || state.slipAngle), r = () => Math.random() - 0.5;
    for (this.owed = Math.min(60, this.owed + rate * dt); this.owed >= 1; this.owed--) {
      const k = this.next, push = out * (1 + 0.18 * state.speed * Math.random()); this.next = (k + 1) % GRAINS;
      toThree([state.x + r() * 0.5, state.y + r() * 0.5, state.z + 0.05]).toArray(this.pos, 3 * k);
      this.vel.set([state.vx * 0.45 - state.vy / n * push + r(), 0.8 + Math.random() * 2.2 + state.vz * 0.45, -(state.vy * 0.45 + state.vx / n * push + r())], 3 * k);
      this.life[k] = 0.4 + 0.5 * Math.random();
    }
    for (let k = 0; k < GRAINS; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt; this.vel[3 * k + 1] -= 7 * dt;
      for (let c = 0; c < 3; c++) this.pos[3 * k + c] += this.vel[3 * k + c] * dt;
      if (this.life[k] <= 0) this.pos[3 * k + 1] = -1e4;
    }
    this.object.geometry.attributes.position.needsUpdate = true;
  }
}
