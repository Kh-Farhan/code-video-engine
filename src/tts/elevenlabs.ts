import { AUDIO_TAG_PATTERN } from "../schema/audioTags";
import { elevenLabsModel, ELEVENLABS_DEFAULT_MODEL, ELEVENLABS_DEFAULT_VOICE, voiceSettingsFor } from "./elevenlabsModels";
import { requireApiKey, TtsError, type Env, type SpokenSegment, type TtsBackend } from "./types";

/**
 * ElevenLabs text to speech, with timestamps.
 *
 * API: POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps?output_format=...
 * Auth header `xi-api-key`. JSON body `{ text, model_id, voice_settings }`.
 * The response is JSON: `audio_base64` plus `alignment` (every character of
 * the text sent, with start and end seconds). Audio tags like [excited] are
 * in the alignment too; they are skipped so the timings map onto the spoken
 * words only. The `character-cost` response header is the number of
 * characters billed. Checked against https://elevenlabs.io/docs on
 * 2026-12-10, and with eleven_v4 against the live API.
 *
 * Only the voice settings the model accepts are sent (see elevenlabsModels.ts):
 * eleven_v4 takes no speed, so a script's voice.speed is not sent to it.
 */

export const ELEVENLABS_API_KEY_ENV = "ELEVENLABS_API_KEY";

export type ElevenLabsConfig = {
  /** Default eleven_multilingual_v2. Must be a model in elevenlabsModels.ts. */
  modelId?: string;
  /** Default voice when nothing else sets one. */
  defaultVoiceId?: string;
  /** Must be an mp3_* format; the cache stores .mp3. Default "mp3_44100_128". */
  outputFormat?: `mp3_${string}`;
  baseUrl?: string;
  env?: Env;
  fetch?: typeof fetch;
};

type Alignment = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};

/**
 * One segment per spoken word, from ElevenLabs' character alignment. Text in
 * audio tags is skipped; words are runs of non-space characters.
 */
export const wordsFromAlignment = (alignment: Alignment): SpokenSegment[] => {
  const chars = alignment.characters;
  const text = chars.join("");
  // Character index -> inside an audio tag.
  const inTag = new Array<boolean>(chars.length).fill(false);
  // Characters and text line up one to one only when every entry is one UTF-16 unit.
  const offsets: number[] = [];
  let at = 0;
  for (const c of chars) {
    offsets.push(at);
    at += c.length;
  }
  for (const m of text.matchAll(AUDIO_TAG_PATTERN())) {
    const from = m.index;
    const to = from + m[0].length;
    offsets.forEach((o, i) => {
      if (o >= from && o < to) inTag[i] = true;
    });
  }
  const words: SpokenSegment[] = [];
  let current: { text: string; start: number; end: number } | undefined;
  chars.forEach((c, i) => {
    if (inTag[i] || /^\s+$/.test(c)) {
      if (current) words.push({ text: current.text, startSeconds: current.start, endSeconds: current.end });
      current = undefined;
      return;
    }
    const start = alignment.character_start_times_seconds[i] ?? 0;
    const end = alignment.character_end_times_seconds[i] ?? start;
    if (current) {
      current.text += c;
      current.end = Math.max(current.end, end);
    } else {
      current = { text: c, start, end };
    }
  });
  if (current) words.push({ text: current.text, startSeconds: current.start, endSeconds: current.end });
  return words;
};

export const createElevenLabsBackend = (config: ElevenLabsConfig = {}): TtsBackend => {
  const model = elevenLabsModel(config.modelId ?? ELEVENLABS_DEFAULT_MODEL);
  const outputFormat = config.outputFormat ?? "mp3_44100_128";
  const baseUrl = (config.baseUrl ?? "https://api.elevenlabs.io").replace(/\/$/, "");
  const env = config.env ?? process.env;
  const doFetch = config.fetch ?? fetch;

  return {
    name: "elevenlabs",
    defaultVoiceId: config.defaultVoiceId ?? ELEVENLABS_DEFAULT_VOICE,
    maxInputChars: model.maxInputChars,
    audioTags: model.audioTags,
    model: model.id,
    extension: "mp3",
    // The model is part of the cache key, so switching models never reuses old audio.
    cacheIdentity: { modelId: model.id, outputFormat, endpoint: "with-timestamps" },
    async generate(text, { voiceId, speakingRate }) {
      // Checked here, not at construction, so cached files work without a key.
      const apiKey = requireApiKey(env, ELEVENLABS_API_KEY_ENV, "elevenlabs");
      const url = `${baseUrl}/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=${encodeURIComponent(outputFormat)}`;
      const body: Record<string, unknown> = { text, model_id: model.id };
      // Only override stored voice settings the model accepts; speed 1 is never sent.
      const { settings } = voiceSettingsFor(model, { speed: speakingRate });
      if (Object.keys(settings).length > 0) body.voice_settings = settings;

      let res: Response;
      try {
        res = await doFetch(url, {
          method: "POST",
          headers: {
            "xi-api-key": apiKey,
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify(body),
        });
      } catch (err) {
        throw new TtsError(`elevenlabs: request failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 500);
        throw new TtsError(`elevenlabs: HTTP ${res.status} for voice "${voiceId}" (model ${model.id}): ${detail}`);
      }
      const cost = Number(res.headers.get("character-cost"));
      const json = (await res.json()) as { audio_base64?: string; alignment?: Alignment | null };
      const data = new Uint8Array(Buffer.from(json.audio_base64 ?? "", "base64"));
      if (data.byteLength === 0) throw new TtsError("elevenlabs: response contained no audio");
      const segments = json.alignment ? wordsFromAlignment(json.alignment) : undefined;
      return {
        data,
        ...(segments?.length ? { segments, wordSegments: true } : {}),
        ...(Number.isFinite(cost) && res.headers.has("character-cost") ? { billedCharacters: cost } : {}),
      };
    },
  };
};
