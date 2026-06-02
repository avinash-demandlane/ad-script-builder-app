# SSD Dropdown Ad Generator — Design

**Date:** 2026-06-02
**Status:** Approved (brainstorm complete, ready for implementation plan)
**Repo:** `creative-builder` (branch `ssd-dropdown-generator`)

## Summary

Refocus the Ad Script Builder on **SSD only** and change the interaction model from a
free-text per-component pipeline to a **dropdown-driven form → single full-ad generation**:

- The user picks one curated option per **input section** (Persona, Angle, Awareness Stage,
  Format, Hook Framework) from dropdowns.
- An optional **Additional notes** free-text box.
- A single **Generate Full Ad** Claude call produces the structured ad (the existing output
  contract: overlay, hook, script, scenario, CTA, LP headline/sub).

Sections and their dropdown options are **editable** (Edit-config mode) and seeded with the
recovered SSD content. Persistence stays export/commit-JSON. The backend relay is unchanged.

## Decisions (from brainstorm)

1. Fixed-but-editable **SSD sections** with **curated** dropdown options (not AI-generated).
2. **Dropdowns only** — one AI call at the end (no per-section generation).
3. **Editable** sections + options + assembler prompt, seeded with SSD data; saved via export/commit.
4. Options are **rich**: `{ label, detail }` — label shown in the dropdown, detail sent to Claude.
5. **Flat** Angle list (persona-nested angles flattened + deduped), independent of persona.

## Section set

Input dropdown sections (the "details the user fills"): **Persona, Angle, Awareness Stage,
Format, Hook Framework**. The generated ad's sections (the output) come from the
`outputContract` and are produced by the assembler prompt — they are generated, not picked.

## Data model — `public/data/prompt-library.json`

Per-component system prompts are replaced by input sections with option lists + one assembler prompt:

```jsonc
{
  "updated": "2026-06-02",
  "globalGuardrails": "Brand facts (offer, proof points, claim rules) + always-on guardrails.",
  "inputSections": [
    { "id": "persona",  "title": "Persona",
      "options": [ { "label": "The Stoic Provider", "detail": "pressure / barrier / desire / language + visual cues / avoid…" } ] },
    { "id": "angle",     "title": "Angle",           "options": [ { "label": "Reframe Pride", "detail": "…" } ] },
    { "id": "awareness", "title": "Awareness Stage", "options": [ { "label": "Problem-aware", "detail": "job…" } ] },
    { "id": "format",    "title": "Format",          "options": [ { "label": "Direct To Camera", "detail": "bestFor + setup…" } ] },
    { "id": "hook",      "title": "Hook Framework",  "options": [ { "label": "Callout + Qualified Value", "detail": "template…" } ] }
  ],
  "assemblerPrompt": "The single full-ad generation system prompt.",
  "outputContract": [ { "key": "overlay", "label": "Text Overlay", "description": "…" } ]
}
```

- Every input section is uniform: `id` (unique), `title`, `options[]` where each option is
  `{ label, detail }` (both non-empty strings).
- One `assemblerPrompt` string replaces the old per-component prompts and the assembler component.
- `outputContract` unchanged.

## UI

**Generate mode** (replaces the pipeline Build mode):
- One labeled `<select>` per input section, populated from `options` (showing `label`),
  each starting on a "Select…" placeholder.
- Optional **Additional notes** textarea.
- **Generate Full Ad** button, enabled once every section has a selection.
- Output renders in the existing field panels (one per `outputContract` field) with **Copy** +
  **Reroll**, plus **Copy all** / **Export brief (.md)**.

**Edit-config mode** (adapts the existing editor):
- Per section: rename title; add / remove / edit options (`label` + `detail`); reorder sections.
- **Assembler prompt** textarea.
- **Output contract** editor (unchanged).
- **Global guardrails** textarea.
- **Export config / Import / Revert** + dirty indicator (unchanged machinery).

## Generation & API (no backend change)

The existing relay already accepts the needed shape. Full-ad generation = one POST to
`/api/generate`:

```jsonc
{
  "system": "<assemblerPrompt>",
  "context": {
    "guardrails": "<globalGuardrails>",
    "brief": "<additional notes>",
    "priorOutputs": [
      { "title": "Persona",         "text": "The Stoic Provider — <detail>" },
      { "title": "Angle",           "text": "Reframe Pride — <detail>" },
      { "title": "Awareness Stage", "text": "Problem-aware — <detail>" },
      { "title": "Format",          "text": "Direct To Camera — <detail>" },
      { "title": "Hook Framework",  "text": "Callout + Qualified Value — <detail>" }
    ]
  },
  "fields": "<outputContract>"
}
```

`buildUserMessage` wraps guardrails/brief/selections; `buildAssembleInstruction` forces JSON with
the contract keys; `parsed` fills the fields. Demo mode still returns `[demo] <label>` per field.
**Field reroll** = same call with `fields: [theOneField]`, merging one key. `api/generate.js` and
`api/lib/relay.mjs` are untouched.

## Seeding (from `creative-seeds.json` @ commit `22812ef`)

- Persona ← `personas[]` (detail from pressure/barrier/desire/language+visual cues/avoid).
- Angle ← all personas' nested `angles`, flattened + deduped.
- Awareness Stage ← `awarenessStages[]` (detail = job).
- Format ← `formats[]` (detail = bestFor + setup).
- Hook Framework ← `hookFrameworks[]` (detail = template).
- globalGuardrails ← brand facts (offer, proof points, claim rules) + existing guardrails.
- assemblerPrompt ← current `full_ad` component system prompt.
- outputContract ← unchanged.

## Validation, tooling, testing

- `config.mjs` `validateConfig` rewritten: `globalGuardrails` string; `assemblerPrompt` non-empty
  string; `inputSections` non-empty, each with unique `id`, `title`, non-empty `options[]` of
  `{label, detail}` strings; `outputContract` as before. Remove `components`/`isAssembler`/
  `assemblerOf`. `DEFAULT_CONFIG` ⇔ `prompt-library.json` kept byte-identical (deep-equal test).
- `check.mjs` → "N sections (M options total), K output fields."
- `smoke.mjs` → selection→full-ad POST asserting `parsed` has output keys (demo mode ok).
- Unit tests updated for the new schema; relay tests unchanged.
- Verify: `node --test`, `npm run check`, demo-mode dropdown→Generate flow in the browser.

## Migration steps (implementation order)

1. Reshape `config.mjs` schema + `validateConfig` + `DEFAULT_CONFIG`; seed from recovered data;
   regenerate `prompt-library.json` byte-identical. Update `config.test.mjs`.
2. Rewrite Generate mode in `app.js` (dropdowns + Generate Full Ad + output fields/reroll/export).
3. Adapt Edit-config mode in `app.js` (section/option CRUD, assembler prompt, contract, guardrails).
4. Update `check.mjs`, `smoke.mjs`, `README.md`.
