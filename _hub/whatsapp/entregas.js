/* Entregas do Organizador do WhatsApp: relatório Word cronológico (padrão TPC), ZIP organizado por tipo com nomes
   padronizados e índice, PDF único com a conversa e cada documento precedido da capa institucional numerada, e a
   planilha índice. Tudo montado no navegador a partir do que app.js leu. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), P = window.TPC_PECA, X = window.PDFX, C = window.CAPA_TPC;
  const W = () => window.ZAP, Z = () => window.ZAP.Z;
  const semAcento = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "");
  const xmlOk = s => String(s || "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "");
  const ident = () => ($("#identificacao").value || Z().nome || "Conversa do WhatsApp").trim();
  const nomeArq = (tipo, extensao) => semAcento("WhatsApp - " + ident() + " - " + tipo).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) + (extensao ? "." + extensao : "");
  const d2 = n => String(n).padStart(2, "0");
  const docN = it => "Doc. " + d2(it.doc);
  const est = msg => { $("#entEstado").textContent = msg || ""; };
  function baixar(blob, nome) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  const periodo = () => { const d = Z().itens.map(i => i.iso).sort(); return d.length ? d[0].split("-").reverse().join("/") + " a " + d[d.length - 1].split("-").reverse().join("/") : ""; };
  const cl = it => (Z().analise && Z().analise.porDoc[it.doc]) || null;
  function linhaConversa(it) {
    const R = W().ROT, quem = it.autor ? it.autor + ": " : "";
    if (it.tipo === "texto_msg") return quem + it.texto;
    if (it.tipo === "sistema") return "(aviso do WhatsApp) " + it.texto;
    if (it.tipo === "apagada") return quem + "(mensagem apagada)";
    if (it.tipo === "oculta") return quem + (it.faltando ? "(arquivo ausente da exportação: " + it.arquivo + ")" : "(mídia não exportada)");
    if (it.tipo === "local") return quem + "(localização) " + it.texto;
    return quem + "[" + docN(it) + " · " + (R[it.tipo] || "Arquivo") + (it.duracao ? " de " + W().mmss(it.duracao) : "") + ": " + it.arquivo + "]" + (it.texto ? " " + it.texto : "");
  }
  function conversaTxt() {
    let out = "Conversa do WhatsApp: " + ident() + "\nPeríodo: " + periodo() + "\nParticipantes: " + Z().autores.join(", ") + "\n", dia = "";
    for (const it of Z().itens) { if (it.iso !== dia) { dia = it.iso; out += "\n" + W().diaExtenso(it.iso).toUpperCase() + "\n"; } out += it.hora + "  " + linhaConversa(it) + "\n"; }
    return out;
  }
  function analiseTxt() {
    const a = Z().analise; if (!a) return "";
    let t = "ANÁLISE PELO CLAUDE (" + a.modelo + ", " + a.quando + ")\n\nRESUMO\n" + (a.resumo || "") + "\n";
    if (a.fatos.length) t += "\nCRONOLOGIA DOS FATOS NARRADOS\n" + a.fatos.map(f => "- " + (f.data || "sem data") + ": " + f.descricao + (f.fontes && f.fontes.length ? " (" + f.fontes.join(", ") + ")" : "")).join("\n") + "\n";
    if (a.pontos.length) t += "\nPONTOS RELEVANTES\n" + a.pontos.map(p => "- " + p).join("\n") + "\n";
    if (a.pendencias.length) t += "\nPENDÊNCIAS A SOLICITAR AO CLIENTE\n" + a.pendencias.map(p => "- " + p).join("\n") + "\n";
    return t;
  }

  /* ------------------------------------------------------------------ planilha */
  function linhasIndice() {
    const cab = ["Nº", "Doc.", "Data", "Hora", "Autor", "Tipo", "Mensagem ou legenda", "Arquivo original", "Nome no ZIP", "Tamanho (KB)", "Duração", "Transcrição ou texto extraído", "Classificação (Claude)", "Descrição (Claude)"];
    const l = Z().itens.map((it, i) => { const c = cl(it); return [i + 1, it.doc ? d2(it.doc) : "", it.data, it.hora, it.autor, W().ROT[it.tipo] || "", (it.texto || "").slice(0, 30000), it.arquivo || "", it.doc ? W().nomePadrao(it) : "", it.tamanho ? Math.round(it.tamanho / 1024) : "", it.duracao ? W().mmss(it.duracao) : "", (it.transcricao || it.extraido || "").slice(0, 30000), c ? c.categoria || "" : "", c ? c.descricao || "" : ""]; });
    return [cab].concat(l);
  }
  async function xlsxBytes() {
    await X.carregar("xlsx");
    const XL = window.XLSX, wb = XL.utils.book_new(), ws = XL.utils.aoa_to_sheet(linhasIndice());
    ws["!cols"] = [6, 6, 11, 7, 18, 16, 50, 30, 50, 10, 9, 70, 18, 50].map(w => ({ wch: w })); ws["!autofilter"] = { ref: "A1:N1" };
    XL.utils.book_append_sheet(wb, ws, "Índice");
    const a = Z().analise;
    if (a) {
      const lin = [["Resumo"], [a.resumo || ""], [], ["Data do fato", "Fato", "Fontes"]].concat(a.fatos.map(f => [f.data || "", f.descricao, (f.fontes || []).join(", ")])).concat([[], ["Pontos relevantes"]], a.pontos.map(p => [p]), [[], ["Pendências a solicitar ao cliente"]], a.pendencias.map(p => [p]));
      const w2 = XL.utils.aoa_to_sheet(lin); w2["!cols"] = [{ wch: 16 }, { wch: 100 }, { wch: 30 }]; XL.utils.book_append_sheet(wb, w2, "Análise");
    }
    return new Uint8Array(XL.write(wb, { type: "array", bookType: "xlsx" }));
  }

  /* ------------------------------------------------------------------ Word */
  async function word() {
    const z = Z(), R = W().ROT, b = [{ t: "tit", texto: "ORGANIZAÇÃO DO MATERIAL RECEBIDO PELO WHATSAPP" }];
    const conta = t => z.itens.filter(i => t.includes(i.tipo)).length, midias = z.itens.filter(W().ehMidia);
    b.push({ t: "p", recuo: false, r: [["Conversa: ", "bo"], [xmlOk(ident()), "n"]] });
    b.push({ t: "p", recuo: false, r: [["Período: ", "bo"], [periodo(), "n"]] });
    b.push({ t: "p", recuo: false, r: [["Participantes: ", "bo"], [xmlOk(z.autores.join(", ")) || "não identificados", "n"]] });
    b.push({ t: "tab", cab: ["Conteúdo", "Quantidade"], larg: [3, 1], linhas: [["Mensagens de texto", conta(["texto_msg"])], ["Fotografias", conta(["imagem"])], ["Áudios e mensagens de voz", conta(["voz", "audio"])], ["Vídeos", conta(["video"])], ["Documentos (PDF, Word, planilhas)", conta(["pdf", "texto"])], ["Contatos, localizações e outros", conta(["contato", "local", "outro", "figurinha"])], ["Mídias não exportadas ou apagadas", conta(["oculta", "apagada"])]].map(l => [l[0], String(l[1])]) });
    const a = z.analise;
    if (a) {
      b.push({ t: "h", texto: "ANÁLISE DO MATERIAL" });
      String(a.resumo || "").split(/\n+/).filter(Boolean).forEach(p => b.push({ t: "p", r: [[xmlOk(p), "n"]] }));
      if (a.fatos.length) { b.push({ t: "sub", texto: "Cronologia dos fatos narrados" }); b.push({ t: "tab", cab: ["Data do fato", "Fato", "Fontes"], larg: [1.2, 4, 1.3], linhas: a.fatos.map(f => [xmlOk(f.data || "sem data"), xmlOk(f.descricao), xmlOk((f.fontes || []).join(", "))]) }); }
      if (a.pontos.length) { b.push({ t: "sub", texto: "Pontos relevantes" }); a.pontos.forEach(p => b.push({ t: "p", r: [[xmlOk(p), "n"]] })); }
      if (a.pendencias.length) { b.push({ t: "sub", texto: "Pendências a solicitar ao cliente" }); a.pendencias.forEach(p => b.push({ t: "p", r: [[xmlOk(p), "n"]] })); }
      b.push({ t: "p", recuo: false, r: [["Análise gerada pelo Claude (" + a.modelo + ") a partir das mensagens, das transcrições e dos textos extraídos; confira cada ponto no material original.", "i"]] });
    }
    b.push({ t: "h", texto: "CRONOLOGIA DAS MENSAGENS E DOCUMENTOS" });
    let dia = "", figuras = 0;
    for (const it of z.itens) {
      if (it.iso !== dia) { dia = it.iso; b.push({ t: "sub", texto: W().diaExtenso(it.iso) }); est("Montando o Word: " + it.data + "…"); }
      const quem = it.hora + (it.autor ? " · " + it.autor : "");
      if (!W().ehMidia(it)) { b.push({ t: "p", recuo: false, r: [[xmlOk(quem) + ": ", "bo"], [xmlOk(linhaConversa(it).replace(/^[^:]{1,80}: /, it.autor ? "" : "$&")), "n"]] }); continue; }
      b.push({ t: "p", recuo: false, r: [[xmlOk(quem) + ": ", "bo"], [docN(it) + " · " + (R[it.tipo] || "Arquivo") + (it.duracao ? " de " + W().mmss(it.duracao) : "") + (it.paginas ? ", " + it.paginas + (it.paginas === 1 ? " página" : " páginas") : ""), "bo"], [" (" + xmlOk(it.arquivo) + ")" + (it.texto ? ". Legenda: " + xmlOk(it.texto) : ""), "n"]] });
      const c = cl(it); if (c && c.descricao) b.push({ t: "p", recuo: false, r: [[(c.categoria ? c.categoria + ": " : "") + xmlOk(c.descricao), "i"]] });
      if ((it.tipo === "imagem" || it.tipo === "figurinha" || it.tipo === "video") && figuras < 150) {
        const m = await W().miniaturaJpeg(it, 900, 0.8);
        if (m) { figuras++; const larg = Math.min(9, 9 * m.w / Math.max(m.w, m.h) * (m.w >= m.h ? 1 : 1.4)), alt = larg * m.h / m.w; b.push({ t: "img", dados: m.bytes, tipo: "jpeg", larg: +larg.toFixed(2), alt: +Math.min(alt, 12).toFixed(2), legenda: docN(it) + " · " + it.data + " " + it.hora + (it.tipo === "video" ? " · quadro do vídeo" : "") }); }
      }
      if (it.transcricao) b.push({ t: "cit", texto: [["Transcrição automática: ", "bi"], [xmlOk(it.transcricao.slice(0, 8000)), "i"]] });
      else if (it.semFala) b.push({ t: "cit", texto: "Sem fala reconhecível no áudio." });
      if (it.extraido) b.push({ t: "cit", texto: [[it.tipo === "imagem" ? "Texto lido na imagem: " : "Texto do documento: ", "bi"], [xmlOk(it.extraido.slice(0, 4000)) + (it.extraido.length > 4000 ? " […]" : ""), "i"]] });
    }
    if (z.itens.some(W().ehMidia)) {
      b.push({ t: "h", texto: "ÍNDICE DOS DOCUMENTOS" });
      b.push({ t: "tab", cab: ["Doc.", "Data e hora", "Autor", "Tipo", "Arquivo"], larg: [0.7, 1.5, 1.6, 1.4, 3], linhas: midias.map(it => [d2(it.doc), it.data + " " + it.hora, xmlOk(it.autor), R[it.tipo] || "", xmlOk(it.arquivo)]) });
    }
    b.push({ t: "p", recuo: false, r: [["Datas e horas conforme registradas pelo WhatsApp no envio. Transcrições e leituras automáticas (Whisper e OCR) podem conter erros de nomes, números e termos técnicos: confira o arquivo original antes de citar trecho em peça.", "i"]] });
    b.push({ t: "data", texto: "Belo Horizonte, " + P.dataExtenso(new Date()) + "." });
    est("Gerando o arquivo Word…");
    P.baixar(await P.docx(b), nomeArq("Relatorio cronologico"));
  }

  /* ------------------------------------------------------------------ ZIP */
  const PASTA = { imagem: "Fotos", figurinha: "Figurinhas", voz: "Áudios", audio: "Áudios", video: "Vídeos", pdf: "Documentos", texto: "Documentos", contato: "Contatos", outro: "Outros" };
  async function zip() {
    await X.carregar("jszip");
    const z = new window.JSZip(), m = Z().itens.filter(W().ehMidia);
    z.file("00 Conversa organizada.txt", conversaTxt());
    if (Z().analise) z.file("00 Análise do Claude.txt", analiseTxt());
    let i = 0;
    for (const it of m) {
      i++; est("Montando o ZIP: arquivo " + i + " de " + m.length + "…");
      const b = await W().bytesDe(it.caminho); if (!b) continue;
      const pasta = PASTA[it.tipo] || "Outros", nome = W().nomePadrao(it);
      z.file(pasta + "/" + nome, b, { binary: true, compression: "STORE" });
      if (it.transcricao) z.file(pasta + "/" + nome.replace(/\.[^.]+$/, "") + " (transcrição).txt", docN(it) + " · " + it.data + " " + it.hora + " · " + (it.autor || "") + "\nArquivo original: " + it.arquivo + (it.duracao ? "\nDuração: " + W().mmss(it.duracao) : "") + "\n\nTranscrição automática (Whisper):\n" + it.transcricao + "\n");
      if (it.extraido && it.tipo === "imagem") z.file(pasta + "/" + nome.replace(/\.[^.]+$/, "") + " (texto na imagem).txt", it.extraido);
    }
    z.file("00 Índice.xlsx", await xlsxBytes());
    est("Compactando o ZIP…");
    const blob = await z.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } }, meta => est("Compactando o ZIP: " + Math.round(meta.percent) + "%"));
    baixar(blob, nomeArq("Material organizado", "zip"));
  }

  /* ------------------------------------------------------------------ PDF único */
  const A4 = [595.276, 841.89];
  const pdfTexto = s => String(s || "").replace(/\r/g, "").replace(/[^\t\n\x20-\x7e -ɏ‐-‧‰-⁞€™]/g, "").replace(/\t/g, "    ");
  async function recursos() {
    const b = async u => new Uint8Array(await (await fetch(u)).arrayBuffer());
    const [light, regular, bold, logo] = await Promise.all(["../assets/fonts/Lato-Light.ttf", "../assets/fonts/Lato-Regular.ttf", "../assets/fonts/Lato-Bold.ttf", "../assets/tpc-logo-completo.png"].map(b));
    return { light, regular, bold, logo };
  }
  /* escreve blocos de texto em páginas A4 com quebra automática; devolve a última página e a posição */
  function escritor(pdf, f, cabecalho) {
    const { rgb } = window.PDFLib, ML = 62, MR = A4[0] - 62, LARG = MR - ML;
    let pg = null, y = 0;
    const nova = () => { pg = pdf.addPage(A4); y = A4[1] - 60; pg.drawText(pdfTexto(cabecalho), { x: ML, y: A4[1] - 38, size: 7.5, font: f.regular, color: rgb(0.52, 0.5, 0.48) }); pg.drawLine({ start: { x: ML, y: A4[1] - 44 }, end: { x: MR, y: A4[1] - 44 }, thickness: 0.5, color: rgb(0.78, 0.76, 0.74) }); };
    const quebrar = (txt, fonte, tam, larg) => {
      const out = [];
      for (const par of pdfTexto(txt).split("\n")) {
        const pal = par.split(/ +/); let l = "";
        for (const p of pal) {
          const t = l ? l + " " + p : p;
          if (fonte.widthOfTextAtSize(t, tam) <= larg || !l) { if (fonte.widthOfTextAtSize(t, tam) > larg && !l) { let pedaco = ""; for (const ch of p) { if (fonte.widthOfTextAtSize(pedaco + ch, tam) > larg) { out.push(pedaco); pedaco = ""; } pedaco += ch; } l = pedaco; } else l = t; }
          else { out.push(l); l = p; }
        }
        out.push(l);
      }
      return out;
    };
    function escrever(txt, opc) {
      opc = opc || {}; const tam = opc.tam || 9.5, fonte = opc.negrito ? f.bold : opc.leve ? f.light : f.regular, rec = opc.recuo || 0, lead = tam * 1.45;
      if (!pg) nova();
      if (opc.antes) y -= opc.antes;
      for (const l of quebrar(txt, fonte, tam, LARG - rec)) {
        if (y < 60) nova();
        pg.drawText(l, { x: ML + rec, y, size: tam, font: fonte, color: opc.cor ? rgb(...opc.cor) : rgb(0.16, 0.16, 0.16) });
        y -= lead;
      }
      if (opc.depois) y -= opc.depois;
    }
    return { escrever, nova, get pagina() { return pg; }, get y() { return y; }, set y(v) { y = v; }, ML, MR, LARG };
  }
  async function pdf() {
    await X.carregar("pdflib");
    const { PDFDocument, rgb } = window.PDFLib;
    if (!window.fontkit) throw new Error("O componente de fontes do PDF não carregou; verifique a conexão e recarregue a página.");
    const doc = await PDFDocument.create(), f = await C.incorporar(doc, await recursos());
    const z = Z(), cab = "TPC Advogados · Material recebido pelo WhatsApp · " + ident(), rodape = "Material recebido pelo WhatsApp · " + ident();
    doc.setTitle(semAcento("Material do WhatsApp - " + ident())); doc.setProducer("HUB TPC"); doc.setCreator("HUB TPC · Organizador do WhatsApp");
    /* 1. a conversa em ordem cronológica */
    const w = escritor(doc, f, cab);
    w.escrever("CONVERSA DO WHATSAPP EM ORDEM CRONOLÓGICA", { tam: 13, negrito: true, depois: 4 });
    w.escrever(ident() + " · " + periodo() + " · participantes: " + z.autores.join(", "), { tam: 9, cor: [0.42, 0.4, 0.38], depois: 8 });
    let dia = "";
    for (const it of z.itens) {
      if (it.iso !== dia) { dia = it.iso; w.escrever(W().diaExtenso(it.iso), { tam: 10.5, negrito: true, antes: 8, depois: 2 }); }
      w.escrever(it.hora + "   " + linhaConversa(it), { tam: 9.2, recuo: 0 });
    }
    /* 2. cada documento: capa institucional e conteúdo */
    const m = z.itens.filter(W().ehMidia); let i = 0;
    for (const it of m) {
      i++; est("Montando o PDF: documento " + i + " de " + m.length + "…");
      const R = W().ROT, c = cl(it);
      const titulo = (c && c.categoria) || R[it.tipo] || "Arquivo";
      const comp = "Enviado por " + (it.autor || "autor não identificado") + " em " + it.data + ", às " + it.hora.replace(":", "h");
      const ementa = (c && c.descricao) || it.texto || (it.transcricao || it.extraido || "").slice(0, 520) || ("Arquivo " + it.arquivo + ".");
      const capa = doc.addPage(A4);
      C.desenhar(capa, f, it.doc, pdfTexto(titulo), pdfTexto(comp), pdfTexto(ementa.length > 700 ? ementa.slice(0, 700) + "…" : ementa), pdfTexto(rodape + " · arquivo " + it.arquivo));
      const b = await W().bytesDe(it.caminho);
      try {
        if (it.tipo === "pdf" && b) {
          const src = await PDFDocument.load(b, { ignoreEncryption: true });
          const pgs = await doc.copyPages(src, src.getPageIndices()); pgs.forEach(p => doc.addPage(p));
          continue;
        }
        if (it.tipo === "imagem" || it.tipo === "figurinha" || it.tipo === "video") {
          const mi = await W().miniaturaJpeg(it, 2000, 0.86);
          if (mi) {
            const img = await doc.embedJpg(mi.bytes), pg = doc.addPage(A4), mx = 50, maxW = A4[0] - 2 * mx, maxH = A4[1] - 2 * mx - 30;
            const k = Math.min(maxW / mi.w, maxH / mi.h), iw = mi.w * k, ih = mi.h * k;
            pg.drawImage(img, { x: (A4[0] - iw) / 2, y: (A4[1] - ih) / 2 + 12, width: iw, height: ih });
            pg.drawText(pdfTexto(docN(it) + " · " + it.data + " " + it.hora + " · " + (it.autor || "") + " · " + it.arquivo + (it.tipo === "video" ? " · quadro do vídeo" : "")), { x: mx, y: 34, size: 7.5, font: f.regular, color: rgb(0.45, 0.43, 0.41) });
          }
        }
        const texto = it.transcricao ? "Transcrição automática" + (it.duracao ? " (" + W().mmss(it.duracao) + ")" : "") : it.extraido ? (it.tipo === "imagem" ? "Texto lido na imagem" : "Texto do documento") : "";
        if (texto || /^(voz|audio)$/.test(it.tipo) || (/^(texto|contato|outro)$/.test(it.tipo))) {
          const t = escritor(doc, f, cab + " · " + docN(it));
          t.escrever(docN(it) + " · " + (R[it.tipo] || "Arquivo") + " · " + it.arquivo, { tam: 11, negrito: true, depois: 6 });
          if (texto) { t.escrever(texto, { tam: 9.5, negrito: true, depois: 3 }); t.escrever(it.transcricao || it.extraido, { tam: 9.5 }); }
          else if (it.semFala) t.escrever("Sem fala reconhecível no áudio.", { tam: 9.5 });
          else if (/^(voz|audio)$/.test(it.tipo)) t.escrever("O áudio não foi transcrito (transcrição desativada ou não concluída). O arquivo original segue no ZIP organizado.", { tam: 9.5 });
          else t.escrever("Conteúdo não convertível para PDF. O arquivo original segue no ZIP organizado.", { tam: 9.5 });
          if (it.transcricao) t.escrever("Transcrição feita automaticamente pelo modelo Whisper no próprio computador; confira o áudio original antes de citar trecho em peça.", { tam: 8, leve: true, antes: 8 });
        }
      } catch (e) {
        const t = escritor(doc, f, cab + " · " + docN(it));
        t.escrever("Não foi possível incluir o conteúdo deste arquivo no PDF (" + (e.message || e) + "). O arquivo original segue no ZIP organizado.", { tam: 9.5 });
      }
    }
    est("Gravando o PDF…");
    baixar(new Blob([await doc.save()], { type: "application/pdf" }), nomeArq("PDF unico", "pdf"));
  }

  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-entrega]"); if (!b) return;
    const fn = { word, zip, pdf, xlsx: async () => baixar(new Blob([await xlsxBytes()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArq("Indice", "xlsx")) }[b.dataset.entrega];
    document.querySelectorAll("[data-entrega]").forEach(x => { x.disabled = true; });
    try { est("Preparando…"); await fn(); est("Pronto: o arquivo foi baixado."); }
    catch (err) { est("Não foi possível gerar: " + (err.message || err)); }
    finally { document.querySelectorAll("[data-entrega]").forEach(x => { x.disabled = false; }); }
  });
  window.ZAP_ENTREGAS = { conversaTxt, analiseTxt, linhasIndice };
})();
