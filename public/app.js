import { validateConfig, mergeDraft, DEFAULT_CONFIG } from "./lib/config.mjs";

const DRAFT_KEY = "asb.draft";

// Central application state. config = effective config (shipped + draft merge);
// shipped = pristine shipped config (for dirty-check + revert); runtime = transient
// generation state that is NEVER persisted to localStorage.
const app = {
  config: null,
  shipped: null,
  // selections: sectionId -> selected option label; notes: free-text brief;
  // fields: outputContract key -> generated/edited value. Initialized once in init().
  runtime: { selections: {}, notes: "", fields: {} },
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

// --- Persistence + state helpers ---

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

// --- Generate helpers ---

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

// True only when every input section has a non-empty selection.
function allSectionsSelected() {
  return app.config.inputSections.every((s) => {
    const v = app.runtime.selections[s.id];
    return typeof v === "string" && v !== "";
  });
}

// Build priorOutputs ({title,text}) from the current dropdown selections.
function selectionPriorOutputs() {
  return app.config.inputSections.map((s) => {
    const label = app.runtime.selections[s.id];
    const opt = (s.options || []).find((o) => o.label === label);
    return { title: s.title, text: label + (opt && opt.detail ? " — " + opt.detail : "") };
  });
}

// --- Hooks helpers ---

// priorOutputs ({title,text}) from ONLY the currently-selected dropdowns (hooks
// generation tolerates partial selection, unlike full-ad assembly).
function selectedPriorOutputs() {
  return app.config.inputSections
    .filter((s) => app.runtime.selections[s.id])
    .map((s) => {
      const label = app.runtime.selections[s.id];
      const opt = (s.options || []).find((o) => o.label === label);
      return { title: s.title, text: label + (opt && opt.detail ? " — " + opt.detail : "") };
    });
}

// Hooks can generate when persona is chosen (if a persona section exists), else
// when any one section is selected.
function hooksReady() {
  if (app.config.inputSections.some((s) => s.id === "persona")) return !!app.runtime.selections.persona;
  return app.config.inputSections.some((s) => app.runtime.selections[s.id]);
}

// Parse free-form model text into a clean, de-duplicated list of hooks: split on
// lines, strip numbering/bullets and wrapping quotes, drop blanks + case-dupes.
function splitHooks(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").replace(/^["“']+|["”']+$/g, "").trim())
    .filter(Boolean)
    .filter((l, i, a) => a.findIndex((x) => x.toLowerCase() === l.toLowerCase()) === i);
}

// Demo-mode stand-in: relay returns a single [demo] line without `fields`, so we
// synthesize a believable list locally instead.
function synthesizeDemoHooks(count, offset = 0) {
  const seg = app.runtime.selections.persona || "Your Audience";
  return Array.from({ length: count }, (_, i) => `[demo] ${seg}? Hook variant ${offset + i + 1}`);
}

// --- Build view rendering (Generate mode) ---
// Rebuilds #build-view from config. ALWAYS seeds values from app.runtime (the source
// of truth, since every edit writes to runtime first), so re-renders never clobber work.
function renderBuildView() {
  const root = els.buildView;
  if (!root) return;
  root.replaceChildren();

  // Dropdown inputs, one per inputSection (array order).
  const inputs = el("section", { id: "inputs", class: "asb-inputs" });
  for (const section of app.config.inputSections) {
    inputs.append(renderSectionSelect(section));
  }

  // Additional notes
  const notes = el("textarea", {
    id: "notes",
    class: "asb-brief-input",
    rows: 4,
    value: app.runtime.notes || "",
    "aria-label": "Describe the ad you're building",
    placeholder: "Short write-up: what's the ad, the offer, the angle, any must-include details…",
  });
  notes.addEventListener("input", () => {
    app.runtime.notes = notes.value;
  });
  const notesBlock = el("section", { class: "asb-brief" }, [
    el("label", { class: "asb-block-label", for: "notes", text: "Describe the ad you're building" }),
    notes,
  ]);

  // Generate button — disabled until every section is selected.
  const generateBtn = el("button", {
    type: "button",
    id: "generate-ad",
    class: "asb-btn asb-btn-primary",
    text: "Generate Full Ad",
  });
  generateBtn.disabled = !allSectionsSelected();
  generateBtn.addEventListener("click", () => handleGenerateAd(generateBtn));

  const genStatus = el("div", {
    id: "generate-status",
    class: "asb-card-status",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  });

  // Final panel: fields + raw fallback + bulk actions.
  const fields = el("div", { id: "fields", class: "asb-fields" });
  for (const field of app.config.outputContract) {
    fields.append(renderField(field));
  }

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
    el("div", { class: "asb-final-head" }, [el("h2", { class: "asb-block-label", text: "Final ad fields" })]),
    assembleRaw,
    fields,
    el("div", { class: "asb-final-actions" }, [copyAll, exportBrief]),
  ]);

  // Output sub-toggle: Full Ad | Hooks. Inputs + notes stay above, always shown.
  const subToggle = renderOutputSubToggle();

  root.append(inputs, notesBlock, subToggle);

  if (app.runtime.outputTab === "hooks") {
    const generateHooksBtn = el("button", {
      type: "button",
      id: "generate-hooks",
      class: "asb-btn asb-btn-primary",
      text: "Generate Hooks",
    });
    generateHooksBtn.disabled = !hooksReady();
    generateHooksBtn.addEventListener("click", () => handleGenerateHooks(generateHooksBtn, { append: false }));
    root.append(el("div", { class: "asb-generate-bar" }, [generateHooksBtn]), renderHooksPanel());
  } else {
    root.append(el("div", { class: "asb-generate-bar" }, [generateBtn]), genStatus, finalPanel);
  }
}

// Full Ad | Hooks sub-toggle. Active button reflects app.runtime.outputTab and
// gets aria-pressed + an active class; clicking re-renders the build view.
function renderOutputSubToggle() {
  const makeTab = (tab, label) => {
    const active = app.runtime.outputTab === tab;
    const btn = el("button", {
      type: "button",
      class: "asb-subtoggle-btn" + (active ? " is-active" : ""),
      text: label,
      "aria-pressed": active ? "true" : "false",
    });
    btn.addEventListener("click", () => {
      if (app.runtime.outputTab === tab) return;
      app.runtime.outputTab = tab;
      renderBuildView();
    });
    return btn;
  };
  return el(
    "div",
    { id: "output-subtoggle", class: "asb-subtoggle", role: "group", "aria-label": "Output type" },
    [makeTab("ad", "Full Ad"), makeTab("hooks", "Hooks")]
  );
}

// A labeled <select> for one input section. First option is a disabled placeholder.
function renderSectionSelect(section) {
  const selectId = `select-${section.id}`;
  const current = app.runtime.selections[section.id] || "";

  const placeholder = el("option", { value: "", text: "Select…", disabled: true });
  if (current === "") placeholder.selected = true;

  const options = [placeholder];
  for (const opt of section.options || []) {
    const o = el("option", { value: opt.label, text: opt.label });
    if (opt.label === current) o.selected = true;
    options.push(o);
  }

  const select = el("select", {
    id: selectId,
    class: "asb-select",
    dataset: { section: section.id },
    "aria-label": section.title,
  }, options);

  // Helper text showing the selected option's detail.
  const helper = el("p", { class: "asb-select-helper", role: "note" });
  const setHelper = (label) => {
    const opt = (section.options || []).find((o) => o.label === label);
    helper.textContent = opt && opt.detail ? opt.detail : "";
    helper.hidden = !(opt && opt.detail);
  };
  setHelper(current);

  select.addEventListener("change", () => {
    app.runtime.selections[section.id] = select.value;
    setHelper(select.value);
    const generateBtn = document.querySelector("#generate-ad");
    if (generateBtn) generateBtn.disabled = !allSectionsSelected();
    const hooksBtn = document.querySelector("#generate-hooks");
    if (hooksBtn) hooksBtn.disabled = !hooksReady();
    const hooksMoreBtn = document.querySelector("#hooks-more");
    if (hooksMoreBtn) hooksMoreBtn.disabled = !hooksReady();
  });

  return el("div", { class: "asb-input-group" }, [
    el("label", { class: "asb-block-label", for: selectId, text: section.title }),
    select,
    helper,
  ]);
}

function renderField(field) {
  const fieldEl = el("div", { class: "field", dataset: { key: field.key } });
  const valueId = `field-${field.key}`;

  const value = el("textarea", {
    class: "field-value",
    id: valueId,
    rows: 2,
    value: app.runtime.fields[field.key] || "",
    "aria-label": field.label,
  });
  value.addEventListener("input", () => {
    app.runtime.fields[field.key] = value.value;
  });

  const copyBtn = el("button", { type: "button", class: "copy asb-btn asb-btn-mini", text: "Copy" });
  copyBtn.addEventListener("click", () => {
    copyText(app.runtime.fields[field.key] || value.value || "");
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

async function handleGenerateAd(button) {
  if (!allSectionsSelected()) return;
  const status = document.querySelector("#generate-status");
  const rawBox = document.querySelector("#assemble-raw");
  button.disabled = true;
  button.classList.add("is-pending");
  const prevLabel = button.textContent;
  button.textContent = "Generating…";
  if (status) {
    status.hidden = false;
    status.classList.remove("is-error");
    status.replaceChildren(document.createTextNode("Generating full ad…"));
  }

  try {
    const data = await callGenerate({
      system: app.config.assemblerPrompt,
      context: {
        guardrails: app.config.globalGuardrails,
        brief: app.runtime.notes,
        priorOutputs: selectionPriorOutputs(),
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
    if (status) {
      status.hidden = true;
      status.replaceChildren();
    }
  } catch (error) {
    // Inline error + Retry. Don't lose other state.
    if (status) {
      status.hidden = false;
      status.classList.add("is-error");
      const retry = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Retry" });
      retry.addEventListener("click", () => handleGenerateAd(button));
      status.replaceChildren(el("span", { text: `Error: ${error.message} ` }), retry);
    }
  } finally {
    button.disabled = !allSectionsSelected();
    button.classList.remove("is-pending");
    button.textContent = prevLabel;
  }
}

// Fill field value boxes + runtime from parsed. With { clearMissing: true } (full
// generate) every outputContract field is set to its parsed value or cleared to ""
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
    app.runtime.fields[field.key] = text;
    const box = document.querySelector(`.field[data-key="${cssEscape(field.key)}"] .field-value`);
    if (box) box.value = text;
  }
}

async function handleReroll(field, refs) {
  const { value, rerollBtn } = refs;
  if (!allSectionsSelected()) {
    toast("Select every dropdown before rerolling");
    return;
  }
  rerollBtn.disabled = true;
  const prevLabel = rerollBtn.textContent;
  rerollBtn.textContent = "…";

  try {
    const data = await callGenerate({
      system: app.config.assemblerPrompt,
      context: {
        guardrails: app.config.globalGuardrails,
        brief: app.runtime.notes,
        priorOutputs: selectionPriorOutputs(),
      },
      fields: [field],
    });
    if (data.parsed && typeof data.parsed === "object" && field.key in data.parsed) {
      const raw = data.parsed[field.key];
      const text = typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
      app.runtime.fields[field.key] = text;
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
    const value = app.runtime.fields[field.key];
    if (value && value.trim() !== "") parts.push(`${field.label}:\n${value}\n\n`);
  }
  copyText(parts.join(""));
}

function handleExportBrief() {
  let markdown = "";
  for (const field of app.config.outputContract) {
    const value = app.runtime.fields[field.key];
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

// --- Hooks panel + generation ---

// Build #hooks-panel from app.runtime.hooks (source of truth, survives re-render).
function renderHooksPanel() {
  const list = el("div", { id: "hooks-list", class: "asb-hooks-list" });
  if (app.runtime.hooks.length === 0) {
    list.append(el("p", { class: "asb-hooks-empty", text: "No hooks yet — generate a batch to get started." }));
  } else {
    app.runtime.hooks.forEach((hook) => {
      const copyBtn = el("button", {
        type: "button",
        class: "copy asb-btn asb-btn-mini",
        text: "Copy",
        "aria-label": `Copy hook: ${hook}`,
      });
      copyBtn.addEventListener("click", () => copyText(hook));
      list.append(
        el("div", { class: "hook-row" }, [
          el("span", { class: "hook-text", text: hook }),
          copyBtn,
        ])
      );
    });
  }

  const moreBtn = el("button", {
    type: "button",
    id: "hooks-more",
    class: "asb-btn",
    text: "Generate more",
  });
  moreBtn.disabled = !hooksReady();
  moreBtn.addEventListener("click", () => handleGenerateHooks(moreBtn, { append: true }));

  const copyAllBtn = el("button", { type: "button", id: "hooks-copy-all", class: "asb-btn", text: "Copy all" });
  copyAllBtn.addEventListener("click", () => {
    if (app.runtime.hooks.length === 0) {
      toast("No hooks yet");
      return;
    }
    copyText(app.runtime.hooks.join("\n"));
  });

  const exportBtn = el("button", { type: "button", id: "hooks-export", class: "asb-btn", text: "Export (.md)" });
  exportBtn.addEventListener("click", () => {
    if (app.runtime.hooks.length === 0) {
      toast("No hooks yet");
      return;
    }
    const markdown = app.runtime.hooks.map((h) => `- ${h}`).join("\n") + "\n";
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const anchor = el("a", { href: url, download: "image-ad-hooks.md" });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  });

  const clearBtn = el("button", { type: "button", id: "hooks-clear", class: "asb-btn", text: "Clear" });
  clearBtn.addEventListener("click", () => {
    app.runtime.hooks = [];
    renderBuildView();
  });

  const status = el("div", {
    id: "hooks-status",
    class: "asb-card-status",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  });

  return el("section", { id: "hooks-panel", class: "asb-hooks" }, [
    el("div", { class: "asb-final-head" }, [el("h2", { class: "asb-block-label", text: "Image-ad hooks" })]),
    list,
    el("div", { class: "asb-hooks-actions" }, [moreBtn, copyAllBtn, exportBtn, clearBtn]),
    status,
  ]);
}

// Generate a batch of hooks via the relay (no `fields` → free-form text).
// append:false replaces the list; append:true merges de-duped new hooks.
async function handleGenerateHooks(button, { append }) {
  if (!hooksReady()) return;
  const status = document.querySelector("#hooks-status");
  const prevLabel = button.textContent;
  button.disabled = true;
  button.textContent = "Generating…";
  if (status) {
    status.hidden = true;
    status.classList.remove("is-error");
    status.replaceChildren();
  }

  const count = Math.max(1, app.config.hookCount || 10);
  const system = app.config.hookPrompt + "\n\nGenerate exactly " + count + " hooks.";

  try {
    const data = await callGenerate({
      system,
      context: {
        guardrails: app.config.globalGuardrails,
        brief: app.runtime.notes,
        priorOutputs: selectedPriorOutputs(),
      },
    });
    const fresh = data.mode === "demo" ? synthesizeDemoHooks(count, append ? app.runtime.hooks.length : 0) : splitHooks(data.text);
    app.runtime.hooks = append
      ? [
          ...app.runtime.hooks,
          ...fresh.filter((h) => !app.runtime.hooks.some((x) => x.toLowerCase() === h.toLowerCase())),
        ]
      : fresh;
    renderBuildView(); // rebuilds the panel (and button) from runtime.hooks
  } catch (error) {
    // Inline error + Retry. renderBuildView did NOT run, so restore in finally.
    if (status) {
      status.hidden = false;
      status.classList.add("is-error");
      const retry = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Retry" });
      retry.addEventListener("click", () => handleGenerateHooks(button, { append }));
      status.replaceChildren(el("span", { text: `Error: ${error.message} ` }), retry);
    }
  } finally {
    // Only meaningful on the error path; on success the node was replaced.
    button.disabled = !hooksReady();
    button.textContent = prevLabel;
  }
}

// Minimal CSS.escape fallback for attribute selectors built from field keys.
function cssEscape(value) {
  if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
  return String(value).replace(/["\\\]]/g, "\\$&");
}

// --- Edit-config view rendering ---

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

// Persist the current config draft and refresh the dirty indicator, without
// rebuilding any view (so focus/caret is preserved during text edits).
function persistEdit() {
  saveDraft();
  refreshDirty();
}

// Build a unique section id from a base slug, avoiding collisions with existing
// section ids (validateConfig rejects duplicate ids).
function uniqueSectionId() {
  const used = new Set(app.config.inputSections.map((s) => s.id));
  let n = 1;
  while (used.has(`section-${n}`)) n += 1;
  return `section-${n}`;
}

// Build a unique field key, avoiding collisions with existing output keys.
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
    renderSectionsEditor(),
    renderAssemblerEditor(),
    renderHookEditor(),
    renderOutputContractEditor(),
    renderGuardrailsEditor()
  );
}

// --- Config bar: export / import / revert ---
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
  const importLabel = el("label", { class: "asb-btn", for: "import-config", text: "Import config" });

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

// --- Sections + options editor ---
function renderSectionsEditor() {
  const list = el("div", { class: "asb-edit-list" });
  const sections = app.config.inputSections;
  sections.forEach((section, index) => {
    list.append(renderSectionEditorRow(section, index));
  });

  const addBtn = el("button", { type: "button", class: "asb-btn", text: "Add section" });
  addBtn.addEventListener("click", () => {
    app.config.inputSections.push({
      id: uniqueSectionId(),
      title: "New Section",
      options: [{ label: "Option 1", detail: "" }],
    });
    persistEdit();
    renderEditView();
  });

  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Input sections" }),
    list,
    el("div", { class: "asb-edit-section-actions" }, [addBtn]),
  ]);
}

function renderSectionEditorRow(section, index) {
  const sections = app.config.inputSections;
  const titleId = `edit-section-title-${section.id}`;

  const titleInput = el("input", {
    type: "text",
    id: titleId,
    class: "asb-edit-input",
    value: section.title,
    "aria-label": "Section title",
  });
  titleInput.addEventListener("input", () => {
    section.title = titleInput.value;
    persistEdit();
  });

  // Reorder ↑/↓ — swap with neighbor in the inputSections array.
  const upBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "↑",
    "aria-label": "Move section up",
  });
  if (index === 0) {
    upBtn.disabled = true;
  } else {
    upBtn.addEventListener("click", () => {
      const i = sections.indexOf(section);
      if (i <= 0) return;
      [sections[i - 1], sections[i]] = [sections[i], sections[i - 1]];
      persistEdit();
      renderEditView();
    });
  }

  const downBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "↓",
    "aria-label": "Move section down",
  });
  if (index === sections.length - 1) {
    downBtn.disabled = true;
  } else {
    downBtn.addEventListener("click", () => {
      const i = sections.indexOf(section);
      if (i === -1 || i >= sections.length - 1) return;
      [sections[i + 1], sections[i]] = [sections[i], sections[i + 1]];
      persistEdit();
      renderEditView();
    });
  }

  const deleteBtn = el("button", {
    type: "button",
    class: "asb-btn asb-btn-mini",
    text: "Delete section",
  });
  if (sections.length <= 1) {
    deleteBtn.disabled = true;
    deleteBtn.title = "Keep at least one section";
  } else {
    deleteBtn.addEventListener("click", () => {
      if (app.config.inputSections.length <= 1) return;
      const i = app.config.inputSections.indexOf(section);
      if (i === -1) return;
      app.config.inputSections.splice(i, 1);
      persistEdit();
      renderEditView();
    });
  }

  const optionsList = el("div", { class: "asb-edit-options" });
  section.options.forEach((option) => {
    optionsList.append(renderOptionEditorRow(section, option));
  });

  const addOptionBtn = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Add option" });
  addOptionBtn.addEventListener("click", () => {
    section.options.push({ label: "New Option", detail: "" });
    persistEdit();
    renderEditView();
  });

  const row = el(
    "article",
    { class: "asb-edit-row asb-edit-section-row", dataset: { section: section.id } },
    [
      el("div", { class: "asb-edit-row-head" }, [
        el("label", { class: "asb-sr-only", for: titleId, text: "Section title" }),
        titleInput,
        el("div", { class: "asb-edit-row-actions" }, [upBtn, downBtn, deleteBtn]),
      ]),
      el("span", { class: "asb-edit-mini-label", text: "options" }),
      optionsList,
      el("div", { class: "asb-edit-section-actions" }, [addOptionBtn]),
    ]
  );

  // Seed inline label-warning state for this section's options.
  refreshOptionLabelWarnings(section, row);
  return row;
}

function renderOptionEditorRow(section, option) {
  const labelInput = el("input", {
    type: "text",
    class: "asb-edit-input asb-edit-option-label-input",
    value: option.label,
    "aria-label": "Option label",
  });
  const detailInput = el("textarea", {
    class: "asb-edit-textarea asb-edit-option-detail-input",
    rows: 2,
    value: option.detail || "",
    "aria-label": "Option detail",
  });
  const warning = el("p", { class: "asb-edit-field-warning", role: "note", hidden: true });

  labelInput.addEventListener("input", () => {
    option.label = labelInput.value;
    persistEdit();
    // Recompute warnings across this section (a change may resolve/create dups).
    refreshOptionLabelWarnings(section);
  });
  detailInput.addEventListener("input", () => {
    option.detail = detailInput.value;
    persistEdit();
  });

  const deleteBtn = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Delete option" });
  if (section.options.length <= 1) {
    deleteBtn.disabled = true;
    deleteBtn.title = "Keep at least one option";
  } else {
    deleteBtn.addEventListener("click", () => {
      if (section.options.length <= 1) return;
      const i = section.options.indexOf(option);
      if (i === -1) return;
      section.options.splice(i, 1);
      persistEdit();
      renderEditView();
    });
  }

  return el("div", { class: "asb-edit-option-row" }, [
    el("div", { class: "asb-edit-option-inputs" }, [
      el("div", { class: "asb-edit-field-cell" }, [
        el("span", { class: "asb-edit-mini-label", text: "label" }),
        labelInput,
        warning,
      ]),
      el("div", { class: "asb-edit-field-cell" }, [
        el("span", { class: "asb-edit-mini-label", text: "detail" }),
        detailInput,
      ]),
    ]),
    el("div", { class: "asb-edit-row-actions" }, [deleteBtn]),
  ]);
}

// Recompute the empty/duplicate-label warning state for one section's option
// rows, without rebuilding inputs (preserves focus/caret). Inline feedback only:
// never blocks typing or saveDraft. Export's validateConfig still hard-blocks.
function refreshOptionLabelWarnings(section, scope) {
  const root =
    scope ||
    (els.editView &&
      els.editView.querySelector(`.asb-edit-section-row[data-section="${cssEscape(section.id)}"]`));
  if (!root) return;

  // Count occurrences of each non-empty, trimmed label within this section.
  const counts = new Map();
  for (const opt of section.options) {
    const k = (opt.label || "").trim();
    if (k === "") continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }

  const rows = root.querySelectorAll(".asb-edit-option-row");
  rows.forEach((rowNode) => {
    const input = rowNode.querySelector(".asb-edit-option-label-input");
    const warning = rowNode.querySelector(".asb-edit-field-warning");
    if (!input || !warning) return;
    const trimmed = (input.value || "").trim();
    const isEmpty = trimmed === "";
    const isDup = !isEmpty && (counts.get(trimmed) || 0) > 1;
    if (isEmpty || isDup) {
      input.setAttribute("aria-invalid", "true");
      warning.textContent = isEmpty
        ? "Label can't be empty — fix before exporting"
        : "Duplicate label in this section — fix before exporting";
      warning.hidden = false;
    } else {
      input.removeAttribute("aria-invalid");
      warning.textContent = "";
      warning.hidden = true;
    }
  });
}

// --- Assembler prompt editor ---
function renderAssemblerEditor() {
  const textarea = el("textarea", {
    id: "edit-assembler-prompt",
    class: "asb-edit-textarea",
    rows: 8,
    value: app.config.assemblerPrompt || "",
    "aria-label": "Assembler prompt",
  });
  textarea.addEventListener("input", () => {
    app.config.assemblerPrompt = textarea.value;
    persistEdit();
  });
  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Assembler prompt" }),
    el("label", { class: "asb-sr-only", for: "edit-assembler-prompt", text: "Assembler prompt" }),
    textarea,
  ]);
}

// --- Hook prompt + hooks-per-batch editor ---
function renderHookEditor() {
  const promptTextarea = el("textarea", {
    id: "edit-hook-prompt",
    class: "asb-edit-textarea",
    rows: 8,
    value: app.config.hookPrompt || "",
    "aria-label": "Hook prompt (image-ad hooks generator)",
  });
  promptTextarea.addEventListener("input", () => {
    app.config.hookPrompt = promptTextarea.value;
    persistEdit();
  });

  const countInput = el("input", {
    type: "number",
    min: "1",
    id: "edit-hook-count",
    class: "asb-edit-input",
    value: app.config.hookCount ?? 10,
    "aria-label": "Hooks per batch",
  });
  countInput.addEventListener("input", () => {
    const n = parseInt(countInput.value, 10);
    app.config.hookCount = Number.isFinite(n) && n >= 1 ? n : undefined;
    persistEdit();
  });

  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Hook prompt (image-ad hooks generator)" }),
    el("label", { class: "asb-sr-only", for: "edit-hook-prompt", text: "Hook prompt (image-ad hooks generator)" }),
    promptTextarea,
    el("div", { class: "asb-edit-field-cell" }, [
      el("label", { class: "asb-edit-mini-label", for: "edit-hook-count", text: "Hooks per batch" }),
      countInput,
    ]),
  ]);
}

// --- Output contract editor ---
function renderOutputContractEditor() {
  const list = el("div", { class: "asb-edit-list" });
  const fields = app.config.outputContract;
  fields.forEach((field) => {
    list.append(renderFieldEditorRow(field));
  });

  const addBtn = el("button", { type: "button", class: "asb-btn", text: "Add field" });
  addBtn.addEventListener("click", () => {
    app.config.outputContract.push({ key: uniqueFieldKey(), label: "New Field", description: "" });
    persistEdit();
    renderEditView();
  });

  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Output contract" }),
    list,
    el("div", { class: "asb-edit-section-actions" }, [addBtn]),
  ]);
}

function renderFieldEditorRow(field) {
  const fields = app.config.outputContract;
  const keyId = `edit-field-key-${field.key}`;
  const labelId = `edit-field-label-${field.key}`;
  const descId = `edit-field-desc-${field.key}`;

  const keyInput = el("input", {
    type: "text",
    id: keyId,
    class: "asb-edit-input",
    value: field.key,
    "aria-label": "Field key",
  });
  keyInput.addEventListener("input", () => {
    field.key = keyInput.value;
    persistEdit();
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

  const deleteBtn = el("button", { type: "button", class: "asb-btn asb-btn-mini", text: "Delete" });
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

// --- Global guardrails editor ---
function renderGuardrailsEditor() {
  const guardrails = el("textarea", {
    id: "edit-guardrails",
    class: "asb-edit-textarea",
    rows: 8,
    value: app.config.globalGuardrails || "",
    "aria-label": "Global guardrails",
  });
  guardrails.addEventListener("input", () => {
    app.config.globalGuardrails = guardrails.value;
    persistEdit();
  });
  return el("section", { class: "asb-edit-section" }, [
    el("h2", { class: "asb-block-label", text: "Global guardrails" }),
    el("label", { class: "asb-sr-only", for: "edit-guardrails", text: "Global guardrails" }),
    guardrails,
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

  // Initialize transient runtime state ONCE here (never in render).
  app.runtime = {
    selections: {}, // sectionId -> selected option label
    notes: "", // additional free-text notes
    fields: {}, // outputContract key -> value
    outputTab: "ad", // "ad" | "hooks" — which sub-panel is active in build view
    hooks: [], // generated image-ad hook strings (batch list)
  };
  app.mode = "build";

  bindEvents();
  render();
}

init();
