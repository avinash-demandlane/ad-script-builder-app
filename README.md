# Persona Foundry

A Vercel-ready visual workflow for building SSD/Disability Path ad concepts from the recurring persona process in the planning sheet.

## Local Run

```bash
npm run dev
```

Open `http://localhost:4173`.

Without an Anthropic key the app returns a deterministic demo draft. To connect Claude locally:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run dev
```

## Vercel Deploy

1. Import this folder into Vercel as an Other/Static project.
2. Add environment variable `ANTHROPIC_API_KEY`.
3. Optional: add `CLAUDE_MODEL` to override the default `claude-sonnet-4-6`.
4. Deploy.

The browser calls `/api/generate`. The serverless function calls Anthropic's Messages API, so the API key is never exposed to the client.

## Product Shape

The recommended structure is one guided creative flow with element-level regeneration:

- Persona
- Angle
- Awareness stage
- Format
- Hook framework
- Script
- Scenario, talent, setup
- CTA and landing page copy
- QA guardrails

That keeps the strategy sequence visible while still letting a creator regenerate only the hook, script, scenario, or CTA.
