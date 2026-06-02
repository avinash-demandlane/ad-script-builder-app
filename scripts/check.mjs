import { readFile } from "node:fs/promises";
import { validateConfig } from "../public/lib/config.mjs";

const cfg = JSON.parse(await readFile("public/data/prompt-library.json", "utf8"));

const result = validateConfig(cfg);
if (!result.ok) {
  console.error("Invalid prompt-library.json:");
  for (const error of result.errors) console.error(`  - ${error}`);
  process.exit(1);
}

const sectionCount = cfg.inputSections.length;
const optionCount = cfg.inputSections.reduce((sum, s) => sum + s.options.length, 0);
const fieldCount = cfg.outputContract.length;
console.log(
  `Checked ${sectionCount} input sections (${optionCount} options total), ${fieldCount} output fields.`
);
