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
  dirtyIndicator: document.querySelector("#dirty-indicator"),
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

// --- Edit-config view rendering ---

// Refresh the dirty banner + persist the current config. Called after every edit.
function persistEdit() {
  saveDraft();
  refreshDirty();
}

// Update the dedicated dirty indicator without rebuilding any view. This drives
// ONLY #dirty-indicator and never touches #banner, so transient notices/errors
// shown via showBanner are never clobbered by dirty-state changes.
function refreshDirty() {
  if (!els.dirtyIndicator) return;
  if (isDirty()) {
    els.dirtyIndicator.textContent =
      "Unsaved config changes (draft differs from shipped) — use Export config to save them.";
    els.dirtyIndicator.hidden = false;
  } else {
    els.dirtyIndicator.hidden = true;
    els.dirtyIndicator.textContent = "";
  }
}

// Build a unique component id from a base, avoiding existing ids.
function uniqueComponentId() {
  const used = new Set(app.config.components.map((c) => c.id));
  let n = 1;
  while (used.has(`component-${n}`)) n += 1;
  return `component-${n}`;
}

// Build a unique field key, avoiding existing keys.
function uniqueFieldKey() {
  const used = new Set(app.config.outputContract.map((f) => f.key));
  let n = 1;
  while (used.has(`field_${n}`)) n += 1;
  return `field_${n}`;
}

function renderEditView() {
  const root = els.editView;
  if (!root) return;
  root.replaceChildren();

  root.append(
    renderConfigBar(),
    renderComponentsEditor(),
    renderSchemaEditor(),
    renderDefaultsEditor()
  );
}

function renderConfigBar() {
  const exportBtn = el("button", {
    type: "button",
    id: "export-config",
    class: "asb-btn asb-btn-primary",
    text: "Export config",
  });
  exportBtn.addEventListener("click", handleExportConfig);

  const importInput = el("input", {
    type: "file",
    id: "import-config",
    accept: "application/json,.json",
    class: "asb-sr-only",
  });
  importInput.addEventListener("change", handleImportConfig);
  const importLabel = el("label", {
    class: "asb-btn",
    for: "import-config",
    text: "Import config",
  });

  const revertBtn = el("button", {
    type: "button",
    id: "revert-shipped",
    class: "asb-btn",
    text: "Revert to shipped",
  });
  revertBtn.addEventListener("click", () => {
    revertToShipped();
    toast("Reverted to shipped config");
  });

  return el("section", { class: "asb-config-bar" }, [
    el("div", { class: "asb-config-bar-actions" }, [exportBtn, importLabel, importInput, revertBtn]),
  ]);
}

function renderComponentsEditor() {
  const list = el("div", { class: "asb-edit-list" });
  const comps = app.config.components;
  comps.forEach((component, index) => {
    list.append(renderComponentEditorRow(component, index));
  });

  const addBtn = el("button", {
    type: "button",
    class: "asb-btn",
    text: "Add component",
  });
  addBtn.addEventListener("click", () => {
    const assemblerIndex = app.config.components.findIndex((c) => c.isAssembler);
    const newComponent = { id: uniqueComponentId(), title: "New Component", systemPrompt: "" };
    const insertAt = assemblerIndex === -1 ? app.config.components.length : assemblerIndex;
    app.config.components.splice(insertAt, 0, newComponent);
    persistEdit();
    renderEditView();
  });

  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Components" }),
    list,
    el("div", { class: "asb-edit-section-actions" }, [addBtn]),
  ]);
}

function renderComponentEditorRow(component, index) {
  const comps = app.config.components;
  const titleId = `edit-comp-title-${component.id}`;
  const promptId = `edit-comp-prompt-${component.id}`;

  const titleInput = el("input", {
    type: "text",
    id: titleId,
    class: "asb-edit-input",
    value: component.title,
    "aria-label": "Component title",
  });
  titleInput.addEventListener("input", () => {
    component.title = titleInput.value;
    persistEdit();
  });

  const promptArea = el("textarea", {
    id: promptId,
    class: "asb-edit-textarea",
    rows: 4,
    value: component.systemPrompt,
    "aria-label": "Component system prompt",
  });
  promptArea.addEventListener("input", () => {
    component.systemPrompt = promptArea.value;
    persistEdit();
  });

  const upBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "↑",
    "aria-label": "Move component up",
    disabled: index === 0,
  });
  upBtn.addEventListener("click", () => {
    if (index === 0) return;
    [comps[index - 1], comps[index]] = [comps[index], comps[index - 1]];
    persistEdit();
    renderEditView();
  });

  const downBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "↓",
    "aria-label": "Move component down",
    disabled: index === comps.length - 1,
  });
  downBtn.addEventListener("click", () => {
    if (index === comps.length - 1) return;
    [comps[index + 1], comps[index]] = [comps[index], comps[index + 1]];
    persistEdit();
    renderEditView();
  });

  const deleteBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "Delete",
  });
  if (component.isAssembler) {
    deleteBtn.disabled = true;
    deleteBtn.title = "Can't delete the assembler — mark another component as the assembler first";
  } else {
    deleteBtn.addEventListener("click", () => {
      const i = app.config.components.indexOf(component);
      if (i === -1) return;
      app.config.components.splice(i, 1);
      persistEdit();
      renderEditView();
    });
  }

  const badge = component.isAssembler
    ? el("span", { class: "asb-edit-badge", text: "Assembler" })
    : null;

  return el("article", { class: "asb-edit-row", dataset: { id: component.id } }, [
    el("div", { class: "asb-edit-row-head" }, [
      el("label", { class: "asb-sr-only", for: titleId, text: "Component title" }),
      titleInput,
      badge,
      el("div", { class: "asb-edit-row-actions" }, [upBtn, downBtn, deleteBtn]),
    ]),
    el("label", { class: "asb-sr-only", for: promptId, text: "Component system prompt" }),
    promptArea,
  ]);
}

function renderSchemaEditor() {
  const list = el("div", { class: "asb-edit-list" });
  const fields = app.config.outputContract;
  fields.forEach((field) => {
    list.append(renderFieldEditorRow(field));
  });

  const addBtn = el("button", {
    type: "button",
    class: "asb-btn",
    text: "Add field",
  });
  addBtn.addEventListener("click", () => {
    app.config.outputContract.push({ key: uniqueFieldKey(), label: "New Field", description: "" });
    persistEdit();
    renderEditView();
  });

  const section = el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Output schema" }),
    list,
    el("div", { class: "asb-edit-section-actions" }, [addBtn]),
  ]);

  // Seed inline key-warning state on initial render of the schema editor.
  refreshFieldKeyWarnings(section);
  return section;
}

// Recompute the empty/duplicate-key warning state for every field-key input in
// the schema editor, without rebuilding any inputs (so focus/caret is preserved).
// `scope` defaults to the live edit view. Inline feedback only — never blocks
// typing or saveDraft; Export's validateConfig still hard-blocks on these.
function refreshFieldKeyWarnings(scope) {
  const root = scope || els.editView;
  if (!root) return;

  // Count occurrences of each non-empty, trimmed key to detect collisions.
  const counts = new Map();
  for (const field of app.config.outputContract) {
    const k = (field.key || "").trim();
    if (k === "") continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }

  for (const row of root.querySelectorAll(".asb-edit-field-row")) {
    const input = row.querySelector(".asb-edit-field-key-input");
    const warning = row.querySelector(".asb-edit-field-warning");
    if (!input || !warning) continue;
    const raw = input.value;
    const trimmed = raw.trim();
    const invalid = trimmed === "" || (counts.get(trimmed) || 0) > 1;
    if (invalid) {
      input.setAttribute("aria-invalid", "true");
      warning.textContent = "Duplicate or empty key — fix before exporting";
      warning.hidden = false;
    } else {
      input.removeAttribute("aria-invalid");
      warning.textContent = "";
      warning.hidden = true;
    }
  }
}

function renderFieldEditorRow(field) {
  const fields = app.config.outputContract;
  const keyId = `edit-field-key-${field.key}`;
  const labelId = `edit-field-label-${field.key}`;
  const descId = `edit-field-desc-${field.key}`;

  const keyInput = el("input", {
    type: "text",
    id: keyId,
    class: "asb-edit-input asb-edit-field-key-input",
    value: field.key,
    "aria-label": "Field key",
  });
  const keyWarning = el("div", {
    class: "asb-edit-field-warning",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  });
  keyInput.addEventListener("input", () => {
    field.key = keyInput.value;
    persistEdit();
    // Recompute warnings across all rows (this key change may resolve or create
    // a collision elsewhere) without rebuilding inputs, so focus isn't lost.
    refreshFieldKeyWarnings();
  });

  const labelInput = el("input", {
    type: "text",
    id: labelId,
    class: "asb-edit-input",
    value: field.label,
    "aria-label": "Field label",
  });
  labelInput.addEventListener("input", () => {
    field.label = labelInput.value;
    persistEdit();
  });

  const descInput = el("input", {
    type: "text",
    id: descId,
    class: "asb-edit-input",
    value: field.description || "",
    "aria-label": "Field description",
  });
  descInput.addEventListener("input", () => {
    field.description = descInput.value;
    persistEdit();
  });

  const deleteBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "Delete",
  });
  if (fields.length <= 1) {
    deleteBtn.disabled = true;
    deleteBtn.title = "Keep at least one output field";
  } else {
    deleteBtn.addEventListener("click", () => {
      if (app.config.outputContract.length <= 1) return;
      const i = app.config.outputContract.indexOf(field);
      if (i === -1) return;
      app.config.outputContract.splice(i, 1);
      persistEdit();
      renderEditView();
    });
  }

  return el("article", { class: "asb-edit-row asb-edit-field-row", dataset: { key: field.key } }, [
    el("div", { class: "asb-edit-field-inputs" }, [
      el("div", { class: "asb-edit-field-cell" }, [
        el("label", { class: "asb-sr-only", for: keyId, text: "Field key" }),
        el("span", { class: "asb-edit-mini-label", text: "key" }),
        keyInput,
        keyWarning,
      ]),
      el("div", { class: "asb-edit-field-cell" }, [
        el("label", { class: "asb-sr-only", for: labelId, text: "Field label" }),
        el("span", { class: "asb-edit-mini-label", text: "label" }),
        labelInput,
      ]),
      el("div", { class: "asb-edit-field-cell" }, [
        el("label", { class: "asb-sr-only", for: descId, text: "Field description" }),
        el("span", { class: "asb-edit-mini-label", text: "description" }),
        descInput,
      ]),
    ]),
    el("div", { class: "asb-edit-row-actions" }, [deleteBtn]),
  ]);
}

function renderDefaultsEditor() {
  const guardrails = el("textarea", {
    id: "edit-guardrails",
    class: "asb-edit-textarea",
    rows: 6,
    value: app.config.globalGuardrails || "",
    "aria-label": "Global guardrails",
  });
  guardrails.addEventListener("input", () => {
    app.config.globalGuardrails = guardrails.value;
    persistEdit();
  });

  const starterBrief = el("textarea", {
    id: "edit-starter-brief",
    class: "asb-edit-textarea",
    rows: 6,
    value: app.config.starterBrief || "",
    "aria-label": "Starter brief",
  });
  starterBrief.addEventListener("input", () => {
    app.config.starterBrief = starterBrief.value;
    persistEdit();
  });

  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Guardrails & brief defaults" }),
    el("label", { class: "asb-block-label", for: "edit-guardrails", text: "Global guardrails" }),
    guardrails,
    el("label", { class: "asb-block-label", for: "edit-starter-brief", text: "Starter brief" }),
    starterBrief,
  ]);
}

// --- Config bar actions ---

function handleExportConfig() {
  const result = validateConfig(app.config);
  if (!result.ok) {
    showBanner(`Cannot export — invalid config: ${result.errors.join("; ")}`);
    toast("Export blocked: config is invalid");
    return;
  }
  const json = JSON.stringify(app.config, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = el("a", { href: url, download: "prompt-library.json" });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  toast("Exported prompt-library.json");
}

function handleImportConfig(event) {
  const input = event.target;
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    // Reset the input so re-importing the same file fires `change` again.
    input.value = "";
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result));
    } catch {
      showBanner("Import failed — file is not valid JSON");
      toast("Import failed: invalid JSON");
      return;
    }
    const result = validateConfig(parsed);
    if (!result.ok) {
      showBanner(`Import failed — invalid config: ${result.errors.join("; ")}`);
      toast("Import failed: config is invalid");
      return;
    }
    app.config = parsed;
    saveDraft();
    render();
    toast("Config imported");
  };
  reader.onerror = () => {
    input.value = "";
    showBanner("Import failed — could not read file");
    toast("Import failed: could not read file");
  };
  reader.readAsText(file);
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
    if (isBuild) {
      els.editView.replaceChildren();
    } else {
      renderEditView();
    }
  }

  if (els.modeToggle) {
    els.modeToggle.textContent = isBuild ? "Switch to Edit" : "Switch to Build";
  }

  // Surface unsaved-config state via the dedicated dirty indicator when dirty.
  refreshDirty();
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
