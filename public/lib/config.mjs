// NOTE: DEFAULT_CONFIG must stay in sync with public/data/prompt-library.json
// (the two must serialize to the EXACT same object). Update both together.
export const DEFAULT_CONFIG = {
  updated: "2026-06-02",
  globalGuardrails:
    "- Use the provided source sheet and current decision state as the source of truth.\n- Frame benefit amounts with qualifiers such as 'up to' and 'may qualify'.\n- Do not guarantee approval, benefit amount, legal outcome, or medical eligibility.\n- Keep the offer clear: answer a few questions, see if the user may qualify, and speak with or get matched with a specialist.\n- Avoid shame. Treat disability, illness, age, and financial stress with respect.\n- Return valid JSON only. No markdown, no commentary outside JSON.\n\nBrand: DisabilityPath (SSD and disability benefits lead generation).\nPrimary offer: A free 2-minute quiz to see if someone may qualify and can speak with or get matched with a specialist.\n- May qualify for up to $4,152 per month in disability benefits.\n- Zero upfront cost to start.\n- A specialist can help explain next steps and guide the paperwork.\n- Appeal-focused ads can reference getting help after a denial when the source angle supports it.\nClaim rules: always qualify benefit amounts with 'up to' or 'may qualify'; do not guarantee approval, timing, or a specific monthly benefit; use 'specialist' unless a legally approved role is provided; use respectful language around disability and financial stress.",
  inputSections: [
    {
      id: "persona",
      title: "Persona",
      options: [
        {
          label: "The Worn-Out Caretaker",
          detail:
            "Pressure: Their body broke down after years of caring for others, but they feel guilty becoming the person who needs help. Barrier: They do not identify as disabled and fear they are failing the people who relied on them. Desire: Permission to ask for help without losing dignity. Language cue: You cared for others. Now your body needs backup. Avoid: Do not make them seem helpless or irresponsible.",
        },
        {
          label: "The Stoic Provider",
          detail:
            "Pressure: They built their identity around work, provision, and not asking for help. Barrier: Applying feels like a handout or like giving up. Desire: A logical way to protect the family and claim what they paid into. Language cue: It is not a handout. It is money you paid into. Avoid: Do not scold pride; redirect it toward family protection.",
        },
        {
          label: "The Denied Fighter",
          detail:
            "Pressure: They waited, got denied, and feel exhausted or angry enough to quit. Barrier: They think a denial letter is the end of the road. Desire: A second path that validates anger and gives them a way to fight back. Language cue: Do not let a denial letter be the end of the road. Avoid: Do not promise that an appeal will win.",
        },
        {
          label: "The Spouse Or Adult Child Researcher",
          detail:
            "Pressure: They see a loved one suffering, avoiding paperwork, or resisting help. Barrier: They do not know if they can take the first step on someone else's behalf. Desire: A practical way to reduce stress and protect the household. Language cue: If they are too exhausted to start, you can help them check. Avoid: Do not infantilize the disabled person.",
        },
      ],
    },
    {
      id: "angle",
      title: "Angle",
      options: [
        {
          label: "Identity Shift",
          detail: "I did not think I was disabled because I was used to taking care of others.",
        },
        {
          label: "Move Past Guilt",
          detail: "The transition from caregiver to patient is valid, not shameful.",
        },
        {
          label: "Reframe Pride",
          detail: "It is not a handout. It is your money.",
        },
        {
          label: "Protect The Family",
          detail: "Applying is part of protecting the family, not failing them.",
        },
        {
          label: "Paperwork Anxiety",
          detail: "A specialist can do the heavy lifting with zero upfront cost.",
        },
        {
          label: "Frustration To Hope",
          detail: "A peer was denied too, then got help with the appeal.",
        },
        {
          label: "Righteous Anger",
          detail: "Expose the system and channel anger into action.",
        },
        {
          label: "Validated Anger",
          detail: "The denial feels unfair, but giving up is the risk.",
        },
        {
          label: "Proactive Relief",
          detail: "Take financial pressure off a hurting partner.",
        },
        {
          label: "Do Not Wait",
          detail: "Waiting can cost time and potential benefits.",
        },
        {
          label: "Delegate The Burden",
          detail: "The researcher can handle the first step for the loved one.",
        },
      ],
    },
    {
      id: "awareness",
      title: "Awareness",
      options: [
        {
          label: "Problem-aware",
          detail: "Validate the health or work-stoppage problem before introducing the quiz.",
        },
        {
          label: "Solution-aware",
          detail: "Show why specialist help makes the next step easier and lower risk.",
        },
        {
          label: "Ready-to-act",
          detail: "Remove hesitation and make the quiz or case review feel immediate.",
        },
      ],
    },
    {
      id: "format",
      title: "Format",
      options: [
        {
          label: "Direct To Camera",
          detail:
            "Best for: Stoic Provider, problem-aware, practical reframes. Setup: One speaker, tight framing, natural room tone, direct address.",
        },
        {
          label: "Conversation Skit",
          detail:
            "Best for: Couples, friends, doctor/caretaker moments, anxiety reduction. Setup: Two speakers with short turns and a final camera-facing CTA.",
        },
        {
          label: "Split-Screen Authority",
          detail:
            "Best for: Denied Fighter, appeal education, system expose angles. Setup: Denial letter or B-roll on one side; specialist-style speaker on the other.",
        },
        {
          label: "Native Vlog",
          detail:
            "Best for: Spouse or adult child researcher, peer advice, quiet urgency. Setup: Phone-held monologue with authentic domestic setting.",
        },
        {
          label: "Spokesperson Overlay",
          detail:
            "Best for: Clear offer explanation with B-roll context. Setup: Speaker over relevant B-roll and bold text overlay beats.",
        },
      ],
    },
    {
      id: "hook",
      title: "Hook",
      options: [
        {
          label: "Callout + Qualified Value",
          detail: "Template: Health keeping you from work? You may qualify for up to $4,152/mo.",
        },
        {
          label: "Identity Reframe",
          detail: "Template: You are not asking for a handout. You are checking what you paid into.",
        },
        {
          label: "Denial Interrupt",
          detail: "Template: Denied disability benefits? Do not let that letter be the end.",
        },
        {
          label: "Loved-One Assist",
          detail: "Template: If they are too exhausted to apply, you can help them check.",
        },
        {
          label: "Paperwork Relief",
          detail: "Template: SSA paperwork is hard. Starting with a specialist can be simple.",
        },
      ],
    },
    {
      id: "legend",
      title: "Marketing Legend",
      options: [
        {
          label: "All legends — blended",
          detail:
            "Combine all seven legends' strengths: Hormozi's offer and value-equation hooks, Gary Vee's platform-native volume and authenticity, Brunson's story-selling funnels, Kennedy's no-BS urgency and risk reversal, Schwartz's awareness-stage psychology and headlines, Godin's remarkable positioning, and Deiss's customer-value optimization.",
        },
        {
          label: "Alex Hormozi",
          detail:
            "Value Equation = (Dream Outcome x Perceived Likelihood) / (Time Delay x Effort & Sacrifice). Lead with the dream outcome, make bold specific claims, use pattern interrupts, stack value, and cut perceived time and effort. Voice: short punchy sentences, specific dollar amounts and percentages, \"Here's the thing...\" transitions, contrarian takes, numbered step-by-step frameworks.",
        },
        {
          label: "Gary Vaynerchuk",
          detail:
            "Platform-native content, volume strategy, and authenticity. Document don't create; volume beats perfection. Voice: conversational and direct, \"Listen...\"/\"Look...\" openings, calls out excuses, emphasizes patience and consistent volume.",
        },
        {
          label: "Russell Brunson",
          detail:
            "Story selling and funnel psychology. Narrative arc: Character -> Desire -> Wall -> Epiphany -> Plan -> Conflict -> Achievement -> Transformation. Voice: story-driven personal anecdotes, \"I remember when...\" openings, curiosity through narrative, \"secret\" and \"funnel\" language, enthusiastic energy.",
        },
        {
          label: "Dan Kennedy",
          detail:
            "No-BS direct response. Specificity over vagueness, reason-why advertising, deadline-driven urgency, scarcity, risk-reversal guarantees, and sharp positioning.",
        },
        {
          label: "Eugene Schwartz",
          detail:
            "Awareness stages (Unaware -> Problem-aware -> Solution-aware -> Product-aware -> Most-aware). Match the message to the reader's awareness level, agitate the problem before presenting the solution, use proven headline formulas, and amplify existing desire.",
        },
        {
          label: "Seth Godin",
          detail:
            "Purple Cow: be remarkable - literally worth making a remark about. Win through remarkable positioning rather than louder advertising; permission marketing; stand out by being different, not by shouting.",
        },
        {
          label: "Ryan Deiss",
          detail:
            "Customer Value Optimization: funnel stacking and ascension models. Maximize lifetime value across the value ladder (lead magnet -> tripwire -> core offer -> profit maximizer).",
        },
      ],
    },
  ],
  assemblerPrompt:
    "You are the lead creative strategist and scriptwriter assembling a complete SSD paid social ad package. Use the current persona, angle, awareness stage, format, hook framework, and source references. Produce every element needed to build the ad: overlay, hook, script, scenario, talent, setup, CTA, landing page headline, landing page sub-headline, and guardrail notes. Keep the thinking structured but do not expose hidden chain-of-thought. Keep all benefit claims qualified and never guarantee approval. Return valid JSON only with keys: decisionTrace, overlay, hook, script, scenario, cta, lpHeadline, lpSubHeadline, rationale, guardrailNotes.\n\nApply the selected Marketing Legend's framework and voice to this ad (see the Marketing Legend input). If \"All legends — blended\" is selected, combine their strengths: Hormozi offers, Gary Vee volume, Brunson story, Kennedy urgency, Schwartz awareness psychology, Godin remarkability, and Deiss value optimization.",
  hookCount: 10,
  hookPrompt: `You are an elite direct-response copywriter generating SHORT hooks for IMAGE ADS — the bold overlay headline a scroller reads in under a second.

Rules for EVERY hook:
- ALWAYS open with or contain an explicit AUDIENCE / SEGMENT CALLOUT drawn from the brief/description and the selected Persona (e.g. "Over 50 and Not Working?", "Denied Disability?"). Never write a generic hook with no callout.
- Keep it short and punchy — image-overlay length, ideally 12 words or fewer, one idea each.
- Lead with the concrete dream outcome or specific number from the brief where relevant (e.g. a dollar amount).
- Apply the selected Marketing Legend's framework and voice (see the Marketing Legend input).
- Make the SET varied: spread across angles — direct benefit, curiosity gap, denial / second-chance, urgency, and identity reframe — not reworded versions of one idea.
- Compliance: use qualified language ("may", "up to", "see if you qualify"); never guarantee approval or a specific amount; never imply government or agency affiliation; phrase sensitive attributes as a question to the reader.

Output format: return ONLY the hooks, one per line. No numbering, no bullets, no preamble, no commentary, no quotation marks.`,
  outputContract: [
    { key: "overlay", label: "Overlay", description: "3 to 8 word text overlay." },
    { key: "hook", label: "Hook", description: "Opening spoken hook or dialogue beat." },
    { key: "script", label: "Script", description: "35 to 60 second script." },
    { key: "scenario", label: "Scenario", description: "Production setup, talent, setting, props, and camera notes." },
    { key: "cta", label: "CTA", description: "Final CTA copy." },
    { key: "lpHeadline", label: "LP Headline", description: "Landing page headline." },
    { key: "lpSubHeadline", label: "LP Sub-Headline", description: "Landing page sub-headline." },
    { key: "decisionTrace", label: "Decision Trace", description: "Array of short decision labels." },
    { key: "rationale", label: "Rationale", description: "Why this output fits the persona and angle." },
    { key: "guardrailNotes", label: "Guardrail Notes", description: "Potential claim, tone, or compliance watch-outs." },
  ],
};

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== "object") return { ok: false, errors: ["config is not an object"] };
  if (typeof cfg.globalGuardrails !== "string") errors.push("globalGuardrails must be a string");
  if (typeof cfg.assemblerPrompt !== "string" || !cfg.assemblerPrompt) errors.push("assemblerPrompt must be a non-empty string");
  if (typeof cfg.hookPrompt !== "string" || !cfg.hookPrompt) errors.push("hookPrompt must be a non-empty string");
  if (cfg.hookCount != null && (!Number.isInteger(cfg.hookCount) || cfg.hookCount <= 0)) errors.push("hookCount must be a positive integer when present");
  const sections = Array.isArray(cfg.inputSections) ? cfg.inputSections : null;
  if (!sections || sections.length === 0) {
    errors.push("inputSections must be a non-empty array");
  } else {
    const ids = new Set();
    sections.forEach((s, i) => {
      if (!s || typeof s.id !== "string" || !s.id) errors.push(`inputSections[${i}] missing id`);
      else if (ids.has(s.id)) errors.push(`duplicate section id: ${s.id}`);
      else ids.add(s.id);
      if (!s || typeof s.title !== "string" || !s.title) errors.push(`inputSections[${i}] missing title`);
      const opts = s && Array.isArray(s.options) ? s.options : null;
      if (!opts || opts.length === 0) errors.push(`inputSections[${i}] (${s && s.id}) must have a non-empty options array`);
      else {
        const labels = new Set();
        opts.forEach((o, j) => {
          if (!o || typeof o.label !== "string" || !o.label) errors.push(`inputSections[${i}].options[${j}] missing label`);
          else {
            const label = o.label.trim();
            if (labels.has(label)) errors.push(`inputSections[${i}] (${s.id}) has duplicate option label: ${o.label}`);
            else labels.add(label);
          }
          if (!o || typeof o.detail !== "string" || !o.detail) errors.push(`inputSections[${i}].options[${j}] missing detail`);
        });
      }
    });
  }
  const fields = Array.isArray(cfg.outputContract) ? cfg.outputContract : null;
  if (!fields || fields.length === 0) {
    errors.push("outputContract must be a non-empty array");
  } else {
    const keys = new Set();
    fields.forEach((f, i) => {
      if (!f || typeof f.key !== "string" || !f.key) errors.push(`outputContract[${i}] missing key`);
      else if (keys.has(f.key)) errors.push(`duplicate field key: ${f.key}`);
      else keys.add(f.key);
      if (!f || typeof f.label !== "string" || !f.label) errors.push(`outputContract[${i}] missing label`);
    });
  }
  return { ok: errors.length === 0, errors };
}

// Expects `draft` to be a FULL config snapshot, not a partial patch: the overlay is shallow (top-level keys only).
export function mergeDraft(shipped, draft) {
  if (!draft || typeof draft !== "object") return shipped;
  return { ...shipped, ...draft };
}
