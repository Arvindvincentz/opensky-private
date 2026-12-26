// Self-contained OpenPhoneUse-inspired settings for Sachi dive.
// Kept in a separate module to minimize merge conflicts with upstream/main.

const THEME_MODES = ["system", "light", "dark"];
const FONT_SIZES = ["default", "large", "largest"];
const FONT_SCALES = { default: 1, large: 1.15, largest: 1.3 };
const TONES = ["formal", "casual"];
const ANSWER_LENGTHS = ["short", "normal", "detailed"];
const CONTROL_SPEEDS = ["fast", "normal", "slow"];
const CONTROL_SPEED_SCALES = { fast: 0.7, normal: 1.0, slow: 1.4 };
const DICTATION_WAIT_OPTIONS = [3, 5, 8, 12, 15];
const RETENTION_OPTIONS = [0, 30, 90, 365];
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const isBool = (v) => typeof v === "boolean";
const isHHMM = (v) => typeof v === "string" && HHMM.test(v);

const extraOptions = {
  theme: (v) => THEME_MODES.includes(v),
  fontSize: (v) => FONT_SIZES.includes(v),
  callName: (v) => typeof v === "string" && v.length <= 60,
  tone: (v) => TONES.includes(v),
  answerLength: (v) => ANSWER_LENGTHS.includes(v),
  aboutMe: (v) => typeof v === "string" && v.length <= 1000,
  controlSpeed: (v) => CONTROL_SPEEDS.includes(v),
  dictationWaitSeconds: (v) => DICTATION_WAIT_OPTIONS.includes(v),
  readAloud: isBool,
  quietHoursEnabled: isBool,
  quietHoursStart: isHHMM,
  quietHoursEnd: isHHMM,
  retentionDays: (v) => RETENTION_OPTIONS.includes(v),
  diagnostics: isBool,
  terminalAccess: isBool,
};

function extraPrefs(config = {}) {
  return {
    theme: THEME_MODES.includes(config.theme) ? config.theme : "system",
    fontSize: FONT_SIZES.includes(config.fontSize) ? config.fontSize : "default",
    callName: typeof config.callName === "string" ? config.callName : "",
    tone: TONES.includes(config.tone) ? config.tone : "formal",
    answerLength: ANSWER_LENGTHS.includes(config.answerLength)
      ? config.answerLength
      : "normal",
    aboutMe: typeof config.aboutMe === "string" ? config.aboutMe : "",
    controlSpeed: CONTROL_SPEEDS.includes(config.controlSpeed)
      ? config.controlSpeed
      : "normal",
    dictationWaitSeconds: DICTATION_WAIT_OPTIONS.includes(
      config.dictationWaitSeconds,
    )
      ? config.dictationWaitSeconds
      : 5,
    readAloud: !!config.readAloud,
    quietHoursEnabled: !!config.quietHoursEnabled,
    quietHoursStart: isHHMM(config.quietHoursStart)
      ? config.quietHoursStart
      : "23:00",
    quietHoursEnd: isHHMM(config.quietHoursEnd) ? config.quietHoursEnd : "07:00",
    retentionDays: RETENTION_OPTIONS.includes(config.retentionDays)
      ? config.retentionDays
      : 0,
    diagnostics: !!config.diagnostics,
    terminalAccess: !!config.terminalAccess,
  };
}

function controlSpeedScale(config = {}) {
  const mode = CONTROL_SPEEDS.includes(config.controlSpeed)
    ? config.controlSpeed
    : "normal";
  return CONTROL_SPEED_SCALES[mode];
}

function fontScale(config = {}) {
  const mode = FONT_SIZES.includes(config.fontSize)
    ? config.fontSize
    : "default";
  return FONT_SCALES[mode];
}

function parseMinutes(hhmm) {
  if (!isHHMM(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// Handles overnight ranges such as 23:00–07:00 cleanly.
function isInQuietHours(config = {}, date = new Date()) {
  if (!config.quietHoursEnabled) return false;
  const start = parseMinutes(config.quietHoursStart ?? "23:00");
  const end = parseMinutes(config.quietHoursEnd ?? "07:00");
  if (start === null || end === null || start === end) return false;
  const now = date.getHours() * 60 + date.getMinutes();
  return start < end ? now >= start && now < end : now >= start || now < end;
}

// Matches OpenPhoneUse's AgentPrompt.personal() block so models reliably
// remember the user's name, tone, answer length, and background.
function personalizationPrompt(config = {}) {
  const callName =
    typeof config.callName === "string" ? config.callName.trim().slice(0, 60) : "";
  const aboutMe =
    typeof config.aboutMe === "string"
      ? config.aboutMe.trim().replace(/\s+/g, " ").slice(0, 1000)
      : "";
  const hasAny =
    callName ||
    aboutMe ||
    config.tone === "casual" ||
    config.answerLength === "short" ||
    config.answerLength === "detailed";
  if (!hasAny) return "";
  const lines = ["Personalization:"];
  if (callName)
    lines.push(
      `- The user's name is "${callName}". Address the user as "${callName}", and if asked what their name is, answer "${callName}".`,
    );
  if (config.tone === "casual")
    lines.push("- Tone: casual and friendly.");
  else if (config.tone === "formal") lines.push("- Tone: polite.");
  if (config.answerLength === "short")
    lines.push("- Answer length: short, only the key point in one or two sentences.");
  else if (config.answerLength === "detailed")
    lines.push("- Answer length: thorough: reasons, options, examples and caveats, nothing left out.");
  else if (config.answerLength === "normal")
    lines.push("- Answer length: detailed enough, key point first.");
  if (aboutMe)
    lines.push(`- What the user told you about themselves: ${aboutMe}`);
  return lines.join("\n");
}

function greetingPreview(config = {}) {
  const name =
    typeof config.callName === "string" ? config.callName.trim().slice(0, 60) : "";
  const tone = config.tone === "casual" ? "casual" : "formal";
  const length = ANSWER_LENGTHS.includes(config.answerLength)
    ? config.answerLength
    : "normal";

  const hello =
    tone === "casual"
      ? name
        ? `Hey ${name}!`
        : "Hey!"
      : name
        ? `Hello, ${name}.`
        : "Hello.";

  if (length === "short") {
    return tone === "casual"
      ? `${hello} Got it — I'll keep things brief.`
      : `${hello} Understood. I will keep responses brief.`;
  }
  if (length === "detailed") {
    return tone === "casual"
      ? `${hello} I'll walk you through the reasons, options, and examples step by step.`
      : `${hello} I will provide thorough explanations with reasoning, options, and examples.`;
  }
  return tone === "casual"
    ? `${hello} I'll lead with the key point and add helpful context.`
    : `${hello} How can I help you today? I will lead with the key point first.`;
}

const SETTINGS_GROUPS = [
  { id: "assistant", title: "Assistant", items: ["ai", "voice", "voiceExtras", "personal"] },
  { id: "behavior", title: "Behavior & Safety", items: ["ask", "controlSpeed", "quiet", "access", "terminalAccess"] },
  { id: "appearance", title: "Appearance & App", items: ["display", "shortcut"] },
  { id: "system", title: "System & Data", items: ["privacy", "diagnostics", "more"] },
];

const SETTINGS_INDEX = [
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
  { id: "terminalAccess", title: "Terminal access", keywords: ["shell", "terminal", "command", "powershell", "cmd", "bash", "run"] },
];

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");

function searchSettings(query) {
  const q = norm(query);
  if (!q) return [];
  return SETTINGS_INDEX.map((entry) => {
    const title = norm(entry.title);
    let rank = -1;
    if (title.startsWith(q)) rank = 0;
    else if (title.includes(q)) rank = 1;
    else if (entry.keywords.some((k) => norm(k).includes(q))) rank = 2;
    return rank >= 0 ? { rank, entry } : null;
  })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.entry);
}

const TERMINAL_MARKER_RE = /\[\[TERMINAL:\s*([^\r\n]+?)\s*\]\]/;

function terminalInstructions(config = {}) {
  if (config && config.terminalAccess) {
    return [
      "Terminal access is **enabled** on this computer. Do NOT claim you lack terminal access.",
      "**Terminal-first rule:** Prefer `[[TERMINAL: <command>]]` FIRST over GUI clicks or screenshots whenever a task involves files, folders, searching, git, npm/node/python, running scripts, checking processes/system info, opening apps/URLs (`Start-Process`), or reading/editing text.",
      "On Windows, open websites/URLs with **`Start-Process 'https://...'`** (NEVER `Start-Process chrome 'https://...'` or assume `chrome`, `brave`, or `edge` is on `PATH`).",
      "Use GUI clicks/screenshots **only** when a visual app or UI truly has no reliable command-line shortcut (e.g. interacting inside a webpage, visual inspection, or chat buttons).",
      "Reply with **exactly one** clean, verified single-line command — PowerShell on Windows or `/bin/sh` on macOS/Linux — formatted as: `[[TERMINAL: <command>]]`",
      "Quick PowerShell examples: `Get-ChildItem`, `Get-Content`, `Start-Process`, `Get-Process`, `git status`, `node -v`.",
      "Safety policy: safe `readonly` commands and opening URLs/apps run **autonomously with no permission prompt**; only genuinely risky/destructive `confirm` actions (deleting files, system installs, `git push`/`reset`, killing processes, `-Verb RunAs`) ask permission first; `blocked` destructive commands are always refused.",
    ].join("\n");
  }
  return "Terminal access is currently off. You can enable it in Settings → Behavior & Safety → Terminal access.";
}

function extractTerminalMarker(text) {
  if (typeof text !== "string") return null;
  const match = TERMINAL_MARKER_RE.exec(text);
  if (!match) return null;
  const command = match[1].trim();
  return command ? { command } : null;
}

const api = {
  THEME_MODES,
  FONT_SIZES,
  FONT_SCALES,
  TONES,
  ANSWER_LENGTHS,
  CONTROL_SPEEDS,
  CONTROL_SPEED_SCALES,
  DICTATION_WAIT_OPTIONS,
  RETENTION_OPTIONS,
  SETTINGS_GROUPS,
  SETTINGS_INDEX,
  extraOptions,
  extraPrefs,
  controlSpeedScale,
  fontScale,
  isInQuietHours,
  personalizationPrompt,
  greetingPreview,
  searchSettings,
  terminalInstructions,
  extractTerminalMarker,
};

if (typeof module !== "undefined") module.exports = api;
if (typeof window !== "undefined") window.SachiSettingsCore = api;
