/* Kit para a peça no mapa do crime ambiental: um quadro por evento (automático ou marcado na cronologia), hash
   SHA-256 do vídeo, QR code do link e texto de metodologia, num Word no padrão do escritório. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), esc = s => window.HUB.esc(s), G = () => window.AMB, V = () => window.AMB_VID, K = () => window.KIT_PECA;
  const MARCAS = [];
  const evPorId = id => G().E.evs.find(e => e.id === id);
  function listar() {
    const g = G();
    $("#kMarcas").innerHTML = $("#kModo").value === "auto" ? '<span class="mudo">Será usado um quadro para cada evento com pontos no mapa (até 12); se nenhum tiver pontos, os primeiros eventos da cronologia.</span>' :
      !MARCAS.length ? '<span class="mudo">Nenhum evento marcado. Navegue pela cronologia (setas, eixo do tempo ou linhas da tabela) e use "Marcar evento para a peça".</span>' :
      MARCAS.map((m, i) => { const e = evPorId(m.id); return e ? '<div style="display:flex;gap:8px;align-items:center;margin-top:4px"><b style="min-width:90px">' + esc(g.dBr(e.t, e.prec)) + '</b><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(e.texto) + '</span><button type="button" class="mini" data-kdel="' + i + '" aria-label="Remover">×</button></div>' : ""; }).join("");
    document.querySelectorAll("[data-kdel]").forEach(x => x.onclick = () => { MARCAS.splice(+x.dataset.kdel, 1); listar(); });
  }
  $("#kModo").onchange = listar;
  $("#kMarcar").onclick = () => {
    const g = G(), e = g && g.evsAtivos()[g.E.i]; if (!e) return;
    if (MARCAS.some(m => m.id === e.id)) { window.HUB.toast("Este evento já está marcado."); return; }
    MARCAS.push({ id: e.id }); MARCAS.sort((a, b) => evPorId(a.id).t - evPorId(b.id).t); $("#kModo").value = "manual";
    const p = $("#videoPainel"); if (p.hidden) $("#videoBtn").click();
    listar(); window.HUB.toast("Evento de " + g.dBr(e.t, e.prec) + " marcado para a peça (" + MARCAS.length + ").");
  };
  $("#kQr").onclick = async () => { const l = $("#kLink").value.trim(); if (!l) { $("#kLink").focus(); window.HUB.toast("Informe o link do vídeo."); return; } const q = await K().qr(l, 900); K().baixar(new Blob([q.bytes], { type: "image/png" }), "QR code do video - " + G().nomeArq() + ".png"); };

  function metodologia(pl) {
    const g = G(), E = g.E, docs = [...new Set(pl.pts.map(p => p.doc))];
    const t = [];
    t.push("O vídeo juntado como mídia própria reconstitui, em ordem cronológica, " + pl.evs.length + " eventos do caso, de " + g.dBr(pl.evs[0].t, pl.evs[0].prec) + " a " + g.dBr(pl.evs[pl.evs.length - 1].t, pl.evs[pl.evs.length - 1].prec) + ", e os locais a que se referem, a partir dos documentos dos autos (" + E.autos.map(f => f.name).join("; ") + ").");
    t.push("Os pontos exibidos correspondem às coordenadas geográficas registradas nos próprios documentos (" + docs.slice(0, 6).join("; ") + (docs.length > 6 ? " e outros" : "") + "), cada uma com a página de origem, extraídas do texto e, nas páginas digitalizadas, por reconhecimento óptico de caracteres conferido com o original. Cada evento é ligado aos pontos das páginas indicadas como sua fonte, e o mapa se aproxima desses pontos no momento correspondente.");
    t.push("As distâncias mencionadas são calculadas em linha reta sobre o elipsoide terrestre. O mapa de fundo (" + (pl.base === "sat" ? "imagem de satélite da Esri" : "OpenStreetMap") + ") serve apenas de referência visual e não retrata o local na data dos fatos.");
    return t;
  }
  $("#kGerar").onclick = async () => {
    const g = G(), v = V(), k = K(); if (!g || !g.E.evs.length) { window.HUB.toast("Analise os autos antes de gerar os quadros."); return; }
    const modo = $("#kModo").value; if (modo === "manual" && !MARCAS.length) { window.HUB.toast("Marque ao menos um evento na cronologia ou escolha a seleção automática.", 6000); return; }
    $("#kGerar").disabled = true; const est = t => { $("#kEstado").textContent = t; };
    try {
      est("Preparando os quadros…"); g.pausar();
      const pl = window.AMB_VIDEO && window.AMB_VIDEO.pl || v.planejar();
      let ks = modo === "auto" ? v.momentosAuto(pl) : MARCAS.map(m => pl.evs.findIndex(e => e.id === m.id));
      const fora = ks.filter(x => x < 0).length; ks = ks.filter(x => x >= 0);
      if (fora) window.HUB.toast(fora + " evento(s) marcado(s) não entram no vídeo pelas opções escolhidas (por exemplo, \"só os eventos com pontos\") e foram ignorados.", 7000);
      if (!ks.length) throw new Error("nenhum evento disponível para os quadros");
      const idxs = ks.map(x => v.quadroDoEvento(pl, x));
      est("Baixando o mapa dos quadros…"); await v.baixarBlocos(pl, v.CACHE, v.blocosDe(pl, idxs));
      const cv = document.createElement("canvas"); cv.width = pl.W; cv.height = pl.H; const ctx = cv.getContext("2d", { alpha: false });
      try { await document.fonts.load("600 20px 'Red Hat Text'"); } catch (e) { /* fontes do sistema */ }
      const quadros = [];
      for (let n = 0; n < idxs.length; n++) {
        est("Desenhando o quadro " + (n + 1) + " de " + idxs.length + "…"); v.quadro(ctx, pl, idxs[n], v.CACHE);
        const e = pl.evs[ks[n]];
        quadros.push({ bytes: await k.bytesDe(cv), W: pl.W, H: pl.H, tVideo: idxs[n] / v.FPS, quando: g.dBr(e.t, e.prec), desc: v.legendaDe(pl, ks[n]) });
      }
      let video = null; const arq = $("#kArquivo").files[0];
      if (arq) { est("Calculando o hash do arquivo…"); video = { nome: arq.name, tam: arq.size, hash: await k.sha256(arq), dur: window.AMB_VIDEO ? window.AMB_VIDEO.dur : null, W: window.AMB_VIDEO ? window.AMB_VIDEO.W : null, H: window.AMB_VIDEO ? window.AMB_VIDEO.H : null }; }
      else if (window.AMB_VIDEO) video = window.AMB_VIDEO;
      est("Montando o Word…");
      const blob = await k.documento({ caso: $("#caso").value.trim(), video, link: $("#kLink").value.trim(), metodologia: metodologia(pl), quadros });
      k.baixar(blob, "Quadros para a peca - " + g.nomeArq() + ".docx");
      est(quadros.length + " quadros" + (video && video.hash ? ", hash SHA-256 " + video.hash.slice(0, 16) + "…" : ", sem hash (gere o vídeo ou indique o arquivo final)") + ($("#kLink").value.trim() ? " e QR code" : "") + " no Word.");
    } catch (e) { est("Não foi possível gerar: " + (e && e.message || e)); }
    finally { $("#kGerar").disabled = false; }
  };
  listar();
})();
