import { readFile } from "node:fs/promises";

const seeds = JSON.parse(await readFile("public/data/creative-seeds.json", "utf8"));
const prompts = JSON.parse(await readFile("public/data/prompt-library.json", "utf8"));

const requiredPromptIds = [
  "persona",
  "angle",
  "awareness",
  "format",
  "hook",
  "script",
  "scenario",
  "cta",
  "qa",
  "full_ad"
];

const missingPrompts = requiredPromptIds.filter((id) => !prompts.steps.some((step) => step.id === id));
const missingPersonaAngles = seeds.personas.filter((persona) => !Array.isArray(persona.angles) || persona.angles.length === 0);
const missingExamples = seeds.personas.filter((persona) => !seeds.examples.some((example) => example.personaId === persona.id));

if (missingPrompts.length || missingPersonaAngles.length || missingExamples.length) {
  console.error(JSON.stringify({ missingPrompts, missingPersonaAngles, missingExamples }, null, 2));
  process.exit(1);
}

console.log(`Checked ${seeds.personas.length} personas, ${seeds.examples.length} examples, ${prompts.steps.length} prompts.`);
