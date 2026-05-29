# Research And Prompt Drafts

Date: 2026-05-29

## Recommendation

Build this as one guided flow with element-level regeneration. The workbook shows that each decision depends on earlier context: persona changes the emotional angle, angle affects stage, stage affects hook promise, and format affects script structure. Splitting the tool into disconnected generators would make it easier to lose the strategic thread. The UI should still let users regenerate individual elements when only one piece is weak.

## Workbook Signals

- Core personas: Worn-Out Caretaker, Stoic Provider, Denied Fighter, Spouse/Adult Child Researcher.
- Core proof points: free 2-minute quiz, may qualify for up to $4,152 per month, matched with a specialist, zero upfront cost, help with paperwork or appeal.
- Repeated campaign lanes: C1 for health-forced-stop-working and pride/guilt reframes; C2 for denied claim and loved-one research angles.
- Useful format families: direct-to-camera, split-screen authority, conversation skit, native vlog, spokesperson overlay with B-roll.
- Risk areas: benefit amount must stay qualified with "up to" and "may qualify"; avoid guaranteeing approval; keep specialist/legal claims tied to approved references.

## API Notes

- Anthropic's Messages API is the right integration point for a serverless Vercel route because it accepts JSON requests and returns JSON responses.
- Use the top-level `system` field for the role and durable task instructions, then send the current decision state in the user message.
- Use XML-like sections in the user message to separate state, references, product facts, and output schema.
- Default model in this app is `claude-sonnet-4-6`, with `CLAUDE_MODEL` available as an environment override.

Sources:

- Anthropic Messages API overview: https://platform.claude.com/docs/en/build-with-claude/working-with-messages
- Anthropic model overview: https://platform.claude.com/docs/en/about-claude/models/overview
- Anthropic prompt engineering overview: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview
- Anthropic system prompt guidance: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/system-prompts
- Anthropic XML prompt guidance: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/use-xml-tags
- Anthropic prompt chaining guidance: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/chain-prompts

## System Prompt Drafts

The live prompt drafts are stored in `public/data/prompt-library.json` and shown in the Prompt Studio panel. The steps are:

1. Persona Mapper
2. Angle Selector
3. Awareness Stage Classifier
4. Format Selector
5. Hook Builder
6. Script Writer
7. Scenario Director
8. CTA And Landing Page Writer
9. QA Guardrails
10. Full Ad Assembler

Each prompt is designed to receive the same structured state and return valid JSON so the UI can place results into the right output slots.
