/* Kit para a peça na ferramenta de GPS: quadros-chave do vídeo (automáticos ou marcados na linha do tempo), hash
   SHA-256, QR code do link e texto de metodologia, num Word no padrão do escritório. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), esc = s => window.HUB.esc(s), G = () => window.GPS, V = () => window.GPS_VID, K = () => window.KIT_PECA;
  const MARCAS = [];
  function listar() {
    const g = G();
    $("#kMarcas").innerHTML = $("#kModo").value === "auto" ? '<span class="mudo">Serão escolhidos até 12 momentos: início e fim, horário dos fatos, as paradas mais longas, os períodos sem registro que terminam com a viatura em outro lugar e a primeira passagem pelo local dos fatos.</span>' :
      !MARCAS.length ? '<span class="mudo">Nenhum quadro marcado. Leve a linha do tempo até o instante desejado (ou clique numa linha das tabelas) e use "Marcar quadro para a peça".</span>' :
      MARCAS.map((m, i) => '<div style="display:flex;gap:8px;align-items:center;margin-top:4px"><b style="min-width:150px">' + esc(g.fmt(m.T)) + '</b><input type="text" data-kdesc="' + i + '" value="' + esc(m.desc) + '" placeholder="Descrição (opcional; a situação das viaturas entra automaticamente)" style="flex:1;min-width:0"><button type="button" class="mini" data-kdel="' + i + '" aria-label="Remover">×</button></div>').join("");
    document.querySelectorAll("[data-kdesc]").forEach(x => x.oninput = () => { MARCAS[+x.dataset.kdesc].desc = x.value; });
    document.querySelectorAll("[data-kdel]").forEach(x => x.onclick = () => { MARCAS.splice(+x.dataset.kdel, 1); listar(); });
  }
  $("#kModo").onchange = listar;
  $("#kMarcar").onclick = () => {
    const g = G(); if (!g || !g.E.T) return;
    if (MARCAS.some(m => Math.abs(m.T - g.E.T) < 1000)) { window.HUB.toast("Este instante já está marcado."); return; }
    MARCAS.push({ T: g.E.T, desc: "" }); MARCAS.sort((a, b) => a.T - b.T); $("#kModo").value = "manual";
    const p = $("#videoPainel"); if (p.hidden) $("#videoBtn").click();
    listar(); window.HUB.toast("Quadro de " + g.fmt(g.E.T) + " marcado para a peça (" + MARCAS.length + ").");
  };
  $("#kQr").onclick = async () => { const l = $("#kLink").value.trim(); if (!l) { $("#kLink").focus(); window.HUB.toast("Informe o link do vídeo."); return; } const q = await K().qr(l, 900); K().baixar(new Blob([q.bytes], { type: "image/png" }), "QR code do video - " + G().nomeArq() + ".png"); };

  function metodologia(pl) {
    const g = G(), E = g.E, nomes = pl.vs.map(v => v.r.v.nome), fontes = E.fontes.filter(f => nomes.includes((f.meta.veiculo || f.nome.replace(/\.[^.]+$/, "")).trim()));
    const origem = fontes.map(f => f.nome + (f.pagIni ? ", páginas " + f.pagIni + " a " + f.pagFim : "")).join("; ");
    const t = [];
    t.push("O vídeo juntado como mídia própria reconstitui o deslocamento " + (nomes.length > 1 ? "das viaturas " + nomes.join(" e ") : "da viatura " + nomes[0]) + " entre " + g.fmt(pl.T0) + " e " + g.fmt(pl.T1) + ", exclusivamente a partir do relatório de rastreamento juntado aos autos (" + (origem || "relatório de GPS") + "). Cada posição exibida corresponde a um registro do relatório, com data, hora e coordenadas; entre dois registros consecutivos, a posição é interpolada em linha reta, e os intervalos sem registro são apresentados como tais, sem preenchimento presumido.");
    t.push("O relógio do vídeo reproduz o horário do próprio relatório." + ($("#vAcel").checked ? " Para tornar a reprodução compreensível, os períodos de parada e sem registro são exibidos em velocidade maior que os de deslocamento, sem nenhuma alteração dos horários indicados." : "") + " As velocidades informadas são calculadas pela distância em linha reta entre registros consecutivos dividida pelo tempo decorrido, o que tende a subestimar a velocidade real em trechos com curvas. O mapa de fundo (" + (pl.base === "sat" ? "imagem de satélite da Esri" : "OpenStreetMap") + ") serve apenas de referência visual e não retrata as vias na data dos fatos.");
    if (E.local || E.horaFato != null) t.push("Foram considerados " + [E.local ? "o local dos fatos em " + (/^\s*-?\d+[.,]\d+\s*[,;\s]\s*-?\d+[.,]\d+\s*$/.test(E.local.nome) ? "latitude " + E.local.lat.toFixed(6) + " e longitude " + E.local.lon.toFixed(6) : E.local.nome + " (" + E.local.lat.toFixed(6) + ", " + E.local.lon.toFixed(6) + ")") : "", E.horaFato != null ? "o horário dos fatos de " + g.fmt(E.horaFato) : ""].filter(Boolean).join(" e ") + ", indicados na linha do tempo e no mapa.");
    return t;
  }
  $("#kGerar").onclick = async () => {
    const g = G(), v = V(), k = K(); if (!g || !g.R.length) return;
    const modo = $("#kModo").value; if (modo === "manual" && !MARCAS.length) { window.HUB.toast("Marque ao menos um quadro na linha do tempo ou escolha a seleção automática.", 6000); return; }
    $("#kGerar").disabled = true; const est = t => { $("#kEstado").textContent = t; };
    try {
      est("Preparando os quadros…"); g.pausar();
      const pl = window.GPS_VIDEO && window.GPS_VIDEO.pl || v.planejar();
      const momentos = modo === "auto" ? v.momentosAuto(pl) : MARCAS.map(m => ({ T: m.T, rot: m.desc.trim() }));
      const idxs = momentos.map(m => v.quadroDoTempo(pl, m.T));
      est("Baixando o mapa dos quadros…"); await v.baixarBlocos(pl, v.CACHE, v.blocosDe(pl, idxs));
      const cv = document.createElement("canvas"); cv.width = pl.W; cv.height = pl.H; const ctx = cv.getContext("2d", { alpha: false });
      try { await document.fonts.load("600 20px 'Red Hat Text'"); } catch (e) { /* fontes do sistema */ }
      const quadros = [];
      for (let n = 0; n < idxs.length; n++) {
        /* o quadro mostra exatamente o instante escolhido, com o enquadramento do quadro mais próximo do vídeo */
        est("Desenhando o quadro " + (n + 1) + " de " + idxs.length + "…"); const orig = pl.tempos[idxs[n]]; pl.tempos[idxs[n]] = Math.max(pl.T0, Math.min(pl.T1, momentos[n].T));
        v.quadro(ctx, pl, idxs[n], v.CACHE);
        const sit = v.legendaDe(pl, idxs[n]), rot = momentos[n].rot, quando = g.fmt(pl.tempos[idxs[n]]); pl.tempos[idxs[n]] = orig;
        quadros.push({ bytes: await k.bytesDe(cv), W: pl.W, H: pl.H, tVideo: idxs[n] / v.FPS, quando, desc: (rot ? rot.replace(/\.$/, "") + ". " : "") + sit });
      }
      let video = null; const arq = $("#kArquivo").files[0];
      if (arq) { est("Calculando o hash do arquivo…"); video = { nome: arq.name, tam: arq.size, hash: await k.sha256(arq), dur: window.GPS_VIDEO ? window.GPS_VIDEO.dur : null, W: window.GPS_VIDEO ? window.GPS_VIDEO.W : null, H: window.GPS_VIDEO ? window.GPS_VIDEO.H : null }; }
      else if (window.GPS_VIDEO) video = window.GPS_VIDEO;
      est("Montando o Word…");
      const blob = await k.documento({ caso: $("#caso").value.trim(), video, link: $("#kLink").value.trim(), metodologia: metodologia(pl), quadros });
      k.baixar(blob, "Quadros para a peca - " + g.nomeArq() + ".docx");
      est(quadros.length + " quadros" + (video && video.hash ? ", hash SHA-256 " + video.hash.slice(0, 16) + "…" : ", sem hash (gere o vídeo ou indique o arquivo final)") + ($("#kLink").value.trim() ? " e QR code" : "") + " no Word.");
    } catch (e) { est("Não foi possível gerar: " + (e && e.message || e)); }
    finally { $("#kGerar").disabled = false; }
  };
  listar();
})();
