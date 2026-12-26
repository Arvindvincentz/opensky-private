// Browser-side UI extension for Sachi dive settings (OpenPhoneUse-inspired).
// Kept standalone (using local display text helper) so app/i18n.js stays untouched
// for conflict-free upstream merges.
(() => {
  const core = window.SachiSettingsCore;
  const search = (q) => (core ? core.searchSettings(q) : []);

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
        `${prefs.readAloud ? "Read aloud · " : ""}${(prefs.ttsEngine || "system") === "kokoro" ? prefs.ttsVoice || "af_heart" : "System"}`,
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
        const status = h("p.tip", { hidden: !lastTtsStatus }, lastTtsStatus);
        const voiceOptions = (core?.KOKORO_VOICES || []).map((v) => ({
          value: v.id,
          title: v.label,
          detail: v.detail,
        }));
        const playSample = async (voice) => {
          lastTtsStatus = `Loading ${voice} (Kokoro-82M)…`;
          status.hidden = false;
          status.textContent = lastTtsStatus;
          const sample = `Hi${prefs.callName ? " " + prefs.callName : ""}, this is Sachi dive speaking.`;
          const result = await speak(sample, {
            ...prefs,
            readAloud: true,
            ttsEngine: "kokoro",
            ttsVoice: voice,
          });
          if (result.cancelled) return;
          lastTtsStatus =
            result.mode === "kokoro"
              ? `Active voice: ${voice} (Kokoro-82M)`
              : `Fallback to system voice${result.error ? ": " + result.error : "."}`;
          status.hidden = false;
          status.textContent = lastTtsStatus;
        };
        return [
          toggles(
            "Read answers aloud",
            "Speak replies when a task finishes",
            !!prefs.readAloud,
            attempt((v) => set("readAloud", v)),
          ),
          row(
            "TTS engine",
            "System (instant) or Kokoro 82M (offline neural)",
            segments(
              "TTS engine",
              [
                ["system", "System (instant)"],
                ["kokoro", "Kokoro 82M"],
              ],
              prefs.ttsEngine || "system",
              attempt((v) => set("ttsEngine", v)),
            ),
          ),
          (prefs.ttsEngine || "system") === "kokoro"
            ? choices(
                "Kokoro voice",
                voiceOptions,
                prefs.ttsVoice || "af_heart",
                attempt((v) => {
                  // Play immediately and save in parallel so switching feels snappy.
                  playSample(v);
                  return set("ttsVoice", v);
                }),
              )
            : tip("Instant system voice (0–50 ms, zero extra memory). Switch to Kokoro 82M for 28 offline neural voices."),
          status,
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
            const payload = core ? core.extraPrefs(prefs) : {};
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

  let activeAudio = null;
  let activeUrl = null;
  let speakSeq = 0;
  let lastTtsStatus = "";
  const audioCache = new Map();

  // Convert IPC binary buffer (fast path) or base64 fallback into a blob: URL
  // allowed by bar.html CSP (media-src 'self' blob:).
  function toBlobUrl(res) {
    if (res?.wavBytes) {
      return URL.createObjectURL(
        new Blob([res.wavBytes], { type: res.mimeType || "audio/wav" }),
      );
    }
    const binary = atob(res.wavBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return URL.createObjectURL(
      new Blob([bytes], { type: res.mimeType || "audio/wav" }),
    );
  }

  function stopActiveAudio() {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.src = "";
      activeAudio = null;
    }
    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = null;
    }
  }

  function cancelSystemSpeech() {
    if (
      typeof window.speechSynthesis !== "undefined" &&
      (window.speechSynthesis.speaking || window.speechSynthesis.pending)
    ) {
      window.speechSynthesis.cancel();
    }
  }

  function speakSystem(text, prefs) {
    if (typeof window.speechSynthesis === "undefined") return "none";
    try {
      cancelSystemSpeech();
      const utter = new SpeechSynthesisUtterance(String(text));
      if (prefs.language && prefs.language !== "auto") utter.lang = prefs.language;
      window.speechSynthesis.speak(utter);
      return "system";
    } catch {
      return "none";
    }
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

  // Split replies into short sentence chunks so the first phrase starts playing
  // right away while remaining sentences synthesize in the background.
  function splitSentences(text) {
    const raw = text.match(/[^.!?\n]+[.!?\n]*/g) || [text];
    const chunks = [];
    for (const part of raw) {
      const s = part.trim();
      if (!s) continue;
      if (chunks.length && chunks[chunks.length - 1].length < 20) {
        chunks[chunks.length - 1] += " " + s;
      } else if (chunks.length === 0 && s.length > 52) {
        const pause = s.search(/[,;:]\s+/);
        if (pause >= 16 && pause <= 48) {
          chunks.push(s.slice(0, pause + 1).trim());
          chunks.push(s.slice(pause + 1).trim());
        } else {
          chunks.push(s);
        }
      } else {
        chunks.push(s);
      }
    }
    return chunks.length ? chunks : [text];
  }

  async function fetchTtsChunk(chunk, voice, seq) {
    const cacheKey = `${voice}\0${chunk}`;
    const cached = audioCache.get(cacheKey);
    if (cached) return { ok: true, res: cached };
    const res = await sky.invoke("tts", chunk, voice);
    if (seq !== speakSeq) return { cancelled: true };
    if (res?.ok && (res.wavBytes || res.wavBase64)) {
      if (audioCache.size > 80) audioCache.clear();
      audioCache.set(cacheKey, res);
      return { ok: true, res };
    }
    return { ok: false, error: res?.error || "Kokoro returned no audio." };
  }

  let streamVoice = "";
  let streamSpokenPrefix = "";
  let streamQueue = [];
  let streamRunning = false;
  let streamSeq = 0;

  function resetStream() {
    streamSpokenPrefix = "";
    streamQueue = [];
    streamRunning = false;
  }

  async function pumpStream(prefs, seq) {
    if (streamRunning) return;
    streamRunning = true;
    try {
      while (streamQueue.length && seq === speakSeq) {
        const entry = streamQueue.shift();
        const item = await entry.promise;
        if (item.cancelled || seq !== speakSeq) break;
        if (!item.ok) {
          speakSystem(entry.text, prefs);
          continue;
        }
        const url = toBlobUrl(item.res);
        const audio = new Audio(url);
        activeUrl = url;
        activeAudio = audio;
        await new Promise((resolve) => {
          const done = () => {
            if (activeUrl === url) {
              URL.revokeObjectURL(url);
              activeUrl = null;
            }
            resolve();
          };
          audio.onended = done;
          audio.onerror = done;
          audio.play().catch(done);
        });
      }
    } finally {
      if (seq === speakSeq) streamRunning = false;
    }
  }

  function enqueueChunk(chunk, voice, prefs, seq) {
    const clean = chunk.trim();
    if (!clean) return;
    const promise = fetchTtsChunk(clean, voice, seq);
    streamQueue.push({ text: clean, promise });
    pumpStream(prefs, seq);
  }

  function streamSpeak(partialText, prefs) {
    if (
      !prefs?.readAloud ||
      (prefs.ttsEngine || "system") !== "kokoro" ||
      typeof sky === "undefined"
    )
      return;
    const clean = cleanForSpeech(partialText);
    if (!clean) return;
    const voice = prefs.ttsVoice || "af_heart";
    if (
      streamVoice !== voice ||
      !streamSpokenPrefix ||
      !clean.startsWith(streamSpokenPrefix)
    ) {
      if (!clean.startsWith(streamSpokenPrefix)) {
        streamSeq = ++speakSeq;
        stopActiveAudio();
        cancelSystemSpeech();
        resetStream();
      }
      streamVoice = voice;
    }
    const rest = clean.slice(streamSpokenPrefix.length);
    const match = rest.match(/^([\s\S]*?[.!?])\s+/);
    if (!match) return;
    const ready = match[1].trim();
    if (ready.length < 10) return;
    streamSpokenPrefix += match[0];
    enqueueChunk(ready, voice, prefs, streamSeq);
  }

  async function speak(text, prefs) {
    const clean = cleanForSpeech(text);
    if (!prefs?.readAloud || !clean) return { mode: "none" };

    const voice = prefs.ttsVoice || "af_heart";
    if (
      streamSpokenPrefix &&
      streamVoice === voice &&
      clean.startsWith(streamSpokenPrefix) &&
      (prefs.ttsEngine || "system") === "kokoro" &&
      typeof sky !== "undefined"
    ) {
      const tail = clean.slice(streamSpokenPrefix.length).trim();
      streamSpokenPrefix = "";
      if (tail) {
        for (const chunk of splitSentences(tail)) {
          enqueueChunk(chunk, voice, prefs, streamSeq);
        }
      }
      return { mode: "kokoro" };
    }

    resetStream();
    const seq = ++speakSeq;
    streamSeq = seq;
    stopActiveAudio();
    cancelSystemSpeech();

    let error = "";
    if ((prefs.ttsEngine || "system") === "kokoro" && typeof sky !== "undefined") {
      try {
        const chunks = splitSentences(clean);
        let nextPromise = fetchTtsChunk(chunks[0], voice, seq);
        for (let i = 0; i < chunks.length; i++) {
          const item = await nextPromise;
          if (item.cancelled || seq !== speakSeq)
            return { mode: "cancelled", cancelled: true };
          if (!item.ok) {
            error = item.error;
            if (i === 0) break;
            return { mode: "kokoro", error };
          }
          // Prefetch the next sentence while the current one plays.
          if (i + 1 < chunks.length) {
            nextPromise = fetchTtsChunk(chunks[i + 1], voice, seq);
          }
          const url = toBlobUrl(item.res);
          const audio = new Audio(url);
          activeUrl = url;
          activeAudio = audio;
          await new Promise((resolve) => {
            const done = () => {
              if (activeUrl === url) {
                URL.revokeObjectURL(url);
                activeUrl = null;
              }
              resolve();
            };
            audio.onended = done;
            audio.onerror = done;
            audio.play().catch(done);
          });
          if (seq !== speakSeq) return { mode: "cancelled", cancelled: true };
        }
        if (!error) return { mode: "kokoro" };
      } catch (err) {
        if (seq !== speakSeq) return { mode: "cancelled", cancelled: true };
        error = err?.message || String(err);
      }
    }
    if (seq !== speakSeq) return { mode: "cancelled", cancelled: true };
    return { mode: speakSystem(clean, prefs), error };
  }

  window.SachiSettingsExtras = {
    applyAppearance,
    speak,
    streamSpeak,
    mainRows,
    titles,
    buildPages,
  };
})();
