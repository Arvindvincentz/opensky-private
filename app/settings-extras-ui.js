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

  function searchBar(api) {
    const { h, go } = api;
    const results = h("div.sachi-search-results", { hidden: true });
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
    });
    return [h("div.sachi-search-wrap", null, field), results];
  }

  function mainRows(api) {
    const { prefs, section } = api;
    return [
      ...searchBar(api),
      section(
        "display",
        "Display",
        `${THEME_LABELS[prefs.theme] || "System"} · ${FONT_LABELS[prefs.fontSize] || "Default"}`,
      ),
      section(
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
      section(
        "controlSpeed",
        "Control speed",
        SPEED_LABELS[prefs.controlSpeed] || "Normal",
      ),
      section(
        "voiceExtras",
        "Voice extras",
        prefs.readAloud ? "Read aloud · System" : "Off",
      ),
      section(
        "quiet",
        "Quiet hours",
        prefs.quietHoursEnabled
          ? `${prefs.quietHoursStart || "23:00"}–${prefs.quietHoursEnd || "07:00"}`
          : "Off",
      ),
      section(
        "privacy",
        "Privacy and data",
        RETENTION_LABELS[prefs.retentionDays || 0] || "Forever",
      ),
      section(
        "diagnostics",
        "Diagnostics & About",
        prefs.diagnostics ? "On" : `Version ${prefs.version}`,
      ),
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
  };

  function buildPages(api) {
    const { row, segments, toggles, choices, tip, btn, h, set, attempt } = api;
    return {
      display() {
        const prefs = api.prefs;
        return [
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
              attempt((v) => set("theme", v)),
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
              attempt((v) => set("fontSize", v)),
            ),
          ),
        ];
      },
      personal() {
        const prefs = api.prefs;
        const nameInput = h("input.sachi-field", {
          type: "text",
          maxLength: 60,
          value: prefs.callName || "",
          placeholder: "What should Sachi dive call you?",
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
        return [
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
              prefs.tone || "formal",
              attempt((v) => set("tone", v)),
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
              prefs.answerLength || "normal",
              attempt((v) => set("answerLength", v)),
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
            attempt((v) => set("readAloud", v)),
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
            attempt((v) => set("quietHoursEnabled", v)),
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
            attempt((v) => set("diagnostics", v)),
          ),
          tip("License: MIT · Based on Opensky with OpenPhoneUse-inspired settings."),
        ];
      },
    };
  }

  function cleanForSpeech(text) {
    return String(text || "")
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
    titles,
    buildPages,
  };
})();
