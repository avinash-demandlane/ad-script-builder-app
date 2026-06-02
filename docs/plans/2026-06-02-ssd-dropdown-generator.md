# SSD Dropdown Ad Generator Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Refocus the builder on SSD with a dropdown-driven input form (Persona/Angle/Awareness/Format/Hook) that feeds a single "Generate Full Ad" Claude call producing the structured ad.

**Architecture:** Same static frontend + Vercel relay. The relay (`api/generate.js`, `api/lib/relay.mjs`) is UNCHANGED — selections are sent as `context.priorOutputs` and the output contract as `fields`. Only the config schema (`config.mjs`, `prompt-library.json`) and the frontend (`app.js`/`index.html`/`styles.css`) change. Config edits persist via localStorage draft + Export-config → commit JSON.

**Tech Stack:** Vanilla ES modules, Node 22 (`node:test`), Vercel serverless, Anthropic Messages API.

**Design reference:** `docs/plans/2026-06-02-ssd-dropdown-generator-design.md`

**Branch:** `ssd-dropdown-generator` (already created).

---

## Conventions
- `node --test` for unit tests. Commit after each task. Trailer: `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`.
- Pure logic (config validation) is TDD'd. DOM/UI verified statically (`node --check`) + demo-mode curl; controller does the final browser pass.
- The relay/back end and `relay.test.mjs` are NOT touched.

---

## Task 1: New config schema, validation, and seeded config

**Files:** Modify `public/lib/config.mjs`; Modify `scripts/config.test.mjs`; Overwrite `public/data/prompt-library.json`. Source of seed data: `git show 22812ef:public/data/creative-seeds.json` and the current `public/data/prompt-library.json` (for `assemblerPrompt`/`outputContract`/`globalGuardrails`).

**New schema:**
```jsonc
{
  "updated": "2026-06-02",
  "globalGuardrails": "<string>",
  "inputSections": [
    { "id": "persona", "title": "Persona", "options": [ { "label": "...", "detail": "..." } ] },
    { "id": "angle", "title": "Angle", "options": [...] },
    { "id": "awareness", "title": "Awareness Stage", "options": [...] },
    { "id": "format", "title": "Format", "options": [...] },
    { "id": "hook", "title": "Hook Framework", "options": [...] }
  ],
  "assemblerPrompt": "<string>",
  "outputContract": [ { "key": "...", "label": "...", "description": "..." } ]
}
```

**Step 1 — rewrite the failing tests** in `scripts/config.test.mjs`. Replace the old component/assembler tests with the new schema. Keep the `DEFAULT_CONFIG` deep-equals `prompt-library.json` sync test. Tests:
```js
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateConfig, mergeDraft, DEFAULT_CONFIG } from "../public/lib/config.mjs";

test("DEFAULT_CONFIG is valid", () => assert.equal(validateConfig(DEFAULT_CONFIG).ok, true));

test("rejects empty inputSections", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, inputSections: [] }).ok, false);
});
test("rejects a section with no options", () => {
  const cfg = { ...DEFAULT_CONFIG, inputSections: [{ id: "x", title: "X", options: [] }] };
  assert.equal(validateConfig(cfg).ok, false);
});
test("rejects an option missing label or detail", () => {
  const cfg = { ...DEFAULT_CONFIG, inputSections: [{ id: "x", title: "X", options: [{ label: "L" }] }] };
  assert.equal(validateConfig(cfg).ok, false);
});
test("rejects duplicate section ids", () => {
  const s = { id: "dup", title: "D", options: [{ label: "a", detail: "b" }] };
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, inputSections: [s, s] }).ok, false);
});
test("rejects missing assemblerPrompt", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, assemblerPrompt: "" }).ok, false);
});
test("rejects empty outputContract", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, outputContract: [] }).ok, false);
});
test("mergeDraft overlays top-level keys", () => {
  assert.equal(mergeDraft(DEFAULT_CONFIG, { globalGuardrails: "X" }).globalGuardrails, "X");
});
test("prompt-library.json deep-equals DEFAULT_CONFIG", () => {
  assert.deepEqual(JSON.parse(fs.readFileSync("public/data/prompt-library.json", "utf8")), DEFAULT_CONFIG);
});
```

**Step 2 — run** `node --test scripts/config.test.mjs` → expect failures.

**Step 3 — rewrite `validateConfig` in `public/lib/config.mjs`** (replace the components/assembler logic; remove `assemblerOf`; keep `mergeDraft` + its shallow-merge comment):
```js
export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== "object") return { ok: false, errors: ["config is not an object"] };
  if (typeof cfg.globalGuardrails !== "string") errors.push("globalGuardrails must be a string");
  if (typeof cfg.assemblerPrompt !== "string" || !cfg.assemblerPrompt) errors.push("assemblerPrompt must be a non-empty string");
  if (cfg.starterBrief != null && typeof cfg.starterBrief !== "string") errors.push("starterBrief must be a string when present");

  const sections = Array.isArray(cfg.inputSections) ? cfg.inputSections : null;
  if (!sections || sections.length === 0) {
    errors.push("inputSections must be a non-empty array");
  } else {
    const ids = new Set();
    sections.forEach((s, i) => {
      if (!s || typeof s.id !== "string" || !s.id) errors.push(`inputSections[${i}] missing id`);
      else if (ids.has(s.id)) errors.push(`duplicate section id: ${s.id}`);
      else ids.add(s.id);
      if (!s || typeof s.title !== "string" || !s.title) errors.push(`inputSections[${i}] missing title`);
      const opts = s && Array.isArray(s.options) ? s.options : null;
      if (!opts || opts.length === 0) errors.push(`inputSections[${i}] (${s && s.id}) must have a non-empty options array`);
      else opts.forEach((o, j) => {
        if (!o || typeof o.label !== "string" || !o.label) errors.push(`inputSections[${i}].options[${j}] missing label`);
        if (!o || typeof o.detail !== "string" || !o.detail) errors.push(`inputSections[${i}].options[${j}] missing detail`);
      });
    });
  }

  const fields = Array.isArray(cfg.outputContract) ? cfg.outputContract : null;
  if (!fields || fields.length === 0) {
    errors.push("outputContract must be a non-empty array");
  } else {
    const keys = new Set();
    fields.forEach((f, i) => {
      if (!f || typeof f.key !== "string" || !f.key) errors.push(`outputContract[${i}] missing key`);
      else if (keys.has(f.key)) errors.push(`duplicate field key: ${f.key}`);
      else keys.add(f.key);
      if (!f || typeof f.label !== "string" || !f.label) errors.push(`outputContract[${i}] missing label`);
    });
  }
  return { ok: errors.length === 0, errors };
}
```
Remove the `assemblerOf` export (grep the codebase first — only `app.js` used it; it will be replaced in Task 2/3, so confirm no remaining importer breaks; if `app.js` still imports it at this point, that's fine since Task 2 rewrites app.js, but to keep the tree importable, leave a harmless no-op export OR ensure app.js import is updated. Simplest: keep `mergeDraft`, `validateConfig`, `DEFAULT_CONFIG` exports; drop `assemblerOf`. Task 2 removes its import.)

**Step 4 — build the seeded `DEFAULT_CONFIG`.** Write a one-off node script (run it, don't commit it — or put it in `/tmp`) that reads the recovered seeds and current config and emits the new object, then paste the result into `config.mjs` as `DEFAULT_CONFIG` and write the identical JSON to `public/data/prompt-library.json`. Mapping:
- `persona` options ← `personas[]`: `label = name`, `detail = "Pressure: <pressure> Barrier: <barrier> Desire: <desire> Language cue: <languageCue> Avoid: <avoid>"`.
- `angle` options ← every persona's `angles[]` flattened; dedupe by `label`; `detail = angle.description` (the angle objects are `{label, description}`).
- `awareness` options ← `awarenessStages[]`: `label = label`, `detail = job`.
- `format` options ← `formats[]`: `label = label`, `detail = "Best for: <bestFor> Setup: <setup>"`.
- `hook` options ← `hookFrameworks[]`: `label = label`, `detail = "Template: <template>"`.
- `globalGuardrails` ← current config's `globalGuardrails` (already a string with brand facts) — reuse as-is.
- `assemblerPrompt` ← current config's `full_ad` component `systemPrompt` (the component with `isAssembler:true`).
- `outputContract` ← current config's `outputContract` (unchanged).
- `updated` ← "2026-06-02".

**Step 5 — verify:**
```bash
node --test scripts/config.test.mjs
node -e "import('./public/lib/config.mjs').then(m=>{const fs=require('fs');const f=JSON.parse(fs.readFileSync('public/data/prompt-library.json','utf8'));console.log('json',m.validateConfig(f));console.log('default',m.validateConfig(m.DEFAULT_CONFIG));console.log('insync',JSON.stringify(f)===JSON.stringify(m.DEFAULT_CONFIG));console.log('sections',m.DEFAULT_CONFIG.inputSections.map(s=>s.id+':'+s.options.length).join(', '));})"
```
Expected: tests pass; both validate ok; insync true; sections like `persona:4, angle:11, awareness:3, format:5, hook:5` (angle count = deduped total).

**Step 6 — commit:** `git add public/lib/config.mjs scripts/config.test.mjs public/data/prompt-library.json && git commit -m "feat: dropdown-section config schema seeded with SSD data"`

---

## Task 2: Generate mode (dropdowns → full ad)

**Files:** Modify `public/app.js`, `public/index.html`, `public/styles.css`.

Replace the old pipeline Build mode with the dropdown form. Keep the foundation (config load, draft persistence, `render()`, mode toggle, banner, dirty indicator). Remove the import/use of `assemblerOf` and the per-component pipeline functions (`renderComponentCard`, `handleGenerate`, `nonAssemblerComponents`, `outputsBefore`, `allOutputs`, `handleAssemble`/`applyParsedToFields` get repurposed for the single call). Keep `handleReroll`, copy/export helpers, the `el()` helper, and field rendering.

**Step 1 — state:** `app.runtime = { selections: {}, notes: "", fields: {} }` (selections: sectionId→optionLabel; fields: fieldKey→value). Initialize once in `init()`.

**Step 2 — DOM contract (Generate mode, in `#build-view`):**
- For each `cfg.inputSections`: a labeled `<select class="asb-select" data-section="<id>">` with a disabled selected placeholder `<option value="">Select…</option>` then one `<option value="<label>">` per option (value = label). On change → `app.runtime.selections[id] = value`, update Generate button enabled state. Optionally show the selected option's `detail` as small helper text under the select.
- An **Additional notes** `<textarea id="notes">` bound to `app.runtime.notes`.
- A **Generate Full Ad** `button#generate-ad`, disabled until every section has a non-empty selection.
- A `#final-panel` (reuse from before): `#fields` with one `.field[data-key]` per `outputContract` field (label + value box bound to `app.runtime.fields[key]` + Copy + Reroll), plus `#copy-all`, `#export-brief`, and `#assemble-raw` (raw fallback).

**Step 3 — generate:** clicking `#generate-ad` builds `priorOutputs` from selections:
```
priorOutputs = cfg.inputSections.map(s => {
  const label = app.runtime.selections[s.id];
  const opt = s.options.find(o => o.label === label);
  return { title: s.title, text: label + (opt && opt.detail ? " — " + opt.detail : "") };
})
```
POST `/api/generate` `{ system: cfg.assemblerPrompt, context: { guardrails: cfg.globalGuardrails, brief: app.runtime.notes, priorOutputs }, fields: cfg.outputContract }`. On `parsed` object → fill every contract field (present → value, absent → ""), store in `app.runtime.fields`. On `parsed` null → show raw text in `#assemble-raw` with the "Couldn't parse into fields" notice. Pending/disabled state + inline error with Retry on failure.

**Step 4 — reroll/copy/export:** Reroll a field → POST same body but `fields: [thatField]`, merge one key. `.copy`, `#copy-all`, `#export-brief` reuse the existing helpers (with the empty-state guards already added).

**Step 5 — verify:**
- `node --check public/app.js` clean.
- grep app.js for: `data-section`, `generate-ad`, `asb-select`, `field`, `reroll`, `copy-all`, `export-brief`, `notes`.
- Demo-mode end-to-end (the relay is unchanged):
```bash
(ANTHROPIC_API_KEY= npm run dev &) ; sleep 1.5
curl -s -X POST http://127.0.0.1:4173/api/generate -H 'content-type: application/json' \
  -d '{"system":"assemble","context":{"guardrails":"g","brief":"","priorOutputs":[{"title":"Persona","text":"The Stoic Provider — x"}]},"fields":[{"key":"hook","label":"Hook"},{"key":"script","label":"Script"}]}'; echo
pkill -f dev-server.mjs
```
Expected: `parsed` with `hook` + `script` demo values.

**Step 6 — commit:** `git add -A && git commit -m "feat: dropdown Generate mode -> single full-ad call"`

---

## Task 3: Edit-config mode for sections + options

**Files:** Modify `public/app.js`, `public/index.html`, `public/styles.css`.

Adapt the existing Edit-config mode from editing "components" to editing "input sections + options".

**Step 1 — sections editor:** For each `cfg.inputSections` (in order): a title input (→ `section.title`); reorder ↑/↓ (array swap); delete section (block deleting the last remaining section); **Add section** (push `{ id: uniqueSectionId(), title: "New Section", options: [{label:"Option 1", detail:"…"}] }`). Under each section, an **options editor**: per option a `label` input + `detail` textarea + delete (block deleting the last option in a section); **Add option** (push `{label:"New Option", detail:""}`). Inline dup/empty warnings for section ids analogous to the existing field-key warnings (optional but nice — reuse the pattern).

**Step 2 — assembler prompt:** a `<textarea>` bound to `cfg.assemblerPrompt` (replaces the per-component prompt editors).

**Step 3 — keep:** the output-contract editor, global-guardrails textarea, and the config bar (Export/Import/Revert) + dirty indicator — unchanged except Export's `validateConfig` now enforces the new schema (already handled by Task 1).

**Step 4 — every edit** calls `persistEdit()` (saveDraft + refreshDirty). Switching to Generate mode reflects section/option changes without wiping `app.runtime`.

**Step 5 — verify:**
- `node --check public/app.js` clean.
- grep for the new edit hooks (add-section, add-option, assembler-prompt textarea, export-config/import-config/revert-shipped present).
- Validation sanity:
```bash
node -e "import('./public/lib/config.mjs').then(m=>{const c=structuredClone(m.DEFAULT_CONFIG);c.inputSections[0].options=[];console.log('emptyOptions',m.validateConfig(c).ok);const c2=structuredClone(m.DEFAULT_CONFIG);c2.assemblerPrompt='';console.log('noAssembler',m.validateConfig(c2).ok);})"
```
Expected: `emptyOptions false`, `noAssembler false`.

**Step 6 — commit:** `git add -A && git commit -m "feat: edit-config mode for input sections + options"`

---

## Task 4: Tooling + docs

**Files:** `scripts/check.mjs`, `scripts/smoke.mjs`, `README.md`.

**Step 1 — check.mjs:** validate `public/data/prompt-library.json`; on invalid print errors + exit 1; else print `Checked N input sections (M options total), K output fields.` (count via `inputSections` / summed `options` / `outputContract`). Remove any `components`/`assemblerOf` references.

**Step 2 — smoke.mjs:** one POST simulating full-ad generation: `{ system: "Assemble", context: { guardrails: "g", brief: "", priorOutputs: [{title:"Persona",text:"The Stoic Provider — x"},{title:"Angle",text:"Reframe Pride — y"}] }, fields: [{key:"hook",label:"Hook"},{key:"script",label:"Script"}] }` → assert `payload.ok` and `payload.parsed` is an object with `hook` + `script`. Keep the friendly fetch-failure message + non-zero exit. Works in demo mode.

**Step 3 — README:** update the "Creative Flow" / usage section to describe the SSD dropdown flow: pick Persona/Angle/Awareness/Format/Hook → optional notes → Generate Full Ad → structured ad; Edit-config to manage sections/options/assembler prompt; persistence via Export-config → commit. Keep `npm run dev/test/check/smoke` + env var docs.

**Step 4 — verify:**
```bash
node --test
npm run check
node --check public/app.js
(ANTHROPIC_API_KEY= npm run dev &) ; sleep 1.5
npm run smoke
curl -s -o /dev/null -w "page %{http_code}\n" http://127.0.0.1:4173/
pkill -f dev-server.mjs
```
Expected: tests green; check prints the section/field summary, exit 0; smoke ok in demo mode; page 200.

**Step 5 — commit:** `git add -A && git commit -m "chore: update check/smoke/README for SSD dropdown flow"`

---

## Final verification
1. `node --test` green; `npm run check` prints the section/field summary.
2. `npm run dev` (with a key) + browser: each dropdown populated from SSD options; selecting all enables Generate Full Ad; generation fills the output fields; reroll one field; export brief. Edit-config: add/edit an option → appears in the Generate dropdown → export config downloads valid JSON → reload (draft persists) → revert.
3. Confirm `api/generate.js` and `api/lib/relay.mjs` are unchanged (`git diff main -- api/` shows nothing).
