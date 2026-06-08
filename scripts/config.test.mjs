import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateConfig, mergeDraft, DEFAULT_CONFIG } from "../public/lib/config.mjs";

test("DEFAULT_CONFIG is valid", () => assert.equal(validateConfig(DEFAULT_CONFIG).ok, true));
test("rejects empty inputSections", () => assert.equal(validateConfig({ ...DEFAULT_CONFIG, inputSections: [] }).ok, false));
test("rejects a section with no options", () => assert.equal(validateConfig({ ...DEFAULT_CONFIG, inputSections: [{ id: "x", title: "X", options: [] }] }).ok, false));
test("rejects an option missing label or detail", () => assert.equal(validateConfig({ ...DEFAULT_CONFIG, inputSections: [{ id: "x", title: "X", options: [{ label: "L" }] }] }).ok, false));
test("rejects duplicate option labels within a section", () => {
  const cfg = { ...DEFAULT_CONFIG, inputSections: [{ id: "x", title: "X", options: [{ label: "A", detail: "d" }, { label: "A", detail: "e" }] }] };
  assert.equal(validateConfig(cfg).ok, false);
});
test("rejects duplicate section ids", () => { const s = { id: "dup", title: "D", options: [{ label: "a", detail: "b" }] }; assert.equal(validateConfig({ ...DEFAULT_CONFIG, inputSections: [s, s] }).ok, false); });
test("rejects missing assemblerPrompt", () => assert.equal(validateConfig({ ...DEFAULT_CONFIG, assemblerPrompt: "" }).ok, false));
test("rejects missing hookPrompt", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, hookPrompt: "" }).ok, false);
});
test("rejects non-integer hookCount", () => {
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, hookCount: 3.5 }).ok, false);
  assert.equal(validateConfig({ ...DEFAULT_CONFIG, hookCount: 0 }).ok, false);
});
test("allows absent hookCount", () => {
  const { hookCount, ...rest } = DEFAULT_CONFIG;
  assert.equal(validateConfig(rest).ok, true);
});
test("rejects empty outputContract", () => assert.equal(validateConfig({ ...DEFAULT_CONFIG, outputContract: [] }).ok, false));
test("mergeDraft overlays top-level keys", () => assert.equal(mergeDraft(DEFAULT_CONFIG, { globalGuardrails: "X" }).globalGuardrails, "X"));
test("prompt-library.json deep-equals DEFAULT_CONFIG", () => assert.deepEqual(JSON.parse(fs.readFileSync("public/data/prompt-library.json", "utf8")), DEFAULT_CONFIG));
