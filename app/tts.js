// Local Kokoro-82M TTS wrapper using kokoro-js (ONNX in Node/Electron).
// Lazy-loads the model on first synthesize() call and caches it in memory.

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

const KOKORO_VOICES = [
  { id: "af_heart", label: "Heart (US Female)" },
  { id: "af_bella", label: "Bella (US Female)" },
  { id: "af_sky", label: "Sky (US Female)" },
  { id: "am_adam", label: "Adam (US Male)" },
  { id: "am_michael", label: "Michael (US Male)" },
  { id: "bf_emma", label: "Emma (UK Female)" },
  { id: "bm_george", label: "George (UK Male)" },
];

const VOICE_IDS = KOKORO_VOICES.map((v) => v.id);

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
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write("data", 36);
  buffer.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), 44 + i * 2);
  }
  return buffer;
}

class LocalKokoroTTS {
  constructor() {
    this._instance = null;
    this._loading = null;
  }

  async ensureLoaded() {
    if (this._instance) return this._instance;
    if (!this._loading) {
      this._loading = (async () => {
        const { KokoroTTS } = await import("kokoro-js");
        const instance = await KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: "q8",
        });
        this._instance = instance;
        return instance;
      })().catch((err) => {
        this._loading = null;
        throw err;
      });
    }
    return this._loading;
  }

  async synthesize(text, voice = "af_heart") {
    const clean = String(text || "").trim().slice(0, 800);
    if (!clean) throw Error("No text to speak.");
    const picked = normalizeVoice(voice);
    const tts = await this.ensureLoaded();
    const audio = await tts.generate(clean, { voice: picked });
    const samples = audio.audio;
    const sampleRate = audio.sampling_rate || 24000;
    const wav = encodeWav(samples, sampleRate);
    return {
      wavBase64: wav.toString("base64"),
      mimeType: "audio/wav",
      voice: picked,
      sampleRate,
    };
  }
}

module.exports = {
  MODEL_ID,
  KOKORO_VOICES,
  VOICE_IDS,
  normalizeVoice,
  encodeWav,
  LocalKokoroTTS,
};
