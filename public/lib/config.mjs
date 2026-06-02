export const DEFAULT_CONFIG = {
  updated: "2026-06-02",
  globalGuardrails: "",
  components: [
    { id: "persona", title: "Persona Mapper", systemPrompt: "TBD" },
    { id: "assembler", title: "Full Ad Assembler", systemPrompt: "TBD", isAssembler: true },
  ],
  outputContract: [
    { key: "hook", label: "Hook", description: "Opening spoken beat" },
  ],
};

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== "object") return { ok: false, errors: ["config is not an object"] };
  if (typeof cfg.globalGuardrails !== "string") errors.push("globalGuardrails must be a string");

  const comps = Array.isArray(cfg.components) ? cfg.components : null;
  if (!comps || comps.length === 0) {
    errors.push("components must be a non-empty array");
  } else {
    const ids = new Set();
    comps.forEach((c, i) => {
      if (!c || typeof c.id !== "string" || !c.id) errors.push(`component[${i}] missing id`);
      else if (ids.has(c.id)) errors.push(`duplicate component id: ${c.id}`);
      else ids.add(c.id);
      if (!c || typeof c.title !== "string" || !c.title) errors.push(`component[${i}] missing title`);
      if (!c || typeof c.systemPrompt !== "string" || !c.systemPrompt) errors.push(`component[${i}] missing systemPrompt`);
    });
    const assemblers = comps.filter((c) => c && c.isAssembler);
    if (assemblers.length !== 1) errors.push("there must be exactly one component with isAssembler: true");
  }

  const fields = Array.isArray(cfg.outputContract) ? cfg.outputContract : null;
  if (!fields || fields.length === 0) {
    errors.push("outputContract must be a non-empty array");
  } else {
    const keys = new Set();
    fields.forEach((f, i) => {
      if (!f || typeof f.key !== "string" || !f.key) errors.push(`outputContract[${i}] missing key`);
      else if (keys.has(f.key)) errors.push(`duplicate field key: ${f.key}`);
      else keys.add(f.key);
      if (!f || typeof f.label !== "string" || !f.label) errors.push(`outputContract[${i}] missing label`);
    });
  }
  return { ok: errors.length === 0, errors };
}

export function mergeDraft(shipped, draft) {
  if (!draft || typeof draft !== "object") return shipped;
  return { ...shipped, ...draft };
}

export function assemblerOf(cfg) {
  return cfg.components.find((c) => c.isAssembler) || null;
}
