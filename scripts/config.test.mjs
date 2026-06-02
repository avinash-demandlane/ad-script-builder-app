import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateConfig, mergeDraft, DEFAULT_CONFIG } from "../public/lib/config.mjs";

test("DEFAULT_CONFIG is valid", () => {
  assert.equal(validateConfig(DEFAULT_CONFIG).ok, true);
});

test("prompt-library.json stays in sync with DEFAULT_CONFIG", () => {
  assert.deepEqual(JSON.parse(fs.readFileSync("public/data/prompt-library.json", "utf8")), DEFAULT_CONFIG);
});

test("rejects config with no assembler", () => {
  const cfg = { globalGuardrails: "", components: [{ id: "a", title: "A", systemPrompt: "x" }], outputContract: [{ key: "hook", label: "Hook" }] };
  const r = validateConfig(cfg);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /exactly one .*isAssembler/i);
});

test("rejects component missing systemPrompt", () => {
  const cfg = { ...DEFAULT_CONFIG, components: [{ id: "x", title: "X" }, { id: "asm", title: "Asm", systemPrompt: "y", isAssembler: true }] };
  assert.equal(validateConfig(cfg).ok, false);
});

test("rejects duplicate component ids", () => {
  const dupe = { ...DEFAULT_CONFIG, components: [
    { id: "a", title: "A", systemPrompt: "x" },
    { id: "a", title: "A2", systemPrompt: "z" },
    { id: "asm", title: "Asm", systemPrompt: "y", isAssembler: true },
  ]};
  assert.equal(validateConfig(dupe).ok, false);
});

test("rejects contract field missing key/label", () => {
  const cfg = { ...DEFAULT_CONFIG, outputContract: [{ label: "No key" }] };
  assert.equal(validateConfig(cfg).ok, false);
});

test("allows absent starterBrief and accepts a string starterBrief", () => {
  const { starterBrief, ...withoutBrief } = DEFAULT_CONFIG;
  assert.equal(validateConfig(withoutBrief).ok, true);
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, starterBrief: "hello" }).ok, true);
});

test("rejects a non-string starterBrief", () => {
  const r = validateConfig({ ...DEFAULT_CONFIG, starterBrief: 123 });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /starterBrief must be a string/i);
});

test("mergeDraft overlays a saved draft onto shipped defaults", () => {
  const merged = mergeDraft(DEFAULT_CONFIG, { globalGuardrails: "CHANGED" });
  assert.equal(merged.globalGuardrails, "CHANGED");
  assert.equal(merged.components.length, DEFAULT_CONFIG.components.length);
});
