# ski-physics

[![Tests](https://github.com/home-mtn/ski-physics/actions/workflows/tests.yml/badge.svg)](https://github.com/home-mtn/ski-physics/actions/workflows/tests.yml)

Ski physics and an animated 3D skier for JavaScript games and simulations.

![A skier in a blue jacket carving down a snowy mountain, leaving two tracks behind](docs/images/carving.jpg)

[Try the demo](https://home-mtn.github.io/ski-physics/) and ski a real mountain in your browser.

- **Physics:** the skier carves, skids, brakes, jumps, lands and falls, on any terrain and on anything from ice to deep
  powder.
- **Animation:** the skier leans into turns, bends their knees over bumps, plants their poles and tucks. The physics
  drives every movement, so there are no animation clips.
- **3D model:** a rigged skier with a helmet and goggles. You can change every color.

The physics and animation have no dependencies and run in browsers and in Node. Only the 3D skier needs
[three.js](https://threejs.org).

To ski a real mountain, use [ski-terrain](https://github.com/home-mtn/ski-terrain). It turns any place in the United States
into terrain files that this library can read.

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

const { x, speed } = sim.state;
console.log(`${Math.round(x)} m down the hill at ${speed.toFixed(1)} m/s`);
```

Each frame, call `advance` with what the skier is doing and how much time has passed:

| Control | Range | |
|---|---|---|
| `edge` | -1 to 1 | Tips the skis to turn. 1 is hard left |
| `pivot` | -1 to 1 | Twists the skis without tipping them |
| `tuck`, `brake`, `crouch` | 0 to 1 | 0 is not at all and 1 is all the way |
| `push` | true or false | Pushes with the poles |
| `jump` | true or false | True for one call. Crouch first to jump higher |

`KeyboardControls` turns arrow keys into these. `assistEdge` keeps the skier from leaning too far and
tipping over.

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

With Vite, also pass the address of the model. Otherwise the skier won't load while you're developing:

```js
import skierUrl from "ski-physics/skier.glb?url";

const skier = await loadSkier({ url: skierUrl });
```

The [demo](demo) adds a camera, tracks and flying snow, on Whiteface Mountain in New York. To run it yourself, clone this
repository, then run `npm install` and `npm run demo`.

[docs/skier.md](docs/skier.md) lists the parts you can color and the bones, and covers using the skier without three.js.

## Change the snow

<!-- test: node -->
```js
import { SkierParams, snowConditions } from "ski-physics";

const params = new SkierParams({ snow: snowConditions({ condition: "icy" }) });
params.setSnow(snowConditions({ condition: "powder", temperature: -12, fresh: 25 })); // while skiing
```

`condition` can be `packed`, `packedPowder`, `powder`, `manmade`, `icy`, `spring`, `wet` or `thin`. They change the
friction, how well the edges hold and how fast you can go before the chatter knocks you over. The same weather affects
groomed, ungroomed and off-trail snow differently.

`temperature` is in °C, and snow gets slower as it drops from -4 to about -17. `fresh` is how much snow fell in the
last few days, in cm.

## Use real terrain

```sh
uvx ski-terrain fetch whiteface --bbox -73.915 44.35 -73.856 44.375
uvx ski-terrain export whiteface
```

Put the exported folder, `out/whiteface/`, on your site and pass the address of its `terrain.json` to `loadTerrain`.

This only downloads elevation, so the whole mountain counts as off trail and skis like soft, slow snow. The
[demo](demo/main.js) shows how to make it groomed instead. To get trails and trees too, add `--osm` to `fetch`. They come
from OpenStreetMap, which has its own [license terms](https://github.com/home-mtn/ski-terrain/blob/main/DataUsage.md).

## Coordinates

Units are meters, seconds and radians. x is east, y is north and z is up. Headings grow counterclockwise from east, so
left turns are positive. three.js has y pointing up, and `toThree` converts between the two.

## Tune it

```js
new SkierParams({ mass: 65, sidecutRadius: 12, snow: { GROOMED: { mu: 0.03 } } });
```

Anything you leave out keeps its default. [src/params.js](src/params.js) explains every setting. `mu` is the friction.

To make a game more forgiving, lower `stability`. At 0, the skier only falls from leaning too far,
landing too hard or hitting trees.

## How realistic is it?

The simulation treats the skier as a single weight on two legs, over one ski. The ski turns because its curved side bends
into an arc, and it skids when the edge can't hold any more. We started from rough figures in ski research and then tuned
the settings by feel.

It's made for games and visualization, so don't use it to make decisions about safety or equipment.

## Repeatable runs

`advance` splits each frame into steps of 5 ms or less, so results vary a little with the frame rate. To get the same
run every time, call `sim.step(controls, 1 / 200)` instead.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). AI agents should also read [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE), including the skier. The demo's elevation data is from the U.S. Geological Survey's 3D Elevation Program
and is in the public domain. This project isn't affiliated with Whiteface Mountain.
