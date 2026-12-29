import { stripNarrationMarkup } from "../schema/audioTags";
import { queueTiming, type QueueEntry } from "./check";
import { isExperiment, seriesLabels } from "./evidence";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

/** The pull request table: series, hook line, length, sources, evidence link. */
export const queueTable = (entries: readonly QueueEntry[], link: (path: string) => string): string =>
  [
    "| Script | Series | Hook line | Length | Guess / reveal | Sources | Evidence |",
    "|---|---|---|---|---|---|---|",
    ...entries.flatMap(({ slug, path, script, evidence }) => {
      if (!script || !evidence) return [];
      const t = queueTiming(script);
      const at = (n?: number) => (n === undefined ? "none" : `${n.toFixed(1)}s`);
      const urls = [...new Set(evidence.sources.map((s) => s.url))];
      const dir = `scripts/evidence/${slug}`;
      const what = isExperiment(evidence) ? "prompt, code, test result" : "sources and quotes";
      return [
        `| [${slug}](${link(path)}) | ${seriesLabels[evidence.series]} | ${cell(stripNarrationMarkup(script.scenes[0]!.narration))} | ${at(t.total)} | ${at(t.guess)} / ${at(t.reveal)} | ${urls.join("<br>") || "own test"} | [${what}](${link(dir)}) |`,
      ];
    }),
  ].join("\n");
