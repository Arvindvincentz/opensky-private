// Browser-side UI extension for Sachi dive settings (OpenPhoneUse-inspired).
// Kept standalone (using local display text helper) so app/i18n.js stays untouched
// for conflict-free upstream merges.
(() => {
  const index = [
    { id: "ai", title: "Your AI", keywords: ["model", "provider", "chatgpt", "claude", "gemini", "ollama", "api key"] },
    { id: "voice", title: "Voice", keywords: ["mic", "microphone", "whisper", "speech", "language"] },
    { id: "voiceExtras", title: "Voice extras", keywords: ["dictation", "wait", "pause", "read aloud", "tts", "speak"] },
    { id: "ask", title: "Ask before", keywords: ["approve", "confirm", "safety", "send", "click"] },
    { id: "controlSpeed", title: "Control speed", keywords: ["fast", "normal", "slow", "delay", "wait"] },
    { id: "display", title: "Display", keywords: ["theme", "dark", "light", "system", "text size", "font"] },
    { id: "personal", title: "Personalization", keywords: ["tone", "name", "formal", "casual", "length", "about"] },
    { id: "quiet", title: "Quiet hours", keywords: ["silent", "mute", "night", "dnd", "notifications"] },
    { id: "privacy", title: "Privacy and data", keywords: ["retention", "history", "export", "backup", "json", "reset"] },
    { id: "access", title: "Access", keywords: ["permissions", "screen", "microphone"] },
    { id: "shortcut", title: "Shortcut", keywords: ["hotkey", "keybind", "keys"] },
    { id: "diagnostics", title: "Diagnostics & About", keywords: ["debug", "log", "version", "license", "about"] },
    { id: "more", title: "More", keywords: ["commands", "instructions", "updates", "version"] },
  ];

  const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
  const search = (q) => {
    const k = norm(q);
    if (!k) return [];
    return index
      .map((entry) => {
        const t = norm(entry.title);
        const rank = t.startsWith(k)
          ? 0
          : t.includes(k)
            ? 1
            : entry.keywords.some((w) => norm(w).includes(k))
              ? 2
              : -1;
        return rank >= 0 ? { rank, entry } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.rank - b.rank)
      .map((x) => x.entry);
  };

  function applyAppearance(prefs) {
    if (!prefs) return;
    document.documentElement.dataset.theme = prefs.theme || "system";
    document.documentElement.dataset.fontSize = prefs.fontSize || "default";
  }

  const fmt = (text, vals = {}) =>
    String(text).replace(/\{([a-z]+)\}/g, (m, k) =>
      Object.hasOwn(vals, k) ? String(vals[k]) : m,
    );
  const themeLabel = (v) =>
    v === "light" ? "Light" : v === "dark" ? "Dark" : "System";
  const fontLabel = (v) =>
    v === "large" ? "Large" : v === "largest" ? "Largest" : "Default";
  const speedLabel = (v) =>
    v === "fast" ? "Fast" : v === "slow" ? "Slow" : "Normal";
  const retentionLabel = (d) =>
    d === 30 ? "30 days" : d === 90 ? "90 days" : d === 365 ? "1 year" : "Forever";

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
        `${themeLabel(prefs.theme)} · ${fontLabel(prefs.fontSize)}`,
      ),
      section(
        "personal",
        "Personalization",
        [
          prefs.callName ? `“${prefs.callName}”` : "",
          prefs.tone === "casual" ? "Casual" : "Formal",
          prefs.answerLength === "short"
            ? "Short"
            : prefs.answerLength === "detailed"
              ? "Detailed"
              : "Normal",
        ]
          .filter(Boolean)
          .join(" · "),
      ),
      section("controlSpeed", "Control speed", speedLabel(prefs.controlSpeed)),
      section(
        "voiceExtras",
        "Voice extras",
        `${prefs.dictationWaitSeconds || 5}s${prefs.readAloud ? " · Read aloud" : ""}`,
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
        retentionLabel(prefs.retentionDays || 0),
      ),
      section(
        "diagnostics",
        "Diagnostics & About",
        prefs.diagnostics ? "On" : fmt("Version {version}", { version: prefs.version }),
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
              const nextName = nameInput.value.trim();
              const nextAbout = aboutInput.value.trim();
              await set("callName", nextName);
              await set("aboutMe", nextAbout);
            }),
          ),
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
          choices(
            "Dictation wait time",
            [3, 5, 8, 12, 15].map((sec) => ({
              value: String(sec),
              title: fmt("{seconds} seconds", { seconds: sec }),
              detail: "Wait before stopping after silence",
            })),
            String(prefs.dictationWaitSeconds || 5),
            attempt((v) => set("dictationWaitSeconds", Number(v))),
          ),
          toggles(
            "Read answers aloud",
            "Speak replies when a task finishes",
            !!prefs.readAloud,
            attempt((v) => set("readAloud", v)),
          ),
        ];
      },
      quiet() {
        const prefs = api.prefs;
        const startInput = h("input", {
          type: "time",
          value: prefs.quietHoursStart || "23:00",
          onchange: attempt(() => set("quietHoursStart", startInput.value)),
        });
        const endInput = h("input", {
          type: "time",
          value: prefs.quietHoursEnd || "07:00",
          onchange: attempt(() => set("quietHoursEnd", endInput.value)),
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
          btn("sec", "Export settings JSON", () => {
            const payload = {
              theme: prefs.theme,
              fontSize: prefs.fontSize,
              callName: prefs.callName,
              tone: prefs.tone,
              answerLength: prefs.answerLength,
              aboutMe: prefs.aboutMe,
              controlSpeed: prefs.controlSpeed,
              dictationWaitSeconds: prefs.dictationWaitSeconds,
              readAloud: prefs.readAloud,
              quietHoursEnabled: prefs.quietHoursEnabled,
              quietHoursStart: prefs.quietHoursStart,
              quietHoursEnd: prefs.quietHoursEnd,
              retentionDays: prefs.retentionDays,
              diagnostics: prefs.diagnostics,
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], {
              type: "application/json",
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "sachi-dive-settings.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }),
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

  function speak(text, prefs) {
    if (!prefs?.readAloud || !text || typeof window.speechSynthesis === "undefined")
      return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(String(text));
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
