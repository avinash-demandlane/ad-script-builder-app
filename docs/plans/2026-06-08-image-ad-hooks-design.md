# Image Ad Hooks Generator — Design

**Date:** 2026-06-08
**Status:** Approved (brainstorm complete, ready for implementation plan)
**Repo:** `creative-builder` (branch `image-ad-hooks`)

## Summary

Add a dedicated **Image Ad Hooks** generator to the SSD Ad Script Builder: pick the existing
inputs (Persona / Angle / Marketing Legend / …) + the description, and generate a **batch of
short, high-quality image-ad hooks** (a copyable list), separate from the full video-ad package.

## Decisions (from brainstorm)

1. A **dedicated hooks generator** (not a field in the full-ad output, not a repurpose).
2. Scope: **N hooks for the currently-selected inputs**, with a **"Generate more"** button that
   stacks additional variants. (No persona matrix.)
3. **Every hook must call out the audience/segment** inferred from the description (and the
   selected Persona) — e.g. "Over 50 and Not Working?", "Denied Disability?". No generic hooks.
4. Backend relay is **unchanged** (hooks use a no-`fields` free-form call; the frontend parses
   lines into a list).

## UX & flow

- The **Generate** view gets a sub-toggle: **`Full Ad` | `Hooks`**. Both share the same input
  dropdowns (Persona / Angle / Awareness / Format / Hook Framework / Marketing Legend) and the
  "Describe the ad you're building" brief. Edit-config stays its own mode.
- **Hooks tab:** pick inputs (Persona + Angle + Marketing Legend carry the most weight; only
  **Persona** is required to enable the button) → **Generate Hooks** → ~10 short hooks render as a
  list. Each row has **Copy**; the set has **Copy all**, **Export** (.md/.csv), **Generate more**
  (append + dedupe), and **Clear**.
- State in `app.runtime.hooks` (array) survives re-render / tab switch.

## Hook prompt + config

New editable config field **`hookPrompt`** (string), seeded with rules for high-quality image-ad hooks:

- **Mandatory audience callout** — every hook opens with / contains an explicit audience or
  segment callout drawn from the brief/description (reinforced by the selected Persona).
- **Short & scroll-stopping** — image-overlay length (≤ ~12 words), one idea each.
- **Lead with the specific dream outcome/number** from the brief where relevant (e.g. "$4,152/month").
- **Apply the selected Marketing Legend's** framework + voice.
- **Variety across the batch** — spread angles (benefit, curiosity, denial/second-chance, urgency, reframe).
- **Compliance** — "may / up to / see if you qualify," no guarantees, no government/SSA affiliation,
  question-framing for sensitive attributes.
- **Output format** — return ONLY the hooks, one per line, no numbering/preamble.

Config additions:
- `hookPrompt`: required non-empty string (seeded; `DEFAULT_CONFIG` ⇄ `prompt-library.json` byte-identical).
- `hookCount`: optional, default **10**; positive integer when present.

## Generation, parsing & output

No relay change. Hooks tab POSTs:
```jsonc
{
  "system": "<hookPrompt>\n\nGenerate exactly <hookCount> hooks.",
  "context": {
    "guardrails": "<globalGuardrails>",
    "brief": "<description>",
    "priorOutputs": [ { "title": "Persona", "text": "label — detail" }, ... ]
  }
  // NO fields -> free-form text
}
```

- **`splitHooks(text)`**: split on newlines → trim → strip stray leading numbering/bullets/quotes
  (`1.`, `-`, `•`, `"`) → drop empties → dedupe (case-insensitive).
- **Output:** `#hooks-list`, one row per hook with Copy; plus Copy-all, Export, Generate more
  (appends + dedupes against existing), Clear. State in `app.runtime.hooks`.
- **Errors:** inline error + Retry on failure; existing list preserved.
- **Demo mode (no key):** the relay's no-`fields` demo path returns one `[demo]` line, so in
  `mode === "demo"` the frontend synthesizes `hookCount` placeholder hooks purely so the list UI is
  testable without a key. Relay stays untouched.
- No per-hook reroll (these are a generated set); Generate more + Clear cover iteration.

## Validation, testing & build order

- `validateConfig`: add `hookPrompt` (required non-empty string) and `hookCount` (optional positive
  integer) rules.
- `config.test.mjs`: DEFAULT_CONFIG valid; rejects empty `hookPrompt`; rejects non-integer `hookCount`;
  allows absent `hookCount`; existing deep-equal sync test stays green.
- `smoke.mjs`: add a light hooks call (no `fields` → expect `ok` + non-empty `text`).
- `README`: document the Hooks tab.

**Build order (tasks):**
1. Config: `hookPrompt` + `hookCount` — schema, validation, seeded default, regenerated JSON, tests.
2. Frontend Hooks tab — sub-toggle, generate (no fields), `splitHooks`, list + actions, demo synthesis, `app.runtime.hooks`.
3. Edit-config editors for `hookPrompt` / `hookCount`.
4. Docs + smoke.

**Verify:** `node --test`, `npm run check`, demo-mode hook generation in the browser, real-key spot check.
