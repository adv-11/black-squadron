import { strict as assert } from "node:assert";
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { activityTree, groupActivity } from "../source/overlay/apps/web/src/components/workbench/mapView.ts";

const part = (kind, id, parent, time) => ({
  kind, id, parent, time, status: "completed", label: id, detail: "",
});
const agents = Array.from({ length: 24 }, (_, i) => part("Agent", "agent-" + i, "run", i + 1));
const calls = Array.from({ length: 92 }, (_, i) => ({
  ...part("Tool", "call-" + i, agents[i % agents.length].id, 25 + i),
  groupKey: "read",
}));
const activity = [...agents, ...calls];
const parts = [part("Run", "run", null, 0), ...activity];

function sample() {
  const groups = groupActivity(activity);
  const page = groups.slice(-4);
  return activityTree(parts, page, page.at(-1).latest.id);
}
assert.equal(groupActivity(activity).length, 48);
assert.equal(sample().children.length, 4);
assert.equal(sample().highlighted, true);
for (let i = 0; i < 1000; i++) sample();

const count = 200;
let highlighted = 0;
const times = Array.from({ length: 50 }, () => {
  const start = performance.now();
  for (let i = 0; i < count; i++) highlighted += Number(sample().highlighted);
  return (performance.now() - start) / count;
}).sort((a, b) => a - b);
assert.equal(highlighted, count * times.length);
console.log("Simulated run. 24 agents, 92 tool calls, four groups on the last page.");
console.log(process.version, process.platform, cpus()[0].model);
console.log("Group and build one tree. Milliseconds per call, 50 batch means of 200 calls.");
console.log("Median", ((times[24] + times[25]) / 2).toFixed(4), "p95", times[47].toFixed(4));
