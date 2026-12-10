/**
 * ElevenLabs text to speech models this pipeline knows, and what each one
 * accepts. Checked against the ElevenLabs docs on 2026-12-10:
 *   https://elevenlabs.io/docs/overview/models
 *   https://elevenlabs.io/docs/overview/capabilities/text-to-speech/eleven-v4
 *   https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech (voice settings per model)
 *   https://elevenlabs.io/docs/overview/capabilities/text-to-speech/best-practices (audio tags)
 *
 * - Eleven v4 and v4 Turbo take Stability and Similarity only ("Style and
 *   Speed sliders are not available in Eleven v4").
 * - Eleven v3 has no Speed, Similarity or Speaker Boost.
 * - Audio tags ([excited], [whispers], free-form directions) work in v3 and v4.
 * - Character limits per request: v4 100,000, v3 5,000, multilingual v2
 *   10,000, flash v2.5 40,000, flash v2 30,000. Requests here stay at 5,000
 *   or less so a failed request never wastes many credits.
 */

export type ElevenLabsVoiceSetting = "stability" | "similarity_boost" | "style" | "use_speaker_boost" | "speed";

export type ElevenLabsModel = {
  id: string;
  label: string;
  /** Inline audio tags like [excited] are performed, not read aloud. */
  audioTags: boolean;
  /** voice_settings fields the model accepts. Anything else is never sent. */
  settings: readonly ElevenLabsVoiceSetting[];
  /** Longest text sent in one request, in characters. */
  maxInputChars: number;
  /** Deprecated by ElevenLabs: still works, but warn. */
  deprecated?: string;
};

const ALL_SETTINGS: readonly ElevenLabsVoiceSetting[] = ["stability", "similarity_boost", "style", "use_speaker_boost", "speed"];

export const elevenLabsModels: Record<string, ElevenLabsModel> = {
  eleven_v4: {
    id: "eleven_v4",
    label: "Eleven v4",
    audioTags: true,
    settings: ["stability", "similarity_boost"],
    maxInputChars: 5000,
  },
  eleven_v4_turbo: {
    id: "eleven_v4_turbo",
    label: "Eleven v4 Turbo",
    audioTags: true,
    settings: ["stability", "similarity_boost"],
    maxInputChars: 5000,
  },
  eleven_v3: {
    id: "eleven_v3",
    label: "Eleven v3",
    audioTags: true,
    settings: ["stability"],
    maxInputChars: 5000,
  },
  eleven_multilingual_v2: {
    id: "eleven_multilingual_v2",
    label: "Eleven Multilingual v2",
    audioTags: false,
    settings: ALL_SETTINGS,
    maxInputChars: 5000,
  },
  eleven_flash_v2_5: {
    id: "eleven_flash_v2_5",
    label: "Eleven Flash v2.5",
    audioTags: false,
    settings: ALL_SETTINGS,
    maxInputChars: 5000,
  },
  eleven_flash_v2: {
    id: "eleven_flash_v2",
    label: "Eleven Flash v2",
    audioTags: false,
    settings: ALL_SETTINGS,
    maxInputChars: 5000,
  },
};

export const elevenLabsModelIds = Object.keys(elevenLabsModels);

/** The model renders used before the model was configurable. */
export const ELEVENLABS_DEFAULT_MODEL = "eleven_multilingual_v2";
/**
 * The voice every script in scripts/ used before the voice moved to .env, so
 * a missing ELEVENLABS_VOICE_ID does not change how the channel sounds.
 */
export const ELEVENLABS_DEFAULT_VOICE = "eVbXsk380msCd98VvvmQ";

export const ELEVENLABS_MODEL_ENV = "ELEVENLABS_MODEL_ID";
export const ELEVENLABS_VOICE_ENV = "ELEVENLABS_VOICE_ID";

export class UnknownModelError extends Error {
  constructor(id: string, where: string) {
    super(`Unknown ElevenLabs model "${id}" (${where}). Use one of: ${elevenLabsModelIds.join(", ")}.`);
    this.name = "TtsError";
  }
}

/** The model's entry, or a clear error naming where the bad ID came from. */
export const elevenLabsModel = (id: string, where = "model ID"): ElevenLabsModel => {
  const model = elevenLabsModels[id.trim()];
  if (!model) throw new UnknownModelError(id, where);
  return model;
};

export type RequestedVoiceSettings = Partial<Record<ElevenLabsVoiceSetting, number | boolean>>;

/**
 * Only the settings this model accepts, plus the names of the ones dropped,
 * so the CLI can say what was ignored. speed 1 is the API default and is not
 * sent, so voices keep their stored settings.
 */
export const voiceSettingsFor = (
  model: ElevenLabsModel,
  requested: RequestedVoiceSettings,
): { settings: RequestedVoiceSettings; dropped: ElevenLabsVoiceSetting[] } => {
  const settings: RequestedVoiceSettings = {};
  const dropped: ElevenLabsVoiceSetting[] = [];
  for (const [key, value] of Object.entries(requested) as [ElevenLabsVoiceSetting, number | boolean | undefined][]) {
    if (value === undefined || (key === "speed" && value === 1)) continue;
    if (model.settings.includes(key)) settings[key] = value;
    else dropped.push(key);
  }
  return { settings, dropped };
};
