// Non-blocking Local Kokoro-82M TTS client backed by a dedicated Worker thread.
// Keeps Electron's main thread responsive during neural speech synthesis.
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const shared = require("./tts-shared");

class LocalKokoroTTS {
  constructor() {
    this._worker = null;
    this._nextId = 1;
    this._pending = new Map();
  }

  _ensureWorker() {
    if (this._worker) return this._worker;
    const worker = new Worker(path.join(__dirname, "tts-worker.js"));
    worker.on("message", (msg) => {
      const entry = this._pending.get(msg?.id);
      if (!entry) return;
      this._pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg);
      else entry.reject(Error(msg.error || "Kokoro TTS worker error."));
    });
    worker.on("error", (err) => {
      for (const entry of this._pending.values()) entry.reject(err);
      this._pending.clear();
      this._worker = null;
    });
    worker.on("exit", () => {
      for (const entry of this._pending.values())
        entry.reject(Error("Kokoro TTS worker exited."));
      this._pending.clear();
      this._worker = null;
    });
    worker.unref?.();
    this._worker = worker;
    return worker;
  }

  _call(payload) {
    const worker = this._ensureWorker();
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      this._pending.set(id, { resolve, reject });
      worker.postMessage({ id, ...payload });
    });
  }

  async ensureLoaded() {
    await this._call({ type: "warm" });
  }

  async synthesize(text, voice = "af_heart") {
    const res = await this._call({ type: "synthesize", text, voice });
    return {
      wavBytes: new Uint8Array(res.arrayBuffer),
      mimeType: res.mimeType || "audio/wav",
      voice: res.voice,
      sampleRate: res.sampleRate,
    };
  }
}

module.exports = {
  ...shared,
  LocalKokoroTTS,
};
