// End-to-end smoke test for /api/generate.
//
// Usage:
//   npm run dev          # in one terminal
//   npm run smoke        # in another (or: node scripts/smoke.mjs full_ad)
//
// Reports which mode the API returned (demo vs claude), the parsed JSON,
// and token usage. Exits non-zero if the response is not well-formed.

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4173";
const step = process.argv[2] || "full_ad";

const samplePayload = {
  step,
  state: {
    persona: {
      id: "stoic_provider",
      name: "The Stoic Provider",
      shortName: "stoic provider",
      pressure: "Has worked his whole life and now physically cannot.",
      barrier: "Pride. Believes asking for help means failure.",
      desire: "Stay the provider in his family without breaking.",
      languageCue: "I worked all my life.",
      avoid: "Pity. Charity framing."
    },
    angle: {
      id: "reframing_pride",
      label: "Reframe Pride",
      description: "Re-frame collecting benefits as collecting what he paid into."
    },
    awarenessStage: { id: "problem-aware", label: "Problem-aware", job: "Show this is for them." },
    format: {
      id: "direct_to_camera",
      label: "Direct To Camera",
      bestFor: "Personal, identity-led hooks.",
      setup: "Tight medium shot, natural light, kitchen or workshop."
    },
    hookFramework: {
      id: "identity_reframe",
      label: "Callout + Qualified Value",
      template: "Health keeping you from work?"
    },
    talent: "",
    productionNote: "",
    selectedReferences: []
  }
};

function preview(value, max = 280) {
  if (value == null) return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? text.slice(0, max) + "…" : text;
}

async function main() {
  const started = Date.now();
  let response;
  try {
    response = await fetch(`${base}/api/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(samplePayload)
    });
  } catch (error) {
    console.error(`✗ Could not reach ${base}/api/generate — is npm run dev running?`);
    console.error(`  ${error.message}`);
    process.exit(2);
  }

  const elapsedMs = Date.now() - started;
  const payload = await response.json().catch((error) => ({
    ok: false,
    error: "Response was not JSON",
    detail: error.message
  }));

  console.log(`POST /api/generate?step=${step}  →  ${response.status}  (${elapsedMs} ms)`);
  console.log(`mode:    ${payload.mode ?? "(unknown)"}`);
  if (payload.model) console.log(`model:   ${payload.model}`);
  if (payload.usage) {
    const { input_tokens, output_tokens } = payload.usage;
    console.log(`tokens:  ${input_tokens} in / ${output_tokens} out`);
  }
  if (payload.requestId) console.log(`reqId:   ${payload.requestId}`);

  if (!payload.ok) {
    console.error(`✗ ok: false — ${payload.error}`);
    if (payload.detail) console.error(`  detail: ${preview(payload.detail, 600)}`);
    process.exit(1);
  }

  const parsed = payload.parsed;
  if (!parsed || typeof parsed !== "object") {
    console.error("✗ Response had no parsed JSON object.");
    console.error(`  raw text: ${preview(payload.text, 600)}`);
    process.exit(1);
  }

  console.log("");
  console.log("Parsed JSON (preview):");
  console.log(`  overlay:    ${preview(parsed.overlay)}`);
  console.log(`  hook:       ${preview(parsed.hook)}`);
  console.log(`  script:     ${preview(parsed.script)}`);
  console.log(`  cta:        ${preview(parsed.cta)}`);
  console.log(`  lpHeadline: ${preview(parsed.lpHeadline)}`);
  console.log("");

  if (payload.mode === "claude") {
    console.log("✓ Claude is wired and returning parseable JSON.");
  } else {
    console.log("✓ Demo mode is working. Add ANTHROPIC_API_KEY to .env.local to call Claude.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
