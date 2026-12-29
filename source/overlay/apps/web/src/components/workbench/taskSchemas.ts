import type { OrchestrationV2Run } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const Confidence = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }));

export const ResearchResult = Schema.Struct({
  question: Schema.String,
  summary: Schema.String,
  sources: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
      url: Schema.String,
      verified: Schema.Boolean,
      note: Schema.String,
    }),
  ),
  claims: Schema.Array(
    Schema.Struct({
      text: Schema.String,
      confidence: Confidence,
      status: Schema.Literals(["verified", "unverified", "contradicted"]),
      sourceIds: Schema.Array(Schema.String),
    }),
  ),
  ideas: Schema.Array(
    Schema.Struct({
      rank: Schema.Int,
      title: Schema.String,
      rationale: Schema.String,
      estimatedPayoff: Schema.String,
    }),
  ),
});
export type ResearchResult = typeof ResearchResult.Type;

export const CriticResult = Schema.Struct({
  revision: Schema.Struct({ commit: Schema.String, dirty: Schema.Boolean }),
  paths: Schema.Array(Schema.String),
  findings: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      severity: Schema.Literals(["high", "medium", "low"]),
      evidence: Schema.Array(
        Schema.Struct({ path: Schema.String, line: Schema.Int, quote: Schema.String }),
      ),
      missingBaselines: Schema.Array(Schema.String),
      cheapestExperiment: Schema.String,
    }),
  ),
});
export type CriticResult = typeof CriticResult.Type;

// The title marks which runs a view owns; bump the version when the shape changes.
const RESEARCH_TITLE = "t3.workbench.research/1";
const CRITIC_TITLE = "t3.workbench.critic/1";

function outputSchema(schema: Schema.Top, title: string): Record<string, Schema.Json> {
  const document = Schema.toJsonSchemaDocument(schema);
  return {
    ...(document.schema as Record<string, Schema.Json>),
    ...(document.definitions && Object.keys(document.definitions).length > 0
      ? { $defs: document.definitions as Schema.Json }
      : {}),
    title,
  };
}

export const researchSchema = outputSchema(ResearchResult, RESEARCH_TITLE);
export const criticSchema = outputSchema(CriticResult, CRITIC_TITLE);

export function researchPrompt(question: string): string {
  return [
    `Research this question: ${question}`,
    "",
    "Work it as a scoped research run:",
    "1. Split the question into two to five independent sub-questions. If you can start subagents or child tasks, give each sub-question its own; otherwise work through them in turn.",
    "2. Prefer primary sources. Mark a source verified only after you have read the part that supports what you cite it for.",
    "3. Give each claim a confidence from 0 to 1 and the ids of its sources. Mark a claim contradicted when sources disagree.",
    "4. Rank ideas for what to do next. Each expected payoff is your estimate, not a measurement: say what it depends on.",
    "Keep the summary to one short paragraph. Do not change any files.",
  ].join("\n");
}

export function criticPrompt(focus: string): string {
  return [
    `Critique ${focus.trim() || "the current state of this project"} as a skeptical reviewer.`,
    "",
    "First record what you review: run `git rev-parse HEAD` and `git status --porcelain` in the workspace, and list the paths you read.",
    "For each finding, cite evidence as a file path, a line number and a short quote. Rate its severity as high, medium or low.",
    "Name the baselines or comparisons that are missing, and the cheapest experiment that would show whether the finding is real.",
    "Report only what the evidence supports. Do not change any files.",
  ].join("\n");
}

export type TaskKind = "research" | "critic";

export function taskKindOf(run: Pick<OrchestrationV2Run, "outputSchema">): TaskKind | null {
  const title = run.outputSchema?.title;
  return title === RESEARCH_TITLE ? "research" : title === CRITIC_TITLE ? "critic" : null;
}

const decodeResearch = Schema.decodeUnknownOption(ResearchResult);
const decodeCritic = Schema.decodeUnknownOption(CriticResult);

export function readResearch(value: unknown): ResearchResult | null {
  return Option.getOrNull(decodeResearch(value));
}

export function readCritic(value: unknown): CriticResult | null {
  return Option.getOrNull(decodeCritic(value));
}

/** Only web links are opened; anything else an agent wrote stays text. */
export function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}
