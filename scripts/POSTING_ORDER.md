# Posting order

Fresh queue, one post a day. Every earlier script (published or not) is in `scripts/archive/`, along with the old posting order. None of the published topics are repeated here.

## Series

- **JS output**: a short snippet, "So, what does it log?", a 700ms pause, then the reveal and the why. Every snippet was run with Node 22 and matches the output panel exactly.
- **AI wrote this bug**: a React or Next.js mistake AI-generated code often makes, the symptom, the cause and the fix. No tool is named.
- **New in**: a recent Next.js or React feature, opened with its visible effect, never its name. Sources: the official release post and docs only.

Rules: no two AI-bug or New-in Shorts back to back, and every batch opens with a strong JS output Short.

## Length

Every script is 72 words or fewer and voiced at `voice.speed: 1.05`. "Est." is words at 157.5 wpm (150 wpm times 1.05), plus `[pause]` markers, plus the 0.6s tail. The mock pipeline (`pnpm video voice --provider mock`) pads every pause to its minimum on silent audio, so it reads 2 to 4 seconds longer; real Kokoro speech already has those pauses in it.

## Batch 1 (posts 1 to 7)

Hook = the title scene heading (on screen and on the cover) and the first spoken line.

| # | Script | Series | Level | Words | Est. | Heading | First spoken line |
|---|---|---|---|---|---|---|---|
| 1 | `29-map-parseint-nan.yaml` | JS output | intermediate | 72 | 28.7s | map(parseInt) turned '11' into 3 | Eleven came back as three. |
| 2 | `30-ai-push-state-no-rerender.yaml` | AI wrote this bug | beginner | 70 | 27.3s | Clicked Add. The list didn't change. | The new item doesn't appear. |
| 3 | `31-array-fill-shared-rows.yaml` | JS output | intermediate | 68 | 27.2s | Pushed one row. All three changed. | One push changed every row. |
| 4 | `32-nextjs-ensure-static-build-fail.yaml` | New in Next.js 16.4 | intermediate | 65 | 25.4s | One cookies() call failed the build | This build fails on purpose. |
| 5 | `33-json-stringify-drops-undefined.yaml` | JS output | beginner | 71 | 28.3s | JSON.stringify deleted a field | Your request lost a field. |
| 6 | `34-ai-object-dependency-reconnects.yaml` | AI wrote this bug | intermediate | 72 | 28.0s | Every keystroke reconnects the chat | Typing keeps dropping the connection. |
| 7 | `35-date-feb-31-march-3.yaml` | JS output | beginner | 72 | 28.7s | Feb 31 became March 3 | JavaScript quietly picked March third. |

Batch 1 mix: 4 JS output, 2 AI bug, 1 New in; 3 beginner, 4 intermediate.

## Sources

- 29: MDN `Array.prototype.map` ("Using parseInt() with map()") and `parseInt` (radix outside 2 to 36 returns NaN).
- 30: react.dev `useState` ("I've updated the state, but the screen doesn't update") and "Updating Arrays in State".
- 31: MDN `Array.prototype.fill` ("if value is an object, each slot in the array will reference that object").
- 32: nextjs.org/blog/next-16-4 and the `ensureStatic` route segment config docs.
- 33: MDN `JSON.stringify` (undefined omitted in objects; NaN becomes null).
- 34: react.dev "Removing Effect Dependencies" (options object) and `useEffect` (dependencies compared with Object.is).
- 35: MDN `Date()` constructor (monthIndex starts at 0; out-of-range values carry over).
