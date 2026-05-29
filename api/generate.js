import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_MODEL = "claude-sonnet-4-6";
const ANTHROPIC_VERSION = "2023-06-01";

// Resolve data files relative to this file (works in local dev and on Vercel,
// where process.cwd() is /var/task and public/ is not in the function bundle).
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, "..", "public", "data");

let cachedPromptLibrary;
let cachedSeeds;

async function readJsonFromData(fileName) {
  const filePath = path.join(DATA_DIR, fileName);
  const text = await readFile(filePath, "utf8");
  return JSON.parse(text);
}

async function loadPromptLibrary() {
  if (!cachedPromptLibrary) {
    cachedPromptLibrary = await readJsonFromData("prompt-library.json");
  }
  return cachedPromptLibrary;
}

async function loadSeeds() {
  if (!cachedSeeds) {
    cachedSeeds = await readJsonFromData("creative-seeds.json");
  }
  return cachedSeeds;
}

async function parseBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }

  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }

  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function respond(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

function compactState(state) {
  return {
    persona: state?.persona ?? null,
    angle: state?.angle ?? null,
    awarenessStage: state?.awarenessStage ?? null,
    format: state?.format ?? null,
    hookFramework: state?.hookFramework ?? null,
    talent: state?.talent ?? null,
    productionNote: state?.productionNote ?? null,
    currentDraft: state?.currentDraft ?? null,
    selectedReferences: Array.isArray(state?.selectedReferences)
      ? state.selectedReferences.slice(0, 4)
      : []
  };
}

function buildUserPrompt({ step, state, brand, outputContract }) {
  return [
    "<task>",
    `Generate the ${step} output for a visual SSD ad-building workflow.`,
    "</task>",
    "<product_facts>",
    JSON.stringify(brand, null, 2),
    "</product_facts>",
    "<decision_state>",
    JSON.stringify(compactState(state), null, 2),
    "</decision_state>",
    "<output_contract>",
    JSON.stringify(outputContract, null, 2),
    "</output_contract>",
    "<instructions>",
    "Use the selected references as examples of style and strategy, not as text to copy verbatim.",
    "Prefer concrete spoken copy over abstract marketing language.",
    "When a field is not relevant to this step, return an empty string or empty array for that field.",
    "Return valid JSON only.",
    "</instructions>"
  ].join("\n");
}

function parseJsonFromText(text) {
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

function demoDraft(step, state) {
  const persona = state?.persona?.name ?? "The Stoic Provider";
  const angle = state?.angle?.label ?? "Reframe Pride";
  const stage = state?.awarenessStage?.label ?? "Problem-aware";
  const format = state?.format?.label ?? "Direct To Camera";
  const framework = state?.hookFramework?.label ?? "Callout + Qualified Value";
  const isDenied = /denied|fighter/i.test(`${persona} ${angle}`);
  const isResearcher = /spouse|adult child|researcher|loved/i.test(`${persona} ${angle}`);
  const isCaretaker = /caretaker|guilt|healthcare/i.test(`${persona} ${angle}`);

  let overlay = "Health keeping you from work?";
  let hook = "If a health issue forced you to stop working, you may be able to claim the benefits you paid into.";
  let script =
    "If a health issue forced you to stop working, the paperwork can feel impossible. But you do not have to figure it out alone. DisabilityPath has a free 2-minute quiz that helps check whether you may qualify for up to $4,152 a month. If you may qualify, you can speak with a specialist who explains the next steps and helps with the process for zero upfront cost. Tap below and answer a few simple questions today.";
  let cta = "Tap below to take the free 2-minute quiz and see if you may qualify.";
  let lpHeadline = "Health Forcing You To Stop Working?";
  let lpSubHeadline = "See if you may qualify for up to $4,152 every month in disability benefits.";

  if (isDenied) {
    overlay = "Denied disability benefits?";
    hook = "If Social Security denied your disability claim, do not let that letter be the end of the road.";
    script =
      "If your disability claim was denied, it is normal to feel exhausted and angry. But a denial does not always mean the story is over. DisabilityPath lets you answer a few simple questions to see if you may qualify to speak with a specialist. If you do, they can help explain next steps and guide the confusing appeal paperwork for zero upfront cost. Do not throw the letter away. Tap below and see what help may be available.";
    cta = "Tap below to see if you qualify to speak with a specialist about your denial.";
    lpHeadline = "Was Your Disability Claim Denied?";
    lpSubHeadline = "Do not give up yet. See if you may qualify to get help with the next step.";
  } else if (isResearcher) {
    overlay = "Helping a loved one apply?";
    hook = "If your spouse or parent is too exhausted to start, you can help them take the first step.";
    script =
      "When someone you love cannot work, the paperwork can feel like one more burden on the whole family. DisabilityPath has a free 2-minute quiz you can help them complete to see if they may qualify for disability benefits. If they may qualify, they can speak with a specialist who explains next steps and helps with the process for zero upfront cost. If they are too tired to start, help them check today.";
    cta = "Take the 2-minute quiz for your loved one.";
    lpHeadline = "Helping A Loved One Apply?";
    lpSubHeadline = "Take the stress off them and see if they may qualify for disability benefits.";
  } else if (isCaretaker) {
    overlay = "You cared for others. Now check for you.";
    hook = "After years of taking care of everyone else, it can feel strange to ask for help yourself.";
    script =
      "If years of physical work or caregiving finally forced you to stop working, you do not have to minimize what happened to your body. Disability benefits exist for moments like this, but the paperwork can be overwhelming. DisabilityPath's free 2-minute quiz helps check whether you may qualify for up to $4,152 a month. If you may qualify, you can speak with a specialist who helps explain the next steps for zero upfront cost.";
    cta = "Tap below to see if you may qualify.";
    lpHeadline = "Health Forcing You To Stop?";
    lpSubHeadline = "You cared for others. Now see if you may qualify for disability benefits.";
  }

  return {
    decisionTrace: [persona, angle, stage, format, framework],
    overlay,
    hook,
    script,
    scenario: `${format}. Talent should feel like ${persona.toLowerCase()} or someone close to them. Use a practical, real-life setting with one clear first-frame prop tied to the angle.`,
    cta,
    lpHeadline,
    lpSubHeadline,
    rationale: `Demo draft shaped around ${persona}, ${angle}, and ${stage}. Add ANTHROPIC_API_KEY to generate Claude variants.`,
    guardrailNotes: [
      "Demo mode: verify claims before launch.",
      "Benefit amount remains qualified.",
      "No approval guarantee."
    ]
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    respond(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }

  let body;
  try {
    body = await parseBody(req);
  } catch (error) {
    respond(res, 400, { ok: false, error: "Invalid JSON body", detail: error.message });
    return;
  }

  let promptLibrary;
  let seeds;
  try {
    [promptLibrary, seeds] = await Promise.all([loadPromptLibrary(), loadSeeds()]);
  } catch (error) {
    respond(res, 500, {
      ok: false,
      error: "Failed to load data files",
      detail: error.message
    });
    return;
  }

  const step = body.step || "full_ad";
  const prompt = promptLibrary.steps.find((item) => item.id === step) ?? promptLibrary.steps.find((item) => item.id === "full_ad");
  const state = body.state ?? {};
  const system = body.systemPromptOverride || prompt.systemPrompt;

  if (!process.env.ANTHROPIC_API_KEY) {
    respond(res, 200, {
      ok: true,
      mode: "demo",
      step,
      text: "",
      parsed: demoDraft(step, state),
      usage: null
    });
    return;
  }

  const model = process.env.CLAUDE_MODEL || DEFAULT_MODEL;
  const userPrompt = buildUserPrompt({
    step,
    state,
    brand: seeds.brand,
    outputContract: promptLibrary.outputContract
  });

  try {
    const anthropicResponse = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": ANTHROPIC_VERSION
      },
      body: JSON.stringify({
        model,
        max_tokens: body.maxTokens || 2400,
        temperature: body.temperature ?? 0.55,
        system,
        messages: [
          {
            role: "user",
            content: userPrompt
          }
        ]
      })
    });

    const payload = await anthropicResponse.json().catch(() => ({}));

    if (!anthropicResponse.ok) {
      respond(res, anthropicResponse.status, {
        ok: false,
        mode: "claude",
        error: payload?.error?.message || "Anthropic request failed",
        detail: payload
      });
      return;
    }

    const text = Array.isArray(payload.content)
      ? payload.content.filter((block) => block.type === "text").map((block) => block.text).join("\n").trim()
      : "";

    respond(res, 200, {
      ok: true,
      mode: "claude",
      model,
      step,
      text,
      parsed: parseJsonFromText(text),
      usage: payload.usage ?? null,
      requestId: anthropicResponse.headers.get("request-id")
    });
  } catch (error) {
    respond(res, 500, {
      ok: false,
      mode: "claude",
      error: "Generation failed",
      detail: error.message
    });
  }
}
