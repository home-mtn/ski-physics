// Records the runs in fixtures/runs.json again, after a deliberate change to the physics.
import { readFileSync, writeFileSync } from "node:fs";
import { loadRecorded, replay } from "./replay.js";

const file = new URL("./fixtures/runs.json", import.meta.url), recorded = JSON.parse(readFileSync(file, "utf8")), { hill } = await loadRecorded();
recorded.scenarios = recorded.scenarios.map(run => {
  const { trace, events, state } = replay(recorded, hill, run), was = run.fallReason || "no fall", now = state.fallReason || "no fall";
  if (was !== now) console.log(`${run.name}: ${was} is now ${now}`);
  return { ...run, trace, events, fallReason: state.fallReason };
});
writeFileSync(file, `${JSON.stringify(recorded)}\n`);
console.log(`Recorded ${recorded.scenarios.length} runs.`);
