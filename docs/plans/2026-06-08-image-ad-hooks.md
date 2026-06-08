# Image Ad Hooks Generator Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a dedicated "Image Ad Hooks" generator — a `Full Ad | Hooks` sub-toggle in the Generate view that produces a batch of short, copyable image-ad hooks (each calling out the audience/segment from the description), driven by an editable `hookPrompt`.

**Architecture:** Same static frontend + Vercel relay. The relay (`api/generate.js`, `api/lib/relay.mjs`) is UNCHANGED — hooks use a no-`fields` free-form call; the frontend parses the text into a list. Changes are confined to `public/lib/config.mjs`, `public/app.js`/`index.html`/`styles.css`, `scripts/`, and docs.

**Tech Stack:** Vanilla ES modules, Node 22 (`node:test`), Vercel serverless, Anthropic Messages API.

**Design reference:** `docs/plans/2026-06-08-image-ad-hooks-design.md`
**Branch:** `image-ad-hooks` (already created).

**Key existing anchors (verified):**
- `public/lib/config.mjs`: `DEFAULT_CONFIG` at line 3 (`globalGuardrails`, `inputSections`, `assemblerPrompt` @206, `outputContract` @208); `validateConfig` @222 (assemblerPrompt check @226).
- `public/app.js`: `el()` @59; `callGenerate(payload)` @90; `allSectionsSelected()` @110; `selectionPriorOutputs()` @118; `renderBuildView()` @129 (builds inputs + notes + `#generate-ad` + `#final-panel`); `renderEditView()` @493; `render()` @964; `app.runtime` init @1046 (`{selections,notes,fields}`); `bindEvents`/mode toggle ~@995.
- `node --test` is the test runner; `prompt-library.json` must deep-equal `DEFAULT_CONFIG` (existing test).

**Conventions:** commit per task; trailer `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`. Pure logic TDD'd; UI verified via `node --check` + demo-mode curl; controller does the final browser pass. Do NOT touch `api/` or `relay.mjs`.

---

## Task 1: Config — `hookPrompt` + `hookCount`

**Files:** `public/lib/config.mjs`, `scripts/config.test.mjs`, `public/data/prompt-library.json`.

**Step 1 — failing tests** (add to `scripts/config.test.mjs`):
```js
test("rejects missing hookPrompt", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, hookPrompt: "" }).ok, false);
});
test("rejects non-integer hookCount", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, hookCount: 3.5 }).ok, false);
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, hookCount: 0 }).ok, false);
});
test("allows absent hookCount", () => {
  const { hookCount, ...rest } = DEFAULT_CONFIG;
  assert.equal(validateConfig(rest).ok, true);
});
```
(Keep the existing `DEFAULT_CONFIG is valid` and deep-equal sync tests.)

**Step 2 — run** `node --test scripts/config.test.mjs` → expect the new ones to fail.

**Step 3 — validator** (`public/lib/config.mjs`, right after the `assemblerPrompt` check at line 226):
```js
  if (typeof cfg.hookPrompt !== "string" || !cfg.hookPrompt) errors.push("hookPrompt must be a non-empty string");
  if (cfg.hookCount != null && (!Number.isInteger(cfg.hookCount) || cfg.hookCount <= 0)) errors.push("hookCount must be a positive integer when present");
```

**Step 4 — seed `DEFAULT_CONFIG`** — add `hookCount: 10,` and a `hookPrompt` string (place after `assemblerPrompt`, before `outputContract`). Use exactly this `hookPrompt`:
```
You are an elite direct-response copywriter generating SHORT hooks for IMAGE ADS — the bold overlay headline a scroller reads in under a second.

Rules for EVERY hook:
- ALWAYS open with or contain an explicit AUDIENCE / SEGMENT CALLOUT drawn from the brief/description and the selected Persona (e.g. "Over 50 and Not Working?", "Denied Disability?"). Never write a generic hook with no callout.
- Keep it short and punchy — image-overlay length, ideally 12 words or fewer, one idea each.
- Lead with the concrete dream outcome or specific number from the brief where relevant (e.g. a dollar amount).
- Apply the selected Marketing Legend's framework and voice (see the Marketing Legend input).
- Make the SET varied: spread across angles — direct benefit, curiosity gap, denial / second-chance, urgency, and identity reframe — not reworded versions of one idea.
- Compliance: use qualified language ("may", "up to", "see if you qualify"); never guarantee approval or a specific amount; never imply government or agency affiliation; phrase sensitive attributes as a question to the reader.

Output format: return ONLY the hooks, one per line. No numbering, no bullets, no preamble, no commentary, no quotation marks.
```

**Step 5 — regenerate the JSON** so it stays deep-equal:
```bash
node -e "import('./public/lib/config.mjs').then(m=>{require('fs').writeFileSync('public/data/prompt-library.json', JSON.stringify(m.DEFAULT_CONFIG, null, 2) + '\n');})"
```

**Step 6 — verify:**
```bash
node --test scripts/config.test.mjs
node -e "import('./public/lib/config.mjs').then(m=>{const fs=require('fs');const f=JSON.parse(fs.readFileSync('public/data/prompt-library.json','utf8'));console.log('json',m.validateConfig(f).ok,'insync',JSON.stringify(f)===JSON.stringify(m.DEFAULT_CONFIG),'hookCount',m.DEFAULT_CONFIG.hookCount,'hookPrompt.len',m.DEFAULT_CONFIG.hookPrompt.length);})"
npm run check
```
Expected: all config tests pass; `json true insync true hookCount 10 hookPrompt.len >0`; check still prints the sections/options/fields summary, exit 0.

**Step 7 — commit:** `git add public/lib/config.mjs scripts/config.test.mjs public/data/prompt-library.json && git commit -m "feat: add hookPrompt + hookCount config for image-ad hooks"`

---

## Task 2: Frontend — Hooks tab (generate + list)

**Files:** `public/app.js`, `public/styles.css` (and `index.html` only if needed).

**Step 1 — runtime state** (`app.js` @1046): extend the runtime init to:
```js
app.runtime = {
  selections: {},
  notes: "",
  fields: {},
  outputTab: "ad",   // "ad" | "hooks"
  hooks: [],         // array of hook strings
};
```

**Step 2 — helpers** (add near `selectionPriorOutputs`):
```js
// priorOutputs for ONLY the sections that have a selection (hooks need just Persona).
function selectedPriorOutputs() {
  return app.config.inputSections
    .filter((s) => app.runtime.selections[s.id])
    .map((s) => {
      const label = app.runtime.selections[s.id];
      const opt = (s.options || []).find((o) => o.label === label);
      return { title: s.title, text: label + (opt && opt.detail ? " — " + opt.detail : "") };
    });
}
// hooks are enabled once the "persona" section is selected (fallback: any one selection).
function hooksReady() {
  if (app.config.inputSections.some((s) => s.id === "persona")) return !!app.runtime.selections.persona;
  return app.config.inputSections.some((s) => app.runtime.selections[s.id]);
}
function splitHooks(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").replace(/^["“']+|["”']+$/g, "").trim())
    .filter(Boolean)
    .filter((l, i, a) => a.findIndex((x) => x.toLowerCase() === l.toLowerCase()) === i);
}
function synthesizeDemoHooks(count) {
  const seg = app.runtime.selections.persona || "Your Audience";
  return Array.from({ length: count }, (_, i) => `[demo] ${seg}? Hook variant ${i + 1}`);
}
```

**Step 3 — sub-toggle + conditional output in `renderBuildView`:** after building `inputs` + `notesBlock`, render a sub-toggle (`Full Ad` | `Hooks`) whose buttons set `app.runtime.outputTab` and call `renderBuildView()`. Then:
- if `outputTab === "ad"`: render the existing `#generate-ad` button + `#final-panel` (unchanged).
- if `outputTab === "hooks"`: render a **Generate Hooks** `#generate-hooks` button (disabled unless `hooksReady()`) + the hooks panel (Step 4).
Inputs + notes are always rendered above the toggle. The toggle's active button gets an `aria-pressed`/active class.

**Step 4 — hooks panel `renderHooksPanel()`:** a `#hooks-panel` containing a `#hooks-list` (one `.hook-row` per `app.runtime.hooks` item: the text + a `.copy` button), and an actions bar: **Generate more** (`#hooks-more`, disabled unless `hooksReady()`), **Copy all** (`#hooks-copy-all`), **Export** (`#hooks-export`, downloads `image-ad-hooks.md` — one `- hook` per line via Blob), **Clear** (`#hooks-clear` → `app.runtime.hooks = []` + re-render). Empty-state guards: Copy-all/Export toast "No hooks yet" when the list is empty (reuse existing `toast`/clipboard/Blob helpers).

**Step 5 — `handleGenerateHooks(button, { append })`:**
```
if (!hooksReady()) return;
disable button + pending label; clear any inline error
const count = app.config.hookCount || 10;
const system = app.config.hookPrompt + "\n\nGenerate exactly " + count + " hooks.";
try {
  const data = await callGenerate({ system, context: { guardrails: app.config.globalGuardrails, brief: app.runtime.notes, priorOutputs: selectedPriorOutputs() } });
  const fresh = data.mode === "demo" ? synthesizeDemoHooks(count) : splitHooks(data.text);
  app.runtime.hooks = append
    ? [...app.runtime.hooks, ...fresh.filter((h) => !app.runtime.hooks.some((x) => x.toLowerCase() === h.toLowerCase()))]
    : fresh;
  renderBuildView();
} catch (e) { show inline error + Retry (re-invoke with same args); }
finally { restore button label + disabled = !hooksReady(); }
```
"Generate Hooks" calls with `{append:false}`; "Generate more" with `{append:true}`.

**Step 6 — verify:**
- `node --check public/app.js` → clean.
- grep app.js for: `generate-hooks`, `hooks-list`, `hook-row`, `hooks-more`, `hooks-copy-all`, `hooks-export`, `hooks-clear`, `splitHooks`, `outputTab`.
- Demo-mode plumbing (relay unchanged): start server, confirm a no-`fields` call returns text:
```bash
(ANTHROPIC_API_KEY= npm run dev &) ; sleep 1.5
curl -s -o /dev/null -w "page %{http_code}\n" http://127.0.0.1:4173/
curl -s -X POST http://127.0.0.1:4173/api/generate -H 'content-type: application/json' -d '{"system":"hooks","context":{"brief":"over 50 denied","priorOutputs":[{"title":"Persona","text":"Denied Fighter — x"}]}}' | python3 -c "import sys,json;d=json.load(sys.stdin);print('ok',d.get('ok'),'mode',d.get('mode'),'has_text',bool(d.get('text')))"
pkill -f dev-server.mjs
```
Expected: page 200; `ok True mode demo has_text True`. (Browser demo will synthesize the 10-item list client-side.)

**Step 7 — commit:** `git add -A && git commit -m "feat: Hooks tab — batch image-ad hook generation"`

---

## Task 3: Edit-config — `hookPrompt` + `hookCount` editors

**Files:** `public/app.js`, `public/styles.css`.

In `renderEditView()` (alongside the existing assembler-prompt / guardrails editors), add:
- A **Hook prompt** `<textarea>` bound to `app.config.hookPrompt` (input → set + `persistEdit()`).
- A **Hooks per batch** `<input type="number" min="1">` bound to `app.config.hookCount` (default shown as 10; on input set `app.config.hookCount = parseInt(value,10) || undefined` — clamp ≥1; `persistEdit()`).
Follow the existing editor block pattern (label + control + `persistEdit`). No behavior change to other editors.

**Verify:**
- `node --check public/app.js` clean; grep for `edit-hook-prompt`, `edit-hook-count`.
- `node --test` (sync test still green — DEFAULT_CONFIG unchanged here).
- Validation sanity: `node -e "import('./public/lib/config.mjs').then(m=>{const c=structuredClone(m.DEFAULT_CONFIG);c.hookPrompt='';console.log('noHookPrompt',m.validateConfig(c).ok);})"` → `noHookPrompt false`.

**Commit:** `git add -A && git commit -m "feat: edit-config editors for hookPrompt + hookCount"`

---

## Task 4: Docs + smoke

**Files:** `scripts/smoke.mjs`, `README.md`.

- `smoke.mjs`: add a second check — a hooks-style call `{ system: "Generate hooks", context: { brief: "over 50 denied disability", priorOutputs: [{title:"Persona",text:"Denied Fighter — x"}] } }` (NO `fields`) → assert `payload.ok` and `typeof payload.text === "string"`. Keep the existing full-ad assemble check. Both pass in demo mode.
- `README.md`: document the **Hooks** tab (pick inputs + description → Generate Hooks → batch of short, audience-callout hooks; Copy/Copy-all/Export/Generate more/Clear; editable `hookPrompt`/`hookCount`).

**Verify:**
```bash
node --test
npm run check
node --check public/app.js
(ANTHROPIC_API_KEY= npm run dev &) ; sleep 1.5
npm run smoke
curl -s -o /dev/null -w "page %{http_code}\n" http://127.0.0.1:4173/
pkill -f dev-server.mjs
```
Expected: tests green; check summary exit 0; smoke reports both the full-ad and hooks checks ok in demo mode; page 200.

**Commit:** `git add -A && git commit -m "chore: smoke + README for image-ad hooks"`

---

## Final verification
1. `node --test` green; `npm run check` clean.
2. `npm run dev` (with a key) + browser: Generate view shows `Full Ad | Hooks`; on Hooks, pick a Persona (+ Angle/Legend) and a description → Generate Hooks → ~10 short hooks, each with an audience callout; Copy a row; Generate more appends (deduped); Export downloads; Clear empties; switching tabs/back preserves state. Full Ad tab still works.
3. Confirm `git diff main -- api/` is empty (relay untouched).
