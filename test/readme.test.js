// Runs the first example in the README.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the README example works", async () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const code = /<!-- test: node -->\n```js\n([\s\S]*?)```/.exec(readme)[1].replace('"ski-physics"', JSON.stringify(new URL("../src/index.js", import.meta.url).href));
  const lines = [], log = console.log;
  console.log = line => lines.push(line);
  try { await import(`data:text/javascript,${encodeURIComponent(code)}`); } finally { console.log = log; }
  assert.match(lines[0], /^\d+ m down the hill at \d+\.\d m\/s$/);
});
