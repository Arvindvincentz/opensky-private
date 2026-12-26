const test = require("node:test");
const assert = require("node:assert/strict");
const { setOption } = require("../app/options");
const {
  SETTINGS_GROUPS,
  SETTINGS_INDEX,
  extraPrefs,
  controlSpeedScale,
  fontScale,
  isInQuietHours,
  personalizationPrompt,
  greetingPreview,
  searchSettings,
  terminalInstructions,
  extractTerminalMarker,
} = require("../app/settings-extras");

test("extraPrefs provides safe defaults for empty or invalid config", () => {
  const prefs = extraPrefs({
    theme: "neon",
    fontSize: "huge",
    dictationWaitSeconds: 99,
    retentionDays: 7,
    quietHoursStart: "25:00",
    controlSpeed: "warp",
  });
  assert.equal(prefs.theme, "system");
  assert.equal(prefs.fontSize, "default");
  assert.equal(prefs.dictationWaitSeconds, 5);
  assert.equal(prefs.retentionDays, 0);
  assert.equal(prefs.quietHoursStart, "23:00");
  assert.equal(prefs.quietHoursEnd, "07:00");
  assert.equal(prefs.controlSpeed, "normal");
  assert.equal(prefs.readAloud, false);
  assert.equal(prefs.quietHoursEnabled, false);
  assert.equal(prefs.diagnostics, false);
  assert.equal(extraPrefs({}).terminalAccess, false);
});

test("setOption accepts valid OpenPhoneUse-inspired settings and rejects invalid ones", () => {
  let config = {};
  config = setOption(config, "theme", "light");
  config = setOption(config, "fontSize", "large");
  config = setOption(config, "callName", "Arvind");
  config = setOption(config, "tone", "casual");
  config = setOption(config, "answerLength", "short");
  config = setOption(config, "controlSpeed", "fast");
  config = setOption(config, "dictationWaitSeconds", 8);
  config = setOption(config, "readAloud", true);
  config = setOption(config, "quietHoursEnabled", true);
  config = setOption(config, "quietHoursStart", "22:30");
  config = setOption(config, "quietHoursEnd", "06:45");
  config = setOption(config, "retentionDays", 90);
  config = setOption(config, "diagnostics", true);
  config = setOption(config, "terminalAccess", true);

  assert.equal(config.terminalAccess, true);
  assert.equal(config.theme, "light");
  assert.equal(controlSpeedScale(config), 0.7);
  assert.equal(fontScale(config), 1.15);
  assert.throws(() => setOption(config, "theme", "invalid"));
  assert.throws(() => setOption(config, "quietHoursStart", "99:99"));
  assert.throws(() => setOption(config, "dictationWaitSeconds", 42));
  assert.throws(() => setOption(config, "terminalAccess", "yes"));
});

test("isInQuietHours handles overnight and same-day ranges accurately", () => {
  const overnight = {
    quietHoursEnabled: true,
    quietHoursStart: "23:00",
    quietHoursEnd: "07:00",
  };
  assert.equal(isInQuietHours(overnight, new Date(2026, 0, 1, 23, 30)), true);
  assert.equal(isInQuietHours(overnight, new Date(2026, 0, 1, 3, 15)), true);
  assert.equal(isInQuietHours(overnight, new Date(2026, 0, 1, 7, 0)), false);
  assert.equal(isInQuietHours(overnight, new Date(2026, 0, 1, 14, 0)), false);
  assert.equal(
    isInQuietHours({ ...overnight, quietHoursEnabled: false }, new Date(2026, 0, 1, 3, 0)),
    false,
  );
  const daytime = {
    quietHoursEnabled: true,
    quietHoursStart: "09:00",
    quietHoursEnd: "17:00",
  };
  assert.equal(isInQuietHours(daytime, new Date(2026, 0, 1, 12, 0)), true);
  assert.equal(isInQuietHours(daytime, new Date(2026, 0, 1, 18, 0)), false);
});

test("personalizationPrompt builds OpenPhoneUse-style Personalization block", () => {
  const prompt = personalizationPrompt({
    callName: "Arvind",
    tone: "casual",
    answerLength: "short",
    aboutMe: "Windows\n  developer",
  });
  assert.match(prompt, /^Personalization:/);
  assert.match(prompt, /- The user's name is "Arvind"\./);
  assert.match(prompt, /- Tone: casual and friendly\./);
  assert.match(prompt, /- Answer length: short,/);
  assert.match(prompt, /- What the user told you about themselves: Windows developer/);
  assert.equal(personalizationPrompt({}), "");
  assert.equal(
    personalizationPrompt({
      callName: "",
      aboutMe: "",
      tone: "formal",
      answerLength: "normal",
    }),
    "",
  );
});

test("searchSettings finds entries by title and keywords", () => {
  assert.equal(searchSettings("theme")[0].id, "display");
  assert.equal(searchSettings("tts")[0].id, "voiceExtras");
  assert.equal(searchSettings("dnd")[0].id, "quiet");
  assert.equal(searchSettings("backup")[0].id, "privacy");
  assert.equal(searchSettings("terminal")[0].id, "terminalAccess");
  assert.deepEqual(searchSettings("   "), []);
});

test("searchSettings ranks startsWith before includes before keyword matches", () => {
  const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");
  const query = "c";
  const results = searchSettings(query);
  const rankOf = (entry) => {
    const title = norm(entry.title);
    if (title.startsWith(query)) return 0;
    if (title.includes(query)) return 1;
    if (entry.keywords.some((k) => norm(k).includes(query))) return 2;
    return -1;
  };
  const ranks = results.map(rankOf);
  assert.equal(results[0].id, "controlSpeed");
  assert.ok(ranks.includes(0) && ranks.includes(1) && ranks.includes(2));
  for (let i = 1; i < ranks.length; i++) {
    assert.ok(ranks[i] >= ranks[i - 1], `rank out of order at index ${i}`);
  }
});

test("SETTINGS_GROUPS covers every SETTINGS_INDEX id exactly once", () => {
  const indexIds = new Set(SETTINGS_INDEX.map((e) => e.id));
  const groupedIds = SETTINGS_GROUPS.flatMap((g) => g.items);
  const seen = new Set();
  for (const id of groupedIds) {
    assert.ok(indexIds.has(id), `unknown setting id in SETTINGS_GROUPS: ${id}`);
    assert.ok(!seen.has(id), `duplicate setting id in SETTINGS_GROUPS: ${id}`);
    seen.add(id);
  }
  assert.equal(seen.size, indexIds.size);
  assert.deepEqual(
    SETTINGS_GROUPS.map((g) => g.id),
    ["assistant", "behavior", "appearance", "system"],
  );
  assert.ok(
    SETTINGS_GROUPS.find((g) => g.id === "behavior").items.includes("terminalAccess"),
  );
});

test("greetingPreview reflects callName, tone, and answerLength variations", () => {
  const defaultMsg = greetingPreview();
  const formalNormal = greetingPreview({ tone: "formal", answerLength: "normal" });
  assert.equal(defaultMsg, formalNormal);
  assert.ok(defaultMsg.length > 0);

  const named = greetingPreview({ callName: "  Arvind  ", tone: "casual", answerLength: "short" });
  assert.ok(named.includes("Arvind"));
  assert.ok(!named.includes("  Arvind  "));

  const longName = "A".repeat(80);
  const capped = greetingPreview({ callName: longName });
  assert.ok(capped.includes("A".repeat(60)));
  assert.ok(!capped.includes("A".repeat(61)));

  const variants = new Set([
    greetingPreview({ callName: "Sam", tone: "formal", answerLength: "short" }),
    greetingPreview({ callName: "Sam", tone: "formal", answerLength: "normal" }),
    greetingPreview({ callName: "Sam", tone: "formal", answerLength: "detailed" }),
    greetingPreview({ callName: "Sam", tone: "casual", answerLength: "short" }),
    greetingPreview({ callName: "Sam", tone: "casual", answerLength: "normal" }),
    greetingPreview({ callName: "Sam", tone: "casual", answerLength: "detailed" }),
  ]);
  assert.equal(variants.size, 6);
  for (const msg of variants) {
    assert.ok(msg.includes("Sam"));
  }
});

test("groupMain renders search bar and all 4 grouped cards including show/startAtLogin", () => {
  const core = require("../app/settings-extras");
  const prevWindow = global.window;
  const prevDocument = global.document;
  try {
    global.window = { SachiSettingsCore: core };
    global.document = { documentElement: { dataset: {} } };
    const uiPath = require.resolve("../app/settings-extras-ui");
    delete require.cache[uiPath];
    require(uiPath);

    const h = (tag, props, ...children) => ({
      tag,
      props: props || {},
      children,
    });
    const section = (id, title, detail) => ({ kind: "section", id, title, detail });
    const base = {
      ai: section("ai", "Your AI", ""),
      voice: section("voice", "Voice", ""),
      ask: section("ask", "Ask before", ""),
      access: section("access", "Access", ""),
      shortcut: section("shortcut", "Shortcut", ""),
      show: { kind: "row", id: "show" },
      startAtLogin: { kind: "toggle", id: "startAtLogin" },
      more: section("more", "More", ""),
    };
    const api = {
      prefs: { theme: "system", fontSize: "default", version: "0.9.16" },
      section,
      h,
      words: (t, d) => ({ t, d }),
      go: () => {},
    };
    const out = global.window.SachiSettingsExtras.groupMain(base, api);
    assert.equal(out[0].tag, "div.sachi-search-wrap");
    assert.equal(out[1].tag, "div.sachi-search-results");
    const groups = out.filter((n) => n.tag === "section.sachi-group");
    assert.equal(groups.length, 4);
    assert.deepEqual(
      groups.map((g) => g.children[0].children[0]),
      ["Assistant", "Behavior & Safety", "Appearance & App", "System & Data"],
    );
    const renderedIds = groups.flatMap((g) =>
      g.children.slice(1).map((r) => r.id),
    );
    assert.equal(renderedIds.length, 16);
    assert.ok(renderedIds.includes("show"));
    assert.ok(renderedIds.includes("startAtLogin"));
    for (const entry of SETTINGS_INDEX) {
      assert.ok(renderedIds.includes(entry.id), `Missing ${entry.id}`);
    }
  } finally {
    global.window = prevWindow;
    global.document = prevDocument;
  }
});

test("terminalInstructions reflects terminalAccess enabled and disabled states", () => {
  const enabled = terminalInstructions({ terminalAccess: true });
  assert.match(enabled, /enabled/i);
  assert.match(enabled, /Do NOT claim you lack terminal access/i);
  assert.match(enabled, /Terminal-first/i);
  assert.match(enabled, /Prefer `\[\[TERMINAL: <command>\]\]` FIRST/i);
  assert.match(enabled, /GUI clicks\/screenshots \*\*only\*\*/i);
  assert.match(enabled, /exactly one/i);
  assert.match(enabled, /\[\[TERMINAL: <command>\]\]/);
  assert.match(enabled, /PowerShell/);
  assert.match(enabled, /\/bin\/sh/);
  assert.match(enabled, /Get-ChildItem/);
  assert.match(enabled, /Get-Content/);
  assert.match(enabled, /Start-Process/);
  assert.match(enabled, /Get-Process/);
  assert.match(enabled, /git status/);
  assert.match(enabled, /node -v/);
  assert.match(enabled, /Start-Process 'https:\/\/\.\.\.'/);
  assert.match(enabled, /NEVER `Start-Process chrome/i);
  assert.match(enabled, /autonomously with no permission prompt/i);
  assert.match(enabled, /readonly/);
  assert.match(enabled, /confirm/);
  assert.match(enabled, /blocked/);

  const disabled = terminalInstructions({ terminalAccess: false });
  assert.match(disabled, /off/i);
  assert.match(disabled, /Settings → Behavior & Safety → Terminal access/);
  assert.doesNotMatch(disabled, /\[\[TERMINAL:/);

  assert.equal(terminalInstructions({}), disabled);
  assert.equal(terminalInstructions(), disabled);
});

test("extractTerminalMarker parses valid markers and rejects invalid inputs", () => {
  assert.deepEqual(extractTerminalMarker("[[TERMINAL: ls -la]]"), {
    command: "ls -la",
  });
  assert.deepEqual(
    extractTerminalMarker("Sure, checking now.\n[[TERMINAL: Get-Process]]\nDone."),
    { command: "Get-Process" },
  );
  assert.deepEqual(extractTerminalMarker("[[TERMINAL:   git status   ]]"), {
    command: "git status",
  });
  assert.deepEqual(extractTerminalMarker("[[TERMINAL: echo [ok] && pwd]]"), {
    command: "echo [ok] && pwd",
  });
  assert.deepEqual(extractTerminalMarker("`[[TERMINAL: git status]]`"), {
    command: "git status",
  });
  assert.deepEqual(
    extractTerminalMarker("```\n[[TERMINAL: git status]]\n```"),
    { command: "git status" },
  );
  assert.equal(extractTerminalMarker("[[TERMINAL: ]]"), null);
  assert.equal(extractTerminalMarker("[[TERMINAL:]]"), null);
  assert.equal(extractTerminalMarker("[[TERMINAL: echo a\necho b]]"), null);
  assert.equal(extractTerminalMarker("No marker here."), null);
  assert.equal(extractTerminalMarker(null), null);
  assert.equal(extractTerminalMarker(undefined), null);
  assert.equal(extractTerminalMarker(123), null);
  assert.equal(extractTerminalMarker({}), null);
});
