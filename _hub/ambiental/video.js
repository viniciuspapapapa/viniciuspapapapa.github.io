/* Vídeo da cronologia ambiental: um trecho por evento, com a câmera voando até os pontos ligados ao fato, painel
   lateral com data, descrição, fonte e intervalo, e linha do tempo. Quadros desenhados em canvas e codificados em
   MP4 (H.264) pelo WebCodecs com o mp4-muxer; sem WebCodecs, gravação em tempo real pelo MediaRecorder. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), G = () => window.AMB;
  const FPS = 30, TILE = 256, FONTE = "'Red Hat Text', 'Segoe UI', Arial, sans-serif";
  const URLS = { ruas: (z, x, y) => "https://tile.openstreetmap.org/" + z + "/" + x + "/" + y + ".png", sat: (z, x, y) => "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/" + z + "/" + y + "/" + x };
  const ATRIB = { ruas: "Mapa © colaboradores do OpenStreetMap", sat: "Imagem © Esri, Maxar, Earthstar Geographics" };
  function lib(url, cdn, ok) { if (ok()) return Promise.resolve(); return new Promise((res, rej) => { const t = i => { const u = [new URL(url, location.href).href, cdn][i]; if (!u) return rej(new Error("Não foi possível carregar o gerador de vídeo.")); const s = document.createElement("script"); s.src = u; s.onload = () => ok() ? res() : t(i + 1); s.onerror = () => { s.remove(); t(i + 1); }; document.head.appendChild(s); }; t(0); }); }
  const muxerLib = () => lib("../vendor/mp4-muxer/mp4-muxer.js", "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js", () => typeof Mp4Muxer !== "undefined");
  const espera = ms => new Promise(r => setTimeout(r, ms));
  let CANCELAR = false, GERANDO = false;
  $("#videoBtn").onclick = () => { const p = $("#videoPainel"); p.hidden = !p.hidden; $("#videoBtn").setAttribute("aria-expanded", String(!p.hidden)); if (!p.hidden) p.scrollIntoView({ behavior: "smooth", block: "nearest" }); };
  $("#vCancelar").onclick = () => { CANCELAR = true; };
  function barra(f, txt) { $("#vBarra").hidden = f == null; if (f != null) $("#vBarra i").style.width = Math.round(f * 100) + "%"; if (txt != null) $("#vEstado").textContent = txt; }

  const merc = (lat, lon) => { const s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
  const ease = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;

  function planejar() {
    const g = G(), [W, H] = $("#vRes").value.split("x").map(Number), u = H / 720;
    let evs = g.evsAtivos(); if ($("#vSoComPontos").checked) evs = evs.filter(e => e.pts.length);
    if (!evs.length) throw new Error("Não há eventos na cronologia para o vídeo.");
    const pts = g.ativos().filter(p => !p.fora).map(p => Object.assign({}, p, { m: merc(p.lat, p.lon) }));
    const painelW = Math.round(W * 0.36), barH = Math.round(62 * u);
    const area = { x0: painelW + 40 * u, x1: W - 40 * u, y0: 40 * u, y1: H - barH - 40 * u }, ox = (area.x0 + area.x1) / 2, oy = (area.y0 + area.y1) / 2;
    const camDe = lista => {
      const ps = lista.length ? lista : pts; if (!ps.length) return { x: 0.5, y: 0.5, fz: 3 };
      const xs = ps.map(p => p.m[0]), ys = ps.map(p => p.m[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const dx = Math.max(x1 - x0, 1e-9), dy = Math.max(y1 - y0, 1e-9);
      let fz = Math.log2(Math.min((area.x1 - area.x0) * 0.8 / (dx * TILE), (area.y1 - area.y0) * 0.8 / (dy * TILE)));
      fz = Math.max(3, Math.min(lista.length === 1 ? 17 : 17.5, fz));
      return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, fz };
    };
    const geral = camDe([]), seg = (+$("#vSeg").value || 4) * FPS, trans = Math.round(0.9 * FPS), ini = Math.round(2.5 * FPS), fim = Math.round(2.5 * FPS);
    const cams = evs.map(e => camDe(pts.filter(p => e.pts.includes(p.id))));
    const N = ini + evs.length * seg + fim, quadros = [];
    for (let f = 0; f < N; f++) {
      if (f < ini) { quadros.push({ ev: -1, cam: geral }); continue; }
      if (f >= ini + evs.length * seg) { quadros.push({ ev: evs.length, cam: geral }); continue; }
      const k = Math.floor((f - ini) / seg), lf = (f - ini) % seg, de = k ? cams[k - 1] : geral, para = cams[k];
      const a = lf < trans ? ease(lf / trans) : 1;
      quadros.push({ ev: k, cam: { x: de.x + (para.x - de.x) * a, y: de.y + (para.y - de.y) * a, fz: de.fz + (para.fz - de.fz) * a }, chegada: a });
    }
    const blocos = new Set(); let ult = "";
    quadros.forEach(q => { const z = Math.floor(q.cam.fz), S = TILE * Math.pow(2, q.cam.fz), n2 = Math.pow(2, z); const x0 = Math.floor((q.cam.x - ox / S) * n2), x1 = Math.floor((q.cam.x + (W - ox) / S) * n2), y0 = Math.floor((q.cam.y - oy / S) * n2), y1 = Math.floor((q.cam.y + (H - oy) / S) * n2), ch = [z, x0, x1, y0, y1].join(); if (ch === ult) return; ult = ch; for (let x = x0; x <= x1; x++) for (let y = Math.max(0, y0); y <= Math.min(n2 - 1, y1); y++) blocos.add(z + "/" + (((x % n2) + n2) % n2) + "/" + y); });
    return { g, W, H, u, evs, pts, painelW, barH, ox, oy, quadros, N, blocos, ini, seg, base: g.base() || "sat", caso: ($("#caso").value || "").trim() };
  }
  async function baixarBlocos(pl, cache, conjunto) {
    const lista = [...(conjunto || pl.blocos)].filter(k => !cache.has(pl.base + k)); let feitos = 0, falhas = 0;
    const um = k => new Promise(res => { const [z, x, y] = k.split("/"), img = new Image(); img.crossOrigin = "anonymous"; const fim = ok => { clearTimeout(to); if (!ok) falhas++; cache.set(pl.base + k, ok ? img : null); feitos++; res(); }; const to = setTimeout(() => fim(false), 20000); img.onload = () => fim(true); img.onerror = () => fim(false); img.src = URLS[pl.base](z, x, y); });
    const fila = lista.slice(); const trab = async () => { while (fila.length && !CANCELAR) { await um(fila.shift()); if (feitos % 8 === 0) barra(feitos / Math.max(1, lista.length) * 0.2, "Baixando o mapa: " + feitos + " de " + lista.length + " blocos…"); } };
    await Promise.all(Array.from({ length: 8 }, trab));
    if (falhas > lista.length * 0.3) window.HUB.toast(falhas + " blocos do mapa não carregaram; o vídeo terá áreas em cinza.", 6000);
  }

  /* kit para a peça: blocos de mapa só dos quadros indicados, quadro final de cada evento e legendas */
  function blocosDe(pl, idxs) {
    const out = new Set();
    idxs.forEach(i => { const q = pl.quadros[i], cam = q.cam, z = Math.floor(cam.fz), S = TILE * Math.pow(2, cam.fz), n2 = Math.pow(2, z); const x0 = Math.floor((cam.x - pl.ox / S) * n2), x1 = Math.floor((cam.x + (pl.W - pl.ox) / S) * n2), y0 = Math.floor((cam.y - pl.oy / S) * n2), y1 = Math.floor((cam.y + (pl.H - pl.oy) / S) * n2); for (let x = x0; x <= x1; x++) for (let y = Math.max(0, y0); y <= Math.min(n2 - 1, y1); y++) out.add(z + "/" + (((x % n2) + n2) % n2) + "/" + y); });
    return out;
  }
  const quadroDoEvento = (pl, k) => pl.ini + k * pl.seg + pl.seg - 1;
  function momentosAuto(pl) { const com = pl.evs.map((e, k) => ({ e, k })).filter(x => x.e.pts.length); return (com.length ? com : pl.evs.map((e, k) => ({ e, k }))).slice(0, 12).map(x => x.k); }
  function legendaDe(pl, k) { const g = pl.g, e = pl.evs[k], fora = g.E.pts.filter(p => e.pts.includes(p.id) && p.fora); return e.texto.replace(/\.$/, "") + (e.fonte ? " (fonte nos autos: " + e.fonte + ")" : "") + (e.pts.length ? ". Pontos ligados no mapa: " + g.E.pts.filter(p => e.pts.includes(p.id) && !p.fora).map(p => p.codigo || p.rotulo || g.catRot(p.cat)).slice(0, 6).join("; ") : "") + (fora.length ? ". O documento traz coordenada fora da área do caso (" + fora.map(p => g.km(p.dCentro)).join(", ") + ")" : "") + "."; }

  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function quebra(c, txt, max, linhas) { const ps = String(txt || "").split(/\s+/), out = []; let l = ""; for (const p of ps) { const t = l ? l + " " + p : p; if (c.measureText(t).width > max && l) { out.push(l); l = p; if (out.length === linhas) break; } else l = t; } if (out.length < linhas && l) out.push(l); else if (out.length === linhas && l && ps.length) out[linhas - 1] = out[linhas - 1].replace(/\s*\S*$/, "") + "…"; return out; }
  function quadro(c, pl, f, cache) {
    const { g, W, H, u, ox, oy } = pl, q = pl.quadros[f], cam = q.cam, z = Math.floor(cam.fz), n2 = Math.pow(2, z), S = TILE * Math.pow(2, cam.fz);
    const T = p => [(p[0] - cam.x) * S + ox, (p[1] - cam.y) * S + oy];
    c.save(); c.fillStyle = "#3A3A36"; c.fillRect(0, 0, W, H);
    const x0 = Math.floor((cam.x - ox / S) * n2), x1 = Math.floor((cam.x + (W - ox) / S) * n2), y0 = Math.floor((cam.y - oy / S) * n2), y1 = Math.floor((cam.y + (H - oy) / S) * n2), ts = S / n2;
    for (let x = x0; x <= x1; x++) for (let y = Math.max(0, y0); y <= Math.min(n2 - 1, y1); y++) { const img = cache.get(pl.base + z + "/" + (((x % n2) + n2) % n2) + "/" + y); if (img) c.drawImage(img, Math.floor((x / n2 - cam.x) * S + ox), Math.floor((y / n2 - cam.y) * S + oy), Math.ceil(ts) + 1, Math.ceil(ts) + 1); }
    const ev = q.ev >= 0 && q.ev < pl.evs.length ? pl.evs[q.ev] : null, lig = new Set(ev ? ev.pts : []);
    /* pontos conhecidos até a data do evento, esmaecidos; os ligados ao evento em destaque */
    const ordem = pl.pts.slice().sort((a, b) => (lig.has(a.id) ? 1 : 0) - (lig.has(b.id) ? 1 : 0));
    ordem.forEach(p => {
      const conhecido = !ev ? q.ev >= pl.evs.length : p.t == null || p.t <= ev.t || lig.has(p.id); if (!conhecido) return;
      const [x, y] = T(p.m), d = lig.has(p.id), a = d ? (q.chegada || 1) : 1;
      c.globalAlpha = d ? 1 : 0.6;
      if (d) { c.beginPath(); c.arc(x, y, (16 + 6 * (1 - a)) * u, 0, Math.PI * 2); c.fillStyle = "rgba(245,239,144,0.55)"; c.fill(); }
      c.beginPath(); c.arc(x, y, (d ? 9 : 6) * u, 0, Math.PI * 2); c.fillStyle = g.catCor(p.cat); c.fill(); c.lineWidth = 2.5 * u; c.strokeStyle = "#fff"; c.stroke();
      if (d && a > 0.6) { const t = (p.codigo ? p.codigo + " · " : "") + (p.rotulo || g.catRot(p.cat)).slice(0, 44); c.font = "600 " + 13 * u + "px " + FONTE; const tw = c.measureText(t).width; rr(c, x + 14 * u, y - 12 * u, tw + 14 * u, 24 * u, 6 * u); c.fillStyle = "rgba(255,255,255,0.95)"; c.fill(); c.fillStyle = "#222"; c.textBaseline = "middle"; c.fillText(t, x + 21 * u, y + 0.5 * u); }
      c.globalAlpha = 1;
    });
    painel(c, pl, q, ev);
    c.restore();
  }
  function painel(c, pl, q, ev) {
    const { g, W, H, u, painelW, barH } = pl;
    c.fillStyle = "rgba(16,16,16,0.86)"; c.fillRect(0, 0, painelW, H - barH);
    c.textBaseline = "alphabetic"; let y = 46 * u; const x = 30 * u, mw = painelW - 60 * u;
    c.fillStyle = "#E8C547"; c.font = "700 " + 12 * u + "px " + FONTE; c.fillText("CRONOLOGIA DO CRIME AMBIENTAL", x, y);
    if (pl.caso) { y += 22 * u; c.fillStyle = "rgba(255,255,255,0.75)"; c.font = "500 " + 13 * u + "px " + FONTE; quebra(c, pl.caso, mw, 2).forEach(l => { c.fillText(l, x, y); y += 18 * u; }); }
    if (ev) {
      y += 36 * u; c.fillStyle = "#F5EF90"; c.font = "600 " + 34 * u + "px " + FONTE; c.fillText(g.dBr(ev.t, ev.prec), x, y);
      y += 16 * u; c.fillStyle = "rgba(255,255,255,0.6)"; c.font = "500 " + 12.5 * u + "px " + FONTE; c.fillText("Evento " + (q.ev + 1) + " de " + pl.evs.length, x, y);
      y += 34 * u; c.fillStyle = "#fff"; c.font = "500 " + 17 * u + "px " + FONTE; quebra(c, ev.texto, mw, 9).forEach(l => { c.fillText(l, x, y); y += 24 * u; });
      c.font = "400 " + 13 * u + "px " + FONTE; c.fillStyle = "rgba(255,255,255,0.65)"; y += 8 * u;
      if (ev.fonte) { c.fillText("Fonte: " + ev.fonte, x, y); y += 20 * u; }
      const ant = pl.evs[q.ev - 1]; if (ant) { c.fillText(g.intervalo(ant.t, ev.t) + " depois do evento anterior", x, y); y += 20 * u; }
      if (ev.pts.length) { c.fillText(ev.pts.length + (ev.pts.length === 1 ? " ponto ligado no mapa" : " pontos ligados no mapa"), x, y); y += 20 * u; }
      const fora = g.E.pts.filter(p => ev.pts.includes(p.id) && p.fora); if (fora.length) { c.fillStyle = "#FF9C8F"; quebra(c, "O documento traz " + fora.length + (fora.length === 1 ? " coordenada" : " coordenadas") + " fora da área do caso (" + fora.map(p => g.km(p.dCentro)).join(", ") + ")", mw, 3).forEach(l => { c.fillText(l, x, y); y += 18 * u; }); }
    } else {
      y += 60 * u; c.fillStyle = "#fff"; c.font = "600 " + 26 * u + "px " + FONTE;
      quebra(c, q.ev < 0 ? "Reconstituição geográfica e cronológica do caso" : "Fim da cronologia", mw, 3).forEach(l => { c.fillText(l, x, y); y += 34 * u; });
      c.font = "400 " + 14 * u + "px " + FONTE; c.fillStyle = "rgba(255,255,255,0.75)"; y += 10 * u;
      [pl.evs.length + " eventos, de " + g.dBr(pl.evs[0].t, pl.evs[0].prec) + " a " + g.dBr(pl.evs[pl.evs.length - 1].t, pl.evs[pl.evs.length - 1].prec), pl.pts.length + " pontos georreferenciados nos autos", "Coordenadas, datas e páginas conforme os documentos do processo."].forEach(t => { quebra(c, t, mw, 2).forEach(l => { c.fillText(l, x, y); y += 20 * u; }); y += 4 * u; });
    }
    /* legenda */
    const cats = [...new Set(pl.pts.map(p => p.cat))]; let ly = H - barH - 24 * u - (cats.length - 1) * 20 * u;
    c.font = "500 " + 12 * u + "px " + FONTE; cats.forEach(k => { c.beginPath(); c.arc(x + 6 * u, ly - 4 * u, 6 * u, 0, Math.PI * 2); c.fillStyle = g.catCor(k); c.fill(); c.lineWidth = 1.5 * u; c.strokeStyle = "#fff"; c.stroke(); c.fillStyle = "rgba(255,255,255,0.85)"; c.fillText(g.catRot(k), x + 20 * u, ly); ly += 20 * u; });
    /* linha do tempo */
    const by = H - barH; c.fillStyle = "rgba(16,16,16,0.92)"; c.fillRect(0, by, W, barH);
    const t0 = pl.evs[0].t, t1 = pl.evs[pl.evs.length - 1].t, tx0 = 110 * u, tx1 = W - 110 * u, X = t => pl.evs.length === 1 ? (tx0 + tx1) / 2 : tx0 + (t - t0) / Math.max(1, t1 - t0) * (tx1 - tx0);
    c.fillStyle = "rgba(255,255,255,0.18)"; c.fillRect(tx0, by + 24 * u, tx1 - tx0, 3 * u);
    pl.evs.forEach((e, k) => { const xx = X(e.t), at = k === q.ev; c.fillStyle = at ? "#F5EF90" : k < q.ev || q.ev >= pl.evs.length ? "rgba(255,255,255,0.8)" : "rgba(255,255,255,0.35)"; c.beginPath(); c.arc(xx, by + 25.5 * u, (at ? 7 : e.pts.length ? 4.5 : 3) * u, 0, Math.PI * 2); c.fill(); });
    c.font = "500 " + 12 * u + "px " + FONTE; c.fillStyle = "rgba(255,255,255,0.8)"; c.textAlign = "left"; c.fillText(g.dBr(t0, pl.evs[0].prec), 18 * u, by + 30 * u); c.textAlign = "right"; c.fillText(g.dBr(t1, pl.evs[pl.evs.length - 1].prec), W - 18 * u, by + 30 * u);
    const anos = []; for (let a = new Date(t0).getUTCFullYear() + 1; a <= new Date(t1).getUTCFullYear(); a++) anos.push(a);
    c.textAlign = "center"; c.font = "400 " + 10.5 * u + "px " + FONTE; c.fillStyle = "rgba(255,255,255,0.5)"; if (anos.length < 25) anos.forEach(a => c.fillText(String(a), X(Date.UTC(a, 0, 1)), by + 50 * u));
    c.textAlign = "right"; c.font = "500 " + 11 * u + "px " + FONTE; c.fillStyle = "#fff"; c.shadowColor = "rgba(0,0,0,0.8)"; c.shadowBlur = 3 * u; c.fillText(ATRIB[pl.base] + " · HUB TPC Advogados", W - 14 * u, by - 10 * u); c.shadowBlur = 0; c.textAlign = "left";
  }

  async function codecH264(W, H) {
    if (typeof VideoEncoder === "undefined") return null; const br = Math.round(W * H * FPS * 0.1);
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42E028", "avc1.42E01F"]) { try { const cfg = { codec, width: W, height: H, bitrate: br, framerate: FPS, avc: { format: "avc" } }; if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { cfg, mux: "avc" }; } catch (e) { /* próximo */ } }
    for (const codec of ["vp09.00.40.08", "vp09.00.31.08"]) { try { const cfg = { codec, width: W, height: H, bitrate: br, framerate: FPS }; if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { cfg, mux: "vp9" }; } catch (e) { /* segue */ } }
    return null;
  }
  async function gerarWebCodecs(pl, cv, ctx, cache, cod) {
    await muxerLib();
    const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: cod.mux, width: pl.W, height: pl.H, frameRate: FPS }, fastStart: "in-memory" });
    let erro = null; const enc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: e => { erro = e; } }); enc.configure(cod.cfg);
    try {
      for (let i = 0; i < pl.N; i++) {
        if (CANCELAR) throw new Error("cancelado"); if (erro) throw erro;
        quadro(ctx, pl, i, cache); const fr = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(fr, { keyFrame: i % (FPS * 2) === 0 }); fr.close();
        while (enc.encodeQueueSize > 6) await espera(2);
        if (i % 6 === 0) { barra(0.2 + 0.8 * i / pl.N, "Gravando o vídeo: " + Math.round(i / pl.N * 100) + "%"); await espera(0); }
      }
      await enc.flush(); if (erro) throw erro; muxer.finalize();
    } finally { if (enc.state !== "closed") enc.close(); }
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), ext: "mp4" };
  }
  async function gerarTempoReal(pl, cv, ctx, cache) {
    const tipo = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!tipo) throw new Error("Este navegador não consegue gravar vídeo. Use o Google Chrome ou o Microsoft Edge atualizados.");
    const partes = [], rec = new MediaRecorder(cv.captureStream(FPS), { mimeType: tipo }); rec.ondataavailable = e => { if (e.data && e.data.size) partes.push(e.data); };
    const fim = new Promise(r => { rec.onstop = r; }); quadro(ctx, pl, 0, cache); rec.start(1000); const t0 = performance.now();
    for (let i = 0; i < pl.N; i++) { if (CANCELAR) break; quadro(ctx, pl, i, cache); if (i % 6 === 0) barra(0.2 + 0.8 * i / pl.N, "Gravando em tempo real: " + Math.round(i / pl.N * 100) + "%"); const alvo = t0 + (i + 1) * 1000 / FPS - performance.now(); if (alvo > 0) await espera(alvo); }
    rec.stop(); await fim; if (CANCELAR) throw new Error("cancelado");
    return { blob: new Blob(partes, { type: tipo.split(";")[0] }), ext: /mp4/.test(tipo) ? "mp4" : "webm" };
  }
  const CACHE = new Map();
  $("#vGerar").onclick = async () => {
    if (GERANDO) return; const g = G(); g.pausar(); CANCELAR = false; GERANDO = true;
    $("#vGerar").disabled = true; $("#vCancelar").hidden = false; const cv = $("#vPrevia"); cv.hidden = false;
    try {
      barra(0.01, "Preparando o roteiro do vídeo…"); await espera(20);
      const pl = planejar(); cv.width = pl.W; cv.height = pl.H; const ctx = cv.getContext("2d", { alpha: false });
      try { await document.fonts.load("600 20px 'Red Hat Text'"); } catch (e) { /* fontes do sistema */ }
      await baixarBlocos(pl, CACHE); if (CANCELAR) throw new Error("cancelado");
      const cod = await codecH264(pl.W, pl.H), t0 = performance.now();
      const res = cod ? await gerarWebCodecs(pl, cv, ctx, CACHE, cod) : await gerarTempoReal(pl, cv, ctx, CACHE);
      const nome = "Cronologia ambiental - " + g.nomeArq() + "." + res.ext; g.baixarArquivo(res.blob, nome);
      const hash = window.KIT_PECA ? await window.KIT_PECA.sha256(res.blob) : "";
      window.AMB_VIDEO = { blob: res.blob, nome, hash, tam: res.blob.size, dur: pl.N / FPS, W: pl.W, H: pl.H, pl };
      barra(null, "Vídeo gerado em " + Math.round((performance.now() - t0) / 1000) + " s: " + nome + " · " + Math.round(pl.N / FPS) + " s · " + pl.W + "×" + pl.H + " · " + (res.blob.size / 1048576).toFixed(1).replace(".", ",") + " MB" + (hash ? " · SHA-256 " + hash : "") + ".");
    } catch (e) { barra(null, e && e.message === "cancelado" ? "Geração cancelada." : "Não foi possível gerar o vídeo: " + (e && e.message || e)); }
    finally { GERANDO = false; CANCELAR = false; $("#vGerar").disabled = false; $("#vCancelar").hidden = true; }
  };
  window.AMB_VID = { planejar, baixarBlocos, blocosDe, quadro, quadroDoEvento, momentosAuto, legendaDe, CACHE, FPS };
})();
