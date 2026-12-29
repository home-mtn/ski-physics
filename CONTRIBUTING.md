# Contributing

Bug reports, fixes and new features are welcome. For a large change, open an issue first so we can agree on the approach
before you write the code.

## Report a bug

Include the terrain, the settings you changed, the controls and what the skier did. For anything about how the skiing
feels, a short video helps a lot.

## Set up

Requires [Node](https://nodejs.org) 22 or later.

```sh
git clone https://github.com/home-mtn/ski-physics
cd ski-physics
npm install
npm test
npm run demo
```

## Make a change

1. Create a branch.
2. Make your change, with a test for any new behavior.
3. Run `npm test` and `npm run types`.
4. Open a pull request that says what changed and why.

By contributing, you agree to license your work under the [MIT license](LICENSE).

## Code

- It's plain JavaScript with types in the comments. `npm run types` checks them and writes the TypeScript definitions.
- Only `src/three.js` can use three.js. Everything else has to run in Node with no dependencies.
- Units are meters, seconds and radians. x is east, y is north and z is up.
- If a module uses jargon, define it in a `Definitions:` block at the top.
- Use American spelling.

## Changing the physics

`test/fixtures/runs.json` has 15 recorded runs on a made-up hill: where the skier was, how fast they were going and how
they fell. The tests replay them and expect the same result, so any change to how the skier moves makes them fail.

That's deliberate. If you didn't mean to change the skiing, you have a bug. If you did, record the runs again, and say in
the pull request what's better and how you can tell.

```sh
npm run record
```

## Publish a release

This is for maintainers.

1. Run `npm version patch --no-git-tag-version`, or `minor` for new features, and merge the change to `main`.
2. Create a [GitHub release](https://github.com/home-mtn/ski-physics/releases/new) with a new tag that matches the version,
   such as `v0.1.1`.
3. Publish it. The [release workflow](.github/workflows/release.yml) runs the tests and uploads the package to npm, and the
   [demo workflow](.github/workflows/demo.yml) updates the demo.

npm never lets you replace a version, so if something is wrong, fix it and release the next one.

## AI agents

You can use AI tools, but you're responsible for what you submit. Agents should follow [AGENTS.md](AGENTS.md).
