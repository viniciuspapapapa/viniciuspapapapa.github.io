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
    return quem + "[" + docN(it) + " · " + (R[it.tipo] || "Arquivo") + (it.duracao ? " de " + W().mmss(it.duracao) : "") + ": " + it.arquivo + "]" + (it.texto ? " " + it.texto : "") + (String(it.drive || "").trim() ? " (Google Drive: " + it.drive.trim() + ")" : "");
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
    const cab = ["Nº", "Doc.", "Data", "Hora", "Autor", "Tipo", "Mensagem ou legenda", "Arquivo original", "Nome no ZIP", "Tamanho (KB)", "Duração", "Transcrição ou texto extraído", "Classificação (Claude)", "Descrição (Claude)", "Link do Google Drive"];
    const l = Z().itens.map((it, i) => { const c = cl(it); return [i + 1, it.doc ? d2(it.doc) : "", it.data, it.hora, it.autor, W().ROT[it.tipo] || "", (it.texto || "").slice(0, 30000), it.arquivo || "", it.doc ? W().nomePadrao(it) : "", it.tamanho ? Math.round(it.tamanho / 1024) : "", it.duracao ? W().mmss(it.duracao) : "", (it.transcricao || it.extraido || "").slice(0, 30000), c ? c.categoria || "" : "", c ? c.descricao || "" : "", String(it.drive || "").trim()]; });
    return [cab].concat(l);
  }
  async function xlsxBytes() {
    await X.carregar("xlsx");
    const XL = window.XLSX, wb = XL.utils.book_new(), ws = XL.utils.aoa_to_sheet(linhasIndice());
    ws["!cols"] = [6, 6, 11, 7, 18, 16, 50, 30, 50, 10, 9, 70, 18, 50, 45].map(w => ({ wch: w })); ws["!autofilter"] = { ref: "A1:O1" };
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
      if (/^(imagem|figurinha|voz|audio|video)$/.test(it.tipo)) b.push({ t: "p", recuo: false, r: [["Link do arquivo original no Google Drive: ", "bo"], [/^https:\/\/\S+$/i.test(String(it.drive || "").trim()) ? xmlOk(it.drive.trim()) : "______________________________________________", "n"]] });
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
  /* escreve blocos de texto em páginas A4 com quebra automática. opc.link: torna a linha clicável (URI) */
  function escritor(pdf, f, cabecalho) {
    const { rgb } = window.PDFLib, ML = 62, MR = A4[0] - 62, LARG = MR - ML;
    let pg = null, y = 0, linhas = 0;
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
      if (opc.junto && y - opc.junto < 60) nova();
      for (const l of quebrar(txt, fonte, tam, LARG - rec)) {
        if (y < 60) nova();
        pg.drawText(l, { x: ML + rec, y, size: tam, font: fonte, color: opc.cor ? rgb(...opc.cor) : rgb(0.16, 0.16, 0.16) });
        if (opc.link) linkUri(pdf, pg, [ML + rec, y - 2, ML + rec + fonte.widthOfTextAtSize(l, tam), y + tam], opc.link);
        y -= lead; linhas++;
      }
      if (opc.depois) y -= opc.depois;
    }
    return { escrever, nova, get pagina() { return pg; }, get linhas() { return linhas; }, ML, MR, LARG };
  }
  /* anotações de link: endereço externo (Drive) e salto interno (índice -> capa) */
  function linkUri(pdf, pg, rect, url) {
    const { PDFString } = window.PDFLib;
    const a = pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(url) } });
    pg.node.addAnnot(pdf.context.register(a));
  }
  function linkPagina(pdf, pg, rect, destino) {
    const { PDFName } = window.PDFLib;
    const a = pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: rect, Border: [0, 0, 0], Dest: [destino.ref, PDFName.of("Fit")] });
    pg.node.addAnnot(pdf.context.register(a));
  }
  const linkValido = u => /^https:\/\/\S+$/i.test(String(u || "").trim());
  /* bloco do link do Google Drive na capa das mídias (foto, áudio e vídeo): link clicável com QR code quando já
     informado; do contrário, campo preenchível no próprio PDF para colar o link depois */
  async function blocoDrive(pdf, pg, f, it) {
    const { rgb } = window.PDFLib, ML = 85.04, MR = A4[0] - 85.04, cinza = rgb(0.525, 0.506, 0.49), filete = rgb(0.784, 0.765, 0.745);
    const rot = "LINK DO ARQUIVO ORIGINAL NO GOOGLE DRIVE";
    let x = ML; for (const ch of rot) { pg.drawText(ch, { x, y: 176, size: 7, font: f.bold, color: cinza }); x += f.bold.widthOfTextAtSize(ch, 7) + 1.6; }
    const url = String(it.drive || "").trim();
    if (linkValido(url)) {
      let qrLado = 0;
      try { const q = await window.KIT_PECA.qr(url, 360); const img = await pdf.embedPng(q.bytes); qrLado = 70; pg.drawImage(img, { x: MR - qrLado, y: 96, width: qrLado, height: qrLado }); linkUri(pdf, pg, [MR - qrLado, 96, MR, 96 + qrLado], url); } catch (e) { qrLado = 0; }
      const larg = MR - ML - (qrLado ? qrLado + 14 : 0), tam = 8.5; let y = 158, linha = "";
      const azul = rgb(0.13, 0.36, 0.6), linhas = [];
      for (const ch of url) { if (f.regular.widthOfTextAtSize(linha + ch, tam) > larg) { linhas.push(linha); linha = ""; } linha += ch; }
      if (linha) linhas.push(linha);
      linhas.slice(0, 4).forEach(l => { pg.drawText(pdfTexto(l), { x: ML, y, size: tam, font: f.regular, color: azul }); linkUri(pdf, pg, [ML, y - 2, ML + f.regular.widthOfTextAtSize(l, tam), y + tam], url); y -= 12; });
      pg.drawText(pdfTexto("Clique no link ou leia o QR code para acessar o arquivo original" + (it.tipo === "video" ? " (vídeo)" : /^(voz|audio)$/.test(it.tipo) ? " (áudio)" : " (imagem em resolução original)") + "."), { x: ML, y: Math.min(y, 106) - 4, size: 7.2, font: f.regular, color: cinza });
    } else {
      const form = pdf.getForm(), campo = form.createTextField("drive_doc_" + d2(it.doc) + "_" + it.id);
      campo.addToPage(pg, { x: ML, y: 132, width: MR - ML, height: 26, borderWidth: 0.8, borderColor: filete, backgroundColor: rgb(1, 0.99, 0.93), textColor: rgb(0.13, 0.36, 0.6) });
      campo.setFontSize(9);
      pg.drawText(pdfTexto("Cole no campo acima o link de compartilhamento do Google Drive em que o arquivo original deste " + (it.tipo === "video" ? "vídeo" : /^(voz|audio)$/.test(it.tipo) ? "áudio" : "documento") + " foi depositado."), { x: ML, y: 118, size: 7.2, font: f.regular, color: cinza });
    }
  }
  const comLink = it => /^(imagem|figurinha|voz|audio|video)$/.test(it.tipo);
  function rodapeCapa() {
    const c = ($("#rodCliente").value || ident()).trim(), p = $("#rodPeca").value.trim(), l = $("#rodLocal").value.trim();
    return [c, p, l].filter(Boolean).join("   ·   ");
  }
  async function pdf() {
    await X.carregar("pdflib");
    const { PDFDocument, rgb } = window.PDFLib;
    if (!window.fontkit) throw new Error("O componente de fontes do PDF não carregou; verifique a conexão e recarregue a página.");
    const doc = await PDFDocument.create(), f = await C.incorporar(doc, await recursos());
    const z = Z(), R = W().ROT, cab = "TPC Advogados · Material recebido pelo WhatsApp · " + ident(), rodape = rodapeCapa();
    doc.setTitle(semAcento("Material do WhatsApp - " + ident())); doc.setAuthor("TPC Advogados"); doc.setProducer("HUB TPC"); doc.setCreator("HUB TPC · Organizador do WhatsApp");
    /* conversa e anexos intercalados, na ordem em que foram enviados: cada trecho de mensagens segue até o próximo
       anexo, que entra com a capa institucional numerada e o conteúdo; depois a conversa continua em nova página */
    let w = null, diaW = "", trecho = 0;
    const abrirTrecho = it => {
      w = escritor(doc, f, cab); trecho++;
      if (trecho === 1) { w.escrever("CONVERSA DO WHATSAPP EM ORDEM CRONOLÓGICA", { tam: 13, negrito: true, depois: 4 }); w.escrever(ident() + " · " + periodo() + " · participantes: " + z.autores.join(", "), { tam: 9, cor: [0.42, 0.4, 0.38], depois: 6 }); }
      else w.escrever("Conversa do WhatsApp (continuação)", { tam: 9, negrito: true, cor: [0.52, 0.5, 0.48], depois: 4 });
      diaW = "";
    };
    const docs = [];
    let n = 0; const total = z.itens.filter(W().ehMidia).length;
    for (const it of z.itens) {
      if (!W().ehMidia(it)) {
        if (!w) abrirTrecho(it);
        if (it.iso !== diaW) { w.escrever(W().diaExtenso(it.iso) + (diaW === "" && trecho > 1 ? " (continuação)" : ""), { tam: 10.5, negrito: true, antes: 6, depois: 2, junto: 30 }); diaW = it.iso; }
        w.escrever(it.hora + "   " + linhaConversa(it), { tam: 9.2 });
        continue;
      }
      n++; est("Montando o PDF compilado: documento " + n + " de " + total + "…");
      if (w) w.escrever(it.hora + "   " + (it.autor ? it.autor + ": " : "") + "envia o " + docN(it) + " (" + (R[it.tipo] || "arquivo").toLowerCase() + "), a seguir.", { tam: 9.2, cor: [0.42, 0.4, 0.38], antes: 2 });
      w = null;
      const c = cl(it), titulo = (c && c.categoria) || R[it.tipo] || "Arquivo";
      const comp = "Enviado por " + (it.autor || "autor não identificado") + " em " + it.data + ", às " + it.hora.replace(":", "h");
      let ementa = (c && c.descricao) || it.texto || (it.transcricao || it.extraido || "").slice(0, 520) || ("Arquivo " + it.arquivo + ".");
      if (c && c.descricao && it.texto) ementa = "Legenda do envio: " + it.texto + ". " + ementa;
      const lim = comLink(it) ? 430 : 700; if (ementa.length > lim) ementa = ementa.slice(0, lim).replace(/\s+\S*$/, "") + "…";
      const capa = doc.addPage(A4); docs.push({ it, pagina: capa, titulo });
      C.desenhar(capa, f, it.doc, pdfTexto(titulo), pdfTexto(comp), pdfTexto(ementa), pdfTexto(rodape));
      if (comLink(it)) await blocoDrive(doc, capa, f, it);
      const b = await W().bytesDe(it.caminho);
      try {
        if (it.tipo === "pdf" && b) {
          const src = await PDFDocument.load(b, { ignoreEncryption: true });
          (await doc.copyPages(src, src.getPageIndices())).forEach(p => doc.addPage(p));
          continue;
        }
        if (it.tipo === "imagem" || it.tipo === "figurinha" || it.tipo === "video") {
          const mi = await W().miniaturaJpeg(it, 2000, 0.88);
          if (mi) {
            const img = await doc.embedJpg(mi.bytes), pg = doc.addPage(A4), mx = 50, maxW = A4[0] - 2 * mx, maxH = A4[1] - 2 * mx - 40;
            const k = Math.min(maxW / mi.w, maxH / mi.h), iw = mi.w * k, ih = mi.h * k;
            pg.drawImage(img, { x: (A4[0] - iw) / 2, y: (A4[1] - ih) / 2 + 16, width: iw, height: ih });
            pg.drawText(pdfTexto(docN(it) + " · " + it.data + " " + it.hora + " · " + (it.autor || "") + " · " + it.arquivo + (it.tipo === "video" ? " · quadro do vídeo" : "")), { x: mx, y: 38, size: 7.5, font: f.regular, color: rgb(0.45, 0.43, 0.41) });
            if (linkValido(it.drive)) { const t = "Arquivo original no Google Drive: " + it.drive.trim(); pg.drawText(pdfTexto(t.length > 120 ? t.slice(0, 118) + "…" : t), { x: mx, y: 26, size: 7.5, font: f.regular, color: rgb(0.13, 0.36, 0.6) }); linkUri(doc, pg, [mx, 24, A4[0] - mx, 34], it.drive.trim()); }
          }
        }
        const texto = it.transcricao ? "Transcrição automática" + (it.duracao ? " (" + W().mmss(it.duracao) + ")" : "") : it.extraido ? (it.tipo === "imagem" ? "Texto lido na imagem" : "Texto do documento") : "";
        if (texto || /^(voz|audio)$/.test(it.tipo) || /^(texto|contato|outro)$/.test(it.tipo)) {
          const t = escritor(doc, f, cab + " · " + docN(it));
          t.escrever(docN(it) + " · " + (R[it.tipo] || "Arquivo") + " · " + it.arquivo, { tam: 11, negrito: true, depois: 4 });
          if (comLink(it)) { if (linkValido(it.drive)) t.escrever("Arquivo original no Google Drive: " + it.drive.trim(), { tam: 8.5, cor: [0.13, 0.36, 0.6], link: it.drive.trim(), depois: 6 }); else t.escrever("Arquivo original no Google Drive: informe o link no campo da capa deste documento.", { tam: 8.5, cor: [0.52, 0.5, 0.48], depois: 6 }); }
          if (texto) { t.escrever(texto, { tam: 9.5, negrito: true, depois: 3 }); t.escrever(it.transcricao || it.extraido, { tam: 9.5 }); }
          else if (it.semFala) t.escrever("Sem fala reconhecível no áudio.", { tam: 9.5 });
          else if (/^(voz|audio)$/.test(it.tipo)) t.escrever("O áudio não foi transcrito (transcrição desativada ou não concluída). O arquivo original segue no link do Google Drive e no ZIP organizado.", { tam: 9.5 });
          else t.escrever("Conteúdo não convertível para PDF. O arquivo original segue no ZIP organizado.", { tam: 9.5 });
          if (it.transcricao) t.escrever("Transcrição feita automaticamente pelo modelo Whisper no próprio computador; confira o áudio original antes de citar trecho em peça.", { tam: 8, leve: true, antes: 8 });
        }
      } catch (e) {
        const t = escritor(doc, f, cab + " · " + docN(it));
        t.escrever("Não foi possível incluir o conteúdo deste arquivo no PDF (" + (e.message || e) + "). O arquivo original segue no ZIP organizado.", { tam: 9.5 });
      }
    }
    /* índice no início, com a página de cada documento e salto direto para a capa */
    const POR = 34, nIdx = Math.max(1, Math.ceil(docs.length / POR));
    const paginaDe = p => doc.getPages().indexOf(p) + 1 + nIdx;
    const cinza = rgb(0.45, 0.43, 0.41), tinta = rgb(0.16, 0.16, 0.16), ML = 62, MR = A4[0] - 62;
    const linhasIdx = docs.map(d => ({ d, pag: paginaDe(d.pagina) }));
    for (let k = 0; k < nIdx; k++) {
      const pg = doc.insertPage(k, A4); let y = A4[1] - 60;
      pg.drawText(pdfTexto(cab), { x: ML, y: A4[1] - 38, size: 7.5, font: f.regular, color: cinza });
      pg.drawLine({ start: { x: ML, y: A4[1] - 44 }, end: { x: MR, y: A4[1] - 44 }, thickness: 0.5, color: rgb(0.78, 0.76, 0.74) });
      if (k === 0) {
        pg.drawText("MATERIAL RECEBIDO PELO WHATSAPP", { x: ML, y, size: 14, font: f.bold, color: tinta }); y -= 20;
        pg.drawText(pdfTexto(ident() + " · " + periodo()), { x: ML, y, size: 9.5, font: f.regular, color: cinza }); y -= 14;
        pg.drawText(pdfTexto("Participantes: " + z.autores.join(", ")), { x: ML, y, size: 9.5, font: f.regular, color: cinza }); y -= 14;
        pg.drawText(pdfTexto("A conversa segue em ordem cronológica; cada anexo entra no ponto em que foi enviado, com capa numerada. Clique no documento para ir à capa."), { x: ML, y, size: 8.5, font: f.regular, color: cinza }); y -= 24;
        pg.drawText("RELAÇÃO DOS DOCUMENTOS", { x: ML, y, size: 9, font: f.bold, color: tinta }); y -= 16;
      } else { pg.drawText("RELAÇÃO DOS DOCUMENTOS (continuação)", { x: ML, y, size: 9, font: f.bold, color: tinta }); y -= 16; }
      for (const { d, pag } of linhasIdx.slice(k * POR, (k + 1) * POR)) {
        const it = d.it, txt = docN(it) + "   " + it.data + " " + it.hora + "   " + d.titulo + (it.autor ? "   ·   " + it.autor : "") + (comLink(it) ? (linkValido(it.drive) ? "   ·   link do Drive" : "   ·   link do Drive a incluir") : "");
        const t = pdfTexto(txt.length > 105 ? txt.slice(0, 103) + "…" : txt);
        pg.drawText(t, { x: ML, y, size: 8.6, font: f.regular, color: tinta });
        const pt = "pág. " + pag; pg.drawText(pt, { x: MR - f.regular.widthOfTextAtSize(pt, 8.6), y, size: 8.6, font: f.regular, color: cinza });
        linkPagina(doc, pg, [ML, y - 3, MR, y + 9], d.pagina);
        y -= 18;
      }
    }
    const faltam = docs.filter(d => comLink(d.it) && !linkValido(d.it.drive)).length;
    est("Gravando o PDF compilado…");
    baixar(new Blob([await doc.save()], { type: "application/pdf" }), nomeArq("PDF compilado", "pdf"));
    return faltam ? faltam + (faltam === 1 ? " mídia ficou" : " mídias ficaram") + " sem o link do Google Drive; o PDF traz um campo preenchível na capa de cada uma." : "";
  }

  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-entrega]"); if (!b) return;
    const fn = { word, zip, pdf, xlsx: async () => baixar(new Blob([await xlsxBytes()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArq("Indice", "xlsx")) }[b.dataset.entrega];
    document.querySelectorAll("[data-entrega]").forEach(x => { x.disabled = true; });
    try { est("Preparando…"); const aviso = await fn(); est("Pronto: o arquivo foi baixado." + (aviso ? " " + aviso : "")); }
    catch (err) { est("Não foi possível gerar: " + (err.message || err)); }
    finally { document.querySelectorAll("[data-entrega]").forEach(x => { x.disabled = false; }); }
  });
  window.ZAP_ENTREGAS = { conversaTxt, analiseTxt, linhasIndice };
})();
