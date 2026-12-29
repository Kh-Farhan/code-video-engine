import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { batchPage, mergeState, narrationCharacters } from "../src/queue/batch";
import { timingProblems } from "../src/queue/check";
import { localDate, markPublished, publishLogSchema, readPublishLog } from "../src/queue/publishLog";
import { coveredTopics } from "../src/queue/topics";

const SCRIPT = "scripts/archive/70-ai-bug-usememo-missing-query.yaml";
let root: string;
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "batch-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("only merged scripts go into a batch", () => {
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root, stdio: "pipe" });
  const state = () => mergeState(["71-a", "72-b"], root, "merged");

  beforeEach(() => {
    git("init", "-q");
    for (const s of ["71-a", "72-b"]) {
      put(`scripts/queue/${s}.yaml`, s);
      put(`scripts/evidence/${s}/generated.tsx`, s);
    }
    git("add", ".");
    git("commit", "-qm", "merged");
    git("branch", "merged");
  });

  it("accepts scripts that match the default branch", () => {
    expect(state()).toEqual({ changed: new Map(), missing: [] });
  });

  it("rejects a script that was never committed", () => {
    put("scripts/queue/73-c.yaml", "new");
    expect(mergeState(["73-c"], root, "merged").changed.get("73-c")).toEqual(["scripts/queue/73-c.yaml"]);
  });

  it("rejects a script committed only on another branch", () => {
    put("scripts/queue/71-a.yaml", "edited");
    git("commit", "-qam", "not merged");
    expect([...state().changed.keys()]).toEqual(["71-a"]);
  });

  it("rejects a script whose evidence was edited or added to", () => {
    put("scripts/evidence/71-a/generated.tsx", "edited");
    put("scripts/evidence/72-b/extra.txt", "added");
    expect([...state().changed.keys()]).toEqual(["71-a", "72-b"]);
  });

  it("reports merged scripts this checkout does not have", () => {
    rmSync(join(root, "scripts/queue/72-b.yaml"));
    expect(state().missing).toEqual(["72-b"]);
  });

  it("fails when the default branch is unknown", () => {
    expect(() => mergeState(["71-a"], root, "origin/main")).toThrow(/git fetch/);
  });
});

describe("publish log", () => {
  const slug = "70-ai-bug-usememo-missing-query";
  beforeEach(() => {
    mkdirSync(join(root, "scripts/queue"), { recursive: true });
    cpSync(SCRIPT, join(root, `scripts/queue/${slug}.yaml`));
  });

  it("logs a video, archives its script and counts as a covered topic", () => {
    expect(markPublished({ slug, on: "2026-12-30" }, root)).toEqual({ moved: true });
    expect(existsSync(join(root, `scripts/queue/${slug}.yaml`))).toBe(false);
    expect(existsSync(join(root, `scripts/archive/${slug}.yaml`))).toBe(true);
    expect(coveredTopics(root).topics.map((t) => t.from)).toEqual(["publish-log.json", "scripts/archive"]);
  });

  it("adds a link later without losing the date or a second entry", () => {
    markPublished({ slug, on: "2026-12-30", links: { youtube: "https://youtube.com/shorts/a" } }, root);
    expect(markPublished({ slug, links: { instagram: "https://instagram.com/reel/b" } }, root)).toEqual({ moved: false });
    expect(readPublishLog(root).videos).toMatchObject([
      { slug, publishedOn: "2026-12-30", youtube: "https://youtube.com/shorts/a", instagram: "https://instagram.com/reel/b" },
    ]);
  });

  it.each([{ on: "30-12-2026" }, { links: { youtube: "youtube" } }])("changes nothing on bad input: %o", (bad) => {
    expect(() => markPublished({ slug, ...bad }, root)).toThrow();
    expect(existsSync(join(root, "publish-log.json"))).toBe(false);
    expect(existsSync(join(root, `scripts/queue/${slug}.yaml`))).toBe(true);
  });

  it("rejects an unknown script", () => {
    expect(() => markPublished({ slug: "99-nope" }, root)).toThrow(/no script/);
  });

  it("uses the local day", () => {
    expect(localDate(new Date(2026, 11, 9, 0, 5))).toBe("2026-12-09");
  });

  it("the committed log is valid", () => {
    expect(publishLogSchema.safeParse(JSON.parse(readFileSync("publish-log.json", "utf8"))).success).toBe(true);
  });
});

describe("batch output", () => {
  it("counts narration without pause markers", () => {
    expect(narrationCharacters({ scenes: [{ type: "text", text: "x", narration: "One. [pause:600] Two." }] })).toBeLessThan(12);
  });

  it("checks the time limits per series", () => {
    expect(timingProblems({ guess: 6, reveal: 9, total: 35 }, "ai-tool-drop")).toEqual([]);
    expect(timingProblems({ guess: 8, reveal: 11, total: 35 }, "ai-bug")).toHaveLength(3);
  });

  it("marks silent videos and escapes titles", () => {
    const html = batchPage([{ slug: "71-a", title: "Why <img> fails", silent: true, problems: [] }]);
    expect(html).toContain("Why &lt;img&gt; fails");
    expect(html).toContain("do not publish");
    expect(html).toContain('href="71-a/upload.html"');
  });
});
