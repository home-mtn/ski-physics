# For AI agents

`ski-physics` simulates and animates a skier in JavaScript. [README.md](README.md) has working examples, and the types in
`src/` describe every function.

## Using it

- Start with `FunctionTerrain` to try something without any files.
- Units are meters, seconds and radians. x is east, y is north, z is up, and positive `edge` turns left.
- three.js has y up. Use `toThree`, or `skier.show`, which does it for you.
- `sim.state` is one object that's updated in place. Copy it to keep it: `{ ...sim.state }`.
- A skier who falls keeps sliding and doesn't get up. Check `state.fallen`, then call `reset` on both the simulation and
  the animator.
- Set `jump` to true for one call only.
- With Vite, pass `url` to `loadSkier`, as the README shows. Without it, the skier doesn't load in development.
- Terrain from `ski-terrain` that was fetched with `--osm` contains OpenStreetMap data. Show the credit in
  `terrain.attribution` and follow
  [its terms](https://github.com/home-mtn/ski-terrain/blob/main/DataUsage.md).

## Working on the code

Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

- Never run `npm run record` just to make a failing test pass. Only run it when the user asked for a change to the skiing,
  and tell them you did.
- Keep comments short and plain. Say what the reader can't see in the code.
- Don't add a dependency without asking.
