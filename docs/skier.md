# The skier

`skier.glb` is a standard glTF file with one rigged person on skis. It's about 1 MB, with 39,500 triangles.

## Colors

```js
skier.setColors({ jacket: "#7a1f3d", skis: "gold" });
```

The parts are `jacket`, `trim`, `pants`, `gloves`, `helmet`, `lens`, `boots`, `skis`, `graphics` (on the skis and
helmet), `poles`, `metal`, `rubber`, `skin` and `hair`. The colors in the file are plain placeholders.

## Several skiers

Download the model once and copy it. Each skier needs a simulation and an animator of their own.

```js
const second = skier.clone().setColors({ jacket: "seagreen" });
```

## Bones

There are 28 bones, listed in `BONES`. They're all children of one node, not of each other, and each one is placed
in the skier's own axes: x to their left, y up out of the snow and z forward along the skis. The origin is on the snow
between the boots.

| Bones | Where |
|---|---|
| `pelvis`, `chest`, `neck`, `head` | Middle |
| `upperarm`, `forearm`, `hand`, `pole` | One on each side, such as `hand.L` |
| `thigh`, `shin`, `boot`, `ski` | One on each side |
| `shoulder`, `elbow`, `hip`, `knee` | Helpers that turn part of the way, so clothes bend smoothly |

`bonesOf(pose)` gives a position, a rotation and a stretch along y for each bone.

## Without three.js

`SkierAnimator` doesn't need three.js. Its `update` returns the skier's position, axes and bones as plain numbers, so
you can use them with any engine that loads glTF files.

- **Blender:** use File > Import > glTF 2.0.
- **Godot:** drop the file into your project.
- **Unity:** install the glTFast package, then drop it in.

The file has no animation clips, because the poses are worked out while you ski.
