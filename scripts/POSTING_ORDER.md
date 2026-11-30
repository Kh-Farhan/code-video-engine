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

## Batch 2 (posts 8 to 14)

| # | Script | Series | Level | Words | Est. | Heading | First spoken line |
|---|---|---|---|---|---|---|---|
| 8 | `36-array-plus-array-string.yaml` | JS output | beginner | 67 | 26.8s | Added two arrays. Got a string. | The result isn't an array. |
| 9 | `37-ai-nested-component-resets.yaml` | AI wrote this bug | intermediate | 70 | 27.3s | Clicked Like. My typed text vanished. | The input wiped itself clean. |
| 10 | `38-foreach-async-done-first.yaml` | JS output | intermediate | 69 | 27.6s | Logged done before saving anything | Done printed before any save. |
| 11 | `39-nextjs-cache-components-default.yaml` | New in Next.js 16.4 | intermediate | 69 | 26.9s | Fresh Next.js app flagged my fetch | A plain fetch got flagged. |
| 12 | `40-emoji-string-length.yaml` | JS output | beginner | 71 | 28.3s | Four characters. length says 5. | One emoji counts as two. |
| 13 | `41-ai-redirect-in-try-catch.yaml` | AI wrote this bug | intermediate | 70 | 27.3s | Login worked. The redirect never happened. | The user stays on login. |
| 14 | `42-default-param-null.yaml` | JS output | beginner | 67 | 26.8s | Your app said Hi, null! | The default never kicked in. |

Batch 2 mix: 4 JS output, 2 AI bug, 1 New in; 3 beginner, 4 intermediate.

## Sources

- 29: MDN `Array.prototype.map` ("Using parseInt() with map()") and `parseInt` (radix outside 2 to 36 returns NaN).
- 30: react.dev `useState` ("I've updated the state, but the screen doesn't update") and "Updating Arrays in State".
- 31: MDN `Array.prototype.fill` ("if value is an object, each slot in the array will reference that object").
- 32: nextjs.org/blog/next-16-4 and the `ensureStatic` route segment config docs.
- 33: MDN `JSON.stringify` (undefined omitted in objects; NaN becomes null).
- 34: react.dev "Removing Effect Dependencies" (options object) and `useEffect` (dependencies compared with Object.is).
- 35: MDN `Date()` constructor (monthIndex starts at 0; out-of-range values carry over).
- 36: MDN addition operator (both sides coerced to primitives, then string concatenation) and `Array.prototype.toString` (items joined with commas).
- 37: react.dev "Preserving and Resetting State" (never nest component definitions). Also reproduced in React 19.3.1 with jsdom: the typed text is gone after the parent re-renders.
- 38: MDN `Array.prototype.forEach` ("it does not wait for promises").
- 39: nextjs.org/blog/next-16-4 (create-next-app enables Cache Components; caching is opt-in) and the Caching guide (uncached reads outside Suspense surface the blocking-route insight in the dev overlay).
- 40: MDN `String.length` (UTF-16 code units; split with the iterator to count characters).
- 41: Next.js `redirect` docs ("redirect throws an error so it should be called outside the try block"). Also run against next 16.4.6: the catch receives `NEXT_REDIRECT` and the function returns the error object.
- 42: MDN default parameters (used when no value or undefined is passed; null is kept) and nullish coalescing.

Skipped on purpose: "fetch in useEffect runs twice" and "secret in a NEXT_PUBLIC_ variable", which are too close to published videos.
