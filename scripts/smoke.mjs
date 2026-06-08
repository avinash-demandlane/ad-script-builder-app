// End-to-end smoke test for /api/generate.
//
// Usage:
//   npm run dev          # in one terminal
//   npm run smoke        # in another
//
// Makes TWO POSTs against the relay:
//   1. full-ad assemble — sends a system prompt, guardrails + brief + prior
//      dropdown selections (priorOutputs), and the output-contract fields.
//      Expects ok + a parsed object keyed by field.
//   2. hooks — a no-`fields` call that returns free-form text (the image-ad
//      Hooks generator). Expects ok + a string text payload.
//
// Reports mode/model/usage for each. Exits non-zero on any malformed or
// unreachable response. Both checks pass in demo mode (no ANTHROPIC_API_KEY):
// the full-ad parsed becomes { hook: "[demo] Hook", script: "[demo] Script" }
// and the hooks call returns a single "[demo]" line of text.

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4173";
const endpoint = `${base}/api/generate`;

const fullAdBody = {
  system: "Assemble",
  context: {
    guardrails: "g",
    brief: "",
    priorOutputs: [
      { title: "Persona", text: "The Stoic Provider — x" },
      { title: "Angle", text: "Reframe Pride — y" },
    ],
  },
  fields: [
    { key: "hook", label: "Hook" },
    { key: "script", label: "Script" },
  ],
};

const hooksBody = {
  system: "Generate hooks",
  context: {
    guardrails: "g",
    brief: "over 50 denied disability",
    priorOutputs: [{ title: "Persona", text: "Denied Fighter — x" }],
  },
};

async function post(body) {
  const started = Date.now();
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    console.error(`✗ Could not reach ${endpoint} — is npm run dev running?`);
    console.error(`  ${error.message}`);
    process.exit(2);
  }

  const elapsedMs = Date.now() - started;
  const payload = await response.json().catch((error) => ({
    ok: false,
    error: "Response was not JSON",
    detail: error.message,
  }));

  console.log(`\nPOST /api/generate  →  ${response.status}  (${elapsedMs} ms)`);
  console.log(`  mode:  ${payload.mode ?? "(unknown)"}`);
  if (payload.model) console.log(`  model: ${payload.model}`);
  if (payload.usage) {
    const { input_tokens, output_tokens } = payload.usage;
    console.log(`  usage: ${input_tokens} in / ${output_tokens} out`);
  } else {
    console.log(`  usage: (none)`);
  }

  if (!payload.ok) {
    console.error(`✗ ok was not true — ${payload.error || "unknown error"}`);
    if (payload.detail) console.error(`  detail: ${String(payload.detail).slice(0, 600)}`);
    process.exit(1);
  }

  return payload;
}

async function checkFullAd() {
  const payload = await post(fullAdBody);

  const parsed = payload.parsed;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.error(`✗ expected payload.parsed to be an object, got ${parsed === null ? "null" : Array.isArray(parsed) ? "array" : typeof parsed}`);
    process.exit(1);
  }
  for (const key of ["hook", "script"]) {
    if (!(key in parsed)) {
      console.error(`✗ parsed is missing key "${key}"`);
      console.error(`  parsed keys: ${Object.keys(parsed).join(", ") || "(none)"}`);
      process.exit(1);
    }
  }
  console.log(`  parsed keys: ${Object.keys(parsed).join(", ")}`);
  console.log(`✓ full-ad — ok with parsed hook + script in ${payload.mode === "claude" ? "Claude" : "demo"} mode.`);
}

async function checkHooks() {
  const payload = await post(hooksBody);

  if (typeof payload.text !== "string" || payload.text.length === 0) {
    console.error(`✗ expected payload.text to be a non-empty string, got ${typeof payload.text} (len ${payload.text && payload.text.length})`);
    process.exit(1);
  }
  console.log(`  text: ${payload.text.length} chars`);
  console.log(`✓ hooks — ok with text payload in ${payload.mode === "claude" ? "Claude" : "demo"} mode.`);
}

async function main() {
  await checkFullAd();
  await checkHooks();
  console.log("\n✓ All smoke checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
