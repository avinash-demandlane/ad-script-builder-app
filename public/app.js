const els = {
  personaGrid: document.querySelector("#personaGrid"),
  personaLens: document.querySelector("#personaLens"),
  angleOptions: document.querySelector("#angleOptions"),
  stageOptions: document.querySelector("#stageOptions"),
  formatOptions: document.querySelector("#formatOptions"),
  hookOptions: document.querySelector("#hookOptions"),
  referenceList: document.querySelector("#referenceList"),
  decisionRail: document.querySelector("#decisionRail"),
  completionScore: document.querySelector("#completionScore"),
  apiStatus: document.querySelector("#apiStatus"),
  talentInput: document.querySelector("#talentInput"),
  productionNote: document.querySelector("#productionNote"),
  promptSelect: document.querySelector("#promptSelect"),
  promptText: document.querySelector("#promptText"),
  promptResult: document.querySelector("#promptResult"),
  generationState: document.querySelector("#generationState"),
  overlayOutput: document.querySelector("#overlayOutput"),
  hookOutput: document.querySelector("#hookOutput"),
  scriptOutput: document.querySelector("#scriptOutput"),
  scenarioOutput: document.querySelector("#scenarioOutput"),
  ctaOutput: document.querySelector("#ctaOutput"),
  landingOutput: document.querySelector("#landingOutput"),
  toast: document.querySelector("#toast")
};

const app = {
  seeds: null,
  prompts: null,
  mode: "flow",
  promptStepId: "full_ad",
  promptOverrides: {},
  latestPromptResult: {},
  selected: {
    personaId: "stoic_provider",
    angleId: "reframing_pride",
    stageId: "problem-aware",
    formatId: "direct_to_camera",
    hookFrameworkId: "identity_reframe",
    talent: "",
    productionNote: ""
  },
  outputs: {}
};

const recommended = {
  worn_out_caretaker: {
    angleId: "identity_shift",
    stageId: "problem-aware",
    formatId: "conversation_skit",
    hookFrameworkId: "identity_reframe"
  },
  stoic_provider: {
    angleId: "reframing_pride",
    stageId: "problem-aware",
    formatId: "direct_to_camera",
    hookFrameworkId: "identity_reframe"
  },
  denied_fighter: {
    angleId: "righteous_anger",
    stageId: "ready-to-act",
    formatId: "split_screen_authority",
    hookFrameworkId: "denial_interrupt"
  },
  family_researcher: {
    angleId: "dont_wait",
    stageId: "solution-aware",
    formatId: "native_vlog",
    hookFrameworkId: "loved_one_assist"
  }
};

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function byId(list, id) {
  return list.find((item) => item.id === id) ?? list[0];
}

function currentContext() {
  const persona = byId(app.seeds.personas, app.selected.personaId);
  const angle = byId(persona.angles, app.selected.angleId);
  const awarenessStage = byId(app.seeds.awarenessStages, app.selected.stageId);
  const format = byId(app.seeds.formats, app.selected.formatId);
  const hookFramework = byId(app.seeds.hookFrameworks, app.selected.hookFrameworkId);
  const selectedReferences = app.seeds.examples
    .filter((example) => example.personaId === persona.id)
    .slice(0, 4);

  return {
    persona,
    angle,
    awarenessStage,
    format,
    hookFramework,
    talent: app.selected.talent,
    productionNote: app.selected.productionNote,
    selectedReferences,
    currentDraft: app.outputs
  };
}

function firstReference() {
  return currentContext().selectedReferences[0] ?? app.seeds.examples[0];
}

function localDraft() {
  const ctx = currentContext();
  const ref = firstReference();
  const personaText = ctx.persona.shortName.toLowerCase();
  const isDenied = ctx.persona.id === "denied_fighter";
  const isResearcher = ctx.persona.id === "family_researcher";
  const isCaretaker = ctx.persona.id === "worn_out_caretaker";

  let overlay = ctx.hookFramework.template;
  let hook = ref.hook;
  let script = ref.script;
  let cta = ref.cta;
  let lpHeadline = "Health Forcing You To Stop Working?";
  let lpSubHeadline = "See if you may qualify for up to $4,152 every month in disability benefits.";

  if (isDenied) {
    overlay = "Denied disability benefits?";
    hook = "If Social Security denied your disability claim, do not let that letter be the end of the road.";
    lpHeadline = "Was Your Disability Claim Denied?";
    lpSubHeadline = "Do not give up yet. See if you may qualify to get help with the next step.";
  }

  if (isResearcher) {
    overlay = "Helping a loved one apply?";
    hook = "If your loved one is too exhausted to start, you can help them take the first step.";
    lpHeadline = "Helping A Loved One Apply?";
    lpSubHeadline = "Take the stress off them and see if they may qualify for disability benefits.";
  }

  if (isCaretaker) {
    overlay = "You cared for others. Now check for you.";
    hook = "After years of taking care of everyone else, it can feel strange to ask for help yourself.";
    lpHeadline = "Health Forcing You To Stop?";
    lpSubHeadline = "You cared for others. Now see if you may qualify for disability benefits.";
  }

  return {
    decisionTrace: [
      ctx.persona.name,
      ctx.angle.label,
      ctx.awarenessStage.label,
      ctx.format.label,
      ctx.hookFramework.label
    ],
    overlay,
    hook,
    script,
    scenario: `${ctx.format.label}: show a ${personaText} moment in a real setting. First frame should make the ${ctx.angle.label.toLowerCase()} angle instantly visible. Talent: ${app.selected.talent || ref.talent || "match the selected persona"}. ${ctx.format.setup}`,
    cta,
    lpHeadline,
    lpSubHeadline,
    rationale: `Local draft built from ${ref.id}.`,
    guardrailNotes: ["Use qualified claims.", "Avoid approval guarantees.", "Keep the next action simple."]
  };
}

function setLocalDraft() {
  app.outputs = localDraft();
  renderOutput("Local draft");
}

function renderPersonaGrid() {
  els.personaGrid.innerHTML = app.seeds.personas.map((persona) => `
    <button class="persona-card ${persona.id === app.selected.personaId ? "is-selected" : ""}" type="button" data-persona="${persona.id}">
      <span class="persona-badge">${escapeHtml(persona.campaign.toUpperCase())}</span>
      <h3>${escapeHtml(persona.name)}</h3>
      <p>${escapeHtml(persona.pressure)}</p>
    </button>
  `).join("");
}

function renderPersonaLens() {
  const { persona } = currentContext();
  const cells = [
    ["Pressure", persona.pressure],
    ["Barrier", persona.barrier],
    ["Desire", persona.desire],
    ["Language", persona.languageCue],
    ["Avoid", persona.avoid]
  ];

  els.personaLens.innerHTML = cells.map(([label, text]) => `
    <div class="lens-cell">
      <span class="block-label">${escapeHtml(label)}</span>
      <p>${escapeHtml(text)}</p>
    </div>
  `).join("");
}

function renderAngleOptions() {
  const { persona } = currentContext();
  els.angleOptions.innerHTML = persona.angles.map((angle) => `
    <button class="option-button ${angle.id === app.selected.angleId ? "is-selected" : ""}" type="button" data-angle="${angle.id}">
      <strong>${escapeHtml(angle.label)}</strong>
      <span>${escapeHtml(angle.description)}</span>
    </button>
  `).join("");
}

function renderStageOptions() {
  els.stageOptions.innerHTML = app.seeds.awarenessStages.map((stage) => `
    <button class="stage-button ${stage.id === app.selected.stageId ? "is-selected" : ""}" type="button" data-stage="${stage.id}">
      <strong>${escapeHtml(stage.label)}</strong>
      <span>${escapeHtml(stage.job)}</span>
    </button>
  `).join("");
}

function renderFormatOptions() {
  els.formatOptions.innerHTML = app.seeds.formats.map((format) => `
    <button class="format-button ${format.id === app.selected.formatId ? "is-selected" : ""}" type="button" data-format="${format.id}">
      <strong>${escapeHtml(format.label)}</strong>
      <span>${escapeHtml(format.bestFor)}</span>
    </button>
  `).join("");
}

function renderHookOptions() {
  els.hookOptions.innerHTML = app.seeds.hookFrameworks.map((hook) => `
    <button class="option-button ${hook.id === app.selected.hookFrameworkId ? "is-selected" : ""}" type="button" data-hook="${hook.id}">
      <strong>${escapeHtml(hook.label)}</strong>
      <span>${escapeHtml(hook.template)}</span>
    </button>
  `).join("");
}

function renderReferences() {
  const refs = currentContext().selectedReferences;
  els.referenceList.innerHTML = refs.map((ref) => `
    <article class="reference-item">
      <b>${escapeHtml(ref.date)} | ${escapeHtml(ref.campaign.toUpperCase())}</b>
      <strong>${escapeHtml(ref.angle)}</strong>
      <p>${escapeHtml(ref.overlay)}</p>
    </article>
  `).join("");
}

function renderDecisionRail() {
  const ctx = currentContext();
  const outputFilled = app.outputs.overlay && app.outputs.script && app.outputs.cta;
  const nodes = [
    ["Persona", ctx.persona.name],
    ["Angle", ctx.angle.label],
    ["Stage", ctx.awarenessStage.label],
    ["Format", ctx.format.label],
    ["Hook", ctx.hookFramework.label],
    ["Script", app.outputs.script ? "Drafted" : ""],
    ["Scenario", app.outputs.scenario ? "Drafted" : ""],
    ["CTA", outputFilled ? "Ready" : ""]
  ];

  els.completionScore.textContent = `${nodes.filter(([, value]) => value).length}/${nodes.length}`;
  els.decisionRail.innerHTML = nodes.map(([label, value], index) => `
    <button class="rail-node ${value ? "is-filled" : ""}" type="button">
      <span class="rail-index">${index + 1}</span>
      <span><strong>${escapeHtml(label)}</strong>${escapeHtml(value || "Open")}</span>
    </button>
  `).join("");
}

function renderPromptStudio() {
  els.promptSelect.innerHTML = app.prompts.steps.map((step) => `
    <option value="${step.id}" ${step.id === app.promptStepId ? "selected" : ""}>${escapeHtml(step.title)}</option>
  `).join("");

  const step = byId(app.prompts.steps, app.promptStepId);
  els.promptText.value = app.promptOverrides[step.id] ?? step.systemPrompt;
  els.promptResult.textContent = JSON.stringify(app.latestPromptResult, null, 2);
}

function renderOutput(stateText = null) {
  if (stateText) {
    els.generationState.textContent = stateText;
    els.generationState.classList.remove("is-error", "is-loading");
  }

  els.overlayOutput.textContent = app.outputs.overlay || "";
  els.hookOutput.textContent = app.outputs.hook || "";
  els.scriptOutput.textContent = app.outputs.script || "";
  els.scenarioOutput.textContent = app.outputs.scenario || "";
  els.ctaOutput.textContent = app.outputs.cta || "";

  const landing = [
    app.outputs.lpHeadline ? `LP: ${app.outputs.lpHeadline}` : "",
    app.outputs.lpSubHeadline || ""
  ].filter(Boolean).join("\n");
  els.landingOutput.textContent = landing;
  renderDecisionRail();
}

function renderAll() {
  renderPersonaGrid();
  renderPersonaLens();
  renderAngleOptions();
  renderStageOptions();
  renderFormatOptions();
  renderHookOptions();
  renderReferences();
  renderPromptStudio();
  renderOutput();
}

function applyPersonaDefaults(personaId) {
  const defaults = recommended[personaId] ?? recommended.stoic_provider;
  app.selected = {
    ...app.selected,
    personaId,
    ...defaults
  };
  const ref = app.seeds.examples.find((example) => example.personaId === personaId);
  app.selected.talent = ref?.talent ?? "";
  els.talentInput.value = app.selected.talent;
}

function setGenerationState(text, kind = "") {
  els.generationState.textContent = text;
  els.generationState.classList.toggle("is-loading", kind === "loading");
  els.generationState.classList.toggle("is-error", kind === "error");
}

function mergeGenerated(parsed) {
  if (!parsed || typeof parsed !== "object") return;

  const outputKeys = [
    "decisionTrace",
    "overlay",
    "hook",
    "script",
    "scenario",
    "cta",
    "lpHeadline",
    "lpSubHeadline",
    "rationale",
    "guardrailNotes"
  ];

  for (const key of outputKeys) {
    if (parsed[key] !== undefined && parsed[key] !== "") {
      if (key === "decisionTrace" || key === "guardrailNotes") {
        app.outputs[key] = parsed[key];
      } else {
        app.outputs[key] = Array.isArray(parsed[key]) ? parsed[key].join("\n") : parsed[key];
      }
    }
  }
}

async function generate(stepId) {
  app.promptOverrides[app.promptStepId] = els.promptText.value;
  const override = app.promptOverrides[stepId];
  setGenerationState(`Generating ${stepId}...`, "loading");

  const state = currentContext();
  state.currentDraft = app.outputs;

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify({
        step: stepId,
        state,
        systemPromptOverride: override
      })
    });

    const payload = await response.json();

    if (!response.ok || !payload.ok) {
      throw new Error(payload.error || "Generation failed");
    }

    const parsed = payload.parsed ?? {};
    app.latestPromptResult = parsed;
    mergeGenerated(parsed);
    els.apiStatus.textContent = payload.mode === "demo" ? "Demo mode" : `Claude ${payload.model}`;
    renderPromptStudio();
    renderOutput(payload.mode === "demo" ? "Demo draft" : "Claude draft");
  } catch (error) {
    setGenerationState(error.message, "error");
    showToast(error.message);
  }
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 2200);
}

function outputText() {
  const trace = Array.isArray(app.outputs.decisionTrace)
    ? app.outputs.decisionTrace.join(" -> ")
    : app.outputs.decisionTrace || "";

  return [
    `Decision Trace: ${trace}`,
    "",
    `Overlay: ${app.outputs.overlay || ""}`,
    "",
    `Hook: ${app.outputs.hook || ""}`,
    "",
    `Script:\n${app.outputs.script || ""}`,
    "",
    `Scenario:\n${app.outputs.scenario || ""}`,
    "",
    `CTA: ${app.outputs.cta || ""}`,
    "",
    `Landing Page: ${app.outputs.lpHeadline || ""}`,
    app.outputs.lpSubHeadline || ""
  ].join("\n");
}

function downloadJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    state: currentContext(),
    output: app.outputs
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "persona-foundry-ad-package.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

function bindEvents() {
  document.body.addEventListener("click", (event) => {
    const persona = event.target.closest("[data-persona]");
    const angle = event.target.closest("[data-angle]");
    const stage = event.target.closest("[data-stage]");
    const format = event.target.closest("[data-format]");
    const hook = event.target.closest("[data-hook]");
    const mode = event.target.closest("[data-mode]");
    const reroll = event.target.closest("[data-generate-step]");

    if (persona) {
      applyPersonaDefaults(persona.dataset.persona);
      setLocalDraft();
      renderAll();
    }

    if (angle) {
      app.selected.angleId = angle.dataset.angle;
      setLocalDraft();
      renderAll();
    }

    if (stage) {
      app.selected.stageId = stage.dataset.stage;
      setLocalDraft();
      renderAll();
    }

    if (format) {
      app.selected.formatId = format.dataset.format;
      setLocalDraft();
      renderAll();
    }

    if (hook) {
      app.selected.hookFrameworkId = hook.dataset.hook;
      setLocalDraft();
      renderAll();
    }

    if (mode) {
      app.mode = mode.dataset.mode;
      document.body.dataset.mode = app.mode;
      document.querySelectorAll("[data-mode]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.mode === app.mode);
      });
    }

    if (reroll) {
      generate(reroll.dataset.generateStep);
    }
  });

  document.querySelector("#generateFull").addEventListener("click", () => generate("full_ad"));
  document.querySelector("#generatePersona").addEventListener("click", () => generate("persona"));
  document.querySelector("#generateAngle").addEventListener("click", () => generate("angle"));
  document.querySelector("#generateScenario").addEventListener("click", () => generate("scenario"));
  document.querySelector("#generatePromptStep").addEventListener("click", () => generate(app.promptStepId));

  document.querySelector("#resetPrompt").addEventListener("click", () => {
    delete app.promptOverrides[app.promptStepId];
    renderPromptStudio();
    showToast("Prompt reset");
  });

  els.promptSelect.addEventListener("change", () => {
    app.promptOverrides[app.promptStepId] = els.promptText.value;
    app.promptStepId = els.promptSelect.value;
    renderPromptStudio();
  });

  els.promptText.addEventListener("input", () => {
    app.promptOverrides[app.promptStepId] = els.promptText.value;
  });

  els.talentInput.addEventListener("input", () => {
    app.selected.talent = els.talentInput.value;
    setLocalDraft();
  });

  els.productionNote.addEventListener("input", () => {
    app.selected.productionNote = els.productionNote.value;
  });

  document.querySelector("#copyOutput").addEventListener("click", async () => {
    const copied = await copyToClipboard(outputText());
    showToast(copied ? "Output copied" : "Copy blocked");
  });

  document.querySelector("#exportOutput").addEventListener("click", downloadJson);
}

async function init() {
  const [seeds, prompts] = await Promise.all([
    fetch("/data/creative-seeds.json").then((response) => response.json()),
    fetch("/data/prompt-library.json").then((response) => response.json())
  ]);

  app.seeds = seeds;
  app.prompts = prompts;
  document.body.dataset.mode = app.mode;
  applyPersonaDefaults(app.selected.personaId);
  setLocalDraft();
  bindEvents();
  renderAll();
}

init().catch((error) => {
  setGenerationState(error.message, "error");
});
