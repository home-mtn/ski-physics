// Runs the examples in the README that don't need a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the README examples work", async () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8"), lines = [], log = console.log;
  const examples = [...readme.matchAll(/<!-- test: node -->\n```js\n([\s\S]*?)```/g)];
  assert.equal(examples.length, 2);
  console.log = line => lines.push(line);
  try {
    for (const [, code] of examples) {
      const here = code.replace('"ski-physics"', JSON.stringify(new URL("../src/index.js", import.meta.url).href));
      await import(`data:text/javascript,${encodeURIComponent(here)}`);
    }
  } finally { console.log = log; }
  assert.match(lines[0], /^\d+ m down the hill at \d+\.\d m\/s$/);
});
