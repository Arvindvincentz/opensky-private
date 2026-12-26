// Browser-side UI extension for Sachi dive settings (OpenPhoneUse-inspired).
// Uses window.SachiSettingsCore (app/settings-extras.js) as the single source of truth.
(() => {
  const core = window.SachiSettingsCore;
  const search = (q) => (core ? core.searchSettings(q) : []);

  function applyAppearance(prefs) {
    if (!prefs) return;
    document.documentElement.dataset.theme = prefs.theme || "system";
    document.documentElement.dataset.fontSize = prefs.fontSize || "default";
  }

  const THEME_LABELS = { light: "Light", dark: "Dark", system: "System" };
  const FONT_LABELS = { large: "Large", largest: "Largest", default: "Default" };
  const SPEED_LABELS = { fast: "Fast", slow: "Slow", normal: "Normal" };
  const LENGTH_LABELS = { short: "Short", detailed: "Detailed", normal: "Normal" };
  const RETENTION_LABELS = { 30: "30 days", 90: "90 days", 365: "1 year", 0: "Forever" };

  function downloadJson(filename, payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const FALLBACK_SETTINGS_GROUPS = [
    { title: "Assistant", ids: ["ai", "voice", "voiceExtras", "personal"] },
    { title: "Behavior & Safety", ids: ["ask", "controlSpeed", "quiet", "access", "terminalAccess"] },
    { title: "Appearance & App", ids: ["display", "shortcut", "show", "startAtLogin"] },
    { title: "System & Data", ids: ["privacy", "diagnostics", "more"] },
  ];

  function fallbackGreeting({ callName, tone, answerLength } = {}) {
    const name = String(callName || "").trim();
    const casual = tone === "casual";
    const hello = name
      ? casual
        ? `Hey ${name}`
        : `Hello, ${name}`
      : casual
        ? "Hey there"
        : "Hello";
    if (answerLength === "short") return `${hello}. Quick summary coming right up.`;
    if (answerLength === "detailed")
      return `${hello}. I'll walk through the reasoning, options, and examples step by step.`;
    return casual
      ? `${hello}! What can I help with today?`
      : `${hello}. How may I assist you today?`;
  }

  function formatGreeting(state) {
    if (core && typeof core.greetingPreview === "function") {
      return core.greetingPreview(state);
    }
    return fallbackGreeting(state);
  }

  // Runs an optimistic UI update before persisting, rolling back if persistence fails.
  // Never swallows errors — rethrows so api.attempt() displays the error.
  function optimisticChange(attempt, apply, persist, rollback) {
    return attempt(async (next) => {
      const prev = apply(next);
      try {
        return await persist(next);
      } catch (error) {
        rollback(prev);
        throw error;
      }
    });
  }

  function optimisticToggle(attempt, key, set, { onApply, onRollback } = {}) {
    return optimisticChange(
      attempt,
      (next) => {
        if (onApply) return onApply(next);
        return undefined;
      },
      (next) => set(key, next),
      (prev) => {
        if (onRollback) onRollback(prev);
      },
    );
  }

  function searchBar(api) {
    const { h, go } = api;
    const results = h("div.sachi-search-results", { hidden: true });
    const clearSearch = () => {
      field.value = "";
      results.replaceChildren();
      results.hidden = true;
    };
    const field = h("input.find", {
      type: "search",
      placeholder: "Search settings…",
      "aria-label": "Search settings",
      autocomplete: "off",
      spellcheck: "false",
      oninput: () => {
        const hits = search(field.value);
        results.replaceChildren(
          ...hits.map((item) =>
            h(
              "button.ln",
              { type: "button", onclick: () => go(item.id) },
              api.words(item.title, ""),
            ),
          ),
        );
        results.hidden = !hits.length;
      },
      onkeydown: (event) => {
        if (event.key === "Escape" && field.value) {
          event.preventDefault();
          event.stopPropagation();
          clearSearch();
        }
      },
    });
    return [h("div.sachi-search-wrap", null, field), results];
  }

  function extraRowMap(api) {
    const { prefs, section } = api;
    return {
      display: section(
        "display",
        "Display",
        `${THEME_LABELS[prefs.theme] || "System"} · ${FONT_LABELS[prefs.fontSize] || "Default"}`,
      ),
      personal: section(
        "personal",
        "Personalization",
        [
          prefs.callName ? `“${prefs.callName}”` : "",
          prefs.tone === "casual" ? "Casual" : "Formal",
          LENGTH_LABELS[prefs.answerLength] || "Normal",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
      controlSpeed: section(
        "controlSpeed",
        "Control speed",
        SPEED_LABELS[prefs.controlSpeed] || "Normal",
      ),
      voiceExtras: section(
        "voiceExtras",
        "Voice extras",
        prefs.readAloud ? "Read aloud · System" : "Off",
      ),
      quiet: section(
        "quiet",
        "Quiet hours",
        prefs.quietHoursEnabled
          ? `${prefs.quietHoursStart || "23:00"}–${prefs.quietHoursEnd || "07:00"}`
          : "Off",
      ),
      privacy: section(
        "privacy",
        "Privacy and data",
        RETENTION_LABELS[prefs.retentionDays || 0] || "Forever",
      ),
      diagnostics: section(
        "diagnostics",
        "Diagnostics & About",
        prefs.diagnostics ? "On" : `Version ${prefs.version}`,
      ),
      terminalAccess: section("terminalAccess", "Terminal access", prefs.terminalAccess ? "On" : "Off"),
    };
  }

  function mainRows(api) {
    const extras = extraRowMap(api);
    return [
      ...searchBar(api),
      extras.display,
      extras.personal,
      extras.controlSpeed,
      extras.voiceExtras,
      extras.quiet,
      extras.privacy,
      extras.diagnostics,
    ];
  }

  function groupCard(h, title, rows) {
    const items = (rows || []).filter(Boolean);
    return h(
      "section.sachi-group",
      null,
      h("h3.sachi-group-label", null, title),
      ...items,
    );
  }

  function groupMain(base, api) {
    const { h } = api;
    const extras = extraRowMap(api);
    const byId = { ...(base || {}), ...extras };
    const groups =
      Array.isArray(core?.SETTINGS_GROUPS) && core.SETTINGS_GROUPS.length
        ? core.SETTINGS_GROUPS
        : FALLBACK_SETTINGS_GROUPS;
    return [
      ...searchBar(api),
      ...groups
        .map((group) => {
          const list = group.items || group.ids || [];
          const ids =
            group.id === "appearance"
              ? [...new Set([...list, "show", "startAtLogin"])]
              : list;
          const rows = ids.map((id) => byId[id]).filter(Boolean);
          return rows.length ? groupCard(h, group.title, rows) : null;
        })
        .filter(Boolean),
    ];
  }

  const titles = {
    display: ["Display", "main"],
    personal: ["Personalization", "main"],
    controlSpeed: ["Control speed", "main"],
    voiceExtras: ["Voice extras", "main"],
    quiet: ["Quiet hours", "main"],
    privacy: ["Privacy and data", "main"],
    diagnostics: ["Diagnostics & About", "main"],
    terminalAccess: ["Terminal access", "main"],
  };

  function buildPages(api) {
    const { row, segments, toggles, choices, tip, btn, h, set, attempt } = api;
    const previewCard = (title, body, attrs) => {
      const items = Array.isArray(body) ? body.filter(Boolean) : [body].filter(Boolean);
      return h(
        "div.sachi-preview",
        attrs || null,
        h("div.sachi-preview-label", null, title),
        ...items,
      );
    };
    return {
      display() {
        const prefs = api.prefs;
        const miniBar = h(
          "div.sachi-mini-bar",
          {
            "data-preview-theme": prefs.theme || "system",
            "data-preview-font": prefs.fontSize || "default",
            "aria-hidden": "true",
          },
          h("span.sachi-mini-orb", null),
          h("span.sachi-mini-prompt", null, "Ask Sachi dive anything…"),
          h("span.sachi-mini-mic", null, "Mic"),
        );
        const setTheme = optimisticChange(
          attempt,
          (v) => {
            const prev = {
              preview: miniBar.dataset.previewTheme,
              doc: document.documentElement.dataset.theme,
            };
            miniBar.dataset.previewTheme = v;
            document.documentElement.dataset.theme = v;
            return prev;
          },
          (v) => set("theme", v),
          (prev) => {
            miniBar.dataset.previewTheme = prev.preview || "system";
            document.documentElement.dataset.theme = prev.doc || "system";
          },
        );
        const setFont = optimisticChange(
          attempt,
          (v) => {
            const prev = {
              preview: miniBar.dataset.previewFont,
              doc: document.documentElement.dataset.fontSize,
            };
            miniBar.dataset.previewFont = v;
            document.documentElement.dataset.fontSize = v;
            return prev;
          },
          (v) => set("fontSize", v),
          (prev) => {
            miniBar.dataset.previewFont = prev.preview || "default";
            document.documentElement.dataset.fontSize = prev.doc || "default";
          },
        );
        return [
          previewCard("Live preview", miniBar),
          row(
            "Theme",
            "Appearance inside Sachi dive",
            segments(
              "Theme",
              [
                ["system", "System"],
                ["light", "Light"],
                ["dark", "Dark"],
              ],
              prefs.theme || "system",
              setTheme,
            ),
          ),
          row(
            "Text size",
            "Scales text inside the bar",
            segments(
              "Text size",
              [
                ["default", "Default"],
                ["large", "Large"],
                ["largest", "Largest"],
              ],
              prefs.fontSize || "default",
              setFont,
            ),
          ),
        ];
      },
      personal() {
        const prefs = api.prefs;
        const draft = {
          callName: prefs.callName || "",
          tone: prefs.tone || "formal",
          answerLength: prefs.answerLength || "normal",
        };
        const greetingEl = h(
          "div.sachi-preview-greeting",
          { "aria-live": "polite" },
          formatGreeting(draft),
        );
        const updateGreeting = () => {
          greetingEl.textContent = formatGreeting(draft);
        };
        const nameInput = h("input.sachi-field", {
          type: "text",
          maxLength: 60,
          value: draft.callName,
          placeholder: "What should Sachi dive call you?",
          oninput: () => {
            draft.callName = nameInput.value;
            updateGreeting();
          },
        });
        const aboutInput = h("textarea.sachi-field", {
          rows: 3,
          maxLength: 1000,
          placeholder: "Anything Sachi dive should keep in mind about you",
        });
        aboutInput.value = prefs.aboutMe || "";
        const status = tip("");
        status.hidden = true;
        status.setAttribute("role", "status");
        status.setAttribute("aria-live", "polite");
        const setTone = optimisticChange(
          attempt,
          (v) => {
            const prev = draft.tone;
            draft.tone = v;
            updateGreeting();
            return prev;
          },
          (v) => set("tone", v),
          (prev) => {
            draft.tone = prev;
            updateGreeting();
          },
        );
        const setLength = optimisticChange(
          attempt,
          (v) => {
            const prev = draft.answerLength;
            draft.answerLength = v;
            updateGreeting();
            return prev;
          },
          (v) => set("answerLength", v),
          (prev) => {
            draft.answerLength = prev;
            updateGreeting();
          },
        );
        return [
          previewCard("Greeting preview", greetingEl),
          h(".lab", null, "Your name"),
          nameInput,
          row(
            "Tone",
            "How Sachi dive speaks to you",
            segments(
              "Tone",
              [
                ["formal", "Formal"],
                ["casual", "Casual"],
              ],
              draft.tone,
              setTone,
            ),
          ),
          row(
            "Answer length",
            "",
            segments(
              "Answer length",
              [
                ["short", "Short"],
                ["normal", "Normal"],
                ["detailed", "Detailed"],
              ],
              draft.answerLength,
              setLength,
            ),
          ),
          h(".lab", null, "About you"),
          aboutInput,
          btn(
            "pri",
            "Save",
            attempt(async () => {
              status.hidden = true;
              const cur = api.prefs;
              const nextName = nameInput.value.trim();
              const nextAbout = aboutInput.value.trim();
              if (nextName !== (cur.callName || "")) await set("callName", nextName);
              if (nextAbout !== (cur.aboutMe || "")) await set("aboutMe", nextAbout);
              draft.callName = nextName;
              updateGreeting();
              status.textContent = "Saved";
              status.hidden = false;
            }),
          ),
          status,
        ];
      },
      controlSpeed() {
        const prefs = api.prefs;
        return [
          choices(
            "Control speed",
            [
              { value: "fast", title: "Fast (0.7×)", detail: "Shorter pause between actions" },
              { value: "normal", title: "Normal (1.0×)", detail: "Balanced default pacing" },
              { value: "slow", title: "Slow (1.4×)", detail: "Extra time for pages to settle" },
            ],
            prefs.controlSpeed || "normal",
            attempt((v) => set("controlSpeed", v)),
          ),
        ];
      },
      voiceExtras() {
        const prefs = api.prefs;
        return [
          toggles(
            "Read answers aloud",
            "Speak replies immediately using your system voice",
            !!prefs.readAloud,
            optimisticToggle(attempt, "readAloud", set),
          ),
          tip("Uses the native OS voice for instant 0–50 ms response with zero extra memory."),
        ];
      },
      quiet() {
        const prefs = api.prefs;
        const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
        const startInput = h("input", {
          type: "time",
          value: prefs.quietHoursStart || "23:00",
          onchange: attempt(() => {
            if (!timeRe.test(startInput.value)) {
              startInput.value = api.prefs.quietHoursStart || "23:00";
              return;
            }
            return set("quietHoursStart", startInput.value);
          }),
        });
        const endInput = h("input", {
          type: "time",
          value: prefs.quietHoursEnd || "07:00",
          onchange: attempt(() => {
            if (!timeRe.test(endInput.value)) {
              endInput.value = api.prefs.quietHoursEnd || "07:00";
              return;
            }
            return set("quietHoursEnd", endInput.value);
          }),
        });
        return [
          toggles(
            "Quiet hours",
            "Silence non-critical alerts during this span",
            !!prefs.quietHoursEnabled,
            optimisticToggle(attempt, "quietHoursEnabled", set),
          ),
          h("div.sachi-time-row", null, startInput, h("span", null, "–"), endInput),
          tip("Supports overnight ranges like 23:00–07:00."),
        ];
      },
      privacy() {
        const prefs = api.prefs;
        return [
          choices(
            "Keep history",
            [
              { value: "30", title: "30 days", detail: "Auto-clean older local history" },
              { value: "90", title: "90 days", detail: "Keep three months" },
              { value: "365", title: "1 year", detail: "Keep one year" },
              { value: "0", title: "Forever", detail: "Never expire automatically" },
            ],
            String(prefs.retentionDays || 0),
            attempt((v) => set("retentionDays", Number(v))),
          ),
          btn("sec", "Export settings JSON", () =>
            downloadJson(
              "sachi-dive-settings.json",
              core ? core.extraPrefs(prefs) : {},
            ),
          ),
        ];
      },
      diagnostics() {
        const prefs = api.prefs;
        return [
          row("App", "Sachi dive desktop", prefs.version || ""),
          toggles(
            "Show diagnostic controls",
            "Enable extra troubleshooting info",
            !!prefs.diagnostics,
            optimisticToggle(attempt, "diagnostics", set),
          ),
          tip("License: MIT · Based on Opensky with OpenPhoneUse-inspired settings."),
        ];
      },
      terminalAccess() {
        const prefs = api.prefs;
        return [
          toggles(
            "Terminal access",
            "Let Sachi dive run shell commands on this computer",
            !!prefs.terminalAccess,
            optimisticToggle(attempt, "terminalAccess", set),
          ),
          tip(
            "Prefix commands with run , term , or terminal . Safety tiers: safe inspection commands and opening URLs/apps run autonomously with no prompt, only risky or destructive actions ask confirmation first, and blocked destructive commands are never allowed.",
          ),
        ];
      },
    };
  }

  function cleanForSpeech(text) {
    return String(text || "")
      .replace(/\[\[TERMINAL:[^\]]*\]\]/g, " ")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cancelSystemSpeech() {
    if (
      typeof window.speechSynthesis !== "undefined" &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      window.speechSynthesis.cancel();
    }
  }

  function speak(text, prefs) {
    if (!prefs?.readAloud || typeof window.speechSynthesis === "undefined") return;
    const clean = cleanForSpeech(text);
    if (!clean) return;
    try {
      cancelSystemSpeech();
      const utter = new SpeechSynthesisUtterance(clean);
      if (prefs.language && prefs.language !== "auto") utter.lang = prefs.language;
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  window.SachiSettingsExtras = {
    applyAppearance,
    speak,
    mainRows,
    groupCard,
    groupMain,
    titles,
    buildPages,
  };
})();
