// Packs the library, installs it in an empty project and uses it there, in JavaScript and in TypeScript.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url))), dir = mkdtempSync(join(tmpdir(), "ski-physics-"));
const run = (command, cwd = dir) => execSync(command, { cwd, stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
try {
  const tarball = run(`npm pack --silent --pack-destination "${dir}"`, root).split("\n").at(-1);
  writeFileSync(join(dir, "package.json"), JSON.stringify({ private: true, type: "module" }));
  run(`npm install --silent --no-audit --no-fund ./${tarball}`);
  writeFileSync(join(dir, "ski.js"), `
    import { FunctionTerrain, SkierAnimator, SkierParams, SkierSim } from "ski-physics";
    import { existsSync } from "node:fs";
    const hill = new FunctionTerrain(x => -0.25 * x), sim = new SkierSim(hill, new SkierParams());
    sim.reset(0, 0, 0);
    const frame = new SkierAnimator(hill).update(sim.advance({ edge: 0.3 }, 2), { edge: 0.3 }, 1 / 60);
    if (!(sim.state.speed > 2 && frame.bones.head && existsSync(new URL(import.meta.resolve("ski-physics/skier.glb"))))) throw new Error("It installed, but it doesn't ski.");
  `);
  run("node ski.js"); // without three.js, which is optional
  run("npm install --silent --no-audit --no-fund three@0.188 @types/three@0.188 typescript@5.9");
  writeFileSync(join(dir, "ski.ts"), `
    import { SkierParams, SkierSim, loadTerrain, type Controls, type SkierState } from "ski-physics";
    import { loadSkier, type Skier } from "ski-physics/three";
    const params = new SkierParams({ mass: 65, snow: { GROOMED: { mu: 0.03 } } }), mass: number = params.mass;
    const sim = new SkierSim(await loadTerrain("terrain.json"), params), controls: Controls = { edge: 0.5 };
    const state: SkierState = sim.advance(controls, 1 / 60), skier: Skier = await loadSkier({ colors: { jacket: "red" } });
    // @ts-expect-error
    new SkierParams({ mas: 65 });
    // @ts-expect-error
    skier.setColors({ cape: "red" });
    export { mass, state };
  `);
  run("npx tsc --noEmit --strict --target es2022 --module nodenext --lib es2023,dom --skipLibCheck ski.ts >&2");
  console.log(`${tarball} installs and works in JavaScript and TypeScript.`);
} finally { rmSync(dir, { recursive: true, force: true }); }
