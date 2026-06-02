# Ad Script Builder — Design

**Date:** 2026-06-02
**Status:** Approved (brainstorm complete, ready for implementation plan)
**Repo:** `creative-builder` (currently "Persona Foundry")

## Summary

Evolve the existing Persona Foundry app into a general **Ad Script Builder** for the
SSD / Disability Path domain. The app keeps its shape — static frontend + one Vercel
serverless function calling the Anthropic Messages API — but becomes **fully config-driven**:

- **Dynamic components** — add / remove / reorder / rename pipeline components, each with its
  own editable system prompt.
- **Editable structured output** — a final "assembler" component consolidates all component
  outputs into a structured set of fields defined by an **editable output contract**.
- **Versioned persistence** — edits are held in a localStorage working draft and exported to
  `prompt-library.json`, which is committed to git and ships to the whole team on deploy.

Domain stays SSD/Disability. No new backend infrastructure.

## Goals

1. Each component has its own editable system prompt. (existing, generalized)
2. Prompt + component edits persist via export → commit → deploy. (new)
3. Components are fully dynamic — managed in the UI. (new)
4. The final output is structured fields with an **editable field list**. (new — was a fixed contract)

## Non-goals

- Shared real-time store (Vercel KV / DB). Persistence is export/commit JSON only.
- Per-field reroll on *intermediate* components (only whole-component reroll). Final-ad
  fields *do* support per-field reroll.
- Keeping `creative-seeds.json` as a separate seeds/reference feature — its content is
  migrated into default prompts + a starter brief, then the file is retired.

## Data model — `public/data/prompt-library.json`

Single editable config, two editable lists:

```jsonc
{
  "updated": "2026-06-02",
  "globalGuardrails": "Optional preamble injected into every component's system prompt.",

  // (3) Fully dynamic pipeline. Order = array order.
  "components": [
    { "id": "persona", "title": "Persona Mapper", "systemPrompt": "…" },
    { "id": "angle",   "title": "Angle Selector", "systemPrompt": "…" },
    // …
    { "id": "assembler", "title": "Full Ad Assembler", "systemPrompt": "…", "isAssembler": true }
  ],

  // (4) Editable output schema — the structured fields the team receives.
  "outputContract": [
    { "key": "overlay",  "label": "Text Overlay", "description": "3–8 word on-screen text" },
    { "key": "hook",     "label": "Hook",         "description": "Opening spoken beat" },
    { "key": "script",   "label": "Script",       "description": "35–60s script" },
    { "key": "scenario", "label": "Scenario",     "description": "Talent, setup, camera notes" },
    { "key": "cta",      "label": "CTA",          "description": "Final call to action" }
    // …add / remove / rename freely…
  ]
}
```

**Interaction:**
- Components each return **free-form text** (a working analysis, hand-editable) — any invented
  component "just works," no schema required.
- Exactly **one** component has `isAssembler: true`. It reads all component outputs **and** the
  `outputContract`, and is forced to return **JSON matching the field list**.

## UI & flow — `public/index.html`, `app.js`, `styles.css`

Top toggle: **Build ⇄ Edit config**.

**Build mode (daily use):**
- A **Brief / inputs** box at the top seeds the chain (replaces the old persona/angle pickers).
- A vertical **component pipeline**. Each component card: title, **Generate** button, and an
  **editable output box**. Each call sends `globalGuardrails + brief + all prior outputs`.
  (Implementation note: guardrails are passed via the request `context` and rendered into the
  user message by the relay — not concatenated into the system prompt — which keeps the API
  domain-agnostic. Behavior is equivalent: guardrails reach the model on every call.)
- A **Final Ad** panel: **Assemble** renders the `outputContract` fields, each in its own panel
  with **Copy** and **Reroll** (regenerate just that field). Plus **Copy all** / **Export brief (.md)**.

**Edit-config mode:**
- **Components list** — add / delete / rename / reorder (↑/↓) + per-component **Edit prompt** textarea.
- **Output schema editor** — add / remove / rename / re-describe contract fields.
- **Global guardrails** textarea.

**Persistence (#3):**
- All edits write to a **localStorage working draft** (survives refresh).
- **Export config** downloads `prompt-library.json` → commit to git → ships to team on deploy.
- **Import config** loads a `.json` back.
- A banner shows when the local draft differs from the shipped file, with **Revert to shipped**.

localStorage is a safety net; the committed JSON is the source of truth.

## API — `api/generate.js`

Becomes a thin, domain-agnostic Anthropic relay. The browser sends the active config; the
function no longer reads `prompt-library.json` or `creative-seeds.json`. Three call types:

1. **Component generate (text)** — `{ system, context }` → `{ text }`.
2. **Assemble (structured)** — `{ system, context, fields }` → API appends *"Return JSON with
   exactly these keys: …"*, parses → `{ parsed, text }`.
3. **Field reroll** — `{ system, context, fields: [oneField], current }` → JSON with just that field.

Removed: `compactState`, the SSD-specific `buildUserPrompt` wording, `loadPromptLibrary`/`loadSeeds`,
and the large SSD `demoDraft`. The shipped `prompt-library.json` is fetched **statically by the
browser** as the default config.

**Demo fallback:** keep a no-key mode, simplified to generic placeholder output per component/field.

## Error handling

- **Per-component errors** (non-200 / network) surface inline with **Retry**; other outputs preserved.
- **Assemble JSON parse failure** → show raw text + "couldn't parse into fields" notice; per-field reroll still works.
- **Config import** validated: each component has `id`/`title`/`systemPrompt`; exactly one `isAssembler`;
  each contract field has `key`/`label`. Malformed imports rejected with a clear message.
- **localStorage draft** corruption → fall back to shipped config + banner.
- **No API key** → demo-mode banner.

## Testing

- `scripts/check.mjs` — rewritten to validate the new schema (components, single assembler,
  contract fields, no dangling references).
- `scripts/smoke.mjs` — one component (text) call + one assemble (JSON) call against the generalized API.
- Manual: full pipeline end-to-end in demo mode and with a key.

## Migration steps (implementation order)

1. Reshape `prompt-library.json` → `components[]` + `outputContract[]` + `globalGuardrails`;
   fold useful `creative-seeds.json` content into default prompts + a starter brief; retire seeds.
2. Rewrite `api/generate.js` as the 3-mode generic relay.
3. Rebuild `app.js` (Build⇄Edit toggle, pipeline, schema editor, export/import, localStorage draft,
   assemble + field reroll) and `index.html` / `styles.css`.
4. Update `scripts/check.mjs`, `scripts/smoke.mjs`, `README.md`.
