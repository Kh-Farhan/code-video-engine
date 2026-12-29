# Evidence folders

Each queued script has `scripts/evidence/<slug>/`, named exactly like the script. `src/queue/evidence.ts` has the schema.

## AI wrote this bug, and Build it with AI

```
evidence.json    what is what (below)
prompt.md        the prompt, exactly as sent
generated.tsx    the AI's code, untouched
fixed.tsx        the fix, or for vague vs specific the second output
bug.test.tsx     one test file, run on both
result.json      written by `pnpm queue evidence <slug>`, never by hand
```

```json
{
  "series": "ai-bug",
  "topic": "Search as you type shows results of an older request",
  "draftedOn": "2026-12-29",
  "prompts": ["prompt.md"],
  "before": "generated.tsx",
  "after": "fixed.tsx",
  "tests": "bug.test.tsx"
}
```

`series` is `ai-bug` or `ai-build`. For vague vs specific, name the files as you like (`prompt-vague.md`, `prompt-specific.md`, `vague.tsx`, `specific.tsx`), vague prompt first. Add `sources` (same shape as below) if the script states a fact from documentation.

The test imports the code as `@subject`, which is `before` in one run and `after` in the other:

```tsx
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import Search from "@subject";
```

It runs in jsdom, with `@testing-library/react` and `@testing-library/user-event` available. Two rules are enforced: something must fail on `before` and nothing on `after`, and something must also pass on `before`, so a broken setup is not mistaken for a bug. Skipped tests are an error. These tests are not part of `pnpm test`.

If the generated code needs a package that is not installed, say in the prompt to use plain React, or drop the idea. Do not add dependencies for one script.

jsdom has no layout, no real Tab key and no native `<dialog>` behaviour. For those, start the file with `// @vitest-environment node` and use `openSubject` from `src/queue/browser.ts`, which mounts the code in headless Chromium and returns a Playwright page (`touch: true` for a phone). Examples of both kinds: `tests/fixtures/queue/evidence/`.

Changing any of these files after the run makes `pnpm queue check` fail until the evidence is run again.

## AI tool drop

```json
{
  "series": "ai-tool-drop",
  "topic": "One line on the feature",
  "draftedOn": "2026-12-29",
  "tool": "Name of the tool",
  "releasedOn": "2026-12-15",
  "sources": [
    {
      "claim": "The claim the script makes, in one sentence.",
      "url": "https://official.site/changelog",
      "kind": "changelog",
      "quote": "The words on that page that support it, copied exactly.",
      "checkedOn": "2026-12-29"
    }
  ]
}
```

`kind` is `docs`, `changelog`, `release-notes` or `pricing`. One entry per claim. Save every command or snippet the script shows as a file in the folder, with what it printed.
