import { describe, expect, it } from "vitest";
import { sanitizeCaptionText, splitWords } from "../src/captions/text";
import { estimateTitleSeconds } from "../src/cli/hookLint";
import { resolveModel, resolveVoiceWithSource } from "../src/cli/voice";
import { insertTagBefore } from "../src/cli/voiceTest";
import { audioTagProblems, audioTags, stripAudioTags, stripNarrationMarkup } from "../src/schema/audioTags";
import { stripPauseMarkers } from "../src/schema/pauses";
import { narrationBreaks, planChunks } from "../src/tts/pauses";
import { voiceSettingsFor, elevenLabsModel } from "../src/tts/elevenlabsModels";
import { wordsFromAlignment } from "../src/tts/elevenlabs";

const direction = "[Quick, curious, conversational explainer]";

describe("audio tags", () => {
  it("finds tags but never pause markers or code in brackets", () => {
    const text = `${direction} Two arrays [pause] and [excited] a string. [pause:500] Not [1, 2].`;
    expect(audioTags(text)).toEqual([direction, "[excited]"]);
    expect(stripAudioTags(text)).toBe("Two arrays [pause] and a string. [pause:500] Not [1, 2].");
    expect(stripNarrationMarkup(text)).toBe("Two arrays and a string. Not [1, 2].");
    // Pause markers alone are untouched by the pause helper's job.
    expect(stripPauseMarkers("[excited] Hi [pause] there")).toBe("[excited] Hi there");
  });

  it("never reaches captions, SRT text or word counts", () => {
    expect(sanitizeCaptionText(`${direction} Two arrays, [excited] one string.`)).toBe("Two arrays, one string.");
    expect(splitWords(`${direction} Two arrays [excited] give a string.`)).toEqual(["Two", "arrays", "give", "a", "string."]);
    // 5 spoken words at 150 wpm = 2s; the tags add nothing.
    expect(estimateTitleSeconds(`${direction} Two arrays [excited] give strings.`)).toBeCloseTo(
      estimateTitleSeconds("Two arrays give strings."),
      6,
    );
  });

  it("reports broken tags", () => {
    expect(audioTagProblems("Hi [] there")).toContain('"[]" is an empty audio tag');
    expect(audioTagProblems("Hi [excited there")).toHaveLength(1);
    expect(audioTagProblems("[excited]")).toContain("must have words besides audio tags");
    expect(audioTagProblems(`${direction} Fine.`)).toEqual([]);
  });

  it("rides along to tag models only, attached to the next word", () => {
    const b = narrationBreaks([`${direction} Two arrays.`, "Then [excited] a string. [laughs]", "Done."]);
    expect(b.words).toEqual(["Two", "arrays.", "Then", "a", "string.", "Done."]);
    expect(b.tags).toEqual([direction, "", "", "[excited]", "", "[laughs]"]);
    expect(planChunks(b).map((c) => c.text)).toEqual(["Two arrays. Then a string. Done."]);
    expect(planChunks(b, undefined, { audioTags: true }).map((c) => c.text)).toEqual([
      `${direction} Two arrays. Then [excited] a string. [laughs] Done.`,
    ]);
  });

  it("maps ElevenLabs alignment onto spoken words, skipping tags", () => {
    const text = "[excited] Two  arrays. [laughs]";
    const chars = [...text];
    const words = wordsFromAlignment({
      characters: chars,
      character_start_times_seconds: chars.map((_, i) => i / 10),
      character_end_times_seconds: chars.map((_, i) => i / 10 + 0.1),
    });
    expect(words.map((w) => w.text)).toEqual(["Two", "arrays."]);
    expect(words[0]!.startSeconds).toBeCloseTo(1.0, 6);
  });

  it("inserts a tag before given words for voice-test", () => {
    expect(insertTagBefore(["Hello.", "So both become strings."], "both become=[excited]")).toEqual([
      "Hello.",
      "So [excited] both become strings.",
    ]);
    expect(() => insertTagBefore(["Hello."], "missing words=[excited]")).toThrow(/not in the narration/);
    expect(() => insertTagBefore(["Hello."], "Hello=excited")).toThrow(/must look like/);
  });
});

describe("ElevenLabs model and voice settings", () => {
  const script = (ttsModel?: string, voice?: string) => ({
    style: ttsModel ? { ttsModel } : {},
    voice: voice ? { elevenlabs: voice } : {},
  });

  it("model: flag > script > .env > default, and only for ElevenLabs", () => {
    const env = { ELEVENLABS_MODEL_ID: "eleven_v3" };
    expect(resolveModel(script("eleven_v4"), "elevenlabs", "eleven_flash_v2_5", env)).toEqual({ model: "eleven_flash_v2_5", from: "flag" });
    expect(resolveModel(script("eleven_v4"), "elevenlabs", undefined, env)).toEqual({ model: "eleven_v4", from: "script" });
    expect(resolveModel(script(), "elevenlabs", undefined, env)).toEqual({ model: "eleven_v3", from: ".env" });
    expect(resolveModel(script(), "elevenlabs", undefined, {})).toEqual({ model: "eleven_multilingual_v2", from: "default" });
    expect(resolveModel(script("eleven_v4"), "kokoro", "eleven_v4", env)).toEqual({ from: "default" });
  });

  it("fails clearly on an unknown model, naming where it came from", () => {
    expect(() => resolveModel(script(), "elevenlabs", undefined, { ELEVENLABS_MODEL_ID: "eleven_v5" })).toThrow(
      /Unknown ElevenLabs model "eleven_v5" \(ELEVENLABS_MODEL_ID\)/,
    );
  });

  it("voice: flag > script > .env > provider default", () => {
    const env = { ELEVENLABS_VOICE_ID: "envVoice" };
    expect(resolveVoiceWithSource(script(undefined, "scriptVoice"), "elevenlabs", "flagVoice", env)).toEqual({ voiceId: "flagVoice", from: "flag" });
    expect(resolveVoiceWithSource(script(undefined, "scriptVoice"), "elevenlabs", undefined, env)).toEqual({ voiceId: "scriptVoice", from: "script" });
    expect(resolveVoiceWithSource(script(), "elevenlabs", undefined, env)).toEqual({ voiceId: "envVoice", from: ".env" });
    expect(resolveVoiceWithSource(script(), "elevenlabs", undefined, {})).toEqual({ from: "default" });
    // The ElevenLabs .env voice is never used for another provider.
    expect(resolveVoiceWithSource(script(), "kokoro", undefined, env)).toEqual({ from: "default" });
  });

  it("sends only the voice settings a model supports", () => {
    expect(voiceSettingsFor(elevenLabsModel("eleven_v4"), { speed: 1.05, style: 0.2, stability: 0.5 })).toEqual({
      settings: { stability: 0.5 },
      dropped: ["speed", "style"],
    });
    expect(voiceSettingsFor(elevenLabsModel("eleven_multilingual_v2"), { speed: 1.05 }).settings).toEqual({ speed: 1.05 });
    expect(voiceSettingsFor(elevenLabsModel("eleven_v3"), { speed: 1 })).toEqual({ settings: {}, dropped: [] });
  });
});
