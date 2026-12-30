import { describe, expect, it } from "vite-plus/test";
import {
  graphOverview,
  layoutGraph,
  parsePackages,
  parseScalars,
  parseWorkflow,
} from "./diagramData";
import { compareSettings, configSettings, pairMetric, readTrainingLog } from "./trainingComparison";

describe("parseWorkflow", () => {
  it("reads every documented form of needs and ignores step lists", () => {
    const graph = parseWorkflow(`name: CI
on: push
jobs:
  build:
    name: "Build app"
    runs-on: ubuntu-latest
    steps:
      - run: echo needs: nothing
  test:
    needs: build
    runs-on: ubuntu-latest
  lint: # comment
    needs:
      [
        build, # comment
        "test",
      ]
  deploy:
    needs: [test, lint]
  publish:
    needs:
    - deploy
    - missing
  solo:
    steps:
      - run: echo "independent"
env:
  FOO: bar
`);
    expect(graph.nodes.map((node) => [node.id, node.label, node.detail])).toEqual([
      ["build", "Build app", "ubuntu-latest"],
      ["test", "test", "ubuntu-latest"],
      ["lint", "lint", ""],
      ["deploy", "deploy", ""],
      ["publish", "publish", ""],
      ["solo", "solo", ""],
    ]);
    expect(graph.edges).toEqual([
      ["build", "test"],
      ["build", "lint"],
      ["test", "lint"],
      ["test", "deploy"],
      ["lint", "deploy"],
      ["deploy", "publish"],
    ]);
    expect(layoutGraph(graph).get("deploy")?.x).toBeGreaterThan(layoutGraph(graph).get("lint")!.x);
    const overview = graphOverview(graph, null);
    expect(overview.connected).toBe(5);
    expect(overview.columns.flat()).not.toContain("solo");
    expect(overview.edges).toContainEqual(["test", "deploy"]);
    expect(graphOverview(graph, "solo").columns).toEqual([["solo"]]);
  });
});

describe("parseScalars", () => {
  it("skips missing samples and marks a step that goes back as a restart", () => {
    const [loss, acc] = parseScalars(
      "run.csv",
      "step,loss,acc\n0,2.0,\n10,1.5,0.4\n20,nan,0.5\n10,1.4,0.45\n20,1.2,0.6\n",
    );
    expect(loss).toEqual({
      name: "loss",
      points: [
        [0, 2],
        [10, 1.5],
        [10, 1.4],
        [20, 1.2],
      ],
      restarts: [2],
    });
    expect(acc?.points).toEqual([
      [10, 0.4],
      [20, 0.5],
      [10, 0.45],
      [20, 0.6],
    ]);
  });

  it("reads JSON lines and falls back to the row index without a step column", () => {
    expect(parseScalars("log.jsonl", '{"reward": 1}\nnot json\n{"reward": 3}\n')).toEqual([
      {
        name: "reward",
        points: [
          [0, 1],
          [1, 3],
        ],
        restarts: [],
      },
    ]);
  });
});

describe("run comparison", () => {
  it("uses exact samples in the visible segment and discards partial records", () => {
    const baseline = readTrainingLog({
      path: "baseline.csv",
      contents:
        'step,note,reward,seed\n0,"early, recorded",0,7\n10,,4,7\n15,,5,7\n0,"restart\ncheckpoint",,7\n5,,1,7\n10,,3,7\n15,,4',
      truncated: true,
    });
    const candidate = readTrainingLog({
      path: "candidate.jsonl",
      contents:
        '{"step": 5, "reward": 2, "seed": 19}\n{"step": 10, "reward": 7}\n{"step": 15, "reward": 8}\n{"step": null, "reward": 99}',
      truncated: false,
    });
    expect(pairMetric(baseline, candidate, "reward")).toMatchObject({
      comparable: true,
      paired: [
        [5, 1, 2],
        [10, 3, 7],
      ],
      restarted: true,
      truncated: true,
    });
    expect(pairMetric({ ...baseline, stepKey: null }, candidate, "reward").paired).toEqual([]);
    const selectedConfig = configSettings({
      path: "config.yaml",
      contents: "training:\n  seed: 7\n  learning_rate: 3.0e-4\n",
      truncated: false,
    });
    expect(compareSettings(baseline, candidate, undefined, selectedConfig)).toEqual([
      { key: "seed", baseline: "7", candidate: null },
      { key: "learning_rate", baseline: undefined, candidate: "0.0003" },
    ]);
  });
});

describe("parsePackages", () => {
  it("draws declared dependencies when only one manifest is available", () => {
    const graph = parsePackages([
      {
        path: "package.json",
        contents: '{"name":"app","dependencies":{"react":"19","@org/core":"workspace:*"}}',
      },
    ]);
    expect(graph.edges).toEqual([
      ["dependency:react", "package.json"],
      ["dependency:@org/core", "package.json"],
    ]);
    expect(graph.nodes[1]?.detail).toBe("19");
  });
  it("draws only explicit local dependencies between loaded packages", () => {
    const graph = parsePackages([
      {
        path: "packages/a/package.json",
        contents: '{"name":"@scope/a","dependencies":{"react":"1","b":"*"}}',
      },
      {
        path: "packages/b/package.json",
        contents:
          '{"name":"b","devDependencies":{"a":"workspace:@scope/a@*"},"optionalDependencies":{"also-a":"link:../a"}}',
      },
      { path: "broken/package.json", contents: "{" },
    ]);
    expect(graph.nodes.map((node) => node.label)).toEqual(["@scope/a", "b"]);
    expect(graph.edges).toEqual([["packages/a/package.json", "packages/b/package.json"]]);
  });
});
