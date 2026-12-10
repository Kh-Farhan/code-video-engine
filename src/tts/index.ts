import { DEFAULT_CACHE_DIR, withCache } from "./cache";
import { withTtsDebug } from "./debug";
import { createElevenLabsBackend, type ElevenLabsConfig } from "./elevenlabs";
import { createGeminiBackend, type GeminiConfig } from "./gemini";
import { createKokoroBackend, type KokoroConfig } from "./kokoro";
import { createMockBackend } from "./mock";
import { TtsError, ttsProviderNames, type Env, type TtsProvider, type TtsProviderName } from "./types";

export * from "./types";
export { withTtsDebug } from "./debug";
export { audioDirForSlug, cacheKey, DEFAULT_CACHE_DIR, segmentsPath, toPublicPath, withCache } from "./cache";
export { audioDurationFromBytes, measureAudioDuration } from "./duration";
export { countWords, estimateSpeechSeconds, mockSegments, MOCK_WORDS_PER_MINUTE } from "./mock";
export * from "./pauses";
export * from "./pcm";
export * from "./sentences";
export * from "./stitch";
export { ELEVENLABS_API_KEY_ENV, wordsFromAlignment, type ElevenLabsConfig } from "./elevenlabs";
export * from "./elevenlabsModels";
export { GEMINI_API_KEY_ENV, type GeminiConfig } from "./gemini";
export { KOKORO_DEFAULT_VOICE, kokoroVoices, type KokoroConfig } from "./kokoro";

export type CreateTtsProviderOptions = {
  /**
   * Where generated audio is stored and reused. Pass audioDirForSlug(slug)
   * so files land in public/audio/<slug>/. Default public/audio/tts-cache.
   */
  cacheDir?: string;
  env?: Env;
  fetch?: typeof fetch;
  elevenlabs?: Omit<ElevenLabsConfig, "env" | "fetch">;
  gemini?: Omit<GeminiConfig, "env" | "fetch">;
  kokoro?: KokoroConfig;
  /**
   * --debug-tts: logs the exact text of every request (and, for Kokoro, each
   * sentence it voices with its phonemes).
   */
  debug?: (message: string) => void;
};

export const isTtsProviderName = (value: string): value is TtsProviderName =>
  (ttsProviderNames as readonly string[]).includes(value);

/**
 * Creates a cached provider by name. API keys are read lazily, on the first
 * call that is not a cache hit, so a missing key fails with a clear message
 * only when the API would actually be called.
 */
export const createTtsProvider = (
  name: string,
  options: CreateTtsProviderOptions = {},
): TtsProvider => {
  const { debug } = options;
  const provider = createCachedProvider(name, options);
  return debug ? withTtsDebug(provider, debug) : provider;
};

const createCachedProvider = (name: string, options: CreateTtsProviderOptions): TtsProvider => {
  const { cacheDir = DEFAULT_CACHE_DIR, env, fetch, debug } = options;
  switch (name) {
    case "mock":
      return withCache(createMockBackend(), cacheDir);
    case "kokoro":
      return withCache(createKokoroBackend({ ...options.kokoro, ...(debug ? { debug } : {}) }), cacheDir);
    case "elevenlabs":
      return withCache(createElevenLabsBackend({ ...options.elevenlabs, env, fetch }), cacheDir);
    case "gemini":
      return withCache(createGeminiBackend({ ...options.gemini, env, fetch }), cacheDir);
    default:
      throw new TtsError(
        `Unknown TTS provider "${name}". Use one of: ${ttsProviderNames.join(", ")}.`,
      );
  }
};
