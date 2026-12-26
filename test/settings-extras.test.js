const test = require("node:test");
const assert = require("node:assert/strict");
const { setOption } = require("../app/options");
const {
  extraPrefs,
  controlSpeedScale,
  fontScale,
  isInQuietHours,
  personalizationPrompt,
  searchSettings,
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

  assert.equal(config.theme, "light");
  assert.equal(controlSpeedScale(config), 0.7);
  assert.equal(fontScale(config), 1.15);
  assert.throws(() => setOption(config, "theme", "invalid"));
  assert.throws(() => setOption(config, "quietHoursStart", "99:99"));
  assert.throws(() => setOption(config, "dictationWaitSeconds", 42));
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
  assert.deepEqual(searchSettings("   "), []);
});
