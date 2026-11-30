/* Extração para o mapa do crime ambiental: coordenadas (graus, minutos e segundos, inclusive com erros comuns do OCR;
   graus decimais; UTM SIRGAS 2000), rótulo e categoria de cada ponto, documento de origem, datas, fontes do estudo
   de caso ("fls. 235/274") e eventos da cronologia. Funções puras, sem acesso à página. */
(function (root) {
  "use strict";
  const sem = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

  /* ------------------------------------------------------------------ coordenadas */
  const RE_DMS = /(\d{1,3})\s*[°º˚*]\s*(\d{1,2})\s*(?:['’′´`"”“º°]{1,2}|7(?=\s)|\s)\s*(\d{1,2}(?:[.,]\d{1,4})?)\s*(?:["”″“'’]{1,2})?\s*(?:de\s+)?(?:(?:latitude|longitude)\s+)?(Sul|Norte|Oeste|Leste|S|N|W|O|L|E)?(?![A-Za-zÀ-ú])/g;
  const HEM = h => { const s = sem(h || ""); if (/^(s|sul)$/.test(s)) return "S"; if (/^(n|norte)$/.test(s)) return "N"; if (/^(w|o|oeste)$/.test(s)) return "W"; if (/^(e|l|leste)$/.test(s)) return "E"; return ""; };
  function dmsNaLinha(txt) {
    const out = []; RE_DMS.lastIndex = 0; let m;
    while ((m = RE_DMS.exec(txt))) {
      const g = +m[1], mi = +m[2], s = +String(m[3]).replace(",", ".");
      if (mi >= 60 || s >= 60 || g > 180) continue;
      out.push({ v: g + mi / 60 + s / 3600, hem: HEM(m[4]), ini: m.index, fim: m.index + m[0].length, raw: m[0].trim() });
    }
    return out;
  }
  /* pares latitude e longitude a partir das ocorrências em graus, minutos e segundos */
  function paresDms(txt) {
    const ms = dmsNaLinha(txt), pares = [];
    for (let i = 0; i + 1 < ms.length; i++) {
      const a = ms[i], b = ms[i + 1]; if (b.ini - a.fim > 90) continue;
      let lat = a, lon = b, presumido = false;
      if (a.hem === "W" || a.hem === "E" || b.hem === "S" || b.hem === "N") { lat = b; lon = a; }
      if (!a.hem && !b.hem) { presumido = true; if (a.v > 34 && b.v <= 34) { lat = b; lon = a; } }
      if (lat.hem === "W" || lat.hem === "E" || lon.hem === "S" || lon.hem === "N") continue;
      if (lat.v > 90 || lon.v > 180) continue;
      const la = lat.hem === "N" ? lat.v : -lat.v, lo = lon.hem === "E" ? lon.v : -lon.v;
      if (!lat.hem || !lon.hem) presumido = true;
      pares.push({ lat: la, lon: lo, ini: a.ini, fim: b.fim, meio: txt.slice(a.fim, b.ini), raw: txt.slice(a.ini, b.fim), formato: "GMS", presumido });
      i++;
    }
    return pares;
  }
  const RE_DEC = /(-\s?\d{1,2}[.,]\d{5,})\s*°?\s*(?:[,;/]|\s)\s*(-\s?\d{2}[.,]\d{5,})(?![\d.,])/g;
  function paresDecimais(txt) {
    const out = []; RE_DEC.lastIndex = 0; let m;
    while ((m = RE_DEC.exec(txt))) {
      let a = +m[1].replace(/\s/g, "").replace(",", "."), b = +m[2].replace(/\s/g, "").replace(",", ".");
      if (Math.abs(a) > Math.abs(b)) [a, b] = [b, a];
      if (a < -35 || a > 6 || b < -75 || b > -28) continue;
      out.push({ lat: a, lon: b, ini: m.index, fim: m.index + m[0].length, meio: "", raw: m[0], formato: "decimal", presumido: false });
    }
    return out;
  }
  /* UTM (SIRGAS 2000 ≈ WGS 84) para latitude e longitude */
  function utmParaGeo(e, n, fuso, sul) {
    const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
    const x = e - 500000, y = sul ? n - 10000000 : n, lon0 = ((fuso - 1) * 6 - 180 + 3) * Math.PI / 180;
    const M = y / k0, mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256));
    const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
    const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + (151 * e1 ** 3 / 96) * Math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * Math.sin(8 * mu);
    const N1 = a / Math.sqrt(1 - e2 * Math.sin(p1) ** 2), T1 = Math.tan(p1) ** 2, C1 = ep2 * Math.cos(p1) ** 2, R1 = a * (1 - e2) / (1 - e2 * Math.sin(p1) ** 2) ** 1.5, D = x / (N1 * k0);
    const lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * D ** 4 / 24 + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * D ** 6 / 720);
    const lon = lon0 + (D - (1 + 2 * T1 + C1) * D ** 3 / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * D ** 5 / 120) / Math.cos(p1);
    return { lat: lat * 180 / Math.PI, lon: lon * 180 / Math.PI };
  }
  const numUtm = s => +String(s).replace(/[.\s](?=\d{3}(\D|$))/g, "").replace(",", ".");
  function paresUtm(txt, fusoPadrao) {
    const out = [], fm = /(?:fuso|zona|zone|utm)\s*:?\s*(\d{2})\s*([C-Xc-x])?\b/i.exec(txt), fuso = fm ? +fm[1] : fusoPadrao, sul = fm && fm[2] ? fm[2].toUpperCase() < "N" : true;
    if (!fuso) return out;
    const res = [/\b(?:E|Este|X|Easting)\s*[:=]?\s*(\d{3}[.\s]?\d{3}(?:[.,]\d+)?)\s*m?\s*[,;/e]*\s*(?:N|Norte|Y|Northing)\s*[:=]?\s*(\d[.\s]?\d{3}[.\s]?\d{3}(?:[.,]\d+)?)\s*m?/gi,
      /\b(\d{3}[.\s]?\d{3}(?:[.,]\d+)?)\s*m?\s*(?:E|Este)\b[\s,;/e]*(\d[.\s]?\d{3}[.\s]?\d{3}(?:[.,]\d+)?)\s*m?\s*(?:N|Norte)\b/gi];
    const resN = /\b(?:N|Norte|Y|Northing)\s*[:=]?\s*(\d[.\s]?\d{3}[.\s]?\d{3}(?:[.,]\d+)?)\s*m?\s*[,;/e]*\s*(?:E|Este|X|Easting)\s*[:=]?\s*(\d{3}[.\s]?\d{3}(?:[.,]\d+)?)/gi;
    const add = (e, n, m) => { if (e < 100000 || e > 900000 || n < 1000000 || n > 10000000) return; const g = utmParaGeo(e, n, fuso, sul); if (g.lat < -35 || g.lat > 6 || g.lon < -75 || g.lon > -28) return; out.push({ lat: g.lat, lon: g.lon, ini: m.index, fim: m.index + m[0].length, meio: "", raw: m[0], formato: "UTM " + fuso + (sul ? "S" : "N"), presumido: !fm }); };
    res.forEach(re => { re.lastIndex = 0; let m; while ((m = re.exec(txt))) add(numUtm(m[1]), numUtm(m[2]), m); });
    resN.lastIndex = 0; let m; while ((m = resN.exec(txt))) add(numUtm(m[2]), numUtm(m[1]), m);
    return out;
  }
  const fusoDe = lon => Math.floor((lon + 180) / 6) + 1;

  /* ------------------------------------------------------------------ rótulos e categorias */
  const CATS = [
    ["local", "Local dos exames (capa)", "#7A7A7A", /local dos exames|^coordenadas? geograficas?$/],
    ["outorga", "Lançamento outorgado ou licenciado", "#C9A227", /outorga|licen[cç]a de opera|\blo\b|portaria/],
    ["montante", "Montante", "#2A78D6", /montante/],
    ["jusante", "Jusante", "#7B3FB8", /jusante/],
    ["extravasor", "Extravasor, vazamento ou transbordo", "#E07B24", /extravas|vazamento|transbord/],
    ["elevatoria", "Estação elevatória", "#8D6E63", /elevatoria|\beee\b/],
    ["lancamento", "Lançamento do efluente", "#C0262D", /lancamento|efluente|emissario|descarga|despejo/],
    ["captacao", "Captação de água", "#13878F", /captacao|captação/],
    ["ete", "Estação de tratamento", "#3D3D3D", /estacao de tratamento|\bete\b|lagoa|reator/],
    ["supressao", "Supressão, desmatamento ou queimada", "#2E7D32", /desmat|supress|queimad|incendio|app\b|reserva legal|vegeta/],
    ["outro", "Outro ponto", "#5E6B7A", /.^/]
  ];
  const CAT = Object.fromEntries(CATS.map(([k, rot, cor]) => [k, { k, rot, cor }]));
  function categoria(rotulo, contexto) {
    const s = sem(rotulo), c = sem(contexto || "");
    if (/outorga|licenca de operacao|licenciad|portaria/.test(s + " " + c) && /lancamento|efluente|licenciad|outorga|estacao|diluicao/.test(s + " " + c) && !/montante|jusante/.test(s)) return "outorga";
    for (const [k, , , re] of CATS) if (k !== "outorga" && re.test(s)) return k;
    if (/local dos exames/.test(c)) return "local";
    for (const [k, , , re] of CATS) if (k !== "outorga" && k !== "local" && re.test(c)) return k;
    return "outro";
  }
  function limpaRotulo(s) {
    return String(s || "").replace(/coordenadas?\s+geogr[áa]ficas?\s*:?/ig, "").replace(/\b(?:de\s+)?(?:latitude|longitude)\s+(?:sul|oeste|norte|leste)\b/ig, "").replace(/\bfonte:.*$/i, "")
      .replace(/^[\s•▪◦·\-–—:;,.)(|]+|[\s\-–—:;,.(|]+$/g, "").replace(/^\d{1,4}\s+(?=[A-Za-zÀ-ú])/, "").replace(/^P\s?[O0]?[0-9Il]{1,2}\b\s*[:.]?/i, "").replace(/^[\s\-–—:;,.]+/, "").replace(/\s{2,}/g, " ").trim();
  }
  function rotuloDe(linhas, li, par) {
    const linha = linhas[li], meio = limpaRotulo(par.meio || "");
    if (/[A-Za-zÀ-ú]{3,}/.test(meio)) return meio;
    let resto = limpaRotulo(linha.slice(0, par.ini) + " " + linha.slice(par.fim));
    resto = resto.replace(/\b(?:e|S|O|W|N)\b$/i, "").replace(/\bna\s*(?:coordenada)?\s*\.?/i, "").trim();
    const fragmento = resto.length < 28 && /^[a-zà-ú]/.test(resto) || /^[a-zà-ú]{1,3}\s*[.,]/.test(resto);
    if (/[A-Za-zÀ-ú]{4,}/.test(resto) && !fragmento) return resto.slice(0, 140);
    for (let k = li - 1; k >= Math.max(0, li - 3); k--) { const t = limpaRotulo(linhas[k]); if (/[A-Za-zÀ-ú]{4,}/.test(t) && !/laudo pericial|coordenadoria|diretoria|ger[eê]ncia/i.test(t)) return t.slice(0, 140); }
    return "";
  }
  function codigo(rotulo, linha) {
    const m = /\b(P\s?-?[O0]?[0-9Il]{1,2}|Ponto\s+\d{1,3}|PT\s?\d{1,3})\s*[:.\-–—]/i.exec(linha + " ") || /\b(Ponto\s+\d{1,3}|PT\s?\d{1,3})\b/i.exec(rotulo);
    if (!m) return ""; let c = m[1].replace(/\s|-/g, "").toUpperCase(); if (/^P/.test(c)) { const d = c.slice(1).replace(/O/g, "0").replace(/[IL]/g, "1"); c = "P" + (d.length === 1 ? "0" + d : d.length > 2 ? d.slice(-2) : d); }
    return /^P\d\d$|^PONTO|^PT/.test(c) ? c : "";
  }

  /* todas as coordenadas de uma página (texto com quebras de linha). Os graus, minutos e segundos são pareados no
     texto inteiro, cada ocorrência uma única vez, para que tabelas com latitude, descrição e longitude em linhas
     separadas não cruzem a longitude de uma linha com a latitude da seguinte. */
  function coordenadas(texto, fusoPadrao) {
    const out = [], todo = String(texto || "").replace(/\r/g, ""), linhas = todo.split("\n");
    const inicioLinha = []; let acc = 0; linhas.forEach(l => { inicioLinha.push(acc); acc += l.length + 1; });
    const linhaDe = pos => { let lo = 0, hi = inicioLinha.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (inicioLinha[m] <= pos) lo = m; else hi = m - 1; } return lo; };
    const pares = [];
    const occ = dmsNaLinha(todo), usado = new Set(), isLat = h => h === "S" || h === "N", isLon = h => h === "W" || h === "E";
    for (let i = 0; i < occ.length; i++) {
      if (usado.has(i)) continue; const a = occ[i];
      for (let j = i + 1; j < occ.length && occ[j].ini - a.fim <= 220; j++) {
        if (usado.has(j)) continue; const b = occ[j], entre = todo.slice(a.fim, b.ini), quebra = /\n/.test(entre);
        let lat = null, lon = null;
        if ((isLat(a.hem) || !a.hem) && (isLon(b.hem) || !b.hem) && !(isLat(b.hem))) { lat = a; lon = b; }
        else if (isLon(a.hem) && isLat(b.hem) && !quebra) { lat = b; lon = a; }
        if (!lat) { if (isLat(b.hem) && isLat(a.hem)) break; continue; }
        let presumido = !lat.hem || !lon.hem;
        /* no Brasil a latitude não passa de 34 graus e a longitude fica acima disso: ordem invertida no documento ou no OCR */
        if (lat.v > 34 && lon.v <= 34) { [lat, lon] = [lon, lat]; lat = Object.assign({}, lat, { hem: isLat(lat.hem) ? lat.hem : "" }); lon = Object.assign({}, lon, { hem: isLon(lon.hem) ? lon.hem : "" }); presumido = true; }
        if (lat.v > 90) break;
        usado.add(i); usado.add(j);
        pares.push({ lat: lat.hem === "N" ? lat.v : -lat.v, lon: lon.hem === "E" && lon.v <= 34 ? lon.v : -lon.v, ini: a.ini, fim: b.fim, meio: entre, raw: todo.slice(a.ini, b.fim), formato: "GMS", presumido });
        break;
      }
    }
    linhas.forEach((l, li) => { paresDecimais(l).concat(paresUtm(l, fusoPadrao)).forEach(p => pares.push(Object.assign(p, { ini: p.ini + inicioLinha[li], fim: p.fim + inicioLinha[li] }))); });
    for (const p of pares) {
      const li = linhaDe(p.ini), off = inicioLinha[li];
      const parLinha = Object.assign({}, p, { ini: p.ini - off, fim: Math.min(linhas[li].length, p.fim - off), meio: /\n/.test(p.meio) ? p.meio.split("\n").slice(1, -1).join(" ") || p.meio : p.meio });
      const rot = rotuloDe(linhas, li, parLinha), ctx = linhas.slice(Math.max(0, li - 4), li + 1).join(" ");
      out.push({ lat: p.lat, lon: p.lon, formato: p.formato, presumido: p.presumido, raw: p.raw.replace(/\s+/g, " ").trim(), rotulo: rot, codigo: codigo(rot, linhas[li]), cat: categoria(rot, ctx), linha: li });
    }
    return out.sort((a, b) => a.linha - b.linha);
  }

  /* ------------------------------------------------------------------ documentos e datas */
  const RE_LAUDO = /LAUDO\s+(?:PERICIAL\s+)?(?:COMPLEMENTAR\s+)?N\s*[º°o.]*\s*:?\s*(\d[\d.]{6,}-\d{2})/i;
  function docDaPagina(t) {
    /* só o cabeçalho identifica o documento; o número de laudo citado no corpo de outra peça não conta */
    const s = String(t || "").split("\n").map(l => l.trim()).filter(Boolean).slice(0, 16).join("\n"); let m;
    if ((m = /^LAUDO\s+(?:PERICIAL\s+)?(?:COMPLEMENTAR\s+)?N\s*[º°o.]*\s*:?\s*(\d[\d.]{6,}-\d{2})/m.exec(s))) return { tipo: "laudo", num: m[1].replace(/\s/g, ""), rot: (/COMPLEMENTAR/.test(m[0]) ? "Laudo complementar " : "Laudo ") + m[1] };
    if ((m = /^BOLETIM\s+(?:DE\s+AN[ÁA]LISES?\s+)?N?[º°o.]*\s*:?\s*([\w/.-]{3,})/m.exec(s))) return { tipo: "boletim", num: m[1], rot: "Boletim de análise " + m[1] };
    if ((m = /^AUTO\s+DE\s+INFRA[ÇC][ÃA]O\s+N?[º°o.]*\s*:?\s*([\w/.-]{3,})/m.exec(s))) return { tipo: "auto", num: m[1], rot: "Auto de infração " + m[1] };
    if (/^PARECER\s+T[ÉE]CNICO/m.test(s)) return { tipo: "parecer", num: "", rot: "Parecer técnico" };
    if (/^RELAT[ÓO]RIO\s+DE\s+INVESTIGA/m.test(s)) return { tipo: "relatorio", num: "", rot: "Relatório de investigação" };
    return null;
  }
  const pjeNum = t => { const m = /Num\.\s*(\d{5,})\s*-\s*P[áa]g\.\s*(\d+)/i.exec(t || ""); return m ? { id: m[1], pag: +m[2] } : null; };
  const assinatura = t => { const m = /Assinado\s+eletronicamente\s+por:\s*([^\n-]+?)\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/i.exec(t || ""); return m ? Date.UTC(+m[4], +m[3] - 1, +m[2]) : null; };
  function dataExame(t) {
    const m = /data\s+(?:dos?|da)\s+(?:exames?|per[ií]cias?|vistorias?|coletas?|fiscaliza[çc][ãa]o)\s*:?\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})/i.exec(t || "");
    return m ? Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]) : null;
  }
  const anoDoLaudo = num => { const m = /\b\d\.\d{2}\.((?:19|20)\d{2})\./.exec(num || ""); return m ? +m[1] : null; };

  /* data de um texto da cronologia: "13/08/2018", "14/10 a 27/10/2020", "set/2020", "jun e jul/2021", "2021" */
  function data(txt) {
    const s = sem(txt).replace(/\s+/g, " ").trim(); let m;
    if ((m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s))) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return { t: Date.UTC(y, +m[2] - 1, +m[1]), prec: "dia" }; }
    if ((m = /(\d{1,2})\/(\d{1,2})\s*(?:a|e|-|ate)\s*\d{1,2}\/\d{1,2}\/(\d{2,4})/.exec(s))) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return { t: Date.UTC(y, +m[2] - 1, +m[1]), prec: "dia" }; }
    if ((m = /\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(?:(?:e|a|-)\s*(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*)?(?:\/|de\s+)?\s*(\d{4})/.exec(s))) return { t: Date.UTC(+m[2], MESES[m[1]] - 1, 1), prec: "mes" };
    if ((m = /\b((?:19|20)\d{2})\b/.exec(s))) return { t: Date.UTC(+m[1], 0, 1), prec: "ano" };
    return null;
  }
  /* páginas citadas numa fonte: "fls. 235/274", "fls. 78/79; 301; 313", "fl. 446", "págs. 10 a 12" */
  function paginasDaFonte(txt) {
    const s = sem(txt), out = []; if (!/fl|pag|p\./.test(s) && !/^\s*\d/.test(s)) return out;
    const corpo = s.replace(/.*?(?:fls?|pags?|p)\.?\s*/, "");
    corpo.split(/[;,]|\be\b/).forEach(parte => { const m = /(\d{1,5})\s*(?:\/|a|-|ate)\s*(\d{1,5})/.exec(parte), u = /(\d{1,5})/.exec(parte); if (m && +m[2] >= +m[1] && +m[2] - +m[1] < 400) out.push([+m[1], +m[2]]); else if (m) { out.push([+m[1], +m[1]], [+m[2], +m[2]]); } else if (u) out.push([+u[1], +u[1]]); });
    return out;
  }
  /* quadro de cronologia a partir de tabelas (linhas de células de texto) */
  function cronologiaDeTabelas(tabelas) {
    const evs = [];
    for (const t of tabelas) {
      if (!t.length) continue;
      const cab = t[0].map(sem), iD = cab.findIndex(c => /^data|quando|periodo/.test(c)), iE = cab.findIndex(c => /evento|fato|descri|ocorr|ato/.test(c)), iF = cab.findIndex(c => /fonte|fls?|folha|pag|id\b/.test(c));
      if (iD < 0 || iE < 0) continue;
      t.slice(1).forEach(l => { const d = data(l[iD] || ""); const ev = String(l[iE] || "").replace(/\s+/g, " ").trim(); if (!d || !ev) return; const fonte = iF >= 0 ? String(l[iF] || "").replace(/\s+/g, " ").trim() : ""; evs.push({ t: d.t, prec: d.prec, dataTxt: String(l[iD] || "").replace(/\s+/g, " ").trim(), texto: ev, fonte, paginas: paginasDaFonte(fonte), origem: "estudo" }); });
    }
    return evs;
  }
  /* cronologia de texto corrido: linhas que começam com uma data */
  function cronologiaDeTexto(txt) {
    return String(txt || "").split(/\n/).map(l => l.trim()).filter(l => /^(\d{1,2}\/\d{1,2}\/\d{2,4}|(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\/\d{4})/i.test(l)).map(l => { const d = data(l); const resto = l.replace(/^\S+\s*[-–—:]?\s*/, ""); const f = /\((?:fls?|p[áa]gs?)\.[^)]*\)/i.exec(resto); return d && { t: d.t, prec: d.prec, dataTxt: l.split(/\s/)[0], texto: resto.replace(f ? f[0] : "", "").trim(), fonte: f ? f[0].slice(1, -1) : "", paginas: f ? paginasDaFonte(f[0]) : [], origem: "estudo" }; }).filter(Boolean);
  }

  root.AMB_X = { coordenadas, paresDms, paresDecimais, paresUtm, utmParaGeo, fusoDe, categoria, CATS, CAT, docDaPagina, pjeNum, assinatura, dataExame, anoDoLaudo, data, paginasDaFonte, cronologiaDeTabelas, cronologiaDeTexto, sem };
})(typeof window !== "undefined" ? window : globalThis);
