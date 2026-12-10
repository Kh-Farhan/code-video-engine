import { stripPauseMarkers } from "./pauses";

/**
 * Inline audio tags in narration: `[excited]`, `[whispers]`, or a free-form
 * direction like `[Quick, curious, conversational explainer]`. They direct
 * the delivery of ElevenLabs models that support them (v3 and v4) and are
 * stripped before text goes to any other provider or model. Like pause
 * markers they are never spoken as words and never shown: captions, SRT,
 * alignment, upload metadata and word counts all strip them.
 *
 * A tag starts with a letter, so "[1, 2]" is never a tag. "[pause]" and
 * "[pause:500]" are pause markers, not tags (see pauses.ts).
 */
const TAG = String.raw`\[(?!\s*pause\s*(?::[^\]]*)?\])\s*[A-Za-z][^\[\]]*\]`;
export const AUDIO_TAG_PATTERN = (): RegExp => new RegExp(TAG, "gi");

export const hasAudioTags = (text: string): boolean => AUDIO_TAG_PATTERN().test(text);

/** The tags in a narration, in order, as written. */
export const audioTags = (text: string): string[] => [...text.matchAll(AUDIO_TAG_PATTERN())].map((m) => m[0]);

/** Text with every audio tag removed and the gap closed up. Pause markers are kept. */
export const stripAudioTags = (text: string): string =>
  text
    .replace(AUDIO_TAG_PATTERN(), " ")
    .replace(/\s+([,.;:!?…])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** What is actually said: no pause markers and no audio tags. */
export const stripNarrationMarkup = (text: string): string => stripAudioTags(stripPauseMarkers(text));

/** Problems with tags in one narration, worded for `validate`. */
export const audioTagProblems = (text: string): string[] => {
  const problems: string[] = [];
  if (/\[\s*\]/.test(text)) problems.push('"[]" is an empty audio tag');
  const opens = (text.match(/\[/g) ?? []).length;
  const closes = (text.match(/\]/g) ?? []).length;
  if (opens !== closes) problems.push("has an unclosed [ or ] (audio tags and pause markers need both brackets)");
  if (hasAudioTags(text) && !stripNarrationMarkup(text)) problems.push("must have words besides audio tags");
  return problems;
};
