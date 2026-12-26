// Pure helpers shared between app/tts.js and app/tts-worker.js.
const { KOKORO_VOICES, TTS_VOICES: VOICE_IDS } = require("./settings-extras");

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

function normalizeVoice(voice) {
  return VOICE_IDS.includes(voice) ? voice : "af_heart";
}

// Encodes mono Float32Array PCM samples (-1..1) into a standard 16-bit WAV Buffer.
function encodeWav(samples, sampleRate = 24000) {
  const length = samples.length;
  const buffer = Buffer.alloc(44 + length * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + length * 2, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(
      s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff),
      44 + i * 2,
    );
  }
  return buffer;
}

module.exports = {
  MODEL_ID,
  KOKORO_VOICES,
  VOICE_IDS,
  normalizeVoice,
  encodeWav,
};
