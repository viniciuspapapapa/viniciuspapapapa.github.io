/* Organizador do WhatsApp: lê a exportação da conversa (.zip com mídia, ou o texto com os arquivos), monta a cronologia,
   extrai o texto dos documentos e das fotos (OCR) e transcreve áudios e vídeos no navegador. As entregas ficam em
   entregas.js e a análise pelo Claude em ia.js. Nada é enviado a servidores nem guardado depois que a página fecha. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], esc = s => window.HUB.esc(s);
  const L = window.ZAP_LEITOR, T = window.ZAP_TRANSCRICAO, X = window.PDFX;
  const Z = { itens: [], autores: [], nome: "", fonte: null, filtro: { tipos: new Set() }, analise: null, urls: new Map(), lidos: 0 };
  const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", heic: "image/heic", opus: "audio/ogg", ogg: "audio/ogg", oga: "audio/ogg", m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", wav: "audio/wav", amr: "audio/amr", weba: "audio/webm", mp4: "video/mp4", "3gp": "video/3gpp", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", m4v: "video/mp4", pdf: "application/pdf", txt: "text/plain", csv: "text/csv", vcf: "text/vcard", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
  const ext = n => (String(n || "").split(".").pop() || "").toLowerCase();
  const mimeDe = n => MIME[ext(n)] || "application/octet-stream";
  const ROT = L.ROTULO;
  const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const diaExtenso = iso => { const [a, m, d] = iso.split("-").map(Number), dt = new Date(a, m - 1, d); return DIAS[dt.getDay()].replace(/^./, c => c.toUpperCase()) + ", " + d + " de " + MESES[m - 1] + " de " + a; };
  const mmss = s => { s = Math.round(s || 0); return Math.floor(s / 60) + "min" + String(s % 60).padStart(2, "0") + "s"; };
  const tam = b => b < 1024 ? b + " B" : b < 1048576 ? Math.round(b / 1024) + " KB" : (b / 1048576).toFixed(1).replace(".", ",") + " MB";
  const CORES = ["oklch(55% 0.15 250)", "oklch(58% 0.16 40)", "oklch(52% 0.13 155)", "oklch(55% 0.17 320)", "oklch(56% 0.12 200)", "oklch(55% 0.14 80)"];
  const corAutor = a => CORES[Math.max(0, Z.autores.indexOf(a)) % CORES.length];
  const MIDIA = new Set(["imagem", "figurinha", "voz", "audio", "video", "pdf", "texto", "contato", "outro"]);
  const ehMidia = it => !!it.caminho && MIDIA.has(it.tipo);

  /* ------------------------------------------------------------------ fonte dos arquivos */
  async function bytesDe(caminho) {
    if (!caminho || !Z.fonte) return null;
    if (Z.fonte.zip) { const f = Z.fonte.zip.file(caminho); return f ? f.async("uint8array") : null; }
    const f = Z.fonte.arquivos.get(caminho); return f ? new Uint8Array(await f.arrayBuffer()) : null;
  }
  async function urlDe(it) {
    if (Z.urls.has(it.id)) return Z.urls.get(it.id);
    const b = await bytesDe(it.caminho); if (!b) return "";
    const u = URL.createObjectURL(new Blob([b], { type: mimeDe(it.arquivo) })); Z.urls.set(it.id, u); return u;
  }
  /* miniatura JPEG (bytes) de foto ou do quadro do vídeo, para o Word, o PDF e o Claude */
  async function miniaturaJpeg(it, max, qualidade) {
    try {
      let fonte;
      if (it.tipo === "video") { if (!it.quadro) return null; fonte = await createImageBitmap(await (await fetch(it.quadro)).blob()); }
      else if (it.tipo === "imagem" || it.tipo === "figurinha") { const b = await bytesDe(it.caminho); fonte = await createImageBitmap(new Blob([b], { type: mimeDe(it.arquivo) }), { imageOrientation: "from-image" }); }
      else return null;
      const k = Math.min(1, (max || 900) / Math.max(fonte.width, fonte.height)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(fonte.width * k)); c.height = Math.max(1, Math.round(fonte.height * k));
      const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(fonte, 0, 0, c.width, c.height);
      fonte.close && fonte.close();
      const blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", qualidade || 0.82));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
    } catch (e) { return null; }
  }
  const limpaNome = s => String(s || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim();
  function nomePadrao(it) {
    const [h, m] = it.hora.split(":"), e = ext(it.arquivo);
    const orig = /^(pdf|texto|outro|contato)$/.test(it.tipo) && !/^(DOC|IMG|VID|AUD|PTT|STK)-\d{8}-WA|^\d{8}-/i.test(it.arquivo) ? " - " + limpaNome(it.arquivo.replace(/\.[^.]+$/, "")).slice(0, 60) : "";
    return limpaNome("Doc " + String(it.doc).padStart(2, "0") + " - " + it.iso + " " + h + "h" + m + " - " + (ROT[it.tipo] || "Arquivo") + " - " + (it.autor || "sem autor") + orig) + (e ? "." + e : "");
  }

  /* ------------------------------------------------------------------ entrada */
  const zona = $("#zona"), arq = $("#arq");
  zona.onclick = () => arq.click(); zona.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); arq.click(); } };
  ["dragenter", "dragover"].forEach(t => zona.addEventListener(t, e => { e.preventDefault(); zona.classList.add("sobre"); }));
  ["dragleave", "drop"].forEach(t => zona.addEventListener(t, e => { e.preventDefault(); zona.classList.remove("sobre"); }));
  zona.addEventListener("drop", e => abrir([...e.dataTransfer.files]));
  arq.onchange = () => { abrir([...arq.files]); arq.value = ""; };
  function prog(msg, f) { $("#estado").textContent = msg || ""; $("#barra").hidden = f == null; if (f != null) $("#barra i").style.width = Math.round(Math.max(0, Math.min(1, f)) * 100) + "%"; }
  const RE_LINHA = /^‎?\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}:\d{2}/m;
  const pontuar = t => (String(t).match(/^‎?\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}:\d{2}/gm) || []).length;
  const nomeConversa = n => String(n || "").replace(/\.(zip|txt)$/i, "").replace(/^(WhatsApp Chat( with| -)?|Conversa do WhatsApp com|Chat de WhatsApp con)\s*/i, "").replace(/^_chat$/i, "").trim();

  async function abrir(arquivos) {
    if (!arquivos.length) return;
    try {
      limpar(); prog("Abrindo a exportação…", 0.02);
      let texto = "", nomeTxt = "", nomes = [], titulo = "";
      const zip = arquivos.find(f => /\.zip$/i.test(f.name));
      if (zip) {
        await X.carregar("jszip");
        const z = await window.JSZip.loadAsync(zip);
        nomes = Object.keys(z.files).filter(n => !z.files[n].dir && !/(^|\/)(__MACOSX|\.DS_Store)/.test(n));
        let melhor = null, pontos = -1;
        for (const n of nomes.filter(n => /\.txt$/i.test(n))) { const t = await z.file(n).async("string"); const p = pontuar(t); if (p > pontos || (/_chat\.txt$/i.test(n) && p >= pontos)) { pontos = p; melhor = { n, t }; } }
        if (!melhor || pontos < 1) throw new Error("O .zip não contém o texto da conversa do WhatsApp. Exporte de novo pela opção Exportar conversa.");
        texto = melhor.t; nomeTxt = melhor.n; Z.fonte = { zip: z }; titulo = nomeConversa(melhor.n.split("/").pop()) || nomeConversa(zip.name);
      } else {
        const mapa = new Map(); arquivos.forEach(f => mapa.set(f.name, f));
        let melhor = null, pontos = -1;
        for (const f of arquivos.filter(f => /\.txt$/i.test(f.name))) { const t = await f.text(); const p = pontuar(t); if (p > pontos) { pontos = p; melhor = { f, t }; } }
        if (!melhor || pontos < 1) throw new Error("Não encontrei o texto da conversa entre os arquivos. Envie o .zip exportado ou inclua o arquivo .txt da conversa.");
        texto = melhor.t; nomeTxt = melhor.f.name; nomes = [...mapa.keys()]; Z.fonte = { arquivos: mapa }; titulo = nomeConversa(melhor.f.name);
      }
      const r = L.ler(texto, nomes.filter(n => n !== nomeTxt));
      if (!r.itens.length) throw new Error("A conversa não tem mensagens reconhecíveis.");
      Z.itens = r.itens; Z.autores = r.autores; Z.nome = titulo || (r.autores.length ? "Conversa com " + r.autores.join(", ") : "Conversa do WhatsApp");
      for (const it of Z.itens) if (it.caminho) { const b = Z.fonte.zip ? Z.fonte.zip.file(it.caminho) : Z.fonte.arquivos.get(it.caminho); it.tamanho = b ? (b._data && b._data.uncompressedSize) || b.size || 0 : 0; it.estado = "pendente"; }
      $("#identificacao").value = Z.nome;
      if (!$("#rodCliente").value) $("#rodCliente").value = Z.nome;
      if (!$("#rodLocal").value) $("#rodLocal").value = "Belo Horizonte/MG, " + MESES[new Date().getMonth()] + " de " + new Date().getFullYear();
      $("#resultado").hidden = false; montarFiltros(); desenhar(); kpis(); docs();
      prog("Conversa lida: " + Z.itens.length.toLocaleString("pt-BR") + " itens. Lendo os documentos e as mídias…", 0.05);
      await processar();
    } catch (e) { prog("Não foi possível abrir: " + (e.message || e), null); }
  }
  function limpar() { Z.urls.forEach(u => URL.revokeObjectURL(u)); Z.urls.clear(); Z.itens = []; Z.analise = null; Z.lidos = 0; $("#analise").innerHTML = ""; $("#iaEstado").textContent = ""; }

  /* ------------------------------------------------------------------ leitura das mídias */
  let ocr = null;
  async function lerTextoPdf(b, it) {
    await X.carregar("pdfjs");
    const pdf = await window.pdfjsLib.getDocument({ data: b, isEvalSupported: false }).promise;
    it.paginas = pdf.numPages; const partes = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 80); i++) { const pg = await pdf.getPage(i); const tc = await pg.getTextContent(); partes.push(tc.items.map(x => x.str + (x.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " ").trim()); }
    let txt = partes.join("\n\n").trim();
    if (txt.replace(/\s/g, "").length < 40 && $("#optOcr").checked) {
      ocr = ocr || await X.tesseract("por"); const out = [];
      for (let i = 1; i <= Math.min(pdf.numPages, 5); i++) { const cv = await X.renderizar(await pdf.getPage(i), 2); const r = await ocr.recognize(cv); out.push(r.data.text.trim()); }
      txt = out.join("\n\n"); it.ocr = true;
    }
    return txt;
  }
  async function lerDocumento(it) {
    const b = await bytesDe(it.caminho), e = ext(it.arquivo);
    if (e === "pdf") return lerTextoPdf(b, it);
    if (e === "docx") { await X.carregar("mammoth"); return (await window.mammoth.extractRawText({ arrayBuffer: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) })).value.trim(); }
    if (/^(xlsx|xls|ods|csv)$/.test(e)) { await X.carregar("xlsx"); const wb = window.XLSX.read(b, { type: "array" }); return wb.SheetNames.slice(0, 4).map(n => (wb.SheetNames.length > 1 ? "[" + n + "]\n" : "") + window.XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: " | " }).replace(/(\s*\|\s*)+$/gm, "").trim()).join("\n\n").slice(0, 60000); }
    if (/^(txt|rtf)$/.test(e)) return new TextDecoder().decode(b).slice(0, 60000).trim();
    if (e === "vcf") { const t = new TextDecoder().decode(b); const nomes = [...t.matchAll(/^FN[^:]*:(.*)$/gmi)].map(m => m[1].trim()), tels = [...t.matchAll(/^TEL[^:]*:(.*)$/gmi)].map(m => m[1].trim()); return (nomes.length ? "Nome: " + nomes.join("; ") : "") + (tels.length ? "\nTelefone: " + tels.join("; ") : ""); }
    return "";
  }
  async function lerFoto(it) {
    ocr = ocr || await X.tesseract("por");
    const b = await bytesDe(it.caminho);
    const bmp = await createImageBitmap(new Blob([b], { type: mimeDe(it.arquivo) }), { imageOrientation: "from-image" });
    const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
    const r = await ocr.recognize(c), t = r.data.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    const letras = (t.match(/[A-Za-zÀ-ú]{3,}/g) || []).length;
    return r.data.confidence >= 55 && letras >= 6 ? t : "";
  }
  async function quadroVideo(it) {
    const u = await urlDe(it); if (!u) return;
    await new Promise(ok => {
      const v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.src = u;
      const fim = () => { v.removeAttribute("src"); v.load(); ok(); };
      const t = setTimeout(fim, 8000);
      v.onloadedmetadata = () => { it.duracao = v.duration || it.duracao; v.currentTime = Math.min(1, (v.duration || 2) / 2); };
      v.onseeked = () => { try { const c = document.createElement("canvas"), k = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); it.quadro = c.toDataURL("image/jpeg", 0.8); } catch (e) { /* sem quadro */ } clearTimeout(t); fim(); };
      v.onerror = () => { clearTimeout(t); fim(); };
    });
  }
  async function processar() {
    const midias = Z.itens.filter(ehMidia);
    const docsF = midias.filter(it => /^(pdf|texto|contato)$/.test(it.tipo)), fotos = midias.filter(it => it.tipo === "imagem"), sons = midias.filter(it => /^(voz|audio|video)$/.test(it.tipo));
    const total = (($("#optDocs").checked ? docsF.length : 0) + ($("#optOcr").checked ? fotos.length : 0) + sons.length) || 1; let feito = 0;
    const passo = msg => { feito++; prog(msg + " (" + feito + " de " + total + ")", 0.05 + 0.95 * feito / total); };
    if ($("#optDocs").checked) for (const it of docsF) { try { it.extraido = await lerDocumento(it); it.estado = "lido"; } catch (e) { it.estado = "erro"; it.erro = e.message || String(e); } atualizar(it); passo("Lendo os documentos"); }
    else docsF.forEach(it => { it.estado = "lido"; });
    if ($("#optOcr").checked) for (const it of fotos) { try { it.extraido = await lerFoto(it); it.estado = "lido"; } catch (e) { it.estado = /heic|heif/i.test(it.arquivo) ? "sem-suporte" : "erro"; it.erro = it.estado === "sem-suporte" ? "formato HEIC não abre no navegador; segue no ZIP" : (e.message || String(e)); } atualizar(it); passo("Lendo o texto das fotos"); }
    else fotos.forEach(it => { it.estado = "lido"; atualizar(it); });
    midias.filter(it => /^(figurinha|outro)$/.test(it.tipo)).forEach(it => { it.estado = "lido"; });
    if (ocr) { try { await ocr.terminate(); } catch (e) { /* ignora */ } ocr = null; }
    for (const it of sons) {
      if (it.tipo === "video") await quadroVideo(it);
      if (!$("#optTranscrever").checked) { it.estado = "lido"; atualizar(it); passo("Lendo os vídeos"); continue; }
      try {
        const b = await bytesDe(it.caminho);
        const r = await T.transcrever(b, { modelo: $("#modeloAsr").value, progresso: d => { if (d.tipo === "carga" && d.total) prog("Baixando o modelo de transcrição (só na primeira vez): " + Math.round(d.feito / d.total * 100) + "% de " + (d.arquivo || "").split("/").pop(), 0.05 + 0.95 * feito / total); } });
        it.transcricao = r.texto; it.trechos = r.trechos; it.duracao = r.duracao || it.duracao; it.estado = "lido";
        if (!r.texto) it.semFala = true;
      } catch (e) { it.estado = "erro"; it.erro = "transcrição: " + (e.message || e); }
      atualizar(it); passo("Transcrevendo áudios e vídeos");
    }
    prog("Leitura concluída: " + midias.length + " arquivos lidos" + (midias.some(i => i.estado === "erro") ? ", " + midias.filter(i => i.estado === "erro").length + " com erro (indicados na cronologia)" : "") + ".", null);
    kpis(); docs(); avisoPendentes();
  }

  /* ------------------------------------------------------------------ exibição */
  const TIPOS_FILTRO = [["texto_msg", "Mensagens"], ["imagem", "Fotos"], ["voz", "Áudios"], ["video", "Vídeos"], ["pdf", "PDFs"], ["texto", "Documentos"], ["contato", "Contatos"], ["local", "Localizações"], ["outros", "Outros"]];
  const grupoTipo = t => t === "audio" ? "voz" : /^(figurinha|outro|oculta|apagada|sistema)$/.test(t) ? "outros" : t;
  function montarFiltros() {
    $("#fAutor").innerHTML = '<option value="">Todos</option>' + Z.autores.map(a => '<option>' + esc(a) + "</option>").join("");
    const presentes = new Set(Z.itens.map(i => grupoTipo(i.tipo)));
    Z.filtro.tipos = new Set();
    $("#tipos").innerHTML = TIPOS_FILTRO.filter(([k]) => presentes.has(k)).map(([k, r]) => '<button type="button" data-t="' + k + '" aria-pressed="false">' + r + " · " + Z.itens.filter(i => grupoTipo(i.tipo) === k).length + "</button>").join("");
    const d = Z.itens.map(i => i.iso).sort(); $("#fDe").value = ""; $("#fAte").value = ""; $("#fDe").min = $("#fAte").min = d[0]; $("#fDe").max = $("#fAte").max = d[d.length - 1];
    $("#titConversa").textContent = Z.nome;
    $("#subConversa").textContent = (d.length ? "De " + d[0].split("-").reverse().join("/") + " a " + d[d.length - 1].split("-").reverse().join("/") : "") + " · participantes: " + (Z.autores.join(", ") || "não identificados");
  }
  $("#tipos").addEventListener("click", e => { const b = e.target.closest("[data-t]"); if (!b) return; const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); on ? Z.filtro.tipos.add(b.dataset.t) : Z.filtro.tipos.delete(b.dataset.t); desenhar(); });
  let tBusca = 0; $("#busca").addEventListener("input", () => { clearTimeout(tBusca); tBusca = setTimeout(desenhar, 160); });
  ["#fAutor", "#fDe", "#fAte"].forEach(s => $(s).addEventListener("change", desenhar));
  const semAc = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  function filtrados() {
    const q = semAc($("#busca").value).trim(), a = $("#fAutor").value, de = $("#fDe").value, ate = $("#fAte").value, tp = Z.filtro.tipos;
    return Z.itens.filter(it => (!a || it.autor === a) && (!de || it.iso >= de) && (!ate || it.iso <= ate) && (!tp.size || tp.has(grupoTipo(it.tipo))) &&
      (!q || semAc([it.texto, it.arquivo, it.extraido, it.transcricao, it.autor, (Z.analise && Z.analise.porDoc[it.doc] || {}).descricao].join(" ")).includes(q)));
  }
  let limiteLista = 600;
  function desenhar() {
    const l = filtrados(); limiteLista = Math.max(600, limiteLista);
    $("#contagem").textContent = l.length.toLocaleString("pt-BR") + (l.length === 1 ? " item" : " itens") + (l.length !== Z.itens.length ? " de " + Z.itens.length.toLocaleString("pt-BR") : "");
    let html = "", dia = "";
    const contaDia = {}; l.forEach(it => { contaDia[it.iso] = (contaDia[it.iso] || 0) + 1; });
    for (const it of l.slice(0, limiteLista)) {
      if (it.iso !== dia) { dia = it.iso; html += '<div class="dia"><span>' + esc(diaExtenso(it.iso)) + "</span><small>" + contaDia[it.iso] + (contaDia[it.iso] === 1 ? " item" : " itens") + "</small></div>"; }
      html += cartao(it);
    }
    if (l.length > limiteLista) html += '<p style="margin-top:12px"><button type="button" class="btn sec" id="maisItens">Mostrar mais ' + Math.min(600, l.length - limiteLista) + " itens</button></p>";
    $("#lista").innerHTML = html || '<p class="pequeno mudo" style="margin-top:12px">Nenhum item corresponde aos filtros.</p>';
    const m = $("#maisItens"); if (m) m.onclick = () => { limiteLista += 600; desenhar(); };
    preencherMidias($("#lista"));
  }
  function situacao(it) {
    if (!ehMidia(it)) return "";
    if (it.estado === "pendente") return '<span class="etq pend">' + (/^(voz|audio|video)$/.test(it.tipo) ? "aguardando transcrição" : "aguardando leitura") + "</span>";
    if (it.estado === "erro" || it.estado === "sem-suporte") return '<span class="etq erro" title="' + esc(it.erro || "") + '">' + esc(it.estado === "sem-suporte" ? "formato não exibível" : "erro na leitura") + "</span>";
    return "";
  }
  function corpoMidia(it) {
    const cl = Z.analise && Z.analise.porDoc[it.doc];
    let h = "";
    if (it.tipo === "imagem" || it.tipo === "figurinha") h += '<img class="mini" alt="' + esc(it.arquivo) + '" data-midia="' + it.id + '" hidden>';
    else if (it.tipo === "video") h += '<video controls preload="metadata" data-midia="' + it.id + '"></video>';
    else if (it.tipo === "voz" || it.tipo === "audio") h += '<audio controls preload="none" data-midia="' + it.id + '"></audio>';
    if (cl && cl.descricao) h += '<div class="ext"><b>Claude: </b>' + esc(cl.descricao) + "</div>";
    if (it.transcricao) h += '<div class="ext" data-abrir><b>Transcrição' + (it.duracao ? " (" + mmss(it.duracao) + ")" : "") + ": </b>" + esc(it.transcricao) + "</div>";
    else if (it.semFala) h += '<div class="ext"><b>Transcrição: </b>sem fala reconhecível.</div>';
    if (it.extraido) h += '<div class="ext" data-abrir><b>' + (it.tipo === "imagem" ? "Texto na imagem" : "Texto do documento") + (it.paginas ? " (" + it.paginas + (it.paginas === 1 ? " página" : " páginas") + (it.ocr ? ", por OCR" : "") + ")" : "") + ": </b>" + esc(it.extraido.slice(0, 6000)) + "</div>";
    if (/^(imagem|figurinha|voz|audio|video)$/.test(it.tipo)) h += campoDrive(it);
    h += '<div class="acoes"><span class="pequeno mudo">' + esc(it.arquivo) + (it.tamanho ? " · " + tam(it.tamanho) : "") + "</span>" + '<button type="button" class="mini-btn" data-baixar="' + it.id + '">Baixar original</button>' + ((it.transcricao || it.extraido) && (it.transcricao || it.extraido).length > 500 ? '<button type="button" class="mini-btn" data-expandir>Ver tudo</button>' : "") + "</div>";
    return h;
  }
  const linkOk = u => /^https:\/\/\S+$/i.test(String(u || "").trim());
  function campoDrive(it) {
    const v = String(it.drive || "");
    return '<label class="campo campo-drive' + (v ? (linkOk(v) ? " ok" : " invalido") : "") + '">Link do Google Drive do Doc. ' + String(it.doc).padStart(2, "0") + " (" + esc((ROT[it.tipo] || "arquivo").toLowerCase()) + ')<input type="url" inputmode="url" data-drive="' + it.id + '" value="' + esc(v) + '" placeholder="https://drive.google.com/file/d/…" autocomplete="off" spellcheck="false"></label>';
  }
  document.addEventListener("input", e => {
    const el = e.target; if (!el.dataset || !el.dataset.drive) return;
    const it = Z.itens.find(i => i.id === +el.dataset.drive); if (!it) return;
    it.drive = el.value.trim();
    document.querySelectorAll('[data-drive="' + it.id + '"]').forEach(x => { if (x !== el) x.value = el.value; const l = x.closest(".campo-drive"); if (l) { l.classList.toggle("ok", !!it.drive && linkOk(it.drive)); l.classList.toggle("invalido", !!it.drive && !linkOk(it.drive)); } });
    contarLinks();
  });
  function contarLinks() { const m = Z.itens.filter(i => i.caminho && /^(imagem|figurinha|voz|audio|video)$/.test(i.tipo)), ok = m.filter(i => linkOk(i.drive)).length; const el = document.getElementById("contaLinks"); if (el) el.textContent = ok + " de " + m.length + " mídias com link do Google Drive."; }
  function linksDrive() {
    const m = Z.itens.filter(i => i.caminho && /^(imagem|figurinha|voz|audio|video)$/.test(i.tipo)), box = $("#linksDrive"); if (!box) return;
    box.innerHTML = m.length ? '<p class="pequeno" id="contaLinks" style="margin:0 0 6px"></p><div class="rolagem" style="max-height:460px;overflow:auto"><table class="t"><thead><tr><th>Doc.</th><th>Envio</th><th>Tipo</th><th>Nome no ZIP</th><th style="min-width:300px">Link do Google Drive</th></tr></thead><tbody>' +
      m.map(i => "<tr><td>" + String(i.doc).padStart(2, "0") + "</td><td>" + i.data + " " + i.hora + "</td><td>" + esc(ROT[i.tipo]) + '</td><td class="pequeno">' + esc(nomePadrao(i)) + "</td><td>" + campoDrive(i).replace('class="campo campo-drive', 'style="margin:0" class="campo campo-drive') + "</td></tr>").join("") + "</tbody></table></div>"
      : '<p class="pequeno mudo">A conversa não tem fotos, áudios nem vídeos.</p>';
    contarLinks();
  }
  function cartao(it) {
    const cl = Z.analise && Z.analise.porDoc[it.doc];
    const cab = (it.autor ? '<span class="autor" style="color:' + corAutor(it.autor) + '">' + esc(it.autor) + "</span>" : "") +
      (it.tipo !== "texto_msg" ? '<span class="etq">' + esc(ROT[it.tipo] || "Item") + "</span>" : "") +
      (it.doc ? '<span class="etq doc">Doc. ' + String(it.doc).padStart(2, "0") + "</span>" : "") +
      (cl && cl.categoria ? '<span class="etq cat">' + esc(cl.categoria) + "</span>" : "") +
      (it.editada ? '<span class="etq">editada</span>' : "") + (it.semMensagem ? '<span class="etq" title="Arquivo da exportação sem mensagem correspondente; data tirada do nome do arquivo">data pelo nome do arquivo</span>' : "") + situacao(it);
    let corpo = "";
    if (it.tipo === "sistema") corpo = '<div class="txt">' + esc(it.texto) + "</div>";
    else if (it.tipo === "apagada") corpo = '<div class="txt">Mensagem apagada pelo remetente.</div>';
    else if (it.tipo === "oculta") corpo = '<div class="txt">' + (it.faltando ? "Arquivo citado na conversa, mas ausente da exportação: " + esc(it.arquivo || "") : "Mídia não incluída na exportação (exportada sem mídia).") + "</div>";
    else if (it.tipo === "local") corpo = '<div class="txt">' + esc(it.texto) + '</div><div class="acoes"><a class="mini-btn" href="' + esc(it.link) + '" target="_blank" rel="noopener">Abrir no mapa</a>' + (it.lat != null ? '<span class="pequeno mudo">' + it.lat + ", " + it.lon + "</span>" : "") + "</div>";
    else { if (it.texto) corpo += '<div class="txt">' + esc(it.texto) + "</div>"; if (ehMidia(it)) corpo += corpoMidia(it); }
    return '<div class="it ' + it.tipo + '" id="it-' + it.id + '"><div class="h">' + it.hora + '</div><div><div class="cab">' + cab + "</div>" + corpo + "</div></div>";
  }
  async function preencherMidias(raiz) {
    for (const el of raiz.querySelectorAll("[data-midia]")) {
      const it = Z.itens.find(i => i.id === +el.dataset.midia); if (!it) continue;
      const u = await urlDe(it); if (!u) continue;
      if (el.tagName === "IMG") { el.onload = () => { el.hidden = false; }; el.onerror = () => el.remove(); }
      el.src = u;
    }
  }
  function atualizar(it) {
    const el = document.getElementById("it-" + it.id); if (!el) return;
    if (el.contains(document.activeElement)) { el.addEventListener("focusout", () => setTimeout(() => atualizar(it), 0), { once: true }); return; }
    const novo = document.createElement("div"); novo.innerHTML = cartao(it); const n = novo.firstChild;
    el.replaceWith(n); preencherMidias(n);
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-baixar]");
    if (b) { const it = Z.itens.find(i => i.id === +b.dataset.baixar), u = await urlDe(it); const a = document.createElement("a"); a.href = u; a.download = nomePadrao(it).normalize("NFD").replace(/[̀-ͯ]/g, ""); document.body.appendChild(a); a.click(); a.remove(); return; }
    const x = e.target.closest("[data-expandir]"); if (x) { x.closest(".it, figure, div").querySelectorAll(".ext").forEach(d => d.classList.toggle("aberto")); x.textContent = x.textContent === "Ver tudo" ? "Recolher" : "Ver tudo"; return; }
    const img = e.target.closest("img.mini, .galeria img");
    if (img && img.src) { const l = document.createElement("div"); l.className = "lupa"; l.innerHTML = '<img alt="">'; l.firstChild.src = img.src; l.onclick = () => l.remove(); document.body.appendChild(l); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { const l = document.querySelector(".lupa"); if (l) l.remove(); } });

  /* abas */
  $("#abas").addEventListener("click", e => { const b = e.target.closest("[data-aba]"); if (!b) return; $$("#abas .aba").forEach(x => x.setAttribute("aria-selected", String(x === b))); $$(".painel").forEach(p => { p.hidden = p.id !== "p-" + b.dataset.aba; }); if (b.dataset.aba === "docs") docs(); if (b.dataset.aba === "entregas") { avisoPendentes(); linksDrive(); } });
  $("#irPdf").onclick = () => { $('#abas [data-aba="entregas"]').click(); setTimeout(() => $("#p-entregas").scrollIntoView({ behavior: "smooth", block: "start" }), 50); };

  function kpis() {
    const c = t => Z.itens.filter(i => i.tipo === t).length, sons = Z.itens.filter(i => /^(voz|audio)$/.test(i.tipo));
    const durSom = sons.reduce((s, i) => s + (i.duracao || 0), 0), d = Z.itens.map(i => i.iso).sort();
    const k = [["Mensagens", c("texto_msg")], ["Fotos", c("imagem")], ["Áudios", sons.length + (durSom ? " · " + (durSom < 60 ? Math.round(durSom) + " s" : Math.round(durSom / 60) + " min") : "")], ["Vídeos", c("video")], ["Documentos", c("pdf") + c("texto")], ["Dias com mensagens", new Set(d).size], ["Participantes", Z.autores.length]];
    if (Z.itens.some(i => i.tipo === "oculta")) k.push(["Mídias ausentes", c("oculta")]);
    $("#kpis").innerHTML = k.map(([r, v]) => '<div class="kpi"><small>' + r + "</small><b>" + v + "</b></div>").join("");
  }
  function docs() {
    const m = Z.itens.filter(ehMidia); if (!$("#docs")) return;
    const fotos = m.filter(i => i.tipo === "imagem" || i.tipo === "video");
    $("#docs").innerHTML = (fotos.length ? '<h3 style="font-size:17px;margin:16px 0 0">Fotos e vídeos</h3><div class="galeria">' + fotos.map(i => '<figure><img alt="" data-galeria="' + i.id + '"><figcaption>Doc. ' + String(i.doc).padStart(2, "0") + " · " + i.data + " " + i.hora + (i.tipo === "video" ? " · vídeo" : "") + "</figcaption></figure>").join("") + "</div>" : "") +
      '<h3 style="font-size:17px;margin:18px 0 6px">Todos os arquivos (' + m.length + ')</h3><div class="rolagem" style="max-height:520px;overflow:auto"><table class="t"><thead><tr><th>Doc.</th><th>Data e hora</th><th>Autor</th><th>Tipo</th><th>Arquivo</th><th>Tamanho</th><th>Leitura</th><th>Classificação</th></tr></thead><tbody>' +
      m.map(i => { const cl = Z.analise && Z.analise.porDoc[i.doc]; return "<tr><td>" + String(i.doc).padStart(2, "0") + "</td><td>" + i.data + " " + i.hora + "</td><td>" + esc(i.autor) + "</td><td>" + esc(ROT[i.tipo]) + "</td><td>" + esc(i.arquivo) + "</td><td>" + (i.tamanho ? tam(i.tamanho) : "") + "</td><td>" + (i.estado === "lido" ? (i.transcricao ? "transcrito" + (i.duracao ? " (" + mmss(i.duracao) + ")" : "") : i.extraido ? "texto extraído" : "lido") : i.estado === "pendente" ? "pendente" : "erro") + "</td><td>" + esc(cl ? [cl.categoria, cl.descricao].filter(Boolean).join(": ") : "") + "</td></tr>"; }).join("") + "</tbody></table></div>";
    $$("#docs [data-galeria]").forEach(async el => {
      const it = Z.itens.find(i => i.id === +el.dataset.galeria);
      if (it.tipo === "video") { if (it.quadro) el.src = it.quadro; else el.closest("figure").querySelector("figcaption").textContent += " (sem quadro)"; }
      else { const u = await urlDe(it); if (u) el.src = u; }
    });
  }
  function avisoPendentes() {
    const p = Z.itens.filter(i => ehMidia(i) && i.estado === "pendente").length, e = Z.itens.filter(i => ehMidia(i) && i.estado === "erro").length;
    const a = $("#avisoPend"); a.hidden = !p && !e;
    a.textContent = (p ? p + (p === 1 ? " arquivo ainda está" : " arquivos ainda estão") + " em leitura ou transcrição; as entregas geradas agora sairão sem esse texto. " : "") + (e ? e + (e === 1 ? " arquivo não pôde ser lido" : " arquivos não puderam ser lidos") + " e entram apenas como arquivo original." : "");
  }

  window.ZAP = { Z, bytesDe, urlDe, miniaturaJpeg, nomePadrao, ehMidia, mimeDe, ext, diaExtenso, mmss, tam, ROT, redesenhar: () => { desenhar(); docs(); }, kpis };
})();
