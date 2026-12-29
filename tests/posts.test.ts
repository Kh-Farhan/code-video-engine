import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadScriptFile } from "../src/cli/loadScript";
import { pipelinePaths } from "../src/cli/paths";
import { loadMetadataConfig } from "../src/metadata";
import { planPosts, THUMBNAIL_MAX_BYTES, zonedInstant } from "../src/queue/posts";

const at = (...a: Parameters<typeof zonedInstant>) => zonedInstant(...a).toISOString();

describe("posting time", () => {
  it("reads the clock of the time zone", () => {
    expect(at("2027-01-02", "17:00", "Asia/Tokyo")).toBe("2027-01-02T08:00:00.000Z");
    expect(at("2027-01-02", "17:00", "America/New_York")).toBe("2027-01-02T22:00:00.000Z");
  });

  it("keeps the same local time across a clock change", () => {
    // New York moves its clocks on March 14, 2027.
    expect(at("2027-03-13", "17:00", "America/New_York")).toBe("2027-03-13T22:00:00.000Z");
    expect(at("2027-03-13", "17:00", "America/New_York", 1)).toBe("2027-03-14T21:00:00.000Z");
  });

  it.each([
    ["2027-02-30", "17:00", "Asia/Tokyo"],
    ["2027-01-02", "5pm", "Asia/Tokyo"],
    ["2027-01-02", "17:00", "Nowhere/City"],
    ["2027-03-14", "02:30", "America/New_York"],
  ])("rejects %s %s %s", (date, time, zone) => {
    expect(() => zonedInstant(date, time, zone)).toThrow();
  });
});

describe("planPosts", () => {
  const slugs = ["test-posts-a", "test-posts-b"];
  const loaded = loadScriptFile("scripts/archive/70-ai-bug-usememo-missing-query.yaml");
  if (!loaded.success) throw new Error("fixture script is invalid");
  const entries = slugs.map((slug) => ({ slug, script: loaded.data }));
  const schedule = { from: "2027-01-31", at: "17:00", timeZone: "Asia/Tokyo" };

  beforeAll(() => {
    for (const s of slugs) {
      const video = pipelinePaths(s).video("short");
      mkdirSync(dirname(video), { recursive: true });
      writeFileSync(video, "12345");
      writeFileSync(pipelinePaths(s).cover, "cover");
      writeFileSync(pipelinePaths(s).instagramVideo, "1234567");
    }
  });
  afterAll(() => {
    for (const s of slugs) rmSync(pipelinePaths(s).outDir, { recursive: true, force: true });
  });

  it("plans one post a day with text both platforms accept", () => {
    const plan = planPosts(entries, schedule, loadMetadataConfig(), Date.parse("2027-01-30"));
    expect(plan.map((p) => p.publishAt)).toEqual(["2027-01-31T08:00:00.000Z", "2027-02-01T08:00:00.000Z"]);
    for (const p of plan) {
      expect(p.sizeBytes).toBe(5);
      expect(p.youtube.thumbnail).toBe(resolve(pipelinePaths(p.slug).cover));
      expect(p.youtube.title.length).toBeLessThanOrEqual(100);
      expect([p.youtube.title, p.youtube.description, ...p.youtube.tags].join()).not.toMatch(/[<>]/);
      expect(p.instagram.video).toBe(resolve(pipelinePaths(p.slug).instagramVideo));
      expect(p.instagram.sizeBytes).toBe(7);
      expect(p.instagram.caption.length).toBeLessThanOrEqual(2200);
    }
  });

  it("refuses a missing or too large cover", () => {
    const plan = () => planPosts(entries, schedule, loadMetadataConfig(), Date.parse("2027-01-30"));
    const { cover } = pipelinePaths(slugs[1]!);
    try {
      rmSync(cover);
      expect(plan).toThrow(/no cover/);
      writeFileSync(cover, Buffer.alloc(THUMBNAIL_MAX_BYTES + 1));
      expect(plan).toThrow(/over 2 MB/);
    } finally {
      writeFileSync(cover, "cover");
    }
  });

  it("refuses a time that has passed", () => {
    expect(() => planPosts(entries, schedule, loadMetadataConfig(), Date.parse("2027-02-01"))).toThrow(/passed/);
  });
});
