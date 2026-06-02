import { validateConfig, mergeDraft, assemblerOf, DEFAULT_CONFIG } from "./lib/config.mjs";

const DRAFT_KEY = "asb.draft";

// Central application state. config = effective config (shipped + draft merge);
// shipped = pristine shipped config (for dirty-check + revert); runtime = transient
// generation state that is NEVER persisted to localStorage.
const app = {
  config: null,
  shipped: null,
  runtime: { brief: "", outputs: {}, finalFields: {} },
  mode: "build",
};

// --- DOM refs ---
const els = {
  banner: document.querySelector("#banner"),
  buildView: document.querySelector("#build-view"),
  editView: document.querySelector("#edit-view"),
  modeToggle: document.querySelector("#mode-toggle"),
};

// --- Banner helpers ---
function showBanner(message) {
  if (!els.banner) return;
  els.banner.textContent = message;
  els.banner.hidden = false;
}

// --- Persistence + state helpers (implemented now, used by later tasks) ---

// Persist ONLY the config (not runtime) as the saved draft.
function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(app.config));
  } catch {
    // localStorage may be unavailable (private mode / quota); non-fatal.
  }
}

function isDirty() {
  return JSON.stringify(app.config) !== JSON.stringify(app.shipped);
}

function revertToShipped() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore storage failures
  }
  app.config = structuredClone(app.shipped);
  render();
}

// --- Small DOM helpers ---
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

let toastTimer = null;
function toast(message) {
  let node = document.querySelector("#toast");
  if (!node) {
    node = el("div", { id: "toast", class: "toast", role: "status", "aria-live": "polite" });
    document.body.append(node);
  }
  node.textContent = message;
  node.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("is-visible"), 2200);
}

// --- Pipeline helpers ---

// All non-assembler components, in array order (the pipeline).
function nonAssemblerComponents() {
  return app.config.components.filter((c) => !c.isAssembler);
}

function hasOutput(id) {
  return typeof app.runtime.outputs[id] === "string" && app.runtime.outputs[id].trim() !== "";
}

// All components EARLIER in array order than `id` with non-empty output -> {title,text}.
function outputsBefore(id) {
  const comps = app.config.components;
  const idx = comps.findIndex((c) => c.id === id);
  const result = [];
  for (let i = 0; i < idx; i++) {
    const c = comps[i];
    if (c.isAssembler) continue;
    if (hasOutput(c.id)) result.push({ title: c.title, text: app.runtime.outputs[c.id] });
  }
  return result;
}

// Every non-assembler component with non-empty output -> {title,text}.
function allOutputs() {
  return nonAssemblerComponents()
    .filter((c) => hasOutput(c.id))
    .map((c) => ({ title: c.title, text: app.runtime.outputs[c.id] }));
}

async function callGenerate(payload) {
  const response = await fetch("/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!data || data.ok !== true) {
    const message = (data && (data.error || data.detail)) || `Request failed (HTTP ${response.status})`;
    throw new Error(typeof message === "string" ? message : "Request failed");
  }
  return data;
}

// --- Build view rendering ---
// Rebuilds #build-view from config. ALWAYS seeds values from app.runtime (the source
// of truth, since every edit writes to runtime first), so re-renders never clobber work.
function renderBuildView() {
  const root = els.buildView;
  if (!root) return;
  root.replaceChildren();

  // Brief
  const brief = el("textarea", {
    id: "brief",
    class: "asb-brief-input",
    rows: 5,
    value: app.runtime.brief || "",
    "aria-label": "Creative brief",
  });
  brief.addEventListener("input", () => {
    app.runtime.brief = brief.value;
  });
  const briefBlock = el("section", { class: "asb-brief" }, [
    el("label", { class: "asb-block-label", for: "brief", text: "Brief" }),
    brief,
  ]);

  // Pipeline of non-assembler components
  const pipeline = el("section", { id: "pipeline", class: "asb-pipeline" });
  for (const component of nonAssemblerComponents()) {
    pipeline.append(renderComponentCard(component));
  }

  // Final panel (assemble + fields + bulk actions)
  const fields = el("div", { id: "fields", class: "asb-fields" });
  for (const field of app.config.outputContract) {
    fields.append(renderField(field));
  }

  const assembleBtn = el("button", {
    type: "button",
    id: "assemble",
    class: "asb-btn asb-btn-primary",
    text: "Assemble full ad",
  });
  assembleBtn.addEventListener("click", () => handleAssemble(assembleBtn));

  const assembleRaw = el("div", { id: "assemble-raw", class: "asb-assemble-raw", hidden: true });

  const copyAll = el("button", { type: "button", id: "copy-all", class: "asb-btn", text: "Copy all" });
  copyAll.addEventListener("click", handleCopyAll);

  const exportBrief = el("button", {
    type: "button",
    id: "export-brief",
    class: "asb-btn",
    text: "Export brief (.md)",
  });
  exportBrief.addEventListener("click", handleExportBrief);

  const finalPanel = el("section", { id: "final-panel", class: "asb-final" }, [
    el("div", { class: "asb-final-head" }, [
      el("h2", { class: "asb-block-label", text: "Final ad fields" }),
      assembleBtn,
    ]),
    assembleRaw,
    fields,
    el("div", { class: "asb-final-actions" }, [copyAll, exportBrief]),
  ]);

  root.append(briefBlock, pipeline, finalPanel);
}

function renderComponentCard(component) {
  const card = el("article", { class: "component-card", dataset: { id: component.id } });

  const generateBtn = el("button", {
    type: "button",
    class: "generate asb-btn asb-btn-primary",
    text: "Generate",
  });

  const status = el("div", { class: "asb-card-status", role: "status", "aria-live": "polite", hidden: true });

  const outputId = `output-${component.id}`;
  const output = el("textarea", {
    class: "output",
    id: outputId,
    rows: 6,
    value: app.runtime.outputs[component.id] || "",
    "aria-label": `${component.title} output`,
  });
  output.addEventListener("input", () => {
    app.runtime.outputs[component.id] = output.value;
  });

  generateBtn.addEventListener("click", () =>
    handleGenerate(component, { card, generateBtn, status, output })
  );

  card.append(
    el("div", { class: "asb-card-head" }, [
      el("h3", { class: "asb-card-title", text: component.title }),
      generateBtn,
    ]),
    status,
    el("label", { class: "asb-sr-only", for: outputId, text: `${component.title} output` }),
    output
  );
  return card;
}

function renderField(field) {
  const fieldEl = el("div", { class: "field", dataset: { key: field.key } });
  const valueId = `field-${field.key}`;

  const value = el("textarea", {
    class: "field-value",
    id: valueId,
    rows: 2,
    value: app.runtime.finalFields[field.key] || "",
    "aria-label": field.label,
  });
  value.addEventListener("input", () => {
    app.runtime.finalFields[field.key] = value.value;
  });

  const copyBtn = el("button", { type: "button", class: "copy asb-btn asb-btn-mini", text: "Copy" });
  copyBtn.addEventListener("click", () => {
    copyText(app.runtime.finalFields[field.key] || value.value || "");
  });

  const rerollBtn = el("button", { type: "button", class: "reroll asb-btn asb-btn-mini", text: "Reroll" });
  rerollBtn.addEventListener("click", () => handleReroll(field, { value, rerollBtn }));

  fieldEl.append(
    el("div", { class: "field-head" }, [
      el("label", { class: "field-label", for: valueId, text: field.label }),
      el("div", { class: "field-actions" }, [copyBtn, rerollBtn]),
    ]),
    value
  );
  return fieldEl;
}

// --- Actions ---

async function handleGenerate(component, refs) {
  const { generateBtn, status, output } = refs;
  generateBtn.disabled = true;
  generateBtn.classList.add("is-pending");
  const prevLabel = generateBtn.textContent;
  generateBtn.textContent = "Generating…";
  status.hidden = false;
  status.classList.remove("is-error");
  status.replaceChildren(document.createTextNode("Generating…"));

  try {
    const data = await callGenerate({
      system: component.systemPrompt,
      context: {
        guardrails: app.config.globalGuardrails,
        brief: app.runtime.brief,
        priorOutputs: outputsBefore(component.id),
      },
    });
    const text = typeof data.text === "string" ? data.text : "";
    app.runtime.outputs[component.id] = text;
    output.value = text;
    status.hidden = true;
    status.replaceChildren();
  } catch (error) {
    status.hidden = false;
    status.classList.add("is-error");
    const retry = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Retry" });
    retry.addEventListener("click", () => handleGenerate(component, refs));
    status.replaceChildren(el("span", { text: `Error: ${error.message} ` }), retry);
  } finally {
    generateBtn.disabled = false;
    generateBtn.classList.remove("is-pending");
    generateBtn.textContent = prevLabel;
  }
}

async function handleAssemble(button) {
  const assembler = assemblerOf(app.config);
  if (!assembler) return;
  const rawBox = document.querySelector("#assemble-raw");
  button.disabled = true;
  const prevLabel = button.textContent;
  button.textContent = "Assembling…";

  try {
    const data = await callGenerate({
      system: assembler.systemPrompt,
      context: {
        guardrails: app.config.globalGuardrails,
        brief: app.runtime.brief,
        priorOutputs: allOutputs(),
      },
      fields: app.config.outputContract,
    });

    if (data.parsed && typeof data.parsed === "object") {
      if (rawBox) {
        rawBox.hidden = true;
        rawBox.replaceChildren();
      }
      applyParsedToFields(data.parsed, { clearMissing: true });
    } else {
      // Couldn't parse into fields: show raw output with a visible notice.
      if (rawBox) {
        rawBox.hidden = false;
        rawBox.replaceChildren(
          el("p", { class: "asb-raw-notice", text: "Couldn't parse into fields — showing raw output." }),
          el("pre", { class: "asb-raw-text", text: typeof data.text === "string" ? data.text : "" })
        );
      }
    }
  } catch (error) {
    if (rawBox) {
      rawBox.hidden = false;
      const retry = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Retry" });
      retry.addEventListener("click", () => handleAssemble(button));
      rawBox.replaceChildren(
        el("p", { class: "asb-raw-notice is-error", text: `Assemble failed: ${error.message} ` }),
        retry
      );
    }
  } finally {
    button.disabled = false;
    button.textContent = prevLabel;
  }
}

// Fill field value boxes + runtime from parsed. With { clearMissing: true } (full
// assemble) every outputContract field is set to its parsed value or cleared to ""
// when absent; otherwise keys missing from parsed are left untouched.
function applyParsedToFields(parsed, { clearMissing = false } = {}) {
  for (const field of app.config.outputContract) {
    const present = field.key in parsed;
    if (!present && !clearMissing) continue;
    let text = "";
    if (present) {
      const raw = parsed[field.key];
      text = typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
    }
    app.runtime.finalFields[field.key] = text;
    const box = document.querySelector(`.field[data-key="${cssEscape(field.key)}"] .field-value`);
    if (box) box.value = text;
  }
}

async function handleReroll(field, refs) {
  const { value, rerollBtn } = refs;
  const assembler = assemblerOf(app.config);
  if (!assembler) return;
  rerollBtn.disabled = true;
  const prevLabel = rerollBtn.textContent;
  rerollBtn.textContent = "…";

  try {
    const data = await callGenerate({
      system: assembler.systemPrompt,
      context: {
        guardrails: app.config.globalGuardrails,
        brief: app.runtime.brief,
        priorOutputs: allOutputs(),
      },
      fields: [field],
    });
    if (data.parsed && typeof data.parsed === "object" && field.key in data.parsed) {
      const raw = data.parsed[field.key];
      const text = typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
      app.runtime.finalFields[field.key] = text;
      value.value = text;
    } else {
      toast(`Reroll: no value returned for ${field.label}`);
    }
  } catch (error) {
    toast(`Reroll failed: ${error.message}`);
  } finally {
    rerollBtn.disabled = false;
    rerollBtn.textContent = prevLabel;
  }
}

async function copyText(text) {
  if (!text || text.trim() === "") {
    toast("Nothing to copy");
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied to clipboard");
  } catch {
    toast("Copy failed");
  }
}

function handleCopyAll() {
  const parts = [];
  for (const field of app.config.outputContract) {
    const value = app.runtime.finalFields[field.key];
    if (value && value.trim() !== "") parts.push(`${field.label}:\n${value}\n\n`);
  }
  copyText(parts.join(""));
}

function handleExportBrief() {
  let markdown = "";
  for (const field of app.config.outputContract) {
    const value = app.runtime.finalFields[field.key];
    if (value && value.trim() !== "") markdown += `# ${field.label}\n\n${value}\n\n`;
  }
  if (markdown.trim() === "") {
    toast("Nothing to export yet");
    return;
  }
  const blob = new Blob([markdown], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const anchor = el("a", { href: url, download: "ad-brief.md" });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

// Minimal CSS.escape fallback for attribute selectors built from field keys.
function cssEscape(value) {
  if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
  return String(value).replace(/["\\\]]/g, "\\$&");
}

// --- Render: shell + mode toggle ---
function render() {
  const isBuild = app.mode === "build";

  if (els.buildView) {
    els.buildView.hidden = !isBuild;
    if (isBuild) {
      renderBuildView();
    } else {
      els.buildView.replaceChildren();
    }
  }
  if (els.editView) {
    els.editView.hidden = isBuild;
    // Placeholder content; the real Edit editors arrive in Task 7.
    els.editView.textContent = "Edit view — implemented in Task 7";
  }

  if (els.modeToggle) {
    els.modeToggle.textContent = isBuild ? "Switch to Edit" : "Switch to Build";
  }

  // Surface unsaved-config state via the banner when dirty.
  if (els.banner) {
    if (isDirty()) {
      els.banner.textContent = "Unsaved config changes (draft differs from shipped)";
      els.banner.hidden = false;
    } else if (els.banner.textContent === "Unsaved config changes (draft differs from shipped)") {
      // Only auto-clear the dirty message; leave startup notices intact.
      els.banner.hidden = true;
      els.banner.textContent = "";
    }
  }
}

function bindEvents() {
  if (els.modeToggle) {
    els.modeToggle.addEventListener("click", () => {
      app.mode = app.mode === "build" ? "edit" : "build";
      render();
    });
  }
}

// --- Startup: load shipped config + draft, build state, render ---
async function init() {
  let shipped;
  try {
    const response = await fetch("/data/prompt-library.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    shipped = await response.json();
  } catch {
    shipped = structuredClone(DEFAULT_CONFIG);
    showBanner("Could not load shipped config; using built-in defaults.");
  }

  // Guard against a malformed shipped file: fall back to built-in defaults.
  if (!validateConfig(shipped).ok) {
    shipped = structuredClone(DEFAULT_CONFIG);
    showBanner("Shipped config invalid — using built-in defaults");
  }

  // Read any saved draft; tolerate corruption by clearing it.
  let draft = null;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) draft = JSON.parse(raw);
  } catch {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore storage failures
    }
    showBanner("Saved draft was corrupted and has been cleared");
    draft = null;
  }

  app.shipped = shipped;

  // Merge the draft, but discard it if the result fails validation (corrupt or
  // hand-edited draft). Leave the draft key in place so the user can fix it.
  let candidate = draft ? mergeDraft(shipped, draft) : structuredClone(shipped);
  if (draft && !validateConfig(candidate).ok) {
    candidate = structuredClone(shipped);
    showBanner("Saved draft was invalid and has been ignored");
  }
  app.config = candidate;
  app.runtime = {
    brief: app.config.starterBrief || "",
    outputs: {}, // componentId -> generated text
    finalFields: {}, // fieldKey -> value
  };
  app.mode = "build";

  bindEvents();
  render();
}

init();

// Temporary global handle for verification; a later task may remove it.
window.__asb = app;
