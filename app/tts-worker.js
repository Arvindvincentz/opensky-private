// Background worker thread for Kokoro-82M ONNX inference.
// Keeps Electron's main thread 100% responsive (0 ms blocking) during TTS synthesis.
const { parentPort } = require("node:worker_threads");
const { normalizeVoice, encodeWav, MODEL_ID } = require("./tts-shared");

let instance = null;
let loading = null;

async function ensureLoaded() {
  if (instance) return instance;
  if (!loading) {
    loading = (async () => {
      const { KokoroTTS } = require("kokoro-js");
      instance = await KokoroTTS.from_pretrained(MODEL_ID, { dtype: "q8" });
      return instance;
    })().catch((err) => {
      loading = null;
      throw err;
    });
  }
  return loading;
}

parentPort.on("message", async (msg) => {
  const { id, type, text, voice } = msg || {};
  try {
    if (type === "warm") {
      await ensureLoaded();
      parentPort.postMessage({ id, ok: true });
      return;
    }
    if (type === "synthesize") {
      const clean = String(text || "").trim().slice(0, 800);
      if (!clean) throw Error("No text to speak.");
      const picked = normalizeVoice(voice);
      const tts = await ensureLoaded();
      const audio = await tts.generate(clean, { voice: picked });
      const sampleRate = audio.sampling_rate || 24000;
      const wav = encodeWav(audio.audio, sampleRate);
      const arrayBuffer = wav.buffer.slice(
        wav.byteOffset,
        wav.byteOffset + wav.byteLength,
      );
      parentPort.postMessage(
        { id, ok: true, arrayBuffer, mimeType: "audio/wav", voice: picked, sampleRate },
        [arrayBuffer],
      );
      return;
    }
    parentPort.postMessage({ id, ok: false, error: "Unknown TTS worker message." });
  } catch (err) {
    parentPort.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
});
