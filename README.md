# SSD Ad Script Builder

A config-driven generator for **SSD / disability-benefits paid-social ad scripts**,
built on the Anthropic Claude API. The user picks one option per input section from
a set of dropdowns — **Persona, Angle, Awareness Stage, Format, Hook Framework** —
optionally adds notes, and clicks **Generate Full Ad**. A single Claude call then
produces the complete structured ad package defined by the output contract:
overlay, hook, script, scenario, CTA, landing-page headline and sub-headline (plus
decision trace, rationale, and guardrail notes).

No framework, no build step — a static frontend plus one serverless relay.

## Quick Start

```bash
cp .env.example .env.local        # optional: add your ANTHROPIC_API_KEY
npm run dev
```

Open <http://localhost:4173>.

Without `ANTHROPIC_API_KEY` the app runs in **demo mode**: the relay returns
deterministic placeholder values (e.g. `"[demo] Hook"`) so the full UI still works
end to end.

## How it works

The config (`public/data/prompt-library.json`) has this shape:

```
{ updated, globalGuardrails, inputSections[], assemblerPrompt, outputContract[] }
```

- **inputSections** — the dropdowns. Each section has an `id`, a `title`, and a
  list of `options`, where each option is a `{ label, detail }` pair. The label is
  what the user picks; the detail is the guidance that gets sent to Claude.
- **assemblerPrompt** — the system prompt for the single Generate call.
- **outputContract** — the structured fields the model emits, each with a `key`,
  `label`, and optional `description`.
- **globalGuardrails** — shared brand, claim, and tone rules sent on every call.

### Generate mode

1. Pick one option per input section from the dropdowns (Persona, Angle, Awareness
   Stage, Format, Hook Framework).
2. Optionally add free-form **notes**.
3. Click **Generate Full Ad**. The app sends the assembler prompt as `system`, the
   guardrails + notes (brief) + selected option labels/details (as `priorOutputs`),
   and the output-contract `fields` to `/api/generate` in one Claude call.
4. The response comes back as a structured object keyed by the output-contract
   field keys, rendered as the finished ad package. Each field supports **copy**
   and **reroll** (regenerate just that field), plus **copy all** and **export brief** (.md).

### Hooks

In the Generate view, switch the **Full Ad | Hooks** sub-toggle to **Hooks** to
generate a batch of short image-ad hooks instead of a full script package.

1. Pick your inputs — **Persona**, **Angle**, and **Marketing Legend** — and write
   the **description** of the audience/segment you're targeting.
2. Click **Generate Hooks**. The app sends a no-`fields` call to `/api/generate`,
   so the relay returns free-form text rather than a structured object.
3. You get a batch of short hooks, each calling out the audience/segment from your
   description.

Each hook has a **Copy** button, and the batch supports **Copy all**, **Export
(.md)**, **Generate more** (appends another batch to the current list), and
**Clear**. The hook prompt and the number of hooks per batch are editable in
Edit-config as `hookPrompt` and `hookCount`.

### Edit-config mode

Manage the whole config without touching code:

- Add/remove/reorder **input sections** and their **dropdown options** (each a
  `label` + `detail`).
- Edit the **assembler prompt**.
- Edit the **output contract** fields.
- Edit the **global guardrails**.

### Persistence

Edits are saved to a **localStorage draft** so your work survives reloads. To ship
config changes, use **Export config** to download the JSON, then commit it to
`public/data/prompt-library.json` in git. The committed file is what ships on
deploy. `DEFAULT_CONFIG` in `public/lib/config.mjs` mirrors that JSON byte-for-byte
as the in-code fallback; a test enforces they stay in sync.

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | for Claude mode | — | Your Anthropic API key. Without it the app runs in demo mode. |
| `CLAUDE_MODEL` | no | `claude-sonnet-4-6` | Override the model name. |
| `PORT` | no | `4173` | Dev server port. |
| `HOST` | no | `127.0.0.1` | Dev server host. |

`.env.local` is auto-loaded by the dev server (`scripts/dev-server.mjs`) and is
`.gitignore`d. The API key never reaches the browser.

## Scripts

```bash
npm run dev      # local dev server with auto .env.local load
npm test         # node --test (config validation + sync + relay tests)
npm run check    # validate public/data/prompt-library.json against validateConfig
npm run smoke    # POST full-ad + hooks Generate calls to /api/generate (needs dev server)
```

## Architecture

```
public/                   static frontend (no framework, no build step)
  index.html              UI shell
  app.js                  state + render + /api/generate calls
  styles.css
  lib/
    config.mjs            DEFAULT_CONFIG + validateConfig / mergeDraft helpers
  data/
    prompt-library.json   the shipped config (input sections + output contract)
api/
  generate.js             generic Claude relay (Vercel serverless function)
  lib/relay.mjs           user-message + assemble-instruction builders, JSON parsing
scripts/
  dev-server.mjs          local static server + /api/generate adapter
  check.mjs               config validation check
  smoke.mjs               end-to-end relay smoke test
```

The browser fetches the config from `public/data/prompt-library.json`, then calls
`POST /api/generate` for each generation. The relay is generic and domain-agnostic:

- The request is `{ system, context: { guardrails, brief, priorOutputs }, fields }`.
- The response is `{ ok, mode, model, text, parsed, usage }`, where `parsed` is an
  object keyed by the output-contract field keys (present whenever `fields` is sent).

In demo mode the relay returns `parsed` values shaped like `"[demo] <label>"` per
field, so the UI renders a complete package without an API key.

## Vercel Deploy

1. Import this folder as an Other / Static project.
2. Add `ANTHROPIC_API_KEY` as an environment variable.
3. Optional: add `CLAUDE_MODEL`.
4. Deploy.

The serverless function (`api/generate.js`) reads no data files — it's a
domain-agnostic relay. The browser fetches `public/data/prompt-library.json`
directly as the shipped config, then sends the assembler prompt and fields to
`/api/generate` on each Generate call.
