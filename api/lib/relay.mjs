export function buildUserMessage(context = {}) {
  const ctx = context && typeof context === "object" ? context : {};
  const guardrails = typeof ctx.guardrails === "string" ? ctx.guardrails : "";
  const brief = typeof ctx.brief === "string" ? ctx.brief : "";
  const priorOutputs = Array.isArray(ctx.priorOutputs) ? ctx.priorOutputs : [];
  const parts = ["<task>", "Produce this component's output for an ad-script workflow.", "</task>"];
  if (guardrails) parts.push("<guardrails>", guardrails, "</guardrails>");
  if (brief) parts.push("<brief>", brief, "</brief>");
  if (priorOutputs.length) {
    parts.push("<prior_outputs>");
    for (const o of priorOutputs) parts.push(`### ${(o && o.title) || ""}`, (o && o.text) || "", "");
    parts.push("</prior_outputs>");
  }
  parts.push("<instructions>", "Use prior outputs as decisions already made. Prefer concrete spoken copy over abstract marketing language.", "</instructions>");
  return parts.join("\n");
}

export function buildAssembleInstruction(fields) {
  const lines = fields.map((f) => `  "${f.key}": ${f.description ? `// ${f.description}` : ""}`).join("\n");
  return [
    "Return ONLY valid JSON (no prose, no code fence) with EXACTLY these keys:",
    "{",
    lines,
    "}",
    "If a field is not applicable, use an empty string.",
  ].join("\n");
}

export function parseJsonFromText(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  try { return JSON.parse(candidate); } catch {}
  const m = candidate.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
