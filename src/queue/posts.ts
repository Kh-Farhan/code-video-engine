import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { buildYoutubeTags, instagramCaption, resolveMeta, youtubeDescription, youtubeTitle, type MetadataConfig } from "../metadata";
import { pipelinePaths } from "../cli/paths";
import type { Script } from "../schema/script";

/** The week's posts, ready to hand to a scheduler. Written by `pnpm queue posts`, read by the /post-week skill. */
export const POSTS_FILE = "out/posts.json";

/** Science & Technology, as in the upload kit's checklist. */
export const YOUTUBE_CATEGORY_ID = 28;

/** The scheduler refuses a larger YouTube thumbnail. */
export const THUMBNAIL_MAX_BYTES = 2 * 1024 * 1024;

export type Post = {
  slug: string;
  /** Absolute path and exact size: the uploader needs both. */
  video: string;
  sizeBytes: number;
  /** The instant in UTC, and the same moment as the author reads it. */
  publishAt: string;
  localTime: string;
  /** `thumbnail`: absolute path of the Shorts cover. Without one, YouTube picks a frame itself, which can be the answer. */
  youtube: { title: string; description: string; tags: string[]; categoryId: number; thumbnail: string };
  /** Its own video: the scheduler has no cover field, so the cover is the first frame (`writeInstagramVideo`). */
  instagram: { caption: string; video: string; sizeBytes: number };
};

const wallClock = (instant: number, timeZone: string): number => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    })
      .formatToParts(instant)
      .map((x) => [x.type, Number(x.value)]),
  ) as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
};

/** The rendered Shorts cover, checked before anything is uploaded. */
export const coverFor = (slug: string): string => {
  const cover = resolve(pipelinePaths(slug).cover);
  const fix = `run "pnpm video thumbnail scripts/queue/${slug}.yaml"`;
  if (!existsSync(cover)) throw new Error(`${slug} has no cover.png: ${fix}`);
  if (statSync(cover).size > THUMBNAIL_MAX_BYTES) throw new Error(`${slug}: cover.png is over 2 MB, the limit for a YouTube thumbnail`);
  return cover;
};

const DAY_MS = 86_400_000;

/** Midnight UTC of a YYYY-MM-DD date, rejecting days that do not exist. */
const parseDate = (date: string): number => {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw new Error(`"${date}" is not a date: use YYYY-MM-DD`);
  return ms;
};

/** `date` + `days` at `time` on the clock in `timeZone`, as a UTC instant. */
export const zonedInstant = (date: string, time: string, timeZone: string, days = 0): Date => {
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!clock) throw new Error(`"${time}" is not a time: use HH:MM on a 24-hour clock`);
  const wanted = parseDate(date) + days * DAY_MS + Number(clock[1]) * 3_600_000 + Number(clock[2]) * 60_000;
  let at = wanted;
  try {
    // Twice: the first guess can land on the other side of a clock change.
    for (let i = 0; i < 2; i++) at += wanted - wallClock(at, timeZone);
  } catch {
    throw new Error(`"${timeZone}" is not a time zone: use a name like Europe/London`);
  }
  if (wallClock(at, timeZone) !== wanted) throw new Error(`${time} does not exist in ${timeZone} on that day because the clocks change: pick another time`);
  return new Date(at);
};

export type Schedule = { from: string; at: string; timeZone: string };

/** One post a day, in queue order. */
export const planPosts = (
  entries: readonly { slug: string; script: Script }[],
  { from, at, timeZone }: Schedule,
  config: MetadataConfig,
  now = Date.now(),
): Post[] =>
  entries.map(({ slug, script }, i) => {
    const instant = zonedInstant(from, at, timeZone, i);
    if (instant.getTime() <= now) throw new Error(`${slug} would go out at ${instant.toISOString()}, which has passed: start on a later day`);
    const meta = resolveMeta(script);
    const video = resolve(pipelinePaths(slug).video("short"));
    const reel = resolve(pipelinePaths(slug).instagramVideo);
    return {
      slug,
      video,
      sizeBytes: statSync(video).size,
      publishAt: instant.toISOString(),
      localTime: new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "full", timeStyle: "short" }).format(instant),
      youtube: {
        title: youtubeTitle(meta),
        description: youtubeDescription(meta, config),
        tags: buildYoutubeTags(meta, config),
        categoryId: YOUTUBE_CATEGORY_ID,
        thumbnail: coverFor(slug),
      },
      instagram: { caption: instagramCaption(meta, config), video: reel, sizeBytes: statSync(reel).size },
    };
  });
