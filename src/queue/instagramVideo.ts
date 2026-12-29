import { spawn } from "node:child_process";
import { existsSync, renameSync, rmSync, statSync } from "node:fs";
import { pipelinePaths } from "../cli/paths";
import { remotionCliPath } from "../cli/remotion";
import { FPS, presets } from "../theme";
import { coverFor } from "./posts";

/**
 * ffmpeg arguments that swap the first frame of `video` for `cover`. The frame
 * is replaced, not added, so the length, the sound and the captions stay in step.
 */
export const instagramVideoArgs = (video: string, cover: string, output: string): string[] => {
  const { width, height } = presets.short;
  return [
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", cover,
    // Just short of one frame, so rounding never drops the second one.
    "-ss", (1 / FPS - 0.0001).toFixed(4), "-i", video,
    "-i", video,
    "-filter_complex",
    `[0:v]scale=${width}:${height}:out_color_matrix=bt709:out_range=tv,format=yuv420p[cover];[1:v]format=yuv420p[rest];[cover][rest]concat=n=2:v=1:a=0[v]`,
    "-map", "[v]", "-map", "2:a",
    "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-r", String(FPS),
    "-c:a", "copy", "-movflags", "+faststart",
    output,
  ];
};

/** Makes `out/<slug>/<slug>-instagram.mp4` unless it is newer than the video and the cover. True when it was made. */
export const writeInstagramVideo = async (slug: string): Promise<boolean> => {
  const paths = pipelinePaths(slug);
  const video = paths.video("short");
  const output = paths.instagramVideo;
  const cover = coverFor(slug);
  const madeAt = existsSync(output) ? statSync(output).mtimeMs : 0;
  if (madeAt > statSync(video).mtimeMs && madeAt > statSync(cover).mtimeMs) return false;

  // Renamed when complete, so a stopped run never leaves half a video to upload.
  const partial = output.replace(/\.mp4$/, ".partial.mp4");
  await new Promise<void>((done, fail) => {
    const child = spawn(process.execPath, [remotionCliPath(), "ffmpeg", ...instagramVideoArgs(video, cover, partial)], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
    child.on("error", fail);
    child.on("close", (code) => {
      if (code === 0 && existsSync(partial)) return done();
      rmSync(partial, { force: true });
      fail(new Error(`${slug}: could not make the Instagram video: ${stderr.trim() || `exit code ${code}`}`));
    });
  });
  renameSync(partial, output);
  return true;
};
