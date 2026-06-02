// End-to-end smoke test for /api/generate.
//
// Usage:
//   npm run dev          # in one terminal
//   npm run smoke        # in another
//
// Makes ONE POST simulating a full-ad generation: the assembler call sends a
// system prompt, guardrails + brief + prior dropdown selections (priorOutputs),
// and the output-contract fields. Expects ok + a parsed object keyed by field.
//
// Reports mode/model/usage. Exits non-zero on any malformed or unreachable
// response. Passes in demo mode (no ANTHROPIC_API_KEY): parsed becomes
// { hook: "[demo] Hook", script: "[demo] Script" }.

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4173";
const endpoint = `${base}/api/generate`;

const body = {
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

async function main() {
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

  console.log("\n✓ Generate returned ok with parsed hook + script in", payload.mode === "claude" ? "Claude mode." : "demo mode.");
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
