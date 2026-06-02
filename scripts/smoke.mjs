// End-to-end smoke test for /api/generate.
//
// Usage:
//   npm run dev          # in one terminal
//   npm run smoke        # in another
//
// Makes two calls against the generic relay:
//   (a) a component call ({system, context}) → expects ok + a text string
//   (b) an assemble call (fields present)    → expects ok + a parsed object
//
// Reports mode/model/usage per call. Exits non-zero on any malformed or
// unreachable response. Passes in demo mode (no ANTHROPIC_API_KEY).

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:4173";
const endpoint = `${base}/api/generate`;

async function call(label, body) {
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

  console.log(`\n[${label}] POST /api/generate  →  ${response.status}  (${elapsedMs} ms)`);
  console.log(`  mode:  ${payload.mode ?? "(unknown)"}`);
  if (payload.model) console.log(`  model: ${payload.model}`);
  if (payload.usage) {
    const { input_tokens, output_tokens } = payload.usage;
    console.log(`  usage: ${input_tokens} in / ${output_tokens} out`);
  } else {
    console.log(`  usage: (none)`);
  }

  if (!payload.ok) {
    console.error(`✗ [${label}] ok was not true — ${payload.error || "unknown error"}`);
    if (payload.detail) console.error(`  detail: ${String(payload.detail).slice(0, 600)}`);
    process.exit(1);
  }

  return payload;
}

async function main() {
  const component = await call("component", {
    system: "You are a test component",
    context: { brief: "smoke test", priorOutputs: [] },
  });
  if (typeof component.text !== "string") {
    console.error(`✗ [component] expected payload.text to be a string, got ${typeof component.text}`);
    process.exit(1);
  }
  console.log(`  text:  ${component.text.slice(0, 120) || "(empty)"}`);

  const assemble = await call("assemble", {
    system: "Assemble",
    context: { brief: "smoke", priorOutputs: [{ title: "Persona", text: "P" }] },
    fields: [
      { key: "hook", label: "Hook" },
      { key: "cta", label: "CTA" },
    ],
  });
  const parsed = assemble.parsed;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.error(`✗ [assemble] expected payload.parsed to be an object, got ${parsed === null ? "null" : typeof parsed}`);
    process.exit(1);
  }
  for (const key of ["hook", "cta"]) {
    if (!(key in parsed)) {
      console.error(`✗ [assemble] parsed is missing key "${key}"`);
      console.error(`  parsed keys: ${Object.keys(parsed).join(", ") || "(none)"}`);
      process.exit(1);
    }
  }
  console.log(`  parsed keys: ${Object.keys(parsed).join(", ")}`);

  console.log("\n✓ Both calls returned ok in", component.mode === "claude" ? "Claude mode." : "demo mode.");
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
