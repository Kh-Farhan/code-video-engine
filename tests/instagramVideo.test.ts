import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pipelinePaths } from "../src/cli/paths";
import { remotionCliPath } from "../src/cli/remotion";
import { writeInstagramVideo } from "../src/queue/instagramVideo";
import { silentWav } from "../src/tts/wav";

const slug = "test-instagram-video";
const paths = pipelinePaths(slug);
const FRAMES = 6;

const remotion = (...args: string[]) => execFileSync(process.execPath, [remotionCliPath(), ...args], { encoding: "utf8" });
/** How many video frames the file holds. */
const frames = (file: string) =>
  remotion("ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=nb_frames", "-of", "default=nw=1:nk=1", file).trim();

describe("the Instagram copy", () => {
  beforeAll(() => {
    mkdirSync(paths.outDir, { recursive: true });
    copyFileSync("public/previews/ui-before.png", paths.cover);
    const sound = join(paths.outDir, "sound.wav");
    writeFileSync(sound, silentWav(FRAMES / 30, 48000));
    remotion(
      "ffmpeg", "-loglevel", "error", "-y", "-loop", "1", "-framerate", "30", "-i", "public/previews/ui-after.png", "-i", sound,
      "-frames:v", String(FRAMES), "-vf", "scale=1080:1920,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", paths.video("short"),
    );
  }, 60_000);
  afterAll(() => rmSync(paths.outDir, { recursive: true, force: true }));

  it("keeps the length, and is made again only when the video or cover changes", async () => {
    expect(await writeInstagramVideo(slug)).toBe(true);
    expect(frames(paths.instagramVideo)).toBe(String(FRAMES));
    expect(await writeInstagramVideo(slug)).toBe(false);
    const later = new Date(Date.now() + 60_000);
    utimesSync(paths.cover, later, later);
    expect(await writeInstagramVideo(slug)).toBe(true);
  }, 60_000);

  it("leaves nothing to upload when it fails", async () => {
    rmSync(paths.instagramVideo, { force: true });
    writeFileSync(paths.video("short"), "not a video");
    await expect(writeInstagramVideo(slug)).rejects.toThrow(/could not make the Instagram video/);
    expect(() => frames(paths.instagramVideo)).toThrow();
  }, 60_000);
});
