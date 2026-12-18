# Posting order

21 Shorts in three batches of 7 (scripts 50 to 70), one a day for three weeks. Every earlier script, unpublished ones included, is in `scripts/archive/` together with the old posting order (`archive/POSTING_ORDER-29-49.md`). Scripts 29 to 37 are published. None of their topics are repeated here.

## Series

- **JS prediction** (2 per batch): one surprising line of code, a guess between two options, then the reveal, the output and the fix. Every snippet was run in Node 22 and matches its output panel exactly.
- **AI for frontend devs** (3 per batch): one line added to a prompt, and the UI it gets. A `prompt` scene shows the request, a `guess` scene asks which line works, and a `ui` scene shows the before and after as real rendered HTML. The techniques work in any AI coding assistant, and no product is named. The before/after snippets are hand-written to show the typical output of each prompt. They are not captures from a specific tool.
- **AI wrote this bug** (2 per batch): a React mistake AI-generated code often makes, a guess, then the cause and the fix. No tool is named. Each one was reproduced in React 19.3.1 (with jsdom, or in Chromium for the form reload) using the exact code on screen.

Rules: never two Shorts of the same series back to back, and every batch of 7 opens with a JS prediction.

## Timing

Every Short opens with a failure in 6 words or fewer, asks its guess question by 8s and gives the answer by 10s. No Short has an outro. The last line leads into the hook ("..., and that's why"), so the loop replays it as the payoff. Times below are estimated at 150 wpm plus the pipeline's minimum pauses (comma, sentence, scene, `[pause]`), the same model `pnpm video validate` uses. They are not yet measured from eleven_v4 audio. AI technique Shorts with a before/after `ui` scene may run to 40s. Every other Short stays under 30s.

## Order

| # | Script | Series | Level | Words | Guess | Reveal | Est. | First spoken line | YouTube title |
|---|---|---|---|---|---|---|---|---|---|
| | **Batch 1** | | | | | | | | |
| 1 | `50-math-max-empty-array.yaml` | JS prediction | beginner | 56 | 6.9s | 9.6s | 27.7s | An empty cart broke Math.max. | Why does Math.max return -Infinity in JavaScript? |
| 2 | `51-ai-prompt-design-tokens.yaml` | AI for frontend devs | beginner | 52 | 5.7s | 8.6s | 25.7s | One line fixed the colors. | How do I make AI-generated UI match my brand? |
| 3 | `52-ai-bug-delete-sorted-index.yaml` | AI wrote this bug | intermediate | 57 | 6.5s | 9.6s | 27.7s | The wrong item got deleted. | Why does my React list delete the wrong item? |
| 4 | `53-ai-prompt-loading-error-states.yaml` | AI for frontend devs | beginner | 74 | 6.8s | 9.7s | 36.0s | The orders page broke offline. | How do I get AI to add loading and error states in React? |
| 5 | `54-replace-first-match-only.yaml` | JS prediction | beginner | 54 | 6.1s | 9.2s | 26.8s | This date came out wrong. | Why does replace only change the first match in JavaScript? |
| 6 | `55-ai-prompt-use-our-components.yaml` | AI for frontend devs | beginner | 58 | 5.7s | 8.6s | 28.7s | The new form looked off-brand. | How do I make AI reuse my existing React components? |
| 7 | `56-ai-bug-length-and-renders-zero.yaml` | AI wrote this bug | beginner | 60 | 6.9s | 9.6s | 29.3s | The empty cart looked broken. | Why does React render a 0 with &&? |
| | **Batch 2** | | | | | | | | |
| 8 | `57-tofixed-rounds-both-ways.yaml` | JS prediction | intermediate | 56 | 5.7s | 8.2s | 27.4s | toFixed rounded these two differently. | Why does toFixed round 1.005 down in JavaScript? |
| 9 | `58-ai-prompt-phone-width.yaml` | AI for frontend devs | beginner | 63 | 5.7s | 8.8s | 30.5s | Our table broke on phones. | How do I make AI-generated tables work on mobile? |
| 10 | `59-ai-bug-interval-stuck-at-one.yaml` | AI wrote this bug | intermediate | 61 | 6.1s | 9.2s | 29.7s | The timer stopped counting. | Why is my React timer stuck at 1 second? |
| 11 | `60-ai-prompt-accessible-icon-button.yaml` | AI for frontend devs | beginner | 61 | 5.7s | 8.8s | 29.6s | Tab skipped our delete icon. | How do I get AI to write accessible icon buttons? |
| 12 | `61-new-array-map-empty-slots.yaml` | JS prediction | beginner | 60 | 6.3s | 8.9s | 29.6s | The seat numbers went missing. | Why does map do nothing on new Array(3) in JavaScript? |
| 13 | `62-ai-prompt-long-real-data.yaml` | AI for frontend devs | beginner | 61 | 5.7s | 9.6s | 29.6s | Real signups broke our card. | Why does my AI-built card break with long names? |
| 14 | `63-ai-bug-form-submit-reloads.yaml` | AI wrote this bug | beginner | 53 | 5.7s | 8.8s | 26.2s | Users said Save felt broken. | Why does my React form reload the page on submit? |
| | **Batch 3** | | | | | | | | |
| 15 | `64-finally-return-overrides.yaml` | JS prediction | intermediate | 47 | 6.3s | 8.8s | 23.7s | Our cache value got lost. | Why does return in finally override try in JavaScript? |
| 16 | `65-ai-prompt-contrast-ratio.yaml` | AI for frontend devs | beginner | 67 | 5.7s | 8.2s | 31.8s | Our gray text failed accessibility. | How do I get AI to use readable text colors? |
| 17 | `66-ai-bug-sort-mutates-props.yaml` | AI wrote this bug | intermediate | 53 | 6.5s | 9.2s | 26.5s | Sorting one list broke another. | Why does sort() change my React state? |
| 18 | `67-ai-prompt-rules-file.yaml` | AI for frontend devs | beginner | 52 | 5.3s | 8.4s | 26.1s | We kept retyping our rules. | How do I stop retyping rules in every AI prompt? |
| 19 | `68-string-compare-ten-nine.yaml` | JS prediction | beginner | 52 | 5.8s | 8.9s | 26.0s | Ten lost to nine here. | Why is '10' > '9' false in JavaScript? |
| 20 | `69-ai-prompt-image-dimensions.yaml` | AI for frontend devs | beginner | 56 | 6.1s | 9.2s | 27.6s | Readers lost their place mid-sentence. | How do I stop AI-built pages from jumping as images load? |
| 21 | `70-ai-bug-usememo-missing-query.yaml` | AI wrote this bug | intermediate | 50 | 6.5s | 8.8s | 25.3s | The search box stopped filtering. | Why doesn't my useMemo filter update when I type? |

## Verification

| Script | Claim | How it was checked | Source |
|---|---|---|---|
| 50 | `Math.max(...[])` logs `-Infinity` | Node 22: `-Infinity` (also `Math.max()`) | MDN Math.max: "Returns -Infinity if no parameters are provided." |
| 51 | Concrete token values in a prompt give on-brand output | Technique, not a measured claim. The after markup uses exactly the tokens in the prompt | Hand-written before/after snippets, rendered in Chromium |
| 52 | Deleting Apple from a sorted view removes Mango | React 19.3.1 + jsdom: state `[Mango, Apple, Kiwi]`, view `Apple, Kiwi, Mango`, delete on Apple leaves `Apple, Kiwi`. The by-id fix leaves `Kiwi, Mango` | react.dev, Rendering Lists (keys and stable ids) |
| 53 | A fetch with no error state shows an empty list when the network fails | React 19.3.1 + jsdom: renders `<ul></ul>` on a network error (plus an unhandled rejection), on an empty response and while pending. The states version renders the error panel, "No orders yet." and the loading text | react.dev, Synchronizing with Effects (fetching data) |
| 54 | `'2026-12-18'.replace('-', '/')` logs `2026/12-18` | Node 22: `2026/12-18`. `replaceAll` and `/-/g` give `2026/12/18` | MDN String.prototype.replace: "If pattern is a string, only the first occurrence will be replaced." MDN replaceAll |
| 55 | A prompt that names your components gets markup that reuses them | Technique, not a measured claim. The after markup uses the same app classes as the header | Hand-written before/after snippets, rendered in Chromium |
| 56 | `{items.length && <List />}` renders `0` for an empty array | React 19.3.1 + jsdom: `<div>0</div>`. The `> 0` fix renders `<div></div>` | react.dev, Conditional Rendering pitfall: "Don't put numbers on the left side of &&." |
| 57 | `(1.005).toFixed(2)` is `1.00`, `(8.345).toFixed(2)` is `8.35` | Node 22. `toFixed(20)` shows 1.00499999999999989342 and 8.34500000000000063949 | MDN Number.prototype.toFixed: "decimal fractional numbers cannot be represented precisely in floating point" (its example: `(2.55).toFixed(1)` is `'2.5'`) |
| 58 | A plain four-column table runs off a 375px phone | Chromium at a 375px viewport: the table is 553px wide, because the emails can't wrap | Measured; snippets hand-written |
| 59 | A setInterval in a `[]` effect that calls `setSecs(secs + 1)` stays at 1 | React 19.3.1 + jsdom, with and without StrictMode: `1s` after 5.2s. The updater + cleanup fix shows `5s` | react.dev, useState (updater functions) and useEffect (cleanup) |
| 60 | Tab skips a clickable div, and the browser exposes it as an unnamed image | Chromium + Playwright: focus goes from the input to the body; aria snapshot `img`. `<button aria-label="Delete invoice">` gets focus and is `button "Delete invoice"` | Measured; the after panel draws the focus ring as a static outline |
| 61 | `new Array(3).map((_, i) => i + 1)` logs `[ <3 empty items> ]` | Node 22. `Array.from({ length: 3 }, (_, i) => i + 1)` gives `[ 1, 2, 3 ]` | MDN Array.prototype.map: "It is not invoked for empty slots in sparse arrays." MDN Array() constructor: an array of arrayLength empty slots |
| 62 | An unbreakable email pushes the Follow button out of a flex card | Chromium on the exact snippet: the button's right edge is at 926px, past the card's 722px. With `min-width: 0` and ellipsis both buttons sit inside | Measured; snippets hand-written |
| 63 | A form whose onSubmit doesn't call `preventDefault` reloads the page | Chromium + React 19.3.1: the POST is sent, then the page navigates to `/settings?` and the input is empty. With `e.preventDefault()` nothing navigates and the input keeps its value | react.dev, Responding to Events: a form submit event "will reload the whole page by default", and `e.preventDefault()` stops it |
| 64 | `load()` with a return in try and in finally logs `network` | Node 22 | MDN try...catch: a control flow statement in finally "overrides the effect of the previous return statement, including its return value" |
| 65 | `#9ca3af` on white is 2.54:1, `#4b5563` is 7.56:1, and normal text needs 4.5:1 | WCAG relative luminance formula, computed in Node | WCAG 2 SC 1.4.3 (w3c/wcag source): "a contrast ratio of at least 4.5:1"; 3:1 applies to large text. Snippets hand-written |
| 66 | `items.sort` in a child reorders the parent's state, so another list changes on the next render | React 19.3.1 + jsdom: the menu goes from Pro, Free, Team to Free, Pro, Team. With `toSorted` it stays | MDN toSorted: "It returns a new array with the elements sorted" |
| 67 | A project rules file is loaded into every session | Docs: Claude Code reads CLAUDE.md "at the start of every session" (code.claude.com/docs/en/memory). Copilot custom instructions in `.github/copilot-instructions.md` are "Always-on context that automatically applies to every interaction within its defined scope" (github/docs source, customization cheat sheet) | Cursor's docs could not be reached, so Cursor is not named. Snippets hand-written |
| 68 | `'10' > '9'` is false, `'10' > 9` is true | Node 22 | MDN Greater than: two strings are compared "based on the values of the UTF-16 code units" |
| 69 | An image with no width and height pushes the text down when it loads | Chromium, 375px viewport, image delayed 1.5s: the heading moves from 21px to 209px. With width and height it stays at 209px | MDN img: width and height let the browser compute the aspect ratio and "reserve the space needed". Panels are illustrations of the measurement |
| 70 | `useMemo` with `[]` ignores the typed query | React 19.3.1 + jsdom: typing "Ch" still shows Apple, Banana, Cherry. With `[query]` it shows Cherry | react.dev useMemo: "If none of the dependencies have changed ..., `useMemo` will return the value you already calculated before." |

The rules-file Short moved from batch 2 to batch 3 (script 67), once the GitHub Copilot claim could be checked in the github/docs source. It names no tool on screen; the upload copy names only Claude Code and GitHub Copilot.

Every MDN and react.dev quote above was checked against the pages' source files in the mdn/content and reactjs/react.dev GitHub repositories, because developer.mozilla.org and react.dev are not reachable from this environment.

Script 67 is the only one that states a fact about specific AI tools, and only in its upload copy. "AI-generated code often..." is framed as a common pattern, with no statistic attached.
