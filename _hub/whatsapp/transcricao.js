/* Transcrição local de áudios e vídeos com o Whisper (Transformers.js), num Web Worker, sem enviar a voz a terceiros.
   O modelo é baixado uma vez do Hugging Face e fica no cache do navegador. O áudio é decodificado pelo próprio
   navegador (Opus, AAC, MP3, M4A e o áudio dos vídeos MP4), convertido para 16 kHz mono e entregue ao worker. */
(function (root) {
  "use strict";
  const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
  const CODIGO = `
import { pipeline, env } from "${LIB}";
env.allowLocalModels = false;
let asr = null, atual = "";
self.onmessage = async e => {
  const d = e.data;
  try {
    if (!asr || atual !== d.modelo) {
      let gpu = false;
      try { gpu = !!(d.gpu && self.navigator && self.navigator.gpu && await self.navigator.gpu.requestAdapter()); } catch (x) { gpu = false; }
      const opc = { device: gpu ? "webgpu" : "wasm", dtype: gpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
        progress_callback: p => { if (p && p.status === "progress") self.postMessage({ tipo: "carga", arquivo: p.file, feito: p.loaded, total: p.total }); } };
      asr = await pipeline("automatic-speech-recognition", d.modelo, opc);
      atual = d.modelo;
      self.postMessage({ tipo: "pronto", gpu });
    }
    const out = await asr(d.audio, { language: d.lingua || "portuguese", task: "transcribe", chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
    self.postMessage({ tipo: "ok", id: d.id, texto: (out && out.text || "").trim(), trechos: (out && out.chunks || []).map(c => ({ t: c.timestamp, texto: c.text })) });
  } catch (err) { self.postMessage({ tipo: "erro", id: d.id, erro: String(err && err.message || err) }); }
};`;
  let worker = null, fila = Promise.resolve(), ouvintes = new Map(), aoCarregar = null;
  function obter() {
    if (worker) return worker;
    worker = new Worker(URL.createObjectURL(new Blob([CODIGO], { type: "text/javascript" })), { type: "module" });
    worker.onmessage = e => {
      const d = e.data;
      if (d.tipo === "carga" || d.tipo === "pronto") { aoCarregar && aoCarregar(d); return; }
      const f = ouvintes.get(d.id); if (!f) return; ouvintes.delete(d.id);
      d.tipo === "ok" ? f.ok(d) : f.falha(new Error(d.erro));
    };
    worker.onerror = e => { ouvintes.forEach(f => f.falha(new Error(e.message || "falha ao carregar o transcritor"))); ouvintes.clear(); worker = null; };
    return worker;
  }
  /* bytes de áudio ou vídeo -> Float32Array a 16 kHz mono e duração em segundos */
  async function decodificar(bytes) {
    const Ctx = root.AudioContext || root.webkitAudioContext; if (!Ctx) throw new Error("navegador sem suporte a áudio");
    const ctx = new Ctx();
    try {
      const buf = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      const n = Math.ceil(buf.duration * 16000); if (!n) return { audio: new Float32Array(0), duracao: 0 };
      const off = new OfflineAudioContext(1, n, 16000), src = off.createBufferSource();
      src.buffer = buf; src.connect(off.destination); src.start();
      const r = await off.startRendering();
      return { audio: r.getChannelData(0).slice(0), duracao: buf.duration };
    } finally { ctx.close && ctx.close(); }
  }
  let seq = 0;
  /* transcreve em fila (um de cada vez); progresso recebe os avisos de download do modelo */
  function transcrever(bytes, opc) {
    opc = opc || {};
    const tarefa = fila.then(async () => {
      const { audio, duracao } = await decodificar(bytes);
      if (!audio.length || duracao < 0.4) return { texto: "", trechos: [], duracao };
      aoCarregar = opc.progresso || null;
      const id = ++seq, w = obter();
      const r = await new Promise((ok, falha) => { ouvintes.set(id, { ok, falha }); w.postMessage({ id, audio, modelo: opc.modelo || "onnx-community/whisper-base", lingua: opc.lingua, gpu: opc.gpu !== false }, [audio.buffer]); });
      return { texto: r.texto, trechos: r.trechos, duracao };
    });
    fila = tarefa.catch(() => {});
    return tarefa;
  }
  root.ZAP_TRANSCRICAO = { transcrever, decodificar };
})(typeof window !== "undefined" ? window : globalThis);
