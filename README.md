# Persona Foundry

A Vercel-ready visual workflow for building SSD / Disability Path ad concepts from the recurring persona process in the planning sheet. Powered by the Anthropic Claude API.

## Quick Start

```bash
cp .env.example .env.local        # add your ANTHROPIC_API_KEY
npm run dev
```

Open <http://localhost:4173>.

On startup the server prints which API mode it's in:

```
Persona Foundry running at http://127.0.0.1:4173
API mode: Claude (claude-sonnet-4-6)
```

If `ANTHROPIC_API_KEY` is missing, it falls back to a deterministic demo draft so the UI still works.

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | yes (for Claude mode) | — | Your Anthropic API key. Without it the app returns demo drafts. |
| `CLAUDE_MODEL` | no | `claude-sonnet-4-6` | Override the model name. |
| `PORT` | no | `4173` | Dev server port. |
| `HOST` | no | `127.0.0.1` | Dev server host. |

`.env.local` is auto-loaded by the dev server (`scripts/dev-server.mjs`). It's also `.gitignore`d.

## Scripts

```bash
npm run dev      # local dev server with auto .env.local load
npm run check    # validate data shape (personas, prompts, examples)
npm run smoke    # POST to /api/generate and print response (requires dev server running)
```

## Architecture

```
public/                   static frontend (no framework, no build step)
  index.html              UI shell
  app.js                  state + render + /api/generate calls
  styles.css
  data/
    creative-seeds.json   personas, angles, formats, examples
    prompt-library.json   per-step system prompts + output contract
api/
  generate.js             Vercel serverless function → Anthropic Messages API
scripts/
  dev-server.mjs          local static + /api/generate adapter
  check.mjs               data integrity check
  smoke.mjs               end-to-end API smoke test
```

The browser calls `POST /api/generate` with `{ step, state, systemPromptOverride? }`. The serverless function reads the system prompt for that step from `prompt-library.json`, builds an XML-tagged user message with the current decision state, calls Anthropic's Messages API, and returns `{ ok, mode, model, parsed, text, usage }`. The API key never reaches the browser.

## Vercel Deploy

1. Import this folder as an Other / Static project.
2. Add `ANTHROPIC_API_KEY` as an environment variable.
3. Optional: add `CLAUDE_MODEL`.
4. Deploy.

Data files (`public/data/*.json`) are resolved via `import.meta.url` so they're bundled into the serverless function automatically.

## Creative Flow

One guided flow with element-level regeneration:

Persona → Angle → Awareness stage → Format → Hook framework → Script → Scenario / talent / setup → CTA + LP copy → QA guardrails

Each output element can be rerolled independently from the right-hand Ad Package panel.
