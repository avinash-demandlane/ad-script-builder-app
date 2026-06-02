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

// --- Render: shell + mode toggle + placeholders ---
function render() {
  const isBuild = app.mode === "build";

  if (els.buildView) {
    els.buildView.hidden = !isBuild;
    // Placeholder content; the real Build pipeline arrives in Task 6.
    els.buildView.textContent = "Build view — implemented in Task 6";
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
