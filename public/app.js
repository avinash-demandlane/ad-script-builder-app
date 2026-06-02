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
    "aria-label": "Additional notes",
  });
  notes.addEventListener("input", () => {
    app.runtime.notes = notes.value;
  });
  const notesBlock = el("section", { class: "asb-brief" }, [
    el("label", { class: "asb-block-label", for: "notes", text: "Additional notes" }),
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

  root.append(
    inputs,
    notesBlock,
    el("div", { class: "asb-generate-bar" }, [generateBtn]),
    genStatus,
    finalPanel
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

// NOTE: Task 3 rebuilds the Edit-config view for the new dropdown schema. The old
// editor referenced app.config.components (removed), so it is stubbed to a
// placeholder for now to avoid throwing on load.
function renderEditView() {
  const root = els.editView;
  if (!root) return;
  root.replaceChildren();
  root.append(
    el("section", { class: "asb-edit-section" }, [
      el("h2", { class: "asb-block-label", text: "Edit config" }),
      el("p", { class: "asb-select-helper" }, [
        "Config editing is being rebuilt for the new dropdown schema (coming next).",
      ]),
    ])
  );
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
  };
  app.mode = "build";

  bindEvents();
  render();
}

init();
