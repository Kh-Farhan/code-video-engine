/**
 * Provider-agnostic TTS contract. The CLI only talks to `TtsProvider`;
 * which backend produced the audio is a detail of the adapter.
 */

export const ttsProviderNames = ["mock", "kokoro", "elevenlabs", "gemini"] as const;
export type TtsProviderName = (typeof ttsProviderNames)[number];

export type SynthesizeOptions = {
  /** Provider-specific voice id. Falls back to the provider's default voice. */
  voiceId?: string;
  /** 1 is normal speed, below 1 is slower, above 1 is faster. */
  speakingRate?: number;
};

/**
 * A stretch of generated audio and the text spoken in it, in seconds from the
 * start of the file. Providers that synthesize sentence by sentence (Kokoro)
 * know these exactly; they mark where each sentence starts.
 */
export type SpokenSegment = {
  text: string;
  startSeconds: number;
  endSeconds: number;
};

export type SynthesisResult = {
  /** Absolute path of the generated audio file. */
  path: string;
  /** Real duration of the file, measured from its contents. */
  durationSeconds: number;
  /** True when the file came from the cache and no generation happened. */
  cached: boolean;
  /** Sentence timings reported by the provider, if it has them. */
  segments?: SpokenSegment[];
  /**
   * Characters the provider billed for this request (ElevenLabs'
   * character-cost header). 0 for a cache hit; undefined when unknown.
   */
  billedCharacters?: number;
};

export interface TtsProvider {
  readonly name: TtsProviderName;
  readonly defaultVoiceId: string;
  /** Longest text one call accepts, in characters. Undefined: no practical limit. */
  readonly maxInputChars?: number;
  /**
   * True when the provider voices every request in isolation (no context
   * across requests), so a question sent as its own request, ending in "?",
   * is the surest way to get question intonation. See questionChunks.
   */
  readonly questionChunks?: boolean;
  /**
   * True when the model performs inline audio tags like [excited] (ElevenLabs
   * v3 and v4). Every other provider and model gets the text with tags stripped.
   */
  readonly audioTags?: boolean;
  /** Model the audio is made with, when the provider has a choice (ElevenLabs). */
  readonly model?: string;
  synthesize(text: string, options?: SynthesizeOptions): Promise<SynthesisResult>;
}

/** Raw audio produced by a backend before it is cached and measured. */
export type GeneratedAudio = {
  data: Uint8Array;
  segments?: SpokenSegment[];
  /** True when every segment is one word with its own timing (ElevenLabs timestamps). */
  wordSegments?: boolean;
  billedCharacters?: number;
};

/**
 * What an adapter has to supply. Caching, file writing and duration
 * measurement are shared (see cache.ts).
 */
export type TtsBackend = {
  name: TtsProviderName;
  defaultVoiceId: string;
  /** Longest text one call accepts, in characters. Longer narration is split at sentences. */
  maxInputChars?: number;
  /** See TtsProvider.questionChunks. */
  questionChunks?: boolean;
  /** See TtsProvider.audioTags. */
  audioTags?: boolean;
  /** See TtsProvider.model. */
  model?: string;
  /** File extension of everything this backend produces. */
  extension: "wav" | "mp3";
  /**
   * Settings that change the output besides text, voice and rate
   * (model id, output format, style). Part of the cache key.
   */
  cacheIdentity: Record<string, string | number | undefined>;
  generate(
    text: string,
    options: { voiceId: string; speakingRate: number },
  ): Promise<GeneratedAudio>;
};

export class TtsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TtsError";
  }
}

export type Env = Record<string, string | undefined>;

/** Reads a required API key, failing with a message that says how to fix it. */
export const requireApiKey = (
  env: Env,
  varName: string,
  provider: TtsProviderName,
): string => {
  const value = env[varName]?.trim();
  if (!value) {
    throw new TtsError(
      `${provider}: ${varName} is not set. Export it in your shell or .env, or use --provider mock.`,
    );
  }
  return value;
};

/** Validates input shared by every provider. */
export const normalizeRequest = (
  text: string,
  options: SynthesizeOptions | undefined,
  defaultVoiceId: string,
): { text: string; voiceId: string; speakingRate: number } => {
  const trimmed = text.trim();
  if (!trimmed) throw new TtsError("Cannot synthesize empty text.");
  const speakingRate = options?.speakingRate ?? 1;
  if (!Number.isFinite(speakingRate) || speakingRate <= 0) {
    throw new TtsError(`speakingRate must be a positive number, got ${speakingRate}.`);
  }
  const voiceId = options?.voiceId?.trim() || defaultVoiceId;
  return { text: trimmed, voiceId, speakingRate };
};
