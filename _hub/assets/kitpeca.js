/* Kit para a peça: como o PDF juntado aos autos não reproduz vídeo, gera um Word com a sequência de quadros-chave
   do vídeo (legendados com data, hora e situação), o hash SHA-256 do arquivo, o QR code do link e um texto de
   metodologia pronto para a peça. Compartilhado pelas ferramentas de GPS e do mapa ambiental. */
(function (root) {
  "use strict";
  const P = () => root.TPC_PECA;
  function lib(url, cdn, ok) { if (ok()) return Promise.resolve(); return new Promise((res, rej) => { const t = i => { const u = [new URL(url, location.href).href, cdn][i]; if (!u) return rej(new Error("Não foi possível carregar o gerador de QR code.")); const s = document.createElement("script"); s.src = u; s.onload = () => ok() ? res() : t(i + 1); s.onerror = () => { s.remove(); t(i + 1); }; document.head.appendChild(s); }; t(0); }); }
  const qrLib = () => lib("../vendor/qrcode/qrcode.js", "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js", () => typeof root.qrcode === "function");

  async function sha256(blob) { const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join(""); }
  const bytesDe = canvas => new Promise((res, rej) => canvas.toBlob(b => b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error("Não foi possível gerar a imagem.")), "image/jpeg", 0.86));
  const pngDe = canvas => new Promise((res, rej) => canvas.toBlob(b => b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error("Não foi possível gerar a imagem.")), "image/png"));
  async function qr(texto, px) {
    await qrLib(); const q = root.qrcode(0, "M"); q.addData(unescape(encodeURIComponent(texto))); q.make();
    const n = q.getModuleCount(), borda = 4, lado = px || 600, m = lado / (n + borda * 2), cv = document.createElement("canvas"); cv.width = cv.height = lado;
    const c = cv.getContext("2d"); c.fillStyle = "#fff"; c.fillRect(0, 0, lado, lado); c.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) c.fillRect(Math.floor((k + borda) * m), Math.floor((r + borda) * m), Math.ceil(m), Math.ceil(m));
    return { canvas: cv, bytes: await pngDe(cv) };
  }
  const mmss = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
  function baixar(blob, nome) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }

  /* o: { titulo, caso, video: { nome, hash, tam, dur, W, H } | null, link, metodologia: [texto], quadros: [{ bytes, W, H, tVideo, quando, desc }] } */
  async function documento(o) {
    const b = [{ t: "tit", texto: o.titulo || "QUADROS DO VÍDEO E AUTENTICAÇÃO PARA A PEÇA" }];
    const v = o.video;
    b.push({ t: "tab", larg: [1.5, 3], linhas: [
      ["Processo ou caso", o.caso || "não informado"],
      ["Arquivo do vídeo", v ? v.nome + (v.tam ? " (" + (v.tam / 1048576).toFixed(1).replace(".", ",") + " MB)" : "") : "gere o vídeo ou indique o arquivo final para calcular o hash"],
      ["Duração e resolução", v && v.dur ? mmss(v.dur) + (v.W ? " · " + v.W + " × " + v.H : "") : "—"],
      ["Hash SHA-256", v && v.hash ? v.hash : "não calculado"],
      ["Link de acesso", o.link || "não informado"]
    ] });
    b.push({ t: "h", texto: "Texto sugerido para a peça" });
    (o.metodologia || []).forEach(t => b.push({ t: "p", r: t }));
    if (v && v.hash) { b.push({ t: "p", r: "O arquivo do vídeo tem o seguinte hash SHA-256, código que funciona como sua impressão digital: qualquer alteração no vídeo, por mínima que seja, produz um código diferente, o que permite ao juízo e às partes conferir que o arquivo juntado é exatamente o descrito nesta peça." }); b.push({ t: "cit", texto: [[v.hash, "bo"]] }); }
    if (o.link) { const q = await qr(o.link, 600); b.push({ t: "p", r: "O vídeo pode ser assistido pelo QR code abaixo ou pelo endereço " + o.link + ", e foi também juntado aos autos como mídia própria." }); b.push({ t: "img", dados: q.bytes, tipo: "png", larg: 4, alt: 4, legenda: "QR code de acesso ao vídeo" }); }
    if (o.quadros && o.quadros.length) {
      b.push({ t: "h", texto: "Sequência de quadros do vídeo" });
      b.push({ t: "p", r: "Os quadros abaixo reproduzem momentos do vídeo, com a data e a hora correspondentes nos documentos dos autos e o ponto em que aparecem no vídeo (minutos e segundos)." });
      o.quadros.forEach((q, i) => { const alt = 15 * q.H / q.W; b.push({ t: "img", dados: q.bytes, tipo: "jpeg", larg: 15, alt, legenda: [["Figura " + (i + 1) + ". ", "bo"], [q.quando + " (vídeo, " + mmss(q.tVideo) + "): " + q.desc, "i"]] }); });
      b.push({ t: "sub", texto: "Quadro-resumo" });
      b.push({ t: "tab", cab: ["Figura", "Vídeo", "Data e hora", "O que mostra"], larg: [0.6, 0.6, 1.3, 3.6], linhas: o.quadros.map((q, i) => [String(i + 1), mmss(q.tVideo), q.quando, q.desc]) });
    }
    return P().docx(b);
  }
  root.KIT_PECA = { sha256, qr, bytesDe, documento, mmss, baixar };
})(typeof window !== "undefined" ? window : globalThis);
