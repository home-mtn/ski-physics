# The skier

`skier.glb` is a glTF file with one rigged skier. It's about 1 MB and has 39,500 triangles.

## Colors

```js
skier.setColors({ jacket: "#7a1f3d", skis: "gold" });
```

The parts are `jacket`, `trim`, `pants`, `gloves`, `helmet`, `lens`, `boots`, `skis`, `graphics` (on the skis and
helmet), `poles`, `metal`, `rubber`, `skin` and `hair`. The default colors are placeholders, so change
any you like.

## Several skiers

Copy the skier instead of downloading the model again. Give each one their own simulation and animator.

```js
const second = skier.clone().setColors({ jacket: "seagreen" });
```

## Bones

There are 28 bones, listed in `BONES`. They aren't nested, so moving the upper arm doesn't move the hand. Each bone has its
own place in the skier's axes: x to their left, y up out of the snow and z forward along the skis. The origin is on the
snow between the boots.

| Bones | Where |
|---|---|
| `pelvis`, `chest`, `neck`, `head` | In the middle |
| `upperarm`, `forearm`, `hand`, `pole` | One on each side, such as `hand.L` |
| `thigh`, `shin`, `boot`, `ski` | One on each side |
| `shoulder`, `elbow`, `hip`, `knee` | Helpers that turn part of the way, so clothes bend smoothly |

`bonesOf(pose)` gives a position, a rotation and a stretch along y for each bone.

## Without three.js

`SkierAnimator` doesn't need three.js. Its `update` returns the skier's position, axes and bones as plain numbers, so
you can use them with any engine that loads glTF files.

To open the model itself, use File > Import > glTF 2.0 in Blender, or add the file to a Godot project. Unity needs the
glTFast package first. We've only tested the skier in three.js, so please open an issue if it looks wrong somewhere else.

The file has no animation clips, because the poses are worked out while you ski.
