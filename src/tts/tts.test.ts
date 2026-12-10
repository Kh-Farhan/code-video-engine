import { mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  audioDirForSlug,
  audioDurationFromBytes,
  toPublicPath,
  createTtsProvider,
  estimateSpeechSeconds,
  measureAudioDuration,
  TtsError,
  withCache,
  type TtsBackend,
} from "./index";
import { createMockBackend } from "./mock";
import { findAudio, pacingHint, retryDelaySeconds } from "./gemini";
import { floatToPcm16, type KokoroModel } from "./kokoro";
import { silentWav, wrapPcmAsWav } from "./wav";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tts-test-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("mock provider", () => {
  it("estimates about 150 words per minute", () => {
    expect(estimateSpeechSeconds(words(150))).toBe(60);
    expect(estimateSpeechSeconds(words(25))).toBe(10);
    expect(estimateSpeechSeconds(words(25), 2)).toBe(5);
    expect(estimateSpeechSeconds("Hi")).toBe(0.5);
  });

  it("writes a silent WAV whose measured duration matches the estimate", async () => {
    const tts = createTtsProvider("mock", { cacheDir: dir });
    const result = await tts.synthesize(words(30));
    expect(result.path.startsWith(dir)).toBe(true);
    expect(result.path.endsWith(".wav")).toBe(true);
    expect(result.cached).toBe(false);
    expect(result.durationSeconds).toBeCloseTo(12, 3);
    expect(await measureAudioDuration(result.path)).toBeCloseTo(12, 3);
  });

  it("applies speaking rate", async () => {
    const tts = createTtsProvider("mock", { cacheDir: dir });
    const fast = await tts.synthesize(words(30), { speakingRate: 1.5 });
    expect(fast.durationSeconds).toBeCloseTo(8, 3);
  });

  it("rejects empty text and bad rates", async () => {
    const tts = createTtsProvider("mock", { cacheDir: dir });
    await expect(tts.synthesize("   ")).rejects.toThrow(TtsError);
    await expect(tts.synthesize("hi", { speakingRate: 0 })).rejects.toThrow(/speakingRate/);
  });
});

describe("cache", () => {
  const counting = () => {
    const backend = createMockBackend();
    const generate = vi.fn(backend.generate);
    return { backend: { ...backend, generate } satisfies TtsBackend, generate };
  };

  it("reuses the file for the same text, voice and provider", async () => {
    const { backend, generate } = counting();
    const tts = withCache(backend, dir);
    const a = await tts.synthesize("Hello there, world.");
    const b = await tts.synthesize("  Hello there, world.  ");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(b.path).toBe(a.path);
    expect(b.cached).toBe(true);
    expect(b.durationSeconds).toBe(a.durationSeconds);
  });

  it("survives a new provider instance (cache is on disk)", async () => {
    await withCache(createMockBackend(), dir).synthesize("Persisted line.");
    const { backend, generate } = counting();
    const result = await withCache(backend, dir).synthesize("Persisted line.");
    expect(generate).not.toHaveBeenCalled();
    expect(result.cached).toBe(true);
  });

  it("generates again when text, voice or rate changes", async () => {
    const { backend, generate } = counting();
    const tts = withCache(backend, dir);
    const paths = new Set([
      (await tts.synthesize("One")).path,
      (await tts.synthesize("Two")).path,
      (await tts.synthesize("One", { voiceId: "other" })).path,
      (await tts.synthesize("One", { speakingRate: 1.2 })).path,
    ]);
    expect(paths.size).toBe(4);
    expect(generate).toHaveBeenCalledTimes(4);
  });

  it("does not share files between providers", async () => {
    const mock = withCache(createMockBackend(), dir);
    const other = withCache({ ...createMockBackend(), name: "gemini" }, dir);
    const a = await mock.synthesize("Same text", { voiceId: "v" });
    const b = await other.synthesize("Same text", { voiceId: "v" });
    expect(a.path).not.toBe(b.path);
  });

  it("dedupes concurrent requests for the same key", async () => {
    const { backend, generate } = counting();
    const tts = withCache(backend, dir);
    const results = await Promise.all([
      tts.synthesize("Once"),
      tts.synthesize("Once"),
      tts.synthesize("Once"),
    ]);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(results.every((r) => !r.cached)).toBe(true);
  });

  it("maps cache paths to public/-relative paths for the manifest", async () => {
    const publicDir = join(dir, "public");
    const tts = createTtsProvider("mock", { cacheDir: audioDirForSlug("my-video", publicDir) });
    const { path } = await tts.synthesize("Hello");
    expect(toPublicPath(path, publicDir)).toMatch(/^audio\/my-video\/mock-[0-9a-f]{32}\.wav$/);
    expect(() => toPublicPath(join(dir, "elsewhere.wav"), publicDir)).toThrow(/not inside/);
  });

  it("does not write a file when generation fails", async () => {
    const failing: TtsBackend = {
      ...createMockBackend(),
      generate: async () => {
        throw new TtsError("boom");
      },
    };
    await expect(withCache(failing, dir).synthesize("x")).rejects.toThrow("boom");
    const ok = await withCache(createMockBackend(), dir).synthesize("x");
    expect(ok.cached).toBe(false);
  });
});

describe("duration measurement", () => {
  it("reads WAV duration from the header", () => {
    expect(audioDurationFromBytes(silentWav(2.5, 8000))).toBeCloseTo(2.5, 6);
    const stereo = wrapPcmAsWav(new Uint8Array(24000 * 4), {
      sampleRate: 24000,
      channels: 2,
      bitsPerSample: 16,
    });
    expect(audioDurationFromBytes(stereo)).toBeCloseTo(1, 6);
  });

  // MPEG-1 Layer III, 128 kbps, 44.1 kHz, no padding, stereo: 417 bytes, 1152 samples.
  const mp3Frame = () => {
    const f = new Uint8Array(417);
    f.set([0xff, 0xfb, 0x90, 0x00]);
    return f;
  };
  const concat = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.byteLength;
    }
    return out;
  };

  it("sums CBR MP3 frames, skipping an ID3v2 tag", () => {
    const frames = Array.from({ length: 100 }, mp3Frame);
    const id3 = new Uint8Array(10 + 20);
    id3.set([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 20]);
    const seconds = audioDurationFromBytes(concat(id3, ...frames));
    expect(seconds).toBeCloseTo((100 * 1152) / 44100, 6);
  });

  it("uses the Xing frame count for VBR MP3", () => {
    const xing = mp3Frame();
    const v = new DataView(xing.buffer);
    xing.set([0x58, 0x69, 0x6e, 0x67], 4 + 32); // "Xing" after stereo side info
    v.setUint32(4 + 32 + 4, 1); // frames flag
    v.setUint32(4 + 32 + 8, 500);
    const seconds = audioDurationFromBytes(concat(xing, mp3Frame(), mp3Frame()));
    expect(seconds).toBeCloseTo((500 * 1152) / 44100, 6);
  });

  it("fails clearly on unknown formats", async () => {
    expect(() => audioDurationFromBytes(new Uint8Array(64))).toThrow(/not a WAV or MP3/);
  });
});

describe("real providers without network", () => {
  it("fail with a clear message when the key is missing", async () => {
    const fetch = vi.fn();
    const eleven = createTtsProvider("elevenlabs", { cacheDir: dir, env: {}, fetch });
    await expect(eleven.synthesize("Hi")).rejects.toThrow(/ELEVENLABS_API_KEY is not set/);
    const gemini = createTtsProvider("gemini", { cacheDir: dir, env: {}, fetch });
    await expect(gemini.synthesize("Hi")).rejects.toThrow(/GEMINI_API_KEY is not set/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects unknown provider names", () => {
    expect(() => createTtsProvider("polly")).toThrow(/Unknown TTS provider "polly"/);
  });

  /** The with-timestamps JSON: base64 audio plus a character alignment of the text sent. */
  const timestampsResponse = (bytes: Uint8Array, text: string, cost = 5) => {
    const chars = [...text];
    return new Response(
      JSON.stringify({
        audio_base64: Buffer.from(bytes).toString("base64"),
        alignment: {
          characters: chars,
          character_start_times_seconds: chars.map((_, i) => i * 0.05),
          character_end_times_seconds: chars.map((_, i) => i * 0.05 + 0.05),
        },
      }),
      { status: 200, headers: { "content-type": "application/json", "character-cost": String(cost) } },
    );
  };

  it("elevenlabs sends the documented request, reports billed characters and caches the mp3", async () => {
    const frame = new Uint8Array(417);
    frame.set([0xff, 0xfb, 0x90, 0x00]);
    const fetch = vi.fn(async () => timestampsResponse(frame, "Hello there.", 12));
    const tts = createTtsProvider("elevenlabs", {
      cacheDir: dir,
      env: { ELEVENLABS_API_KEY: "test-key" },
      fetch,
    });
    const result = await tts.synthesize("Hello there.", { voiceId: "voice123", speakingRate: 1.1 });
    const again = await tts.synthesize("Hello there.", { voiceId: "voice123", speakingRate: 1.1 });

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://api.elevenlabs.io/v1/text-to-speech/voice123/with-timestamps?output_format=mp3_44100_128",
    );
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
    expect(JSON.parse(init.body as string)).toEqual({
      text: "Hello there.",
      model_id: "eleven_multilingual_v2",
      voice_settings: { speed: 1.1 },
    });
    expect(result.path.endsWith(".mp3")).toBe(true);
    expect(result.durationSeconds).toBeCloseTo(1152 / 44100, 6);
    expect(result.billedCharacters).toBe(12);
    expect(again.billedCharacters).toBe(0);
    expect(again.segments?.map((s) => s.text)).toEqual(["Hello", "there."]);
    expect(tts.audioTags).toBeUndefined();
  });

  it("elevenlabs v4 sends tags, no speed or style, and times words without the tags", async () => {
    const frame = new Uint8Array(417);
    frame.set([0xff, 0xfb, 0x90, 0x00]);
    const text = "[excited] Two arrays.";
    const fetch = vi.fn(async () => timestampsResponse(frame, text));
    const tts = createTtsProvider("elevenlabs", {
      cacheDir: dir,
      env: { ELEVENLABS_API_KEY: "k" },
      fetch,
      elevenlabs: { modelId: "eleven_v4" },
    });
    expect(tts.audioTags).toBe(true);
    expect(tts.model).toBe("eleven_v4");
    const result = await tts.synthesize(text, { voiceId: "v", speakingRate: 1.05 });
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ text, model_id: "eleven_v4" });
    const round = (n: number) => Math.round(n * 1000) / 1000;
    expect(result.segments?.map((s) => [s.text, round(s.startSeconds), round(s.endSeconds)])).toEqual([
      ["Two", 0.5, 0.65],
      ["arrays.", 0.7, 1.05],
    ]);
  });

  it("elevenlabs keys the cache by model, so switching models never reuses audio", async () => {
    const frame = new Uint8Array(417);
    frame.set([0xff, 0xfb, 0x90, 0x00]);
    const fetch = vi.fn(async () => timestampsResponse(frame, "Hi."));
    const make = (modelId: string) =>
      createTtsProvider("elevenlabs", { cacheDir: dir, env: { ELEVENLABS_API_KEY: "k" }, fetch, elevenlabs: { modelId } });
    const a = await make("eleven_multilingual_v2").synthesize("Hi.", { voiceId: "v" });
    const b = await make("eleven_v4").synthesize("Hi.", { voiceId: "v" });
    expect(a.path).not.toBe(b.path);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("elevenlabs rejects an unknown model ID with the valid ones", () => {
    expect(() => createTtsProvider("elevenlabs", { cacheDir: dir, elevenlabs: { modelId: "eleven_v9" } })).toThrow(
      /Unknown ElevenLabs model "eleven_v9".*eleven_v4, eleven_v4_turbo, eleven_v3, eleven_multilingual_v2/,
    );
  });

  it("elevenlabs surfaces HTTP errors", async () => {
    const fetch = vi.fn(async () => new Response('{"detail":"invalid voice"}', { status: 422 }));
    const tts = createTtsProvider("elevenlabs", {
      cacheDir: dir,
      env: { ELEVENLABS_API_KEY: "k" },
      fetch,
    });
    await expect(tts.synthesize("Hi")).rejects.toThrow(/HTTP 422.*invalid voice/);
  });

  it("gemini sends the documented request and wraps raw PCM as WAV", async () => {
    const pcm = new Uint8Array(24000 * 2 * 2); // 2 s of 24 kHz mono 16-bit
    const fetch = vi.fn(
      async () =>
        new Response(
          // The REST shape: audio inside a model_output step, no output_audio.
          JSON.stringify({
            id: "i-1",
            status: "completed",
            steps: [
              { type: "user_input", content: [{ type: "text", text: "Hello" }] },
              {
                type: "model_output",
                content: [
                  {
                    type: "audio",
                    mime_type: "audio/l16",
                    sample_rate: 24000,
                    data: Buffer.from(pcm).toString("base64"),
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const tts = createTtsProvider("gemini", {
      cacheDir: dir,
      env: { GEMINI_API_KEY: "g-key" },
      fetch,
    });
    const result = await tts.synthesize("Hello", { voiceId: "Puck", speakingRate: 0.7 });

    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("g-key");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("gemini-3.8-flash-tts");
    expect(body.input[0].text).toBe("Hello");
    expect(body.input[0].annotations[0].type).toBe("speech_metadata");
    expect(body.input[0].annotations[0].style).toContain("slow");
    expect(body.response_format).toEqual({ type: "audio" });
    expect(body.generation_config).toEqual({ speech_config: [{ voice: "Puck" }] });

    expect(result.path.endsWith(".wav")).toBe(true);
    expect(result.durationSeconds).toBeCloseTo(2, 6);
    const written = await readFile(result.path);
    expect(written.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });

  it("gemini reads the PCM sample rate from the mime type", async () => {
    const pcm = new Uint8Array(16000 * 2); // 1 s at 16 kHz
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            steps: [
              {
                type: "model_output",
                content: [
                  { type: "audio", mime_type: "audio/L16;codec=pcm;rate=16000", data: Buffer.from(pcm).toString("base64") },
                ],
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const tts = createTtsProvider("gemini", { cacheDir: dir, env: { GEMINI_API_KEY: "k" }, fetch });
    expect((await tts.synthesize("Hi")).durationSeconds).toBeCloseTo(1, 6);
  });

  it("gemini keeps a WAV response as is", async () => {
    const wav = silentWav(1.5, 24000);
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ output_audio: { mime_type: "audio/wav", data: Buffer.from(wav).toString("base64") } }),
          { status: 200 },
        ),
    );
    const tts = createTtsProvider("gemini", { cacheDir: dir, env: { GEMINI_API_KEY: "k" }, fetch });
    const result = await tts.synthesize("Hi");
    expect(result.durationSeconds).toBeCloseTo(1.5, 6);
    expect(new Uint8Array(await readFile(result.path))).toEqual(wav);
  });

  it("gemini reports a response without audio, saying what came back instead", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ status: "failed" }), { status: 200 }));
    const tts = createTtsProvider("gemini", { cacheDir: dir, env: { GEMINI_API_KEY: "k" }, fetch });
    await expect(tts.synthesize("Hi")).rejects.toThrow(/no audio \(status failed\)/);

    const textOnly = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: "completed",
            steps: [{ type: "model_output", content: [{ type: "text", text: "Sure!" }] }],
          }),
          { status: 200 },
        ),
    );
    const tts2 = createTtsProvider("gemini", { cacheDir: dir, env: { GEMINI_API_KEY: "k" }, fetch: textOnly });
    await expect(tts2.synthesize("Hi again")).rejects.toThrow(
      /no audio \(status completed; steps: model_output; content types: text\)/,
    );
  });

  it("gemini finds audio in the older outputs list and in output_audio", () => {
    const data = "AAAA";
    expect(findAudio({ outputs: [{ type: "text" }, { type: "audio", data }] })?.data).toBe(data);
    expect(findAudio({ output_audio: { type: "audio", data } })?.data).toBe(data);
    // The latest model output wins over earlier ones.
    expect(
      findAudio({
        steps: [
          { type: "model_output", content: [{ type: "audio", data: "old" }] },
          { type: "model_output", content: [{ type: "audio", data: "new" }] },
        ],
      })?.data,
    ).toBe("new");
    expect(findAudio({ steps: [{ type: "thought", content: [{ type: "audio", data }] }] })).toBeUndefined();
  });

  describe("gemini rate limits (HTTP 429)", () => {
    const rateLimited = (message: string, headers: Record<string, string> = {}) =>
      new Response(JSON.stringify({ error: { code: 429, message } }), { status: 429, headers });
    const audioResponse = () =>
      new Response(
        JSON.stringify({
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [{ type: "audio", mime_type: "audio/wav", data: Buffer.from(silentWav(1, 24000)).toString("base64") }],
            },
          ],
        }),
        { status: 200 },
      );
    const perMinute =
      "Rate limit exceeded for model gemini-3.8-flash-tts (limit: 3 requests per minute on Free Tier). Please retry in 18s or upgrade your tier at https://ai.dev/rate-limit.";

    it("reads the wait from the header, RetryInfo, or the message", () => {
      expect(retryDelaySeconds(new Headers({ "retry-after": "7" }), "")).toBe(7);
      expect(retryDelaySeconds(new Headers(), '{"details":[{"retryDelay": "12.5s"}]}')).toBe(12.5);
      expect(retryDelaySeconds(new Headers(), perMinute)).toBe(18);
      expect(retryDelaySeconds(new Headers(), "slow down")).toBeUndefined();
    });

    it("waits as asked and retries until it gets audio", async () => {
      const fetch = vi
        .fn()
        .mockResolvedValueOnce(rateLimited(perMinute))
        .mockResolvedValueOnce(rateLimited(perMinute))
        .mockResolvedValueOnce(audioResponse());
      const sleep = vi.fn(async () => {});
      const log = vi.fn();
      const tts = createTtsProvider("gemini", {
        cacheDir: dir,
        env: { GEMINI_API_KEY: "k" },
        fetch,
        gemini: { sleep, log },
      });
      const result = await tts.synthesize("Retry me");
      expect(result.durationSeconds).toBeCloseTo(1, 6);
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenCalledTimes(2);
      expect(sleep).toHaveBeenCalledWith(19_000);
      expect(log).toHaveBeenCalledWith(
        "gemini rate limit reached, waiting 19s before retrying (1/6)",
      );
    });

    it("gives up after maxRetries and says re-running continues", async () => {
      const fetch = vi.fn(async () => rateLimited(perMinute));
      const sleep = vi.fn(async () => {});
      const tts = createTtsProvider("gemini", {
        cacheDir: dir,
        env: { GEMINI_API_KEY: "k" },
        fetch,
        gemini: { sleep, log: () => {}, maxRetries: 2 },
      });
      await expect(tts.synthesize("Never")).rejects.toThrow(/HTTP 429.*running the same command again continues/);
      expect(fetch).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenCalledTimes(2);
    });

    it("does not wait on a daily quota", async () => {
      const fetch = vi.fn(async () =>
        rateLimited("Quota exceeded for metric: generate_requests_per_model_per_day, limit: 15"),
      );
      const sleep = vi.fn(async () => {});
      const tts = createTtsProvider("gemini", {
        cacheDir: dir,
        env: { GEMINI_API_KEY: "k" },
        fetch,
        gemini: { sleep, log: () => {} },
      });
      await expect(tts.synthesize("Daily")).rejects.toThrow(/HTTP 429/);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    });
  });

  it("maps speaking rate to a pacing hint", () => {
    expect(pacingHint(1)).toBeUndefined();
    expect(pacingHint(0.7)).toMatch(/slow/);
    expect(pacingHint(1.3)).toMatch(/fast/);
  });
});

describe("kokoro (local model)", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "tts-kokoro-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** A stand-in for kokoro-js: one chunk of `seconds` per sentence. */
  const fakeModel = (seconds: number) => {
    const calls: { text: string; voice: string; speed: number }[] = [];
    const model: KokoroModel = {
      async *stream(text, { voice, speed }) {
        calls.push({ text, voice, speed });
        for (const sentence of text.split(/(?<=\.)\s+/)) {
          yield {
            text: sentence,
            phonemes: `/${sentence}/`,
            audio: { audio: new Float32Array(Math.round(24000 * seconds)).fill(0.5), sampling_rate: 24000 },
          };
        }
      },
    };
    return { model, calls };
  };

  it("joins every sentence into one 16-bit WAV and loads the model once", async () => {
    const { model, calls } = fakeModel(0.5);
    const load = vi.fn(async () => model);
    const tts = createTtsProvider("kokoro", { cacheDir: dir, kokoro: { load, log: () => {} } });
    const first = await tts.synthesize("One. Two. Three.", { voiceId: "am_michael", speakingRate: 1.1 });
    // Three 0.5s sentences joined by two 120ms silences.
    expect(first.durationSeconds).toBeCloseTo(1.74, 6);
    expect(first.segments).toEqual([
      { text: "One.", startSeconds: 0, endSeconds: 0.5 },
      { text: "Two.", startSeconds: 0.62, endSeconds: 1.12 },
      { text: "Three.", startSeconds: 1.24, endSeconds: 1.74 },
    ]);
    const wav = await readFile(first.path);
    expect(wav.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(wav.readUInt16LE(34)).toBe(16);
    // Every sentence is its own model input.
    expect(calls).toEqual(["One.", "Two.", "Three."].map((text) => ({ text, voice: "am_michael", speed: 1.1 })));

    await tts.synthesize("Another line.");
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith("q8");
    expect(calls[3]!.voice).toBe("af_heart");
  });

  it("sends each sentence alone with its ?, even after a stray apostrophe, and logs it with --debug-tts", async () => {
    const { model, calls } = fakeModel(0.25);
    const lines: string[] = [];
    const tts = createTtsProvider("kokoro", {
      cacheDir: dir,
      kokoro: { load: async () => model, log: () => {} },
      debug: (m) => lines.push(m),
    });
    const result = await tts.synthesize("The users' data is gone. What does this log? It logs three.");
    expect(calls.map((c) => c.text)).toEqual(["The users' data is gone.", "What does this log?", "It logs three."]);
    expect(result.segments?.map((s) => s.text)).toEqual(calls.map((c) => c.text));
    expect(lines).toContain(
      'tts request 1 -> kokoro (voice af_heart, speed 1): "The users\' data is gone. What does this log? It logs three."',
    );
    expect(lines).toContain('kokoro sentence 2: "What does this log?" phonemes "/What does this log?/"');
    expect(tts.questionChunks).toBe(true);
  });

  it("reuses cached audio without loading the model", async () => {
    const { model } = fakeModel(1);
    const tts = createTtsProvider("kokoro", { cacheDir: dir, kokoro: { load: async () => model, log: () => {} } });
    await tts.synthesize("Cache me.");
    const load = vi.fn(async () => model);
    const again = createTtsProvider("kokoro", { cacheDir: dir, kokoro: { load, log: () => {} } });
    const hit = await again.synthesize("Cache me.");
    expect(hit.cached).toBe(true);
    // Sentence spans survive the cache, so scene boundaries do not need the model either.
    expect(hit.segments).toEqual([{ text: "Cache me.", startSeconds: 0, endSeconds: 1 }]);
    expect(load).not.toHaveBeenCalled();
  });

  it("rejects unknown voices with the list, and explains a failed download", async () => {
    const { model } = fakeModel(1);
    const tts = createTtsProvider("kokoro", { cacheDir: dir, kokoro: { load: async () => model, log: () => {} } });
    await expect(tts.synthesize("Hi.", { voiceId: "Puck" })).rejects.toThrow(
      /unknown voice "Puck"\. Use one of: af_heart,/,
    );
    const offline = createTtsProvider("kokoro", {
      cacheDir: dir,
      kokoro: { load: async () => Promise.reject(new Error("fetch failed")), log: () => {} },
    });
    await expect(offline.synthesize("Hi.")).rejects.toThrow(
      /could not load the model \(fetch failed\)\. The first run needs internet access/,
    );
  });

  it("converts float samples to clamped 16-bit PCM", () => {
    const pcm = new DataView(floatToPcm16(new Float32Array([0, 1, -1, 2, -2])).buffer);
    expect([0, 1, 2, 3, 4].map((i) => pcm.getInt16(i * 2, true))).toEqual([0, 32767, -32768, 32767, -32768]);
  });
});
