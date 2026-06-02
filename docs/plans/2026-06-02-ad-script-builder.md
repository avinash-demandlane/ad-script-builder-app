# Ad Script Builder Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn the SSD "Persona Foundry" app into a config-driven Ad Script Builder with fully dynamic components, editable per-component system prompts, an editable structured output contract, and export/commit-to-git persistence.

**Architecture:** Static frontend (no build step) + one Vercel serverless function relaying to the Anthropic Messages API. All behavior is driven by `public/data/prompt-library.json`, which the browser loads as defaults and lets the user edit (held in a localStorage draft, exported back to the file, committed to git). The API becomes a thin domain-agnostic relay. Pure logic (config validation, message building, JSON parsing) lives in small ES modules shared between browser and Node tests.

**Tech Stack:** Vanilla ES modules, Node 22 (`node:test` built-in runner), Vercel serverless functions, Anthropic Messages API (`claude-sonnet-4-6`).

**Design reference:** `docs/plans/2026-06-02-ad-script-builder-design.md`

---

## Conventions

- Branch: `ad-script-builder` (already created).
- Run tests with `node --test` (built into Node 22 — no dependency to add).
- Commit after each task. Use `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`.
- Pure logic is unit-tested. DOM/UI is verified manually with `npm run dev` (steps given).
- DRY: shared pure logic in `public/lib/config.mjs` (browser + node) and `api/lib/relay.mjs` (node).

---

## Task 1: New config schema + shared validation

**Files:**
- Create: `public/lib/config.mjs`
- Create: `scripts/config.test.mjs`

**Step 1: Write the failing test**

Create `scripts/config.test.mjs`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateConfig, mergeDraft, DEFAULT_CONFIG } from "../public/lib/config.mjs";

test("DEFAULT_CONFIG is valid", () => {
  assert.equal(validateConfig(DEFAULT_CONFIG).ok, true);
});

test("rejects config with no assembler", () => {
  const cfg = { globalGuardrails: "", components: [{ id: "a", title: "A", systemPrompt: "x" }], outputContract: [{ key: "hook", label: "Hook" }] };
  const r = validateConfig(cfg);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /exactly one .*isAssembler/i);
});

test("rejects component missing systemPrompt", () => {
  const cfg = { ...DEFAULT_CONFIG, components: [{ id: "x", title: "X" }, { id: "asm", title: "Asm", systemPrompt: "y", isAssembler: true }] };
  assert.equal(validateConfig(cfg).ok, false);
});

test("rejects duplicate component ids", () => {
  const dupe = { ...DEFAULT_CONFIG, components: [
    { id: "a", title: "A", systemPrompt: "x" },
    { id: "a", title: "A2", systemPrompt: "z" },
    { id: "asm", title: "Asm", systemPrompt: "y", isAssembler: true },
  ]};
  assert.equal(validateConfig(dupe).ok, false);
});

test("rejects contract field missing key/label", () => {
  const cfg = { ...DEFAULT_CONFIG, outputContract: [{ label: "No key" }] };
  assert.equal(validateConfig(cfg).ok, false);
});

test("mergeDraft overlays a saved draft onto shipped defaults", () => {
  const merged = mergeDraft(DEFAULT_CONFIG, { globalGuardrails: "CHANGED" });
  assert.equal(merged.globalGuardrails, "CHANGED");
  assert.equal(merged.components.length, DEFAULT_CONFIG.components.length);
});
```

**Step 2: Run test to verify it fails**

Run: `node --test scripts/config.test.mjs`
Expected: FAIL — cannot find module `../public/lib/config.mjs`.

**Step 3: Write minimal implementation**

Create `public/lib/config.mjs`. `DEFAULT_CONFIG` is filled in fully in Task 2 (start with a small valid object here; Task 2 replaces it with migrated content). Implement:

```js
export const DEFAULT_CONFIG = {
  updated: "2026-06-02",
  globalGuardrails: "",
  components: [
    { id: "persona", title: "Persona Mapper", systemPrompt: "TBD" },
    { id: "assembler", title: "Full Ad Assembler", systemPrompt: "TBD", isAssembler: true },
  ],
  outputContract: [
    { key: "hook", label: "Hook", description: "Opening spoken beat" },
  ],
};

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== "object") return { ok: false, errors: ["config is not an object"] };
  if (typeof cfg.globalGuardrails !== "string") errors.push("globalGuardrails must be a string");

  const comps = Array.isArray(cfg.components) ? cfg.components : null;
  if (!comps || comps.length === 0) {
    errors.push("components must be a non-empty array");
  } else {
    const ids = new Set();
    comps.forEach((c, i) => {
      if (!c || typeof c.id !== "string" || !c.id) errors.push(`component[${i}] missing id`);
      else if (ids.has(c.id)) errors.push(`duplicate component id: ${c.id}`);
      else ids.add(c.id);
      if (!c || typeof c.title !== "string" || !c.title) errors.push(`component[${i}] missing title`);
      if (!c || typeof c.systemPrompt !== "string" || !c.systemPrompt) errors.push(`component[${i}] missing systemPrompt`);
    });
    const assemblers = comps.filter((c) => c && c.isAssembler);
    if (assemblers.length !== 1) errors.push("there must be exactly one component with isAssembler: true");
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

export function mergeDraft(shipped, draft) {
  if (!draft || typeof draft !== "object") return shipped;
  return { ...shipped, ...draft };
}

export function assemblerOf(cfg) {
  return cfg.components.find((c) => c.isAssembler) || null;
}
```

**Step 4: Run test to verify it passes**

Run: `node --test scripts/config.test.mjs`
Expected: PASS (6 tests).

**Step 5: Commit**

```bash
git add public/lib/config.mjs scripts/config.test.mjs
git commit -m "feat: shared config schema + validation"
```

---

## Task 2: Migrate prompts + seeds into DEFAULT_CONFIG and the shipped JSON

**Files:**
- Modify: `public/lib/config.mjs` (replace `DEFAULT_CONFIG` body)
- Create/Overwrite: `public/data/prompt-library.json`
- Read for content: existing `public/data/prompt-library.json` (the 10 step `systemPrompt`s + `outputContract`), `public/data/creative-seeds.json` (personas, angles, formats, examples, brand)

**Step 1:** Read both existing data files. Copy each existing `steps[].systemPrompt` verbatim into a `components[]` entry with the same `id`/`title`. Mark the `full_ad` component `isAssembler: true`. Convert the existing `outputContract` object (`{ overlay, hook, script, scenario, cta, lpHeadline, lpSubHeadline, decisionTrace, rationale, guardrailNotes }`) into the array form `[{ key, label, description }]` using each value as the `description`.

**Step 2:** Fold `creative-seeds.json` content into config:
- Put `seeds.brand` facts + the persona/angle/example summaries into `globalGuardrails` (as reference context every component sees), OR add an optional `starterBrief` string to the config carrying the SSD brief + a couple of reference examples. Add `starterBrief` to both `DEFAULT_CONFIG` and the JSON. Update `validateConfig` to allow (not require) `starterBrief: string`.

**Step 3:** Make `public/data/prompt-library.json` byte-identical to the new `DEFAULT_CONFIG` (the browser fetches this file as the shipped default; `DEFAULT_CONFIG` is the test/import fallback). Add a comment in `config.mjs` noting they must stay in sync.

**Step 4: Verify**

Run:
```bash
node --test scripts/config.test.mjs
node -e "import('./public/lib/config.mjs').then(m=>{const f=JSON.parse(require('fs').readFileSync('public/data/prompt-library.json','utf8'));const a=m.validateConfig(f);console.log(a);if(!a.ok)process.exit(1);})"
```
Expected: tests PASS; the shipped JSON validates `{ ok: true }`.

**Step 5: Commit**

```bash
git add public/lib/config.mjs public/data/prompt-library.json
git commit -m "feat: migrate SSD prompts + seeds into ad-script-builder config"
```

---

## Task 3: API relay helpers (`api/lib/relay.mjs`)

**Files:**
- Create: `api/lib/relay.mjs`
- Create: `scripts/relay.test.mjs`

**Step 1: Write the failing test**

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUserMessage, buildAssembleInstruction, parseJsonFromText } from "../api/lib/relay.mjs";

test("buildUserMessage embeds brief + prior outputs", () => {
  const msg = buildUserMessage({ guardrails: "G", brief: "B", priorOutputs: [{ title: "Persona", text: "P" }] });
  assert.match(msg, /<guardrails>\nG/);
  assert.match(msg, /<brief>\nB/);
  assert.match(msg, /Persona/);
  assert.match(msg, /P/);
});

test("buildAssembleInstruction lists exact field keys", () => {
  const ins = buildAssembleInstruction([{ key: "hook", label: "Hook", description: "d" }, { key: "cta", label: "CTA" }]);
  assert.match(ins, /"hook"/);
  assert.match(ins, /"cta"/);
  assert.match(ins, /valid JSON/i);
});

test("parseJsonFromText handles fenced and raw JSON", () => {
  assert.deepEqual(parseJsonFromText('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonFromText('noise {"b":2} tail'), { b: 2 });
  assert.equal(parseJsonFromText("no json"), null);
});
```

**Step 2: Run** `node --test scripts/relay.test.mjs` → FAIL (module missing).

**Step 3: Implement** `api/lib/relay.mjs`:

```js
export function buildUserMessage({ guardrails = "", brief = "", priorOutputs = [] }) {
  const parts = ["<task>", "Produce this component's output for an ad-script workflow.", "</task>"];
  if (guardrails) parts.push("<guardrails>", guardrails, "</guardrails>");
  if (brief) parts.push("<brief>", brief, "</brief>");
  if (priorOutputs.length) {
    parts.push("<prior_outputs>");
    for (const o of priorOutputs) parts.push(`### ${o.title}`, o.text || "", "");
    parts.push("</prior_outputs>");
  }
  parts.push("<instructions>", "Use prior outputs as decisions already made. Prefer concrete spoken copy over abstract marketing language.", "</instructions>");
  return parts.join("\n");
}

export function buildAssembleInstruction(fields) {
  const lines = fields.map((f) => `  "${f.key}": ${f.description ? `// ${f.description}` : ""}`).join("\n");
  return [
    "Return ONLY valid JSON (no prose, no code fence) with EXACTLY these keys:",
    "{",
    lines,
    "}",
    "If a field is not applicable, use an empty string.",
  ].join("\n");
}

export function parseJsonFromText(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  try { return JSON.parse(candidate); } catch {}
  const m = candidate.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
```

**Step 4: Run** `node --test scripts/relay.test.mjs` → PASS.

**Step 5: Commit**

```bash
git add api/lib/relay.mjs scripts/relay.test.mjs
git commit -m "feat: domain-agnostic API relay helpers"
```

---

## Task 4: Rewrite `api/generate.js` as a generic relay

**Files:**
- Modify (rewrite): `api/generate.js`

**Step 1:** Replace the whole file. New contract — request body:
```jsonc
{
  "system": "…resolved component system prompt (+ guardrails prepended client-side or here)…",
  "context": { "guardrails": "…", "brief": "…", "priorOutputs": [ { "title": "…", "text": "…" } ] },
  "fields": [ { "key": "hook", "label": "Hook", "description": "…" } ],   // present only for assemble / reroll
  "maxTokens": 2400, "temperature": 0.55
}
```
Behavior:
- Build the user message with `buildUserMessage(context)`. If `fields` present, append `"\n\n" + buildAssembleInstruction(fields)` to the user message.
- If `process.env.ANTHROPIC_API_KEY` missing → return `{ ok: true, mode: "demo", text, parsed }` where `parsed` (when `fields` present) is each field key set to a `"[demo] <label>"` placeholder, and `text` is `"[demo] <first 120 chars of system>"`.
- Else call Anthropic (keep existing fetch + headers + error handling). Return `{ ok, mode: "claude", model, text, parsed: fields ? parseJsonFromText(text) : null, usage, requestId }`.
- Delete `loadPromptLibrary`, `loadSeeds`, `compactState`, `buildUserPrompt`, the SSD `demoDraft`, and the data-file imports. Keep `parseBody`, `respond`.

**Step 2: Verify (no key / demo path)**

```bash
node -e "
import('./api/generate.js').then(async ({default:h})=>{
  const req={method:'POST', body:{system:'You are X', context:{brief:'b'}, fields:[{key:'hook',label:'Hook'}]}};
  const res={setHeader(){},end(b){console.log(this.statusCode,b)}};
  await h(req,res);
});"
```
Expected: prints `200 {"ok":true,"mode":"demo",...}` with `parsed.hook` a demo placeholder. (Ensure `parseBody` handles object `req.body`.)

**Step 3: Commit**

```bash
git add api/generate.js
git commit -m "feat: rewrite /api/generate as domain-agnostic relay"
```

---

## Task 5: Frontend — config loading + state skeleton (`app.js`)

**Files:**
- Modify (rewrite incrementally): `public/app.js`
- Modify: `public/index.html`

**Step 1:** In `app.js`, import shared logic: `import { validateConfig, mergeDraft, assemblerOf, DEFAULT_CONFIG } from "./lib/config.mjs";`. Ensure `index.html` loads it as a module: `<script type="module" src="/app.js"></script>`.

**Step 2:** On load:
1. `fetch("/data/prompt-library.json")` → `shipped`. On failure, use `DEFAULT_CONFIG`.
2. Read `localStorage.getItem("asb.draft")` → `draft` (JSON.parse in try/catch; on error clear it + banner).
3. `app.config = draft ? mergeDraft(shipped, draft) : structuredClone(shipped)`.
4. Keep `app.shipped = shipped` for the "differs from shipped" banner and Revert.
5. `app.runtime = { brief: app.config.starterBrief || "", outputs: {}, finalFields: {} }` (componentId → text; fieldKey → value).

**Step 3:** Implement persistence helpers: `saveDraft()` (write `app.config` minus runtime to `localStorage["asb.draft"]`), `isDirty()` (`JSON.stringify(app.config) !== JSON.stringify(app.shipped)`), `revertToShipped()` (clear draft, reload config).

**Step 4: Verify**

`npm run dev`, open `http://127.0.0.1:4173`, in console confirm `window.__asb?.config` (temporarily expose `window.__asb = app`) loaded with migrated components. No errors.

**Step 5: Commit**

```bash
git add public/app.js public/index.html
git commit -m "feat: config loading + draft persistence skeleton"
```

---

## Task 6: Frontend — Build mode (pipeline + generate + assemble + reroll)

**Files:** Modify `public/app.js`, `public/index.html`, `public/styles.css`

**Step 1 — DOM contract (index.html):** a `#build-view` containing:
- `<textarea id="brief">` (seeded from `runtime.brief`).
- `#pipeline` container; one `.component-card[data-id]` per non-assembler component: title, `button.generate`, `<textarea class="output">`.
- `#final-panel`: `button#assemble`, `#fields` (one `.field[data-key]` per contract field with a value box, `button.copy`, `button.reroll`), and `button#copy-all`, `button#export-brief`.

**Step 2 — generate a component:** click `.generate` →
```
POST /api/generate { system: guardrails+"\n\n"+component.systemPrompt,
                     context: { guardrails, brief, priorOutputs: outputsBefore(componentId) } }
```
`outputsBefore` = all earlier components (array order) that have text, as `{title,text}`. Put `text` into the card's `.output` and `runtime.outputs[id]`. Show inline error + Retry on `ok:false`/network.

**Step 3 — assemble:** click `#assemble` →
```
POST /api/generate { system: guardrails+"\n\n"+assembler.systemPrompt,
                     context: { guardrails, brief, priorOutputs: allOutputs() },
                     fields: outputContract }
```
On `parsed` object → fill each `.field[data-key]` and `runtime.finalFields`. If `parsed` null → render `payload.text` raw in a `#assemble-raw` box with a "couldn't parse into fields" notice.

**Step 4 — field reroll:** click `.field .reroll` →
```
POST /api/generate { system: guardrails+"\n\n"+assembler.systemPrompt,
                     context: { guardrails, brief, priorOutputs: allOutputs() },
                     fields: [thatField] }
```
Merge returned value into that field only.

**Step 5 — copy/export:** `.copy` copies one field; `#copy-all` copies all `label: value`; `#export-brief` downloads a `.md` (`# <field.label>\n\n<value>` per field) via a Blob + `<a download>`.

**Step 6: Verify (demo mode, no key):** `npm run dev`; type a brief; Generate each component (placeholder text appears); Assemble (fields fill with `[demo]` placeholders); Reroll one field; Copy all; Export brief downloads a file. No console errors.

**Step 7: Commit**

```bash
git add public/app.js public/index.html public/styles.css
git commit -m "feat: build-mode pipeline, assemble, field reroll, export"
```

---

## Task 7: Frontend — Edit-config mode

**Files:** Modify `public/app.js`, `public/index.html`, `public/styles.css`

**Step 1 — toggle:** header button switches `#build-view` / `#edit-view`. Re-render on switch.

**Step 2 — components editor (`#edit-view`):** list each component with: rename (`title` input), **Edit prompt** (`<textarea>` bound to `systemPrompt`), reorder ↑/↓ (swap array positions; assembler may be reordered but stays the assembler), delete (block deleting the assembler — show why), and **Add component** (push `{ id: slug(unique), title: "New Component", systemPrompt: "" }` before the assembler). Every edit calls `saveDraft()` + updates dirty banner.

**Step 3 — output schema editor:** list `outputContract` rows: `key`, `label`, `description` inputs; delete; **Add field** (`{ key: "field_n", label: "New Field", description: "" }`). Edits `saveDraft()`.

**Step 4 — guardrails + brief defaults:** `<textarea>` for `globalGuardrails` and one for `starterBrief`.

**Step 5 — config bar:** `#export-config` (download `prompt-library.json` from `app.config` via Blob; run `validateConfig` first and block + show errors if invalid), `#import-config` (`<input type=file>` → parse → `validateConfig` → on ok set `app.config` + `saveDraft()` + re-render; on error show messages), and `#revert-shipped` (calls `revertToShipped()`). A `#dirty-banner` shows when `isDirty()`.

**Step 6: Verify:** `npm run dev`; add a component + a field; switch to Build mode → they appear; Export config downloads valid JSON; reload page → draft persists; Import the exported file → no errors; Revert → back to shipped; invalid import (hand-broken JSON) → clear error, no crash.

**Step 7: Commit**

```bash
git add public/app.js public/index.html public/styles.css
git commit -m "feat: edit-config mode + export/import/revert"
```

---

## Task 8: Update tooling + docs; retire seeds

**Files:**
- Rewrite: `scripts/check.mjs`
- Rewrite: `scripts/smoke.mjs`
- Delete: `public/data/creative-seeds.json`
- Rewrite: `README.md`
- Modify: `package.json` (add `"test": "node --test"`)

**Step 1 — check.mjs:** load `public/data/prompt-library.json`, run `validateConfig`, exit non-zero with errors if invalid; else print component + field counts. Remove all `creative-seeds.json` references.

**Step 2 — smoke.mjs:** two calls against `/api/generate`: (a) a component call `{ system, context:{brief} }` → expect `text`; (b) an assemble call `{ system, context, fields }` → expect `parsed` object with the contract keys. Print mode/usage; exit non-zero if malformed.

**Step 3 — delete seeds:** `git rm public/data/creative-seeds.json`. Grep to confirm no remaining references: `grep -rn creative-seeds . --include=*.mjs --include=*.js --include=*.json` → none.

**Step 4 — README + package.json:** rewrite README "Architecture" + "Creative Flow" for the dynamic-component model and export/commit persistence; document `npm test`, `npm run check`, `npm run smoke`. Add `"test": "node --test"` to `package.json` scripts.

**Step 5: Verify**

```bash
npm test            # all node:test files pass
npm run check       # prints component/field counts, exit 0
npm run dev &       # then:
npm run smoke       # component + assemble both ok (demo mode without a key)
grep -rn creative-seeds . --include=*.mjs --include=*.js --include=*.json   # no output
```

**Step 6: Commit**

```bash
git add -A
git commit -m "chore: update check/smoke/README, retire creative-seeds"
```

---

## Final verification (whole feature)

1. `npm test` → green.
2. `npm run check` → valid config, counts printed.
3. `npm run dev` + (optional) real `ANTHROPIC_API_KEY` in `.env.local`:
   - Build: brief → generate each component → assemble → fields populate from Claude → reroll one field → export brief.
   - Edit: add/remove/reorder a component, add/rename a field → reflected in Build → export config → reload (draft persists) → import → revert.
4. `npm run smoke` (claude mode if key present) → component + assemble both `ok`.
5. Confirm `git grep -n creative-seeds` is empty and `public/data/creative-seeds.json` is gone.
