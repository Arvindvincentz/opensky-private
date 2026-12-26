const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  KOKORO_VOICES,
  VOICE_IDS,
  normalizeVoice,
  encodeWav,
} = require("../app/tts");

test("KOKORO_VOICES contains 28 unique English voices all present on disk", () => {
  assert.equal(KOKORO_VOICES.length, 28);
  assert.equal(new Set(VOICE_IDS).size, VOICE_IDS.length);
  const voiceDir = path.join(__dirname, "../node_modules/kokoro-js/voices");
  for (const id of VOICE_IDS) {
    assert.ok(fs.existsSync(path.join(voiceDir, `${id}.bin`)), `Missing ${id}.bin`);
  }
  assert.equal(normalizeVoice("af_bella"), "af_bella");
  assert.equal(normalizeVoice("unknown_voice"), "af_heart");
  assert.equal(normalizeVoice(undefined), "af_heart");
});

test("encodeWav outputs valid 16-bit mono PCM WAV header and clamped samples", () => {
  const samples = new Float32Array([-2, -0.5, 0, 0.5, 2]);
  const wav = encodeWav(samples, 24000);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.toString("ascii", 12, 16), "fmt ");
  assert.equal(wav.toString("ascii", 36, 40), "data");
  assert.equal(wav.length, 44 + samples.length * 2);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt16LE(34), 16);
  // Clamped extremes
  assert.equal(wav.readInt16LE(44), -32768);
  assert.equal(wav.readInt16LE(44 + 8), 32767);
});
