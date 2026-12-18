# Posting order

Batch 1 of 3 (scripts 50 to 56). Batches 2 and 3 are added here once batch 1 is reviewed. Every earlier script, unpublished ones included, is in `scripts/archive/` together with the old posting order (`archive/POSTING_ORDER-29-49.md`). Scripts 29 to 37 are published. None of their topics are repeated here.

## Series

- **JS prediction** (2 per batch): one surprising line of code, a guess between two options, then the reveal, the output and the fix. Every snippet was run in Node 22 and matches its output panel exactly.
- **AI for frontend devs** (3 per batch): one line added to a prompt, and the UI it gets. A `prompt` scene shows the request, a `guess` scene asks which line works, and a `ui` scene shows the before and after as real rendered HTML. The techniques work in any AI coding assistant, and no product is named. The before/after snippets are hand-written to show the typical output of each prompt. They are not captures from a specific tool.
- **AI wrote this bug** (2 per batch): a React mistake AI-generated code often makes, a guess, then the cause and the fix. No tool is named. Each one was reproduced in React 19.3.1 with jsdom using the exact code on screen.

Rules: never two Shorts of the same series back to back, and every batch of 7 opens with a JS prediction.

## Timing

Every Short opens with a failure in 6 words or fewer, asks its guess question by 8s and gives the answer by 10s. No Short has an outro. The last line leads into the hook ("..., and that's why"), so the loop replays it as the payoff. Times below are estimated at 150 wpm plus the pipeline's minimum pauses (comma, sentence, scene, `[pause]`), the same model `pnpm video validate` uses. They are not yet measured from eleven_v4 audio. AI technique Shorts with a before/after `ui` scene may run to 40s. Every other Short stays under 30s.

## Order

| # | Script | Series | Level | Words | Guess | Reveal | Est. | First spoken line | YouTube title |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `50-math-max-empty-array.yaml` | JS prediction | beginner | 56 | 6.9s | 9.6s | 27.7s | An empty cart broke Math.max. | Why does Math.max return -Infinity in JavaScript? |
| 2 | `51-ai-prompt-design-tokens.yaml` | AI for frontend devs | beginner | 52 | 5.7s | 8.6s | 25.7s | One line fixed the colors. | How do I make AI-generated UI match my brand? |
| 3 | `52-ai-bug-delete-sorted-index.yaml` | AI wrote this bug | intermediate | 57 | 6.5s | 9.6s | 27.7s | The wrong item got deleted. | Why does my React list delete the wrong item? |
| 4 | `53-ai-prompt-loading-error-states.yaml` | AI for frontend devs | beginner | 74 | 6.8s | 9.7s | 36.0s | The orders page broke offline. | How do I get AI to add loading and error states in React? |
| 5 | `54-replace-first-match-only.yaml` | JS prediction | beginner | 54 | 6.1s | 9.2s | 26.8s | This date came out wrong. | Why does replace only change the first match in JavaScript? |
| 6 | `55-ai-prompt-use-our-components.yaml` | AI for frontend devs | beginner | 58 | 5.7s | 8.6s | 28.7s | The new form looked off-brand. | How do I make AI reuse my existing React components? |
| 7 | `56-ai-bug-length-and-renders-zero.yaml` | AI wrote this bug | beginner | 60 | 6.9s | 9.6s | 29.3s | The empty cart looked broken. | Why does React render a 0 with &&? |

## Verification

| Script | Claim | How it was checked | Source |
|---|---|---|---|
| 50 | `Math.max(...[])` logs `-Infinity` | Node 22: `-Infinity` (also `Math.max()`) | MDN Math.max: "If no arguments are given, the result is -Infinity." |
| 51 | Concrete token values in a prompt give on-brand output | Technique, not a measured claim. The after markup uses exactly the tokens in the prompt | Hand-written before/after snippets, rendered in Chromium |
| 52 | Deleting Apple from a sorted view removes Mango | React 19.3.1 + jsdom: state `[Mango, Apple, Kiwi]`, view `Apple, Kiwi, Mango`, delete on Apple leaves `Apple, Kiwi`. The by-id fix leaves `Kiwi, Mango` | react.dev, Rendering Lists (keys and stable ids) |
| 53 | A fetch with no error state shows an empty list when the network fails | React 19.3.1 + jsdom: renders `<ul></ul>` on a network error (plus an unhandled rejection), on an empty response and while pending. The states version renders the error panel, "No orders yet." and the loading text | react.dev, Synchronizing with Effects (fetching data) |
| 54 | `'2026-12-18'.replace('-', '/')` logs `2026/12-18` | Node 22: `2026/12-18`. `replaceAll` and `/-/g` give `2026/12/18` | MDN String.prototype.replace: "If pattern is a string, only the first occurrence will be replaced." MDN replaceAll |
| 55 | A prompt that names your components gets markup that reuses them | Technique, not a measured claim. The after markup uses the same app classes as the header | Hand-written before/after snippets, rendered in Chromium |
| 56 | `{items.length && <List />}` renders `0` for an empty array | React 19.3.1 + jsdom: `<div>0</div>`. The `> 0` fix renders `<div></div>` | react.dev, Conditional Rendering pitfall: "Don't put numbers on the left side of &&." |

No script states a fact about a specific AI tool, so none needed checking against tool docs. "AI-generated code often..." is framed as a common pattern, with no statistic attached.
