# Posting order

21 Shorts, one a day for three weeks. Every earlier script (published or not) is in `scripts/archive/`, with the old posting order. None of the published topics are repeated.

## Series

- **JS output** (12): a short snippet, a short either/or question, a 700ms pause, then the reveal and the why. Every snippet was run with Node 22 and matches its output panel exactly.
- **AI wrote this bug** (6): a React or Next.js mistake AI-generated code often makes, the symptom, the cause and the fix. No tool is named. Four of them were also reproduced in React 19.3.1 or Next.js 16.4.6.
- **New in** (3): Next.js 16.4 and React 19.3, opened with the visible effect, never the feature name. Sources: the official release posts and docs only.

Rules: no two AI-bug or New-in Shorts back to back, and every batch of 7 opens with a JS output Short. Levels: 8 beginner, 13 intermediate.

## Length

Scripts 29 to 37 are published (61 to 72 words, with an outro). From 38 on there is no outro: each Short ends on its payoff, the last line is a lead-in the opening line completes ("..., which is why" then the hook), so the replay finishes the sentence instead of repeating it, and the call to action is in the upload copy. They are 52 to 62 words. "Est." is words at 157.5 wpm (150 wpm times 1.05, the speed Multilingual v2 is sent), plus `[pause]` markers, plus the 0.5s tail. Every script stays at 30 seconds or under. The mock pipeline (`pnpm video voice --provider mock`) pads every pause to its minimum on silent audio, so it reads 2 to 4 seconds longer (27 to 32s); real Kokoro speech already has those pauses in it.

## Order

Hook = the title scene heading (on screen and on the cover) and the first spoken line.

| # | Script | Series | Level | Words | Est. | Heading | First spoken line | YouTube title |
|---|---|---|---|---|---|---|---|---|
| | **Week 1** | | | | | | | |
| 1 | `29-map-parseint-nan.yaml` | JS output | intermediate | 72 | 28.7s | map(parseInt) turned '11' into 3 | Eleven came back as three. | Why does map(parseInt) return NaN in JavaScript? |
| 2 | `30-ai-push-state-no-rerender.yaml` | AI wrote this bug | beginner | 70 | 27.3s | Clicked Add. The list didn't change. | The new item doesn't appear. | Why doesn't my React list update after push? |
| 3 | `31-array-fill-shared-rows.yaml` | JS output | intermediate | 68 | 27.2s | Pushed one row. All three changed. | One push changed every row. | Why does Array.fill([]) change every row? |
| 4 | `32-nextjs-ensure-static-build-fail.yaml` | New in Next.js 16.4 | intermediate | 65 | 25.4s | One cookies() call failed the build | This build fails on purpose. | How do I stop a Next.js page from going dynamic? |
| 5 | `33-json-stringify-drops-undefined.yaml` | JS output | beginner | 71 | 28.3s | JSON.stringify deleted a field | Your request lost a field. | Why does JSON.stringify remove undefined fields? |
| 6 | `34-ai-object-dependency-reconnects.yaml` | AI wrote this bug | intermediate | 72 | 28.0s | Every keystroke reconnects the chat | Typing keeps dropping the connection. | Why does my useEffect run on every keystroke? |
| 7 | `35-date-feb-31-march-3.yaml` | JS output | beginner | 72 | 28.7s | Feb 31 became March 3 | JavaScript quietly picked March third. | Why does new Date() give the wrong month in JavaScript? |
| | **Week 2** | | | | | | | |
| 8 | `36-array-plus-array-string.yaml` | JS output | beginner | 67 | 26.8s | Added two arrays. Got a string. | The result isn't an array. | Why does adding two arrays give a string in JavaScript? |
| 9 | `37-ai-nested-component-resets.yaml` | AI wrote this bug | intermediate | 70 | 27.3s | Clicked Like. My typed text vanished. | The input wiped itself clean. | Why does my React input clear when I click a button? |
| 10 | `38-foreach-async-done-first.yaml` | JS output | intermediate | 57 | 22.9s | Logged done before saving anything | Done printed before any save. | Why doesn't forEach wait for async/await? |
| 11 | `39-nextjs-cache-components-default.yaml` | New in Next.js 16.4 | intermediate | 56 | 21.8s | Fresh Next.js app flagged my fetch | A plain fetch got flagged. | Why does Next.js 16.4 flag my fetch in a new app? |
| 12 | `40-emoji-string-length.yaml` | JS output | beginner | 60 | 24.1s | Four characters. length says 5. | One emoji counts as two. | Why is emoji string length wrong in JavaScript? |
| 13 | `41-ai-redirect-in-try-catch.yaml` | AI wrote this bug | intermediate | 60 | 23.4s | Login worked. The redirect never happened. | The user stays on login. | Why is Next.js redirect not working in try/catch? |
| 14 | `42-default-param-null.yaml` | JS output | beginner | 58 | 23.3s | Your app said Hi, null! | The default never kicked in. | Why doesn't my default parameter work with null? |
| | **Week 3** | | | | | | | |
| 15 | `43-number-empty-string-zero.yaml` | JS output | beginner | 60 | 24.1s | Empty age field saved as 0 | Blank input became zero. | Why does Number('') return 0 in JavaScript? |
| 16 | `44-ai-onclick-called-too-many-renders.yaml` | AI wrote this bug | beginner | 52 | 20.3s | Page crashed: Too many re-renders | Two parentheses crashed the page. | How do I fix "Too many re-renders" in React? |
| 17 | `45-spread-undefined-overwrites-default.yaml` | JS output | intermediate | 62 | 24.8s | theme: undefined beat the default | The default theme disappeared. | Why does object spread overwrite defaults with undefined? |
| 18 | `46-react-viewtransition-no-animation.yaml` | New in React 19.3 | intermediate | 52 | 20.3s | Added ViewTransition. Nothing animated. | The panel just snapped in. | Why is React ViewTransition not animating? |
| 19 | `47-json-big-id-precision.yaml` | JS output | intermediate | 61 | 24.4s | JSON.parse changed my order ID | The ID came back wrong. | Why does JSON.parse change my large ID number? |
| 20 | `48-ai-date-hydration-mismatch.yaml` | AI wrote this bug | intermediate | 59 | 23.0s | Hydration failed over a timestamp | A clock broke hydration. | Why does new Date() cause a hydration error? |
| 21 | `49-let-shadow-referenceerror.yaml` | JS output | intermediate | 60 | 24.1s | Logging user crashed the function | Logging it threw an error. | Why "Cannot access before initialization" in JavaScript? |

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
- 43: MDN `Number` ("Empty or whitespace-only strings are converted to 0").
- 44: react.dev `useState` troubleshooting ("Too many re-renders", calling the handler during render). Also reproduced in React 19.3.1: `onClick={add()}` throws "Too many re-renders".
- 45: MDN spread syntax, "Overriding properties" (the last value for a key wins).
- 46: react.dev/blog/2026/09/09/react-19-3 (ViewTransition is stable; updates not marked as Transitions don't animate, since they are urgent; default cross-fade). Next.js 16.4 ships React 19.3.
- 47: MDN `Number.MAX_SAFE_INTEGER` (2^53 - 1) and `JSON.parse` (numbers may lose precision; send big numbers as strings).
- 48: nextjs.org hydration error page (Date() in rendering logic is a common cause; fix with useEffect) and react.dev `hydrateRoot`. Also reproduced in React 19.3.1: "Hydration failed because the server rendered text didn't match the client", and the useEffect fix hydrates with no error.
- 49: MDN `let`, temporal dead zone (ReferenceError: Cannot access 'x' before initialization).

Skipped on purpose: "fetch in useEffect runs twice" and "secret in a NEXT_PUBLIC_ variable", which are too close to published videos.
