import { useAtomValue } from "@effect/atom-react";
import {
  resolveProviderSkillsForCwd,
  resolveProviderSkillSourceKind,
} from "@t3tools/client-runtime/providerSkills";
import type { EnvironmentId, ProviderInstanceId, ServerProviderSkill } from "@t3tools/contracts";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
import { useGT } from "gt-react";
import { CopyIcon } from "lucide-react";
import { useState } from "react";
import { writeTextToClipboard } from "../../hooks/useCopyToClipboard";
import { scoreProviderSkill, searchProviderSkills } from "../../providerSkillSearch";
import { serverEnvironment } from "../../state/server";
import { useProviderWorkspaceSnapshotRefresh } from "../chat/useProviderWorkspaceSnapshotRefresh";
import { Button } from "../ui/button";
import { Input } from "../ui/input";

const emptySkills: readonly ServerProviderSkill[] = [];

function suggestSkills(skills: readonly ServerProviderSkill[], context: string) {
  const words = [
    ...new Set(context.toLowerCase().match(/[\p{L}\p{N}]{3,}|\b(?:rl|ml|ui|ux|3d)\b/gu) ?? []),
  ]
    .filter(
      (word) =>
        !/^(the|this|for|with|you|and|from|new|thread|project|code|add|using|use|how|can|build|create|app)$/.test(
          word,
        ),
    )
    .slice(0, 16);
  return skills
    .map((skill) => {
      const source = resolveProviderSkillSourceKind(skill);
      const local = source === "repo" || source === "project";
      const matches = words
        .map((word) => ({ word, score: scoreProviderSkill(skill, word) ?? Infinity }))
        .filter((match) => match.score < (match.word.length <= 2 ? 6 : 35))
        .sort((a, b) => a.score - b.score);
      const score =
        (matches[0]?.score ?? (local ? 34 : Infinity)) -
        Math.min(matches.length, 4) * 3 -
        (local ? 4 : 0);
      return { skill, score, word: matches[0]?.word };
    })
    .filter(({ score }) => score < 35)
    .sort((left, right) => left.score - right.score)
    .slice(0, 4);
}

export default function ProjectSkills({
  environmentId,
  instanceId,
  cwd,
  projectName,
  threadTitle,
}: {
  environmentId: EnvironmentId;
  instanceId: ProviderInstanceId;
  cwd: string | null;
  projectName: string | undefined;
  threadTitle: string;
}) {
  const gt = useGT();
  const provider = useAtomValue(serverEnvironment.providersValueAtom(environmentId), (providers) =>
    providers?.find((entry) => entry.instanceId === instanceId),
  );
  const { scanning } = useProviderWorkspaceSnapshotRefresh({
    environmentId,
    instanceId,
    gitCwd: cwd,
  });
  const [query, setQuery] = useState("");
  const [copyResult, setCopyResult] = useState<{ name: string; copied: boolean }>();
  const skills = provider ? resolveProviderSkillsForCwd(provider, cwd) : emptySkills;
  const available = searchProviderSkills(skills, query);
  const suggested =
    scanning || query.trim()
      ? []
      : suggestSkills(available, (projectName ?? "") + " " + threadTitle);
  const others = available.filter((skill) => !suggested.some((entry) => entry.skill === skill));

  async function copySkill(name: string) {
    try {
      await writeTextToClipboard("$" + name);
      setCopyResult({ name, copied: true });
    } catch {
      setCopyResult({ name, copied: false });
    }
  }

  function skillRows(entries: readonly ServerProviderSkill[]) {
    return (
      <ul className="divide-y divide-border border-y border-border">
        {entries.map((skill) => {
          const label = formatProviderSkillDisplayName(skill);
          const suggestion = suggested.find((entry) => entry.skill === skill);
          const description = skill.shortDescription ?? skill.description;
          const result = copyResult?.name === skill.name ? copyResult.copied : undefined;
          return (
            <li key={skill.name} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  {label !== skill.name && (
                    <span className="text-sm font-medium wrap-anywhere">{label}</span>
                  )}
                  <code className="font-mono text-sm wrap-anywhere">{"$" + skill.name}</code>
                  {suggestion && (
                    <span className="text-xs text-workbench-secondary">
                      {suggestion.word
                        ? gt`Matches “${{ word: suggestion.word }}”`
                        : gt`Project skill`}
                    </span>
                  )}
                </div>
                {description && (
                  <p className="line-clamp-3 text-sm text-muted-foreground">{description}</p>
                )}
                {result !== undefined && (
                  <p className="text-xs text-muted-foreground" role="status">
                    {result ? gt`Copied` : gt`Could not copy the skill name.`}
                  </p>
                )}
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label={gt`Copy ${{ skill: skill.name }}`}
                onClick={() => void copySkill(skill.name)}
              >
                <CopyIcon aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">{projectName ?? threadTitle}</span>
        <span className="text-muted-foreground">
          {provider?.displayName ?? provider?.driver ?? instanceId}
        </span>
      </div>
      <Input
        type="search"
        aria-label={gt`Search skills`}
        placeholder={gt`Search skills`}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {suggested.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">{gt`Suggested for this project`}</h3>
          {skillRows(suggested.map((entry) => entry.skill))}
        </section>
      )}
      {others.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">{gt`Available skills`}</h3>
          {skillRows(others)}
        </section>
      )}
      {available.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {scanning
            ? gt`Scanning for skills…`
            : query.trim()
              ? gt`No matching skills.`
              : gt`This provider has no available skills here.`}
        </p>
      )}
    </div>
  );
}
