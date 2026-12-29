import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadScriptFile, slugFromPath } from "../cli/loadScript";
import { QUEUE_DIR } from "./evidence";
import { PUBLISH_LOG } from "./publishLog";

/** Where the publishing workflow may keep its log. The first one that exists is used. */
export const PUBLISH_LOG_PATHS = [PUBLISH_LOG, join("scripts", "publish-log.json")];

export type Topic = { slug: string; title: string; from: string };

/** "71-ai-bug-modal-focus" -> "ai-bug-modal-focus": the number is posting order, not topic. */
export const topicKey = (slug: string): string => slug.replace(/^\d+-/, "");

/**
 * Topics in a publish log, whatever its layout: every object with a string
 * `slug` (or a `script`/`file` path), or a map keyed by slug.
 */
export const topicsInLog = (log: unknown, from: string): Topic[] => {
  const topics: Topic[] = [];
  const visit = (value: unknown, key?: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => visit(v));
    if (typeof value !== "object" || value === null) {
      if (key === undefined && typeof value === "string") topics.push({ slug: slugFromPath(value), title: "", from });
      return;
    }
    const o = value as Record<string, unknown>;
    const named = [o.slug, o.script, o.file].find((v): v is string => typeof v === "string");
    const slug = named ? slugFromPath(named) : key !== undefined && /^\d+-/.test(key) ? key : undefined;
    if (slug) topics.push({ slug, title: typeof o.title === "string" ? o.title : "", from });
    else for (const [k, v] of Object.entries(o)) visit(v, k);
  };
  visit(log);
  return topics;
};

const scriptsIn = (dir: string): Topic[] =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => /\.ya?ml$/.test(f))
        .sort()
        .map((f) => {
          const r = loadScriptFile(join(dir, f));
          return { slug: slugFromPath(f), title: r.success ? r.data.title : "", from: dir };
        })
    : [];

/** Everything already covered: the publish log (when there is one) and every script in the repo. */
export const coveredTopics = (root = "."): { log?: string; topics: Topic[] } => {
  const log = PUBLISH_LOG_PATHS.find((p) => existsSync(join(root, p)));
  return {
    ...(log ? { log } : {}),
    topics: [
      ...(log ? topicsInLog(JSON.parse(readFileSync(join(root, log), "utf8")), log) : []),
      ...["scripts", join("scripts", "archive"), QUEUE_DIR].flatMap((d) => scriptsIn(join(root, d)).map((t) => ({ ...t, from: d }))),
    ],
  };
};

export const nextNumber = (topics: readonly Topic[]): number =>
  Math.max(0, ...topics.map((t) => Number(/^(\d+)-/.exec(t.slug)?.[1] ?? 0))) + 1;
