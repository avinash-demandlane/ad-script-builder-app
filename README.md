# Ad Script Builder

A config-driven tool for building ad scripts and creative packages with the
Anthropic Claude API. The entire pipeline is described by a single config:
a list of **components** (each with its own editable system prompt) that run in
order, and a final **assembler** component that produces a structured set of
**output fields** defined by an editable **output contract**.

No framework, no build step — static frontend plus one serverless relay.

## Quick Start

```bash
cp .env.example .env.local        # optional: add your ANTHROPIC_API_KEY
npm run dev
```

Open <http://localhost:4173>.

Without `ANTHROPIC_API_KEY` the app runs in **demo mode**: the relay returns
deterministic placeholder text so the full UI still works end to end.

## How it works

The config (`public/data/prompt-library.json`) has this shape:

```
{ updated, globalGuardrails, components[], outputContract[], starterBrief }
```

- **components** — ordered steps. Each has an `id`, `title`, and an editable
  `systemPrompt`. Exactly one component is the **assembler** (`isAssembler: true`).
- **outputContract** — the structured fields the assembler emits, each with a
  `key`, `label`, and optional `description`.
- **globalGuardrails** / **starterBrief** — shared guidance and a default brief
  to seed the Build view.

### Build mode

1. Enter a **brief**.
2. **Generate** each component in order; each call sends that component's system
   prompt plus the brief and prior component outputs.
3. **Assemble** — the assembler runs against all prior outputs and returns the
   structured output fields.
4. Each field supports **copy**, **reroll** (regenerate just that field), and the
   whole package supports **export brief**.

### Edit-config mode

Manage the pipeline without touching code: add/remove/reorder components, edit
each system prompt, edit output-contract fields, and edit the global guardrails
and starter brief.

### Persistence

Edits are saved to a **localStorage draft** so your work survives reloads. To
ship config changes, use **Export config** to download the JSON, then commit it
to `public/data/prompt-library.json` in git. The committed file is what ships on
deploy. `DEFAULT_CONFIG` in `public/lib/config.mjs` mirrors that JSON byte-for-byte
and is the in-code fallback; a test enforces they stay in sync.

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
npm run smoke    # POST a component + an assemble call to /api/generate (needs dev server)
```

## Architecture

```
public/                   static frontend (no framework, no build step)
  index.html              UI shell
  app.js                  state + render + /api/generate calls
  styles.css
  lib/
    config.mjs            DEFAULT_CONFIG + validateConfig / mergeDraft / assemblerOf
  data/
    prompt-library.json   the shipped config (components + output contract)
api/
  generate.js             generic Claude relay (Vercel serverless function)
  lib/relay.mjs           user-message + assemble-instruction builders, JSON parsing
scripts/
  dev-server.mjs          local static server + /api/generate adapter
  check.mjs               config validation check
  smoke.mjs               end-to-end relay smoke test
```

The browser calls `POST /api/generate`. The relay is generic:

- A **component** call sends `{ system, context }` and returns `{ ok, mode, text, ... }`.
- An **assemble** call additionally sends `fields` and returns `{ ok, mode, parsed, ... }`
  where `parsed` is keyed by the output-contract field keys.

In demo mode a component call returns `text: "[demo] ..."` and an assemble call
returns `parsed: { <field keys> }`.

## Vercel Deploy

1. Import this folder as an Other / Static project.
2. Add `ANTHROPIC_API_KEY` as an environment variable.
3. Optional: add `CLAUDE_MODEL`.
4. Deploy.

The serverless function (`api/generate.js`) reads no data files — it's a domain-agnostic
relay. The browser fetches `public/data/prompt-library.json` directly as the shipped config,
then sends the active prompts/fields to `/api/generate` on each call.
