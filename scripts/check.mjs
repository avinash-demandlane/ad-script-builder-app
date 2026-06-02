import { readFile } from "node:fs/promises";
import { validateConfig, assemblerOf } from "../public/lib/config.mjs";

const cfg = JSON.parse(await readFile("public/data/prompt-library.json", "utf8"));

const result = validateConfig(cfg);
if (!result.ok) {
  console.error("Invalid prompt-library.json:");
  for (const error of result.errors) console.error(`  - ${error}`);
  process.exit(1);
}

const assembler = assemblerOf(cfg);
console.log(
  `Checked ${cfg.components.length} components (assembler: ${assembler ? assembler.id : "none"}), ${cfg.outputContract.length} output fields.`
);
