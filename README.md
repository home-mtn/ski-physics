# ski-physics

[![Tests](https://github.com/home-mtn/ski-physics/actions/workflows/tests.yml/badge.svg)](https://github.com/home-mtn/ski-physics/actions/workflows/tests.yml)

Ski physics and an animated 3D skier for JavaScript games and simulations.

![A skier in a blue jacket carving down a snowy mountain, leaving two tracks behind](docs/images/carving.jpg)

- **Physics:** carving, skidding, braking, jumps, landings and falls, on any terrain, from ice to deep
  powder.
- **Animation:** the skier leans into turns, bends over bumps, plants poles, tucks and falls, all worked out from the
  physics. There are no animation clips.
- **A skier:** a rigged 3D model with a helmet, goggles and modern gear. You can change every color.

The physics and animation have no dependencies and run in browsers and in Node. Only the 3D skier needs
[three.js](https://threejs.org).

Real mountains come from [ski-terrain](https://github.com/home-mtn/ski-terrain), which turns any place in the
United States into terrain files this library can read.

## Install

```sh
npm install ski-physics
npm install three   # only for the 3D skier
```

## Ski a hill

<!-- test: node -->
```js
import { FunctionTerrain, SkierParams, SkierSim } from "ski-physics";

const hill = new FunctionTerrain(x => -0.3 * x); // drops 30 cm for every meter east
const sim = new SkierSim(hill, new SkierParams());

sim.reset(0, 0, 0); // x, y and heading. A heading of 0 faces east
for (let i = 0; i < 10 * 60; i++) sim.advance({ edge: 0.4 * Math.sin(i / 60) }, 1 / 60);

const { x, y, speed, fallen } = sim.state;
console.log(`${Math.round(x)} m down the hill at ${speed.toFixed(1)} m/s`);
```

Each frame, call `advance` with what the skier is doing and how much time has passed:

| Control | Range | |
|---|---|---|
| `edge` | -1 to 1 | Tips the skis to turn. 1 is hard left |
| `pivot` | -1 to 1 | Twists the skis without tipping them |
| `tuck`, `brake`, `crouch` | 0 to 1 | |
| `push` | true or false | Pushes with the poles |
| `jump` | true or false | True for one call. Crouching first makes it higher |

`KeyboardControls` turns arrow keys into these. `assistEdge` keeps a beginner from leaning over too far.

## Add the 3D skier

```js
import * as THREE from "three";
import { KeyboardControls, SkierAnimator, SkierParams, SkierSim, assistEdge, loadTerrain } from "ski-physics";
import { loadSkier } from "ski-physics/three";

const scene = new THREE.Scene();
const terrain = await loadTerrain("whiteface/terrain.json"); // from ski-terrain
const params = new SkierParams(), sim = new SkierSim(terrain, params);
const keys = new KeyboardControls(), animator = new SkierAnimator(terrain);

const skier = await loadSkier({ colors: { jacket: "crimson" } });
scene.add(skier.object);
sim.reset(1072, 1683, 0);

function frame(held, dt) { // held is something like { left: true }
  const controls = keys.update(held, dt);
  controls.edge = assistEdge(controls.edge, sim.state, params);
  const state = sim.advance(controls, dt);
  skier.show(animator.update(state, controls, dt));
}
```

[demo/](demo) is a complete game loop on Whiteface Mountain in New York, with a camera, tracks and flying snow. Run it
with `npm install` and `npm run demo`.

[docs/skier.md](docs/skier.md) has the parts you can color, the bones, and how to use the skier in Blender, Unity or
Godot.

## Change the snow

<!-- test: node -->
```js
import { SkierParams, snowConditions } from "ski-physics";

const params = new SkierParams({ snow: snowConditions({ condition: "icy" }) });
params.setSnow(snowConditions({ condition: "powder", temperature: -12, fresh: 25 })); // while skiing
```

`condition` can be `packed`, `packedPowder`, `powder`, `manmade`, `icy`, `spring`, `wet` or `thin`. Each one changes the
friction, how well the edges hold and how fast you can go before the skis chatter. Trails, ungroomed snow and off-trail
snow each react in their own way. `temperature` is in °C, and snow colder than -4 is slower. `fresh` is new snow in cm.

## Use real terrain

```sh
uvx ski-terrain fetch whiteface --bbox -73.915 44.35 -73.856 44.375
uvx ski-terrain export whiteface
```

Put the exported folder on your site and pass the address of its `terrain.json` to `loadTerrain`. Add `--osm` to `fetch`
to get trails and trees too. That data comes from OpenStreetMap, which has its own
[license terms](https://github.com/home-mtn/ski-terrain/blob/main/DataUsage.md).

Without `--osm`, everything counts as off trail, which skis like soft, slow snow. The [demo](demo/main.js) shows how to
change that.

## Coordinates

Units are meters, seconds and radians. x is east, y is north and z is up. Headings grow counterclockwise from east, so
left turns are positive. three.js has y pointing up, and `toThree` converts between the two.

## Tune it

`new SkierParams({ mass: 65, sidecutRadius: 12, snow: { GROOMED: { mu: 0.03 } } })` changes what you list and keeps the
rest. [src/params.js](src/params.js) explains every setting, including friction.

To make a game more forgiving, lower `stability`. At 0, only leaning too far, hitting the ground too hard or hitting
trees can make the skier fall.

## How realistic is it?

The skier is a single weight on two legs, over one ski with its own heading. Turns come from the ski's curved side and
the grip of its edge, and the snow can only push back so hard before the ski skids. The settings come from published
measurements where we could find them and from tuning by feel where we couldn't.

It's made for games and visualization. Don't use it to make decisions about safety or equipment.

## Repeatable runs

`advance` splits each frame into steps of 5 ms or less, so results vary a little with the frame rate. For the same run
every time, call `sim.step(controls, 1 / 200)` yourself.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI agents should also read [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE), including the skier. The demo's elevation data is from the U.S. Geological Survey's 3D Elevation Program
and is in the public domain. This project isn't affiliated with Whiteface Mountain.
