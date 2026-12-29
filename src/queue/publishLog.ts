import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { loadScriptFile } from "../cli/loadScript";
import { ARCHIVE_DIR, QUEUE_DIR } from "./evidence";

export const PUBLISH_LOG = "publish-log.json";

export const publishPlatforms = ["youtube", "instagram", "tiktok"] as const;
export type PublishPlatform = (typeof publishPlatforms)[number];

const isoDate = z.iso.date();
const link = z.url({ protocol: /^https$/ });

export const publishLogSchema = z.strictObject({
  videos: z.array(
    z.strictObject({
      slug: z.string().min(1),
      title: z.string(),
      publishedOn: isoDate,
      youtube: link.optional(),
      instagram: link.optional(),
      tiktok: link.optional(),
    }),
  ),
});
export type PublishLog = z.infer<typeof publishLogSchema>;

export const readPublishLog = (root = "."): PublishLog => {
  const path = join(root, PUBLISH_LOG);
  if (!existsSync(path)) return { videos: [] };
  const parsed = publishLogSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new Error(`${path} is invalid:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/** Today where the user is, as YYYY-MM-DD: toISOString would give the UTC day. */
export const localDate = (d = new Date()): string =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

export type Published = { slug: string; on?: string; links?: Partial<Record<PublishPlatform, string>> };

/**
 * Log a video as published and move its script from the queue to the archive,
 * so no later batch renders it. Run again to add a link: what is already logged is kept.
 */
export const markPublished = ({ slug, on, links = {} }: Published, root = "."): { moved: boolean } => {
  const log = readPublishLog(root);
  const queued = join(root, QUEUE_DIR, `${slug}.yaml`);
  const archived = join(root, ARCHIVE_DIR, `${slug}.yaml`);
  const from = [queued, archived].find((p) => existsSync(p));
  if (!from) throw new Error(`no script ${slug}.yaml in ${QUEUE_DIR}/ or ${ARCHIVE_DIR}/`);
  if (from === queued && existsSync(archived)) throw new Error(`${slug}.yaml is in both ${QUEUE_DIR}/ and ${ARCHIVE_DIR}/: remove one`);
  const script = loadScriptFile(from);
  if (!script.success) throw new Error(`${from}: ${script.errors.join("; ")}`);

  const old = log.videos.find((v) => v.slug === slug);
  const entry = { ...old, slug, title: script.data.title, publishedOn: on ?? old?.publishedOn ?? localDate(), ...links };
  const videos = old ? log.videos.map((v) => (v === old ? entry : v)) : [...log.videos, entry];
  const next = publishLogSchema.safeParse({ videos });
  if (!next.success) throw new Error(z.prettifyError(next.error));
  writeFileSync(join(root, PUBLISH_LOG), `${JSON.stringify(next.data, null, 2)}\n`);
  if (from === queued) {
    mkdirSync(join(root, ARCHIVE_DIR), { recursive: true });
    renameSync(queued, archived);
  }
  return { moved: from === queued };
};
