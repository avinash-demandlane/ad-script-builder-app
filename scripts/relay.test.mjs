import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUserMessage, buildAssembleInstruction, parseJsonFromText } from "../api/lib/relay.mjs";

test("buildUserMessage embeds brief + prior outputs", () => {
  const msg = buildUserMessage({ guardrails: "G", brief: "B", priorOutputs: [{ title: "Persona", text: "P" }] });
  assert.match(msg, /<guardrails>\nG/);
  assert.match(msg, /<brief>\nB/);
  assert.match(msg, /Persona/);
  assert.match(msg, /P/);
});

test("buildUserMessage tolerates malformed context without throwing", () => {
  assert.doesNotThrow(() => buildUserMessage({ priorOutputs: null, guardrails: null, brief: undefined }));
  const msg = buildUserMessage({ priorOutputs: [{ text: "T" }] });   // missing title
  assert.doesNotMatch(msg, /### undefined/);
  assert.match(msg, /<task>/);
});

test("buildAssembleInstruction lists exact field keys", () => {
  const ins = buildAssembleInstruction([{ key: "hook", label: "Hook", description: "d" }, { key: "cta", label: "CTA" }]);
  assert.match(ins, /"hook"/);
  assert.match(ins, /"cta"/);
  assert.match(ins, /valid JSON/i);
});

test("parseJsonFromText handles fenced and raw JSON", () => {
  assert.deepEqual(parseJsonFromText('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonFromText('noise {"b":2} tail'), { b: 2 });
  assert.equal(parseJsonFromText("no json"), null);
});
