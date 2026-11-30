/* Mapa do crime ambiental: leitura dos autos (pdf.js e OCR do núcleo de PDF), estudo de caso (.docx pelo mammoth),
   pontos georreferenciados com documento, data e página, conferências entre documentos, cronologia reproduzida no
   mapa (Leaflet), parâmetros de qualidade da água frente às resoluções do CONAMA e exportações (Word, KML e CSV).
   As datas são guardadas em milissegundos UTC do dia (sem fuso). */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], esc = s => window.HUB.esc(s), P = window.TPC_PECA, X = window.PDFX, A = window.AMB_X;
  const E = { autos: [], estudo: null, paginas: [], pts: [], evs: [], docs: [], params: [], alertas: [], i: 0, tocando: false, base: "sat" };
  const FORA_KM = 20;
  let CANCELAR = false;
  function lib(url, cdn, ok) { if (ok()) return Promise.resolve(); return new Promise((res, rej) => { const t = i => { const u = [new URL(url, location.href).href, cdn][i]; if (!u) return rej(new Error("Biblioteca indisponível.")); const s = document.createElement("script"); s.src = u; s.onload = () => ok() ? res() : t(i + 1); s.onerror = () => { s.remove(); t(i + 1); }; document.head.appendChild(s); }; t(0); }); }
  const leaflet = () => lib("../vendor/leaflet/leaflet.js", "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js", () => typeof L !== "undefined");
  const mammothLib = () => lib("../vendor/mammoth/mammoth.browser.min.js", "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js", () => typeof mammoth !== "undefined");
  function prog(f, txt) { $("#barra").hidden = f == null; if (f != null) $("#barra i").style.width = Math.round(f * 100) + "%"; if (txt != null) $("#estado").textContent = txt; }

  /* ------------------------------------------------------------------ formatação e geometria */
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const dBr = (t, prec) => { if (t == null) return "sem data"; const s = iso(t); const MES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]; return prec === "ano" ? s.slice(0, 4) : prec === "mes" ? MES[+s.slice(5, 7) - 1] + "/" + s.slice(0, 4) : s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4); };
  const rad = x => x * Math.PI / 180;
  const dist = (a, b) => { const x = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2; return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const km = m => m >= 1000 ? (m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: m >= 100000 ? 0 : 2 }) + " km" : Math.round(m) + " m";
  function gms(v, eixo) { const h = eixo === "lat" ? (v < 0 ? "S" : "N") : (v < 0 ? "O" : "L"), a = Math.abs(v), g = Math.floor(a), m = Math.floor((a - g) * 60), s = ((a - g) * 60 - m) * 60; return g + "°" + String(m).padStart(2, "0") + "'" + s.toFixed(2).replace(".", ",").padStart(5, "0") + '"' + h; }
  const coordTxt = p => gms(p.lat, "lat") + " " + gms(p.lon, "lon");
  function intervalo(a, b) { if (a == null || b == null) return ""; let d1 = new Date(a), d2 = new Date(b); if (d2 < d1) [d1, d2] = [d2, d1]; let y = d2.getUTCFullYear() - d1.getUTCFullYear(), m = d2.getUTCMonth() - d1.getUTCMonth(), d = d2.getUTCDate() - d1.getUTCDate(); if (d < 0) { m--; d += new Date(Date.UTC(d2.getUTCFullYear(), d2.getUTCMonth(), 0)).getUTCDate(); } if (m < 0) { y--; m += 12; } return [y && y + (y === 1 ? " ano" : " anos"), m && m + (m === 1 ? " mês" : " meses"), d && d + (d === 1 ? " dia" : " dias")].filter(Boolean).join(", ") || "mesmo dia"; }
  const catRot = k => (A.CAT[k] || A.CAT.outro).rot, catCor = k => (A.CAT[k] || A.CAT.outro).cor;

  /* ------------------------------------------------------------------ arquivos */
  function zona(idZona, idInput, fn) { const z = $(idZona); ["dragenter", "dragover"].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.add("sobre"); })); ["dragleave", "drop"].forEach(ev => z.addEventListener(ev, e => { e.preventDefault(); z.classList.remove("sobre"); })); z.addEventListener("drop", e => fn([...e.dataTransfer.files])); $(idInput).addEventListener("change", e => { fn([...e.target.files]); e.target.value = ""; }); }
  zona("#zonaAutos", "#arqAutos", fs => { fs.filter(f => /\.pdf$/i.test(f.name) || f.type === "application/pdf").forEach(f => E.autos.push(f)); listar(); });
  zona("#zonaEstudo", "#arqEstudo", fs => { if (fs[0]) E.estudo = fs[0]; listar(); });
  function listar() {
    $("#listaArqs").innerHTML = (E.autos.length ? "Autos: " + E.autos.map(f => esc(f.name) + " (" + (f.size / 1048576).toFixed(1).replace(".", ",") + " MB)").join("; ") : "") + (E.estudo ? (E.autos.length ? " · " : "") + "Estudo: " + esc(E.estudo.name) : "") + (E.autos.length || E.estudo ? ' · <a href="#" id="limparArqs">remover</a>' : "");
    const l = $("#limparArqs"); if (l) l.onclick = ev => { ev.preventDefault(); E.autos = []; E.estudo = null; listar(); };
    $("#analisar").disabled = !E.autos.length;
  }
  $("#cancelar").onclick = () => { CANCELAR = true; };

  /* ------------------------------------------------------------------ leitura dos autos */
  const CARIMBO = /Este documento foi gerado pelo usu|N[úu]mero do documento|https?:\/\/pje|Assinado eletronicamente por|^\s*Num\.\s*\d+\s*-\s*P[áa]g/i;
  function linhasDe(tc) {
    const it = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || 8 })).sort((a, b) => b.y - a.y || a.x - b.x);
    const g = []; for (const i of it) { const l = g.find(l => Math.abs(l.y - i.y) <= Math.max(2, i.h * 0.45)); if (l) l.it.push(i); else g.push({ y: i.y, it: [i] }); }
    return g.sort((a, b) => b.y - a.y).map(l => { l.it.sort((a, b) => a.x - b.x); let s = "", fim = null; l.it.forEach(i => { if (fim != null) s += i.x - fim > 6 ? "  " : i.x - fim > 0.8 ? " " : ""; s += i.s; fim = i.x + i.w; }); return s; }).join("\n");
  }
  async function lerAutos() {
    await X.carregar("pdfjs"); const paginas = [], fila = [];
    let total = 0; const pdfs = [];
    for (const f of E.autos) { const pdf = await X.abrirJs(new Uint8Array(await f.arrayBuffer())); pdfs.push({ f, pdf }); total += pdf.numPages; }
    let feitas = 0;
    for (const { f, pdf } of pdfs) for (let n = 1; n <= pdf.numPages; n++) {
      if (CANCELAR) throw new Error("cancelado");
      const pg = await pdf.getPage(n), texto = linhasDe(await pg.getTextContent()); pg.cleanup();
      const util = texto.split("\n").filter(l => !CARIMBO.test(l)).join(" ").replace(/\s/g, "");
      const p = { arq: f.name, n, texto, ocr: false, conf: null }; paginas.push(p);
      if (util.length < 80 && $("#usarOcr").checked) fila.push({ p, pdf });
      if (++feitas % 10 === 0) prog(feitas / total * 0.35, "Lendo o texto das páginas: " + feitas + " de " + total + "…");
    }
    if (fila.length) {
      X.exigeWasm(); let ok = 0; const nW = Math.min(2, fila.length), ws = [];
      try {
        for (let k = 0; k < nW; k++) ws.push(await X.tesseract("por"));
        const trab = async w => { while (fila.length && !CANCELAR) { const { p, pdf } = fila.shift(); const cv = await X.renderizar(await pdf.getPage(p.n), 2); const r = await w.recognize(cv); cv.width = cv.height = 0; p.texto = p.texto + "\n" + String(r.data.text || ""); p.ocr = true; p.conf = Math.round(r.data.confidence || 0); ok++; prog(0.35 + 0.6 * ok / (ok + fila.length), "OCR das páginas digitalizadas: " + ok + " de " + (ok + fila.length) + "…"); } };
        await Promise.all(ws.map(trab));
      } finally { for (const w of ws) try { await w.terminate(); } catch (e) { /* segue */ } }
      if (CANCELAR) throw new Error("cancelado");
    }
    return paginas;
  }
  async function lerEstudo() {
    if (!E.estudo) return [];
    if (/\.docx$/i.test(E.estudo.name)) {
      await mammothLib(); const r = await mammoth.convertToHtml({ arrayBuffer: await E.estudo.arrayBuffer() });
      const doc = new DOMParser().parseFromString(r.value, "text/html");
      const tabelas = [...doc.querySelectorAll("table")].map(t => [...t.querySelectorAll("tr")].map(tr => [...tr.querySelectorAll("th,td")].map(td => td.textContent.trim())));
      const evs = A.cronologiaDeTabelas(tabelas);
      return evs.length ? evs : A.cronologiaDeTexto(doc.body.innerText || doc.body.textContent);
    }
    return A.cronologiaDeTexto(await E.estudo.text());
  }

  /* ------------------------------------------------------------------ análise */
  function documentos(paginas) {
    let atual = null;
    paginas.forEach(p => {
      p.pje = A.pjeNum(p.texto); const d = A.docDaPagina(p.texto.split("\n").filter(l => !CARIMBO.test(l)).join("\n"));
      if (d) atual = Object.assign({}, d, { arq: p.arq, pje: p.pje && p.pje.id });
      else if (atual && (!p.pje || atual.pje !== (p.pje && p.pje.id) || atual.arq !== p.arq)) atual = null;
      p.doc = atual ? atual : { tipo: "peca", num: "", rot: p.pje ? "Documento ID " + p.pje.id : "Página " + p.n, pje: p.pje && p.pje.id, arq: p.arq };
      p.chave = p.doc.rot + "|" + p.arq; p.exame = A.dataExame(p.texto); p.assin = A.assinatura(p.texto);
    });
    const docs = new Map();
    paginas.forEach(p => { let d = docs.get(p.chave); if (!d) { d = { chave: p.chave, rot: p.doc.rot, tipo: p.doc.tipo, num: p.doc.num, arq: p.arq, pje: p.doc.pje, pags: [], t: null, prec: null }; docs.set(p.chave, d); } d.pags.push(p.n); if (d.t == null && p.exame != null) { d.t = p.exame; d.prec = "dia"; } });
    /* data do documento: exame; senão, a do laudo vizinho do mesmo ID do PJe e do mesmo ano; senão, o ano do número; senão, a assinatura */
    const lista = [...docs.values()];
    lista.forEach(d => {
      if (d.t != null) return;
      const ano = A.anoDoLaudo(d.num);
      const viz = lista.find(o => o !== d && o.t != null && o.pje && o.pje === d.pje && o.tipo === "laudo" && A.anoDoLaudo(o.num) === ano);
      if (viz) { d.t = viz.t; d.prec = viz.prec; d.viz = viz.rot; return; }
      if (ano) { d.t = Date.UTC(ano, 0, 1); d.prec = "ano"; return; }
      const pa = paginas.find(p => p.chave === d.chave && p.assin != null); if (pa) { d.t = pa.assin; d.prec = "dia"; d.porAssinatura = true; }
    });
    return lista;
  }
  function montar(paginas, evsEstudo) {
    const docs = documentos(paginas), porChave = new Map(docs.map(d => [d.chave, d]));
    let fuso = +$("#fuso").value || null;
    const extrair = f => { const pts = []; paginas.forEach(p => A.coordenadas(p.texto, f).forEach(c => pts.push(Object.assign(c, { arq: p.arq, pag: p.n, pje: p.pje, chave: p.chave, ocr: p.ocr })))); return pts; };
    let pts = extrair(fuso);
    if (!fuso && paginas.some(p => /\butm\b|\bfuso\b/i.test(p.texto))) { const gms = pts.filter(p => p.formato === "GMS").map(p => p.lon).sort((a, b) => a - b); if (gms.length) { fuso = A.fusoDe(gms[gms.length >> 1]); pts = extrair(fuso); } }
    /* repetições no mesmo documento */
    const uni = [];
    pts.forEach(p => { const d = porChave.get(p.chave); const u = uni.find(q => q.chave === p.chave && q.cat === p.cat && dist(q, p) < 1.5); if (u) { if (!u.pags.includes(p.pag)) u.pags.push(p.pag); if (!u.rotulo && p.rotulo) u.rotulo = p.rotulo; return; } uni.push(Object.assign(p, { id: uni.length + 1, pags: [p.pag], doc: d.rot, t: d.t, prec: d.prec, incluir: true })); });
    /* área do caso: mediana das coordenadas */
    const med = (arr) => { const s = arr.slice().sort((a, b) => a - b); return s[s.length >> 1]; };
    const centro = uni.length ? { lat: med(uni.map(p => p.lat)), lon: med(uni.map(p => p.lon)) } : null;
    uni.forEach(p => { p.dCentro = centro ? dist(p, centro) : 0; p.fora = p.dCentro > FORA_KM * 1000; });
    /* eventos: estudo e datas de exame dos laudos */
    const evs = evsEstudo.map(e => Object.assign({}, e));
    docs.filter(d => d.tipo === "laudo" && d.prec === "dia" && !d.viz).forEach(d => {
      const ja = evs.find(e => e.t === d.t);
      const pg = [Math.min(...d.pags), Math.max(...d.pags)];
      if (ja) { if (!ja.paginas.some(r => r[0] <= pg[1] && r[1] >= pg[0])) ja.paginas.push(pg); return; }
      evs.push({ t: d.t, prec: "dia", dataTxt: dBr(d.t), texto: "Exame pericial: " + d.rot + ".", fonte: "págs. " + pg[0] + (pg[1] > pg[0] ? " a " + pg[1] : ""), paginas: [pg], origem: "autos" });
    });
    paginas.filter(p => /recebo\s+a\s+den[úu]ncia/i.test(p.texto) && p.assin != null).slice(0, 1).forEach(p => { if (!evs.some(e => Math.abs(e.t - p.assin) < 3 * 864e5 && /recebimento|recebe/i.test(e.texto))) evs.push({ t: p.assin, prec: "dia", dataTxt: dBr(p.assin), texto: "Recebimento da denúncia.", fonte: "pág. " + p.n, paginas: [[p.n, p.n]], origem: "autos" }); });
    evs.sort((a, b) => a.t - b.t).forEach((e, k) => { e.id = k + 1; e.incluir = true; });
    E.docs = docs; E.pts = uni; E.evs = evs; E.centro = centro; E.fuso = fuso; E.paginas = paginas;
    ligar(); conferir();
    if (!E.params.length) parametrosIniciais();
  }
  /* pontos ligados a cada evento: os das páginas citadas na fonte */
  function ligar() { E.evs.forEach(e => { e.pts = E.pts.filter(p => p.incluir && p.pags.some(n => (e.paginas || []).some(r => n >= r[0] && n <= r[1]))).map(p => p.id); }); }
  const ativos = () => E.pts.filter(p => p.incluir && ($("#mostrarFora").checked || !p.fora));

  /* ------------------------------------------------------------------ conferências */
  const pontosDoc = (chave, cat) => E.pts.filter(p => p.incluir && !p.fora && p.chave === chave && p.cat === cat);
  function conferir() {
    const al = [], pts = E.pts.filter(p => p.incluir);
    pts.filter(p => p.fora).forEach(p => al.push({ forte: true, txt: "Coordenada a " + km(p.dCentro) + " da área do caso: \"" + (p.rotulo || catRot(p.cat)) + "\", no " + p.doc + " (pág. " + p.pags.join(", ") + "), " + coordTxt(p) + ". Se for a capa ou o local dos exames, o próprio documento indica outro lugar.", id: p.id }));
    ["lancamento", "montante", "jusante", "ete", "elevatoria", "captacao"].forEach(cat => {
      const cs = pts.filter(p => p.cat === cat && !p.fora), docsCat = [...new Set(cs.map(p => p.chave))]; if (docsCat.length < 2) return;
      let max = 0, par = null; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) if (cs[i].chave !== cs[j].chave) { const d = dist(cs[i], cs[j]); if (d > max) { max = d; par = [cs[i], cs[j]]; } }
      if (max > 25) al.push({ txt: "O ponto de " + catRot(cat).toLowerCase() + " aparece em posições diferentes conforme o documento: até " + km(max) + " entre o " + par[0].doc + " (pág. " + par[0].pags[0] + ") e o " + par[1].doc + " (pág. " + par[1].pags[0] + ").", id: par[0].id });
    });
    const outs = pts.filter(p => p.cat === "outorga" && !p.fora), lancs = pts.filter(p => p.cat === "lancamento" && !p.fora);
    if (outs.length && lancs.length) { let min = Infinity, par = null; outs.forEach(o => lancs.forEach(l => { const d = dist(o, l); if (d < min) { min = d; par = [o, l]; } })); if (min > 50) al.push({ forte: min > 500, txt: "O ponto outorgado ou licenciado (" + par[0].doc + ", pág. " + par[0].pags[0] + ") fica a " + km(min) + " do ponto de lançamento periciado (" + par[1].doc + "). A divergência interessa à definição do local do fato e ao parâmetro de comparação usado pela perícia.", id: par[0].id }); }
    /* numeração divergente de laudos dentro do mesmo documento do PJe */
    const porPje = new Map(); E.docs.filter(d => d.tipo === "laudo" && d.pje).forEach(d => { const k = d.pje + "|" + A.anoDoLaudo(d.num); if (!porPje.has(k)) porPje.set(k, []); porPje.get(k).push(d); });
    porPje.forEach(ds => { if (ds.length > 1) al.push({ txt: "Numeração divergente no mesmo documento juntado (ID " + ds[0].pje + "): " + ds.map(d => d.rot + " (págs. " + Math.min(...d.pags) + " a " + Math.max(...d.pags) + ")").join(" e ") + "." }); });
    const pres = pts.filter(p => p.presumido); if (pres.length) al.push({ txt: pres.length + (pres.length === 1 ? " coordenada sem indicação de hemisfério teve" : " coordenadas sem indicação de hemisfério tiveram") + " sul e oeste presumidos; confira na aba Pontos." });
    const ruins = E.paginas.filter(p => p.ocr && p.conf != null && p.conf < 60); if (ruins.length) al.push({ txt: ruins.length + " páginas digitalizadas com leitura precária pelo OCR (" + ruins.slice(0, 12).map(p => p.n).join(", ") + (ruins.length > 12 ? "…" : "") + "); coordenadas dessas páginas podem não ter sido reconhecidas." });
    E.alertas = al;
  }
  /* distâncias entre montante, lançamento e jusante em cada documento */
  function espacamentos() {
    const out = [];
    E.docs.forEach(d => { const m = pontosDoc(d.chave, "montante")[0], l = pontosDoc(d.chave, "lancamento")[0], j = pontosDoc(d.chave, "jusante")[0]; if ((m && l) || (l && j)) out.push({ d, ml: m && l ? dist(m, l) : null, lj: l && j ? dist(l, j) : null, mj: m && j ? dist(m, j) : null }); });
    return out.sort((a, b) => (a.d.t || 0) - (b.d.t || 0));
  }
  function locais() {
    const ls = [];
    E.pts.filter(p => p.incluir && !p.fora).forEach(p => { const l = ls.find(x => x.cat === p.cat && dist(x, p) < 45); if (l) { l.membros.push(p); l.lat = l.membros.reduce((s, q) => s + q.lat, 0) / l.membros.length; l.lon = l.membros.reduce((s, q) => s + q.lon, 0) / l.membros.length; } else ls.push({ cat: p.cat, lat: p.lat, lon: p.lon, membros: [p] }); });
    ls.forEach(l => { l.rot = (l.membros.find(p => p.rotulo) || {}).rotulo || catRot(l.cat); l.div = 0; l.membros.forEach(a => l.membros.forEach(b => { l.div = Math.max(l.div, dist(a, b)); })); });
    return ls;
  }

  /* ------------------------------------------------------------------ parâmetros de qualidade */
  const PARAM = [
    { k: "ph", rot: "pH", un: "", efl: [5, 9], efl21: [5, 9], rio: [6, 9] },
    { k: "temp", rot: "Temperatura", un: "°C", efl: [null, 40], efl21: [null, 40] },
    { k: "od", rot: "Oxigênio dissolvido", un: "mg/L", rio: [5, null] },
    { k: "dbo", rot: "DBO 5 dias", un: "mg/L", efl21: [null, 120], rio: [null, 5], obsEfl: "art. 16: remoção mínima de 60%; art. 21: até 120 mg/L, salvo eficiência de remoção de 60% ou estudo de autodepuração" },
    { k: "sed", rot: "Sólidos sedimentáveis", un: "mL/L", efl: [null, 1], efl21: [null, 1] },
    { k: "og", rot: "Óleos e graxas", un: "mg/L", efl: [null, 20], efl21: [null, 100], obsEfl: "art. 16: 20 mg/L (minerais) e 50 mg/L (vegetais e animais); art. 21: 100 mg/L" },
    { k: "nh3", rot: "Nitrogênio amoniacal total", un: "mg/L", efl: [null, 20], rio: [null, 3.7], obsRio: "3,7 mg/L para pH até 7,5; 2,0 para pH até 8,0; 1,0 para pH até 8,5; 0,5 acima", obsEfl: "art. 16; não exigível de esgoto sanitário (art. 21)" },
    { k: "pt", rot: "Fósforo total", un: "mg/L", rio: [null, 0.1], obsRio: "ambiente lótico" },
    { k: "turb", rot: "Turbidez", un: "UNT", rio: [null, 100] },
    { k: "colif", rot: "Coliformes termotolerantes ou E. coli", un: "NMP/100 mL", rio: [null, 1000] },
    { k: "sdt", rot: "Sólidos dissolvidos totais", un: "mg/L", rio: [null, 500] }
  ];
  const tipoAmostra = cat => ["lancamento", "outorga", "extravasor", "ete", "elevatoria"].includes(cat) ? "efluente" : "rio";
  function parametrosIniciais() {
    E.params = [];
    E.docs.filter(d => d.tipo === "laudo").sort((a, b) => (a.t || 0) - (b.t || 0)).forEach(d => ["montante", "lancamento", "jusante"].forEach(cat => { if (pontosDoc(d.chave, cat).length) E.params.push({ doc: d.rot, t: d.t, prec: d.prec, cat, v: {} }); }));
  }
  function limite(par, cat) { if (tipoAmostra(cat) === "rio") return par.rio; return (E.tipoEfl || "sanitario") === "geral" ? par.efl : par.efl21; }
  function avalia(par, cat, v) {
    if (v == null || v === "" || isNaN(v)) return null; const l = limite(par, cat); if (!l) return null;
    return (l[0] != null && v < l[0]) || (l[1] != null && v > l[1]) ? "ruim" : "ok";
  }
  const limTxt = l => !l ? "—" : l[0] != null && l[1] != null ? l[0].toLocaleString("pt-BR") + " a " + l[1].toLocaleString("pt-BR") : l[0] != null ? "≥ " + l[0].toLocaleString("pt-BR") : "≤ " + l[1].toLocaleString("pt-BR");

  /* ------------------------------------------------------------------ análise completa */
  $("#analisar").onclick = async () => {
    if (!E.autos.length) return; CANCELAR = false; pausar();
    $("#analisar").disabled = true; $("#cancelar").hidden = false;
    try {
      prog(0.01, "Abrindo os autos…");
      const [paginas, evsEstudo] = await Promise.all([lerAutos(), lerEstudo().catch(e => { window.HUB.toast("Não foi possível ler o estudo: " + (e.message || e), 6000); return []; })]);
      prog(0.97, "Procurando coordenadas e montando a cronologia…"); await new Promise(r => setTimeout(r, 20));
      E.params = []; montar(paginas, evsEstudo);
      prog(null, paginas.length + " páginas lidas (" + paginas.filter(p => p.ocr).length + " por OCR) · " + E.pts.length + " coordenadas · " + E.evs.length + " eventos na cronologia" + (evsEstudo.length ? " (" + evsEstudo.length + " do estudo)" : "") + ".");
      await mostrar();
    } catch (e) { prog(null, e && e.message === "cancelado" ? "Análise cancelada." : "Não foi possível analisar: " + (e && e.message || e)); }
    finally { $("#analisar").disabled = false; $("#cancelar").hidden = true; }
  };

  /* ------------------------------------------------------------------ mapa */
  let MAPA = null, CAMADA = null, CARTAO = null;
  async function mostrar() {
    $("#resBloco").hidden = false; await leaflet();
    if (!MAPA) {
      MAPA = L.map("mapa", { preferCanvas: false }).setView([-15.6, -56.1], 5);
      const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Imagem © Esri" }).addTo(MAPA);
      const ruas = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" });
      L.control.layers({ "Satélite": sat, "Mapa": ruas }, null, { position: "topright", collapsed: false }).addTo(MAPA); L.control.scale({ imperial: false }).addTo(MAPA);
      MAPA.on("baselayerchange", e => { E.base = e.name === "Mapa" ? "ruas" : "sat"; });
      const Cartao = L.Control.extend({ options: { position: "topleft" }, onAdd() { const d = L.DomUtil.create("div", "cartao-ev"); d.hidden = true; L.DomEvent.disableClickPropagation(d); return d; } });
      CARTAO = new Cartao().addTo(MAPA).getContainer();
    }
    E.i = 0; resumo(); eixo(); abas(); desenhar(); irEvento(0, true);
    $("#resBloco").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function resumo() {
    const fora = E.pts.filter(p => p.incluir && p.fora).length, ls = locais();
    $("#kpis").innerHTML = '<div class="kpis"><div class="kpi"><small>Páginas lidas</small><b>' + E.paginas.length + '</b><small>' + E.paginas.filter(p => p.ocr).length + ' por OCR</small></div><div class="kpi"><small>Coordenadas encontradas</small><b>' + E.pts.length + '</b></div><div class="kpi"><small>Locais distintos</small><b>' + ls.length + '</b></div><div class="kpi"><small>Fora da área do caso</small><b>' + fora + '</b></div><div class="kpi"><small>Documentos com pontos</small><b>' + new Set(E.pts.map(p => p.chave)).size + '</b></div><div class="kpi"><small>Eventos na cronologia</small><b>' + E.evs.length + "</b></div></div>";
    $("#alertas").innerHTML = E.alertas.map(a => '<p class="aviso' + (a.forte ? " forte" : "") + '">' + esc(a.txt) + (a.id ? ' <a href="#" data-pt="' + a.id + '">ver no mapa</a>' : "") + "</p>").join("");
    $$("#alertas [data-pt]").forEach(a => a.onclick = ev => { ev.preventDefault(); verPonto(+a.dataset.pt); });
    const cats = [...new Set(E.pts.filter(p => p.incluir).map(p => p.cat))];
    $("#legenda").innerHTML = cats.map(c => '<span class="cat"><i style="background:' + catCor(c) + '"></i>' + esc(catRot(c)) + "</span>").join("");
  }
  const MARCAS = new Map();
  function icone(p, dest) { return L.divIcon({ className: "", iconSize: dest ? [22, 22] : [16, 16], iconAnchor: dest ? [11, 11] : [8, 8], html: '<div class="pino' + (dest ? " dest" : "") + '" style="background:' + catCor(p.cat) + '"></div>' }); }
  function desenhar() {
    if (CAMADA) CAMADA.remove(); CAMADA = L.layerGroup().addTo(MAPA); MARCAS.clear();
    ativos().forEach(p => {
      const m = L.marker([p.lat, p.lon], { icon: icone(p, false), riseOnHover: true }).bindPopup("<b>" + esc(p.rotulo || catRot(p.cat)) + "</b><br>" + esc(catRot(p.cat)) + (p.codigo ? " · " + esc(p.codigo) : "") + "<br>" + esc(p.doc) + " · " + dBr(p.t, p.prec) + "<br>Página " + p.pags.join(", ") + (p.ocr ? " (OCR)" : "") + "<br>" + coordTxt(p) + "<br>" + p.lat.toFixed(6) + ", " + p.lon.toFixed(6) + (p.presumido ? "<br><i>Hemisfério presumido</i>" : "") + (p.fora ? "<br><b>A " + km(p.dCentro) + " da área do caso</b>" : ""));
      m.bindTooltip(esc(p.codigo || (p.rotulo || catRot(p.cat)).slice(0, 38)), { permanent: false, direction: "top", offset: [0, -8], className: "rot-pino" });
      m.addTo(CAMADA); MARCAS.set(p.id, m);
    });
    /* mesmo local em documentos diferentes: ligações tracejadas mostram a divergência */
    locais().forEach(l => { if (l.membros.length < 2 || l.div < 5) return; const ms = l.membros; for (let k = 1; k < ms.length; k++) L.polyline([[ms[0].lat, ms[0].lon], [ms[k].lat, ms[k].lon]], { color: "#F5EF90", weight: 2, dashArray: "4 4", opacity: 0.9 }).bindTooltip("Divergência de " + km(dist(ms[0], ms[k])) + " entre " + ms[0].doc + " e " + ms[k].doc).addTo(CAMADA); });
  }
  function enquadrar(lista) {
    const ps = lista.filter(p => p.incluir && ($("#mostrarFora").checked || !p.fora)); const base = ps.length ? ps : ativos();
    if (!base.length) { MAPA.setView([-15.6, -56.1], 5); return; }
    const w = $("#mapa").clientWidth, cartao = CARTAO && !CARTAO.hidden && w > 700 ? Math.min(500, w * 0.42) : 0;
    MAPA.flyToBounds(L.latLngBounds(base.map(p => [p.lat, p.lon])).pad(base.length === 1 ? 0.002 : 0.2), { maxZoom: 17, duration: 1.1, paddingTopLeft: [cartao + 20, 20], paddingBottomRight: [30, 30] });
  }
  function verPonto(id) { const p = E.pts.find(x => x.id === id); if (!p) return; if (p.fora && !$("#mostrarFora").checked) { $("#mostrarFora").checked = true; desenhar(); } MAPA.flyTo([p.lat, p.lon], p.fora ? 12 : 17, { duration: 1 }); setTimeout(() => { const m = MARCAS.get(id); if (m) m.openPopup(); }, 1150); $("#mapa").scrollIntoView({ behavior: "smooth", block: "center" }); }

  /* ------------------------------------------------------------------ cronologia no mapa */
  const evsAtivos = () => E.evs.filter(e => e.incluir);
  function eixo() {
    const evs = evsAtivos(); $("#evSlider").max = Math.max(0, evs.length - 1);
    if (!evs.length) { $("#eixo").innerHTML = ""; $("#eIni").textContent = $("#eFim").textContent = ""; return; }
    const t0 = evs[0].t, t1 = evs[evs.length - 1].t, X0 = t => evs.length === 1 ? 50 : (t - t0) / Math.max(1, t1 - t0) * 98 + 1;
    $("#eixo").innerHTML = evs.map((e, k) => '<i data-k="' + k + '" class="' + (k === E.i ? "at " : "") + (e.pts.length ? "pts" : "") + '" style="left:' + X0(e.t).toFixed(2) + '%" title="' + esc(dBr(e.t, e.prec) + ": " + e.texto.slice(0, 90)) + '"></i>').join("");
    $$("#eixo i").forEach(x => x.onclick = () => { pausar(); irEvento(+x.dataset.k); });
    $("#eIni").textContent = dBr(t0, evs[0].prec); $("#eFim").textContent = dBr(t1, evs[evs.length - 1].prec);
  }
  function irEvento(k, inicial) {
    const evs = evsAtivos(); if (!evs.length) { CARTAO.hidden = true; enquadrar([]); return; }
    E.i = Math.max(0, Math.min(evs.length - 1, k)); const e = evs[E.i], ant = evs[E.i - 1];
    $("#evSlider").value = E.i; $$("#eixo i").forEach((x, j) => x.classList.toggle("at", j === E.i));
    const lig = new Set(e.pts), todos = $("#todosPontos").checked, rot = $("#mostrarRotulos").checked;
    ativos().forEach(p => { const m = MARCAS.get(p.id); if (!m) return; const ja = todos || p.t == null || p.t <= e.t || lig.has(p.id); m.setOpacity(lig.has(p.id) ? 1 : ja ? 0.55 : 0); m.setIcon(icone(p, lig.has(p.id))); m.setZIndexOffset(lig.has(p.id) ? 1000 : 0); if (lig.has(p.id) && rot) m.openTooltip(); else m.closeTooltip(); });
    const foraLig = E.pts.filter(p => lig.has(p.id) && p.fora);
    CARTAO.hidden = false;
    CARTAO.innerHTML = '<span class="n">' + (E.i + 1) + " de " + evs.length + '</span><div class="dt">' + esc(dBr(e.t, e.prec)) + "</div><div>" + esc(e.texto) + "</div>" + (e.fonte ? '<div class="fn">Fonte: ' + esc(e.fonte) + "</div>" : "") + (ant ? '<div class="fn">' + esc(intervalo(ant.t, e.t)) + " depois do evento anterior</div>" : "") + (e.pts.length ? '<div class="fn">' + e.pts.length + (e.pts.length === 1 ? " ponto ligado" : " pontos ligados") + " a este evento</div>" : "") + (foraLig.length ? '<div class="fn" style="color:#FF9C8F">Inclui ' + foraLig.length + (foraLig.length === 1 ? " coordenada fora" : " coordenadas fora") + " da área do caso (" + esc(foraLig.map(p => km(p.dCentro)).join(", ")) + ")</div>" : "");
    if (!inicial || e.pts.length) enquadrar(E.pts.filter(p => lig.has(p.id) && !p.fora)); else enquadrar([]);
    const linha = $('#tabela tr[data-ev="' + e.id + '"]'); $$("#tabela tr[data-ev]").forEach(tr => { tr.style.background = tr === linha ? "var(--surface-2)" : ""; });
  }
  let TIMER = null;
  function tocar() { if (!evsAtivos().length) return; if (E.i >= evsAtivos().length - 1) irEvento(0); E.tocando = true; $("#play").textContent = "❚❚"; $("#play").setAttribute("aria-label", "Pausar"); const passo = () => { if (!E.tocando) return; if (E.i >= evsAtivos().length - 1) return pausar(); irEvento(E.i + 1); TIMER = setTimeout(passo, +$("#ritmo").value || 4000); }; TIMER = setTimeout(passo, 600); }
  function pausar() { E.tocando = false; clearTimeout(TIMER); $("#play").textContent = "▶"; $("#play").setAttribute("aria-label", "Reproduzir a cronologia"); }
  $("#play").onclick = () => E.tocando ? pausar() : tocar();
  $("#ant").onclick = () => { pausar(); irEvento(E.i - 1); };
  $("#prox").onclick = () => { pausar(); irEvento(E.i + 1); };
  $("#evSlider").addEventListener("input", e => { pausar(); irEvento(+e.target.value); });
  $("#visaoGeral").onclick = () => { pausar(); CARTAO.hidden = true; ativos().forEach(p => { const m = MARCAS.get(p.id); if (m) { m.setOpacity(1); m.setIcon(icone(p, false)); } }); enquadrar([]); };
  ["#todosPontos", "#mostrarRotulos"].forEach(s => $(s).addEventListener("change", () => irEvento(E.i, true)));
  $("#mostrarFora").addEventListener("change", () => { desenhar(); irEvento(E.i, true); });
  document.addEventListener("keydown", e => { if ($("#resBloco").hidden || /input|select|textarea/i.test(e.target.tagName) && e.target.type !== "range") return; if (e.code === "Space") { e.preventDefault(); E.tocando ? pausar() : tocar(); } else if (e.key === "ArrowRight") { e.preventDefault(); pausar(); irEvento(E.i + 1); } else if (e.key === "ArrowLeft") { e.preventDefault(); pausar(); irEvento(E.i - 1); } });

  /* ------------------------------------------------------------------ tabelas */
  let ABA = "cronologia";
  function abas() {
    const l = [["cronologia", "Cronologia"], ["pontos", "Pontos"], ["locais", "Locais e distâncias"], ["parametros", "Qualidade da água"], ["leitura", "Leitura dos autos"]];
    $("#abasT").innerHTML = l.map(([k, t]) => '<button type="button" role="tab" data-aba="' + k + '" aria-selected="' + (k === ABA) + '">' + t + "</button>").join("");
    $$("#abasT [data-aba]").forEach(b => b.onclick = () => { ABA = b.dataset.aba; abas(); });
    tabela();
  }
  const tab = (cab, linhas, vazio) => linhas.length ? '<div class="rolagem"><table class="t"><thead><tr>' + cab.map(c => "<th>" + c + "</th>").join("") + "</tr></thead><tbody>" + linhas.join("") + "</tbody></table></div>" : '<p class="pequeno mudo" style="margin-top:10px">' + vazio + "</p>";
  const optsCat = sel => A.CATS.map(([k, rot]) => '<option value="' + k + '"' + (k === sel ? " selected" : "") + ">" + esc(rot) + "</option>").join("");
  function atualizarTudo() { ligar(); conferir(); resumo(); desenhar(); eixo(); irEvento(Math.min(E.i, evsAtivos().length - 1), true); }
  function tabela() {
    let h = "";
    if (ABA === "cronologia") {
      h = '<p class="pequeno mudo" style="margin:10px 0 0">Edite a data, o texto e a fonte; as páginas citadas na fonte ligam o evento aos pontos do mapa. Clique na linha para ver o evento.</p>' + tab(["", "Data", "Evento", "Fonte nos autos", "Pontos", "Intervalo", ""], E.evs.map((e, k) => { const ant = E.evs.slice(0, k).reverse().find(x => x.incluir); return '<tr data-ev="' + e.id + '"><td><input type="checkbox" data-evinc="' + e.id + '"' + (e.incluir ? " checked" : "") + ' aria-label="Incluir"></td><td><input type="text" data-evdata="' + e.id + '" value="' + esc(e.dataTxt || dBr(e.t, e.prec)) + '" style="width:110px"></td><td><input type="text" data-evtx="' + e.id + '" value="' + esc(e.texto) + '"></td><td><input type="text" data-evfn="' + e.id + '" value="' + esc(e.fonte) + '" style="width:130px"></td><td class="n">' + e.pts.length + '</td><td class="n">' + (ant ? esc(intervalo(ant.t, e.t)) : "") + '</td><td><button type="button" class="mini" data-evdel="' + e.id + '" aria-label="Remover">×</button></td></tr>'; }), "Nenhum evento. Anexe o estudo de caso com o quadro da cronologia ou inclua os eventos abaixo.") + '<div class="linha-btns" style="margin-top:8px"><button type="button" class="btn sec" id="novoEv">Incluir evento</button></div>';
    } else if (ABA === "pontos") {
      h = '<p class="pequeno mudo" style="margin:10px 0 0">Corrija o rótulo e a categoria ou desmarque coordenadas que não interessam ao caso. Clique na linha para ver o ponto.</p>' + tab(["", "Rótulo no documento", "Categoria", "Documento", "Data", "Coordenadas", "Página", ""], E.pts.map(p => '<tr data-ir="' + p.id + '"><td><input type="checkbox" data-ptinc="' + p.id + '"' + (p.incluir ? " checked" : "") + ' aria-label="Incluir"></td><td><input type="text" data-ptrot="' + p.id + '" value="' + esc(p.rotulo) + '"></td><td><select data-ptcat="' + p.id + '">' + optsCat(p.cat) + "</select></td><td>" + esc(p.doc) + "</td><td>" + dBr(p.t, p.prec) + '</td><td class="n">' + coordTxt(p) + '<br><span class="mudo">' + p.lat.toFixed(6) + ", " + p.lon.toFixed(6) + " · " + esc(p.formato) + (p.presumido ? " · hemisfério presumido" : "") + "</span></td><td class=\"n\">" + p.pags.join(", ") + (p.ocr ? " (OCR)" : "") + "</td><td>" + (p.fora ? '<span style="color:var(--bad)">a ' + km(p.dCentro) + "</span>" : "") + "</td></tr>"), "Nenhuma coordenada encontrada nos autos.");
    } else if (ABA === "locais") {
      const ls = locais(), esp = espacamentos();
      h = "<h3 style=\"font-size:16px;margin:14px 0 0\">Montante, lançamento e jusante em cada perícia</h3>" + tab(["Documento", "Data", "Montante → lançamento", "Lançamento → jusante", "Montante → jusante"], esp.map(x => "<tr><td>" + esc(x.d.rot) + "</td><td>" + dBr(x.d.t, x.d.prec) + '</td><td class="n">' + (x.ml != null ? km(x.ml) : "—") + '</td><td class="n">' + (x.lj != null ? km(x.lj) : "—") + '</td><td class="n">' + (x.mj != null ? km(x.mj) : "—") + "</td></tr>"), "Sem perícias com montante, lançamento e jusante identificados.") +
        "<h3 style=\"font-size:16px;margin:14px 0 0\">Locais e divergências entre documentos</h3>" + tab(["Local", "Categoria", "Documentos", "Maior divergência"], ls.map(l => '<tr data-ir="' + l.membros[0].id + '"><td>' + esc(l.rot) + "</td><td>" + esc(catRot(l.cat)) + "</td><td>" + esc([...new Set(l.membros.map(p => p.doc))].join("; ")) + '</td><td class="n">' + (l.membros.length > 1 ? km(l.div) : "—") + "</td></tr>"), "Sem locais.");
      const top = ls.slice(0, 14);
      if (top.length > 1) h += "<h3 style=\"font-size:16px;margin:14px 0 0\">Distâncias entre os locais</h3>" + tab([""].concat(top.map((l, k) => String(k + 1))), top.map((a, i) => "<tr><td><b>" + (i + 1) + ".</b> " + esc(a.rot.slice(0, 40)) + "</td>" + top.map((b, j) => '<td class="n">' + (i === j ? "—" : km(dist(a, b))) + "</td>").join("") + "</tr>"), "");
    } else if (ABA === "parametros") {
      h = '<p class="pequeno mudo" style="margin:10px 0 0">Informe os resultados dos laudos e boletins. Os valores do lançamento são confrontados com a Resolução CONAMA 430/2011 e os do rio, com a classe 2 da Resolução CONAMA 357/2005 (aplicável quando não há enquadramento, art. 42). Em vermelho, o que excede o limite.</p><div class="grade g4" style="margin-top:8px"><label class="campo">Efluente<select id="tipoEfl"><option value="sanitario">Esgoto sanitário (art. 21)</option><option value="geral">Efluente em geral (art. 16)</option></select></label></div>' +
        '<div class="rolagem" style="max-height:none"><table class="t"><thead><tr><th>Amostra</th>' + PARAM.map(p => "<th>" + esc(p.rot) + (p.un ? '<br><span class="mudo">' + p.un + "</span>" : "") + "</th>").join("") + "<th></th></tr></thead><tbody>" +
        E.params.map((r, i) => "<tr><td>" + esc(r.doc) + '<br><span class="mudo">' + dBr(r.t, r.prec) + " · " + esc(catRot(r.cat)) + "</span></td>" + PARAM.map(p => { const v = r.v[p.k], a = avalia(p, r.cat, v); return '<td class="' + (a || "") + '"><input type="text" class="num" data-pr="' + i + '" data-pk="' + p.k + '" value="' + (v != null ? String(v).replace(".", ",") : "") + '" title="Limite: ' + esc(limTxt(limite(p, r.cat))) + '"></td>'; }).join("") + '<td><button type="button" class="mini" data-prdel="' + i + '" aria-label="Remover">×</button></td></tr>').join("") +
        '<tr><td class="mudo">Limite do lançamento</td>' + PARAM.map(p => '<td class="mudo n">' + esc(limTxt(limite(p, "lancamento"))) + "</td>").join("") + '<td></td></tr><tr><td class="mudo">Limite do rio (classe 2)</td>' + PARAM.map(p => '<td class="mudo n">' + esc(limTxt(p.rio)) + "</td>").join("") + "<td></td></tr></tbody></table></div>" +
        '<div class="linha-btns" style="margin-top:8px"><select id="novaAmostra">' + E.docs.filter(d => E.pts.some(p => p.chave === d.chave)).map(d => '<option value="' + esc(d.chave) + '">' + esc(d.rot) + " (" + dBr(d.t, d.prec) + ")</option>").join("") + '</select><select id="novaCat">' + optsCat("jusante") + '</select><button type="button" class="btn sec" id="addAmostra">Incluir amostra</button></div>' + comparacao();
    } else if (ABA === "leitura") {
      const ocr = E.paginas.filter(p => p.ocr);
      h = tab(["Documento identificado", "Data", "Páginas", "Coordenadas"], E.docs.filter(d => d.tipo !== "peca" || E.pts.some(p => p.chave === d.chave)).map(d => "<tr><td>" + esc(d.rot) + (d.viz ? ' <span class="mudo">(data do ' + esc(d.viz) + ")</span>" : "") + (d.porAssinatura ? ' <span class="mudo">(data da assinatura)</span>' : "") + "</td><td>" + dBr(d.t, d.prec) + '</td><td class="n">' + Math.min(...d.pags) + (d.pags.length > 1 ? " a " + Math.max(...d.pags) : "") + '</td><td class="n">' + E.pts.filter(p => p.chave === d.chave).length + "</td></tr>"), "Nenhum laudo ou documento técnico identificado.") +
        '<p class="pequeno" style="margin-top:10px">' + E.paginas.length + " páginas; " + ocr.length + " lidas por OCR" + (ocr.length ? ", com confiança média de " + Math.round(ocr.reduce((s, p) => s + (p.conf || 0), 0) / ocr.length) + "%" : "") + (E.fuso ? "; fuso UTM considerado: " + E.fuso : "") + ".</p>";
    }
    $("#tabela").innerHTML = h; ligarTabela();
  }
  function comparacao() {
    const porDoc = new Map(); E.params.forEach(r => { if (!porDoc.has(r.doc)) porDoc.set(r.doc, {}); porDoc.get(r.doc)[r.cat] = r; });
    const linhas = []; porDoc.forEach((o, doc) => { if (!o.montante || !o.jusante) return; PARAM.filter(p => p.rio).forEach(p => { const a = o.montante.v[p.k], b = o.jusante.v[p.k]; if (a == null || b == null) return; const dif = b - a; linhas.push("<tr><td>" + esc(doc) + "</td><td>" + esc(p.rot) + '</td><td class="n">' + String(a).replace(".", ",") + '</td><td class="n">' + String(b).replace(".", ",") + '</td><td class="n">' + (dif > 0 ? "+" : "") + (Math.round(dif * 100) / 100).toLocaleString("pt-BR") + '</td><td class="' + (avalia(p, "jusante", b) || "") + '">' + (avalia(p, "jusante", b) === "ruim" ? "fora do limite" : avalia(p, "jusante", b) === "ok" ? "dentro do limite" : "") + "</td></tr>"); }); });
    return linhas.length ? '<h3 style="font-size:16px;margin:14px 0 0">Rio: montante e jusante</h3>' + tab(["Documento", "Parâmetro", "Montante", "Jusante", "Diferença", "Jusante na classe 2"], linhas, "") : "";
  }
  function ligarTabela() {
    $$("#tabela tr[data-ir]").forEach(tr => tr.onclick = e => { if (/input|select|button|option/i.test(e.target.tagName)) return; verPonto(+tr.dataset.ir); });
    $$("#tabela tr[data-ev]").forEach(tr => tr.onclick = e => { if (/input|select|button/i.test(e.target.tagName)) return; const k = evsAtivos().findIndex(x => x.id === +tr.dataset.ev); if (k >= 0) { pausar(); irEvento(k); $("#mapa").scrollIntoView({ behavior: "smooth", block: "center" }); } });
    const ev = id => E.evs.find(x => x.id === +id), pt = id => E.pts.find(x => x.id === +id);
    $$("[data-evinc]").forEach(c => c.onchange = () => { ev(c.dataset.evinc).incluir = c.checked; eixo(); irEvento(0, true); });
    $$("[data-evdata]").forEach(c => c.onchange = () => { const d = A.data(c.value); if (!d) { window.HUB.toast("Data não reconhecida. Use dd/mm/aaaa, mês/aaaa ou aaaa."); return; } Object.assign(ev(c.dataset.evdata), { t: d.t, prec: d.prec, dataTxt: c.value.trim() }); E.evs.sort((a, b) => a.t - b.t); atualizarTudo(); tabela(); });
    $$("[data-evtx]").forEach(c => c.onchange = () => { ev(c.dataset.evtx).texto = c.value.trim(); irEvento(E.i, true); });
    $$("[data-evfn]").forEach(c => c.onchange = () => { const e = ev(c.dataset.evfn); e.fonte = c.value.trim(); e.paginas = A.paginasDaFonte(e.fonte); atualizarTudo(); tabela(); });
    $$("[data-evdel]").forEach(b => b.onclick = () => { E.evs = E.evs.filter(x => x.id !== +b.dataset.evdel); atualizarTudo(); tabela(); });
    if ($("#novoEv")) $("#novoEv").onclick = () => { const t = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()); E.evs.push({ id: Math.max(0, ...E.evs.map(x => x.id)) + 1, t, prec: "dia", dataTxt: dBr(t), texto: "Novo evento", fonte: "", paginas: [], pts: [], incluir: true, origem: "manual" }); E.evs.sort((a, b) => a.t - b.t); atualizarTudo(); tabela(); };
    $$("[data-ptinc]").forEach(c => c.onchange = () => { pt(c.dataset.ptinc).incluir = c.checked; atualizarTudo(); });
    $$("[data-ptrot]").forEach(c => c.onchange = () => { pt(c.dataset.ptrot).rotulo = c.value.trim(); desenhar(); irEvento(E.i, true); });
    $$("[data-ptcat]").forEach(c => c.onchange = () => { pt(c.dataset.ptcat).cat = c.value; atualizarTudo(); });
    $$("[data-pr]").forEach(c => c.onchange = () => { const r = E.params[+c.dataset.pr], v = c.value.trim().replace(/\./g, "").replace(",", "."); if (v === "") delete r.v[c.dataset.pk]; else if (!isNaN(+v)) r.v[c.dataset.pk] = +v; tabela(); });
    $$("[data-prdel]").forEach(b => b.onclick = () => { E.params.splice(+b.dataset.prdel, 1); tabela(); });
    if ($("#tipoEfl")) { $("#tipoEfl").value = E.tipoEfl || "sanitario"; $("#tipoEfl").onchange = () => { E.tipoEfl = $("#tipoEfl").value; tabela(); }; }
    if ($("#addAmostra")) $("#addAmostra").onclick = () => { const d = E.docs.find(x => x.chave === $("#novaAmostra").value); if (!d) return; E.params.push({ doc: d.rot, t: d.t, prec: d.prec, cat: $("#novaCat").value, v: {} }); tabela(); };
  }

  /* ------------------------------------------------------------------ exportações */
  /* nome de arquivo sem acentos: alguns navegadores e sistemas trocam nomes acentuados por "download" */
  const nomeArq = () => ($("#caso").value.trim() || "caso ambiental").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\\/:*?"<>|]+/g, " ").trim();
  function baixarArquivo(blob, nome) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  $("#csv").onclick = () => {
    const l = ["id;rotulo;categoria;documento;data;latitude;longitude;coordenadas;formato;hemisferio_presumido;paginas;fora_da_area_km"];
    E.pts.filter(p => p.incluir).forEach(p => l.push([p.id, '"' + String(p.rotulo || "").replace(/"/g, '""') + '"', catRot(p.cat), '"' + p.doc + '"', dBr(p.t, p.prec), p.lat.toFixed(7), p.lon.toFixed(7), '"' + coordTxt(p) + '"', p.formato, p.presumido ? "sim" : "não", '"' + p.pags.join(", ") + '"', p.fora ? (p.dCentro / 1000).toFixed(1).replace(".", ",") : ""].join(";")));
    baixarArquivo(new Blob(["﻿" + l.join("\r\n")], { type: "text/csv;charset=utf-8" }), "Pontos - " + nomeArq() + ".csv");
  };
  $("#kml").onclick = () => {
    const xe = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"), kc = c => "ff" + c.slice(5, 7) + c.slice(3, 5) + c.slice(1, 3);
    let k = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + xe(nomeArq()) + "</name>";
    A.CATS.forEach(([c, , cor]) => { k += '<Style id="c_' + c + '"><IconStyle><color>' + kc(cor) + "</color><scale>1.1</scale><Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>"; });
    k += "<Folder><name>Pontos dos autos</name>" + E.pts.filter(p => p.incluir).map(p => "<Placemark><name>" + xe(p.codigo || (p.rotulo || catRot(p.cat)).slice(0, 60)) + "</name><description>" + xe(catRot(p.cat) + " · " + p.doc + " · " + dBr(p.t, p.prec) + " · pág. " + p.pags.join(", ") + " · " + coordTxt(p)) + "</description>" + (p.t != null ? "<TimeStamp><when>" + iso(p.t) + "</when></TimeStamp>" : "") + '<styleUrl>#c_' + p.cat + "</styleUrl><Point><coordinates>" + p.lon + "," + p.lat + ",0</coordinates></Point></Placemark>").join("") + "</Folder>";
    k += "<Folder><name>Cronologia</name>" + evsAtivos().filter(e => e.pts.length).map(e => { const ps = E.pts.filter(p => e.pts.includes(p.id) && !p.fora); if (!ps.length) return ""; const lat = ps.reduce((s, p) => s + p.lat, 0) / ps.length, lon = ps.reduce((s, p) => s + p.lon, 0) / ps.length; return "<Placemark><name>" + xe(dBr(e.t, e.prec)) + "</name><description>" + xe(e.texto + (e.fonte ? " (" + e.fonte + ")" : "")) + "</description><TimeStamp><when>" + iso(e.t) + "</when></TimeStamp><Point><coordinates>" + lon + "," + lat + ",0</coordinates></Point></Placemark>"; }).join("") + "</Folder></Document></kml>";
    baixarArquivo(new Blob([k], { type: "application/vnd.google-earth.kml+xml" }), "Mapa ambiental - " + nomeArq() + ".kml");
  };
  $("#relatorio").onclick = async () => {
    const b = [{ t: "tit", texto: "ANÁLISE GEOGRÁFICA E CRONOLÓGICA DO CRIME AMBIENTAL" }];
    b.push({ t: "tab", larg: [1.5, 3], linhas: [["Processo ou caso", $("#caso").value.trim() || "não informado"], ["Autos analisados", E.autos.map(f => f.name).join("; ")], ["Estudo de caso", E.estudo ? E.estudo.name : "não anexado"], ["Páginas lidas", E.paginas.length + " (" + E.paginas.filter(p => p.ocr).length + " por OCR)"], ["Coordenadas encontradas", String(E.pts.filter(p => p.incluir).length)]] });
    b.push({ t: "h", texto: "Metodologia" });
    b.push({ t: "p", r: "Todas as páginas dos autos foram lidas, com reconhecimento óptico de caracteres (OCR) nas digitalizadas, e as coordenadas geográficas foram extraídas em graus, minutos e segundos, em graus decimais e em UTM (SIRGAS 2000). Cada coordenada foi associada ao rótulo do próprio documento, à categoria do ponto, ao documento de origem, à data e à página. As distâncias foram calculadas em linha reta sobre o elipsoide (fórmula de Haversine). A cronologia reúne os eventos do estudo de caso e as datas de exame dos laudos; cada evento foi ligado aos pontos das páginas indicadas como fonte." });
    b.push({ t: "p", r: [["Ressalvas: ", "bo"], ["coordenadas lidas por OCR e as que não indicam o hemisfério devem ser conferidas no original; os limites de qualidade da água dependem do enquadramento do corpo hídrico e da natureza do efluente.", "n"]] });
    if (E.alertas.length) { b.push({ t: "h", texto: "Pontos de atenção" }); E.alertas.forEach(a => b.push({ t: "p", r: a.txt })); }
    b.push({ t: "h", texto: "Pontos georreferenciados" });
    b.push({ t: "tab", cab: ["Ponto", "Documento e data", "Coordenadas", "Pág."], larg: [2, 1.7, 1.7, 0.5], linhas: E.pts.filter(p => p.incluir).map(p => [(p.codigo ? p.codigo + " · " : "") + (p.rotulo || catRot(p.cat)) + " (" + catRot(p.cat) + ")", p.doc + ", " + dBr(p.t, p.prec), coordTxt(p) + (p.fora ? " · a " + km(p.dCentro) + " da área" : ""), p.pags.join(", ")]) });
    const esp = espacamentos(); if (esp.length) { b.push({ t: "sub", texto: "Distâncias entre montante, lançamento e jusante" }); b.push({ t: "tab", cab: ["Documento", "Montante → lançamento", "Lançamento → jusante", "Montante → jusante"], larg: [2, 1.3, 1.3, 1.3], linhas: esp.map(x => [x.d.rot + " (" + dBr(x.d.t, x.d.prec) + ")", x.ml != null ? km(x.ml) : "—", x.lj != null ? km(x.lj) : "—", x.mj != null ? km(x.mj) : "—"]) }); }
    const ls = locais().filter(l => l.membros.length > 1); if (ls.length) { b.push({ t: "sub", texto: "Mesmo local em documentos diferentes" }); b.push({ t: "tab", cab: ["Local", "Documentos", "Maior divergência"], larg: [2, 2.6, 1], linhas: ls.map(l => [l.rot + " (" + catRot(l.cat) + ")", [...new Set(l.membros.map(p => p.doc))].join("; "), km(l.div)]) }); }
    const evs = evsAtivos(); if (evs.length) { b.push({ t: "h", texto: "Cronologia" }); b.push({ t: "tab", cab: ["Data", "Evento", "Fonte", "Intervalo"], larg: [0.9, 3, 1, 1.1], linhas: evs.map((e, k) => [dBr(e.t, e.prec), e.texto + (e.pts.length ? " [" + e.pts.length + (e.pts.length === 1 ? " ponto no mapa]" : " pontos no mapa]") : ""), e.fonte || "", k ? intervalo(evs[k - 1].t, e.t) : ""]) }); }
    const pr = E.params.filter(r => Object.keys(r.v).length);
    if (pr.length) { b.push({ t: "h", texto: "Qualidade da água" }); b.push({ t: "p", r: "Lançamento confrontado com a Resolução CONAMA 430/2011 (" + ((E.tipoEfl || "sanitario") === "geral" ? "art. 16" : "art. 21, esgotos sanitários") + "); rio confrontado com a classe 2 da Resolução CONAMA 357/2005. Valores marcados com asterisco excedem o limite." }); const usados = PARAM.filter(p => pr.some(r => r.v[p.k] != null)); b.push({ t: "tab", cab: ["Amostra"].concat(usados.map(p => p.rot + (p.un ? " (" + p.un + ")" : ""))), larg: [1.8].concat(usados.map(() => 0.8)), linhas: pr.map(r => [r.doc + " · " + catRot(r.cat)].concat(usados.map(p => { const v = r.v[p.k]; return v == null ? "" : String(v).replace(".", ",") + (avalia(p, r.cat, v) === "ruim" ? " *" : ""); }))) }); }
    b.push({ t: "data", texto: "Belo Horizonte, " + P.dataExtenso(new Date()) + "." });
    try { P.baixar(await P.docx(b), "Mapa do crime ambiental - " + nomeArq()); } catch (e) { window.HUB.toast(e.message || "Não foi possível gerar o Word.", 5000); }
  };

  /* interface para o gerador de vídeo */
  window.AMB = { E, evsAtivos, ativos, dBr, intervalo, coordTxt, catRot, catCor, km, dist, pausar, baixarArquivo, nomeArq, base: () => E.base };
})();
