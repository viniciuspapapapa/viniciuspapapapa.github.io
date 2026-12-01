/* Central de publicações: busca no DJEN (API pública de comunicações processuais do CNJ) pelas OABs dos advogados e
   pelos nomes dos clientes, guarda cifrada no IndexedDB com a chave do HUB, vincula às pastas da Gestão da carteira
   pelo número CNJ, estima prazos (prazos.js), filtra, envia o resumo diário por advogado (Outlook) e compara com o
   arquivo do serviço de publicações contratado. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], esc = s => window.HUB.esc(s), P = window.TPC_PECA, PZ = window.PUB_PRAZOS, ENV = window.REL_ENVIO;
  const CFG_S = (window.HUB_CONFIG && window.HUB_CONFIG.sherlock) || {}, SERV = (CFG_S.url || "https://sherlock-tpc.viniciuspapapapa.workers.dev").replace(/\/+$/, ""), HS = CFG_S.token ? { "X-App-Token": CFG_S.token } : {};
  const API = "https://comunicaapi.pje.jus.br/api/v1/comunicacao";
  const sem = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const dig = s => String(s == null ? "" : s).replace(/\D/g, "");
  const hoje = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const menosDias = (iso, n) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - n * 864e5).toISOString().slice(0, 10);
  const fmtCnj = d => d.length === 20 ? d.slice(0, 7) + "-" + d.slice(7, 9) + "." + d.slice(9, 13) + "." + d.slice(13, 14) + "." + d.slice(14, 16) + "." + d.slice(16) : d;
  let CANCELAR = false;

  /* ------------------------------------------------------------------ armazenamento cifrado (chave do HUB) */
  let CHAVE = null;
  async function chave() {
    if (CHAVE) return CHAVE;
    let k = null; try { k = sessionStorage.getItem("hub_chave"); if (!k) { const l = JSON.parse(localStorage.getItem("hub_chave") || "null"); if (l && l.ate > Date.now()) k = l.k; } } catch (e) { k = null; }
    if (!k) { location.replace("../login/?volta=" + encodeURIComponent(location.pathname)); throw new Error("Sessão expirada."); }
    return (CHAVE = await crypto.subtle.importKey("raw", Uint8Array.from(atob(k), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt", "decrypt"]));
  }
  const banco = nome => ({
    abrir() { return this.p || (this.p = new Promise((ok, falha) => { try { const r = indexedDB.open(nome, 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("dados")) r.result.createObjectStore("dados"); }; r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); } catch (e) { falha(e); } })); },
    async ler(k) { const db = await this.abrir(); return new Promise(ok => { try { const r = db.transaction("dados").objectStore("dados").get(k); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); } catch (e) { ok(null); } }); },
    async gravar(k, v) { const db = await this.abrir(); return new Promise(ok => { const t = db.transaction("dados", "readwrite"); t.objectStore("dados").put(v, k); t.oncomplete = ok; t.onerror = ok; }); }
  });
  const DB = banco("hub_publicacoes"), DBCART = banco("hub_carteira");
  async function cifrar(obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await chave(), new TextEncoder().encode(JSON.stringify(obj)))); return { iv, ct }; }
  async function decifrar(reg) { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: reg.iv }, await chave(), reg.ct))); }
  /* advogados iniciais da Central (OAB pública); e-mails da equipe da Gestão da carteira */
  const ADV0 = [
    { nome: "Vinícius Papa Soares", oab: "183978", uf: "MG", email: "viniciuss@tpcadvogados.com.br", ativo: true },
    { nome: "Eduardo Paoliello Nicolau", oab: "80702", uf: "MG", email: "", ativo: true },
    { nome: "Renato Dilly Campos", oab: "166263", uf: "MG", email: "renato.campos@tpcadvogados.com.br", ativo: true }
  ];
  let S = { cfg: { advogados: ADV0.map(a => Object.assign({}, a)), clientes: [], ignorar: [], ultima: null }, itens: {} };
  let tmS = null; const salvar = () => { clearTimeout(tmS); tmS = setTimeout(async () => { try { await DB.gravar("estado", await cifrar(S)); } catch (e) { window.HUB.toast("Não foi possível salvar: " + (e.message || e), 5000); } }, 40); };

  /* pastas da Gestão da carteira, pelo número CNJ */
  let PASTAS = new Map();
  async function carregarPastas() {
    PASTAS = new Map();
    try {
      const reg = await DBCART.ler("estado"); if (!reg) return; const c = await decifrar(reg); if (!c || !c.base || !c.base.raw) return;
      c.base.raw.forEach(r => { const ed = (c.edit || {})[r.cod] || {}, num = ed.numero != null ? ed.numero : r.numero, d = dig(num); if (d.length === 20) PASTAS.set(d, { cod: r.cod, cliente: ed.cliente || r.cliente || "", adv: ed.advResp || r.advResp || "" }); });
    } catch (e) { /* carteira de outra senha ou ausente */ }
  }

  /* ------------------------------------------------------------------ configuração */
  function telaCfg() {
    $("#advs").innerHTML = S.cfg.advogados.map((a, i) => '<tr><td><input type="checkbox" data-aa="' + i + '"' + (a.ativo ? " checked" : "") + ' aria-label="Monitorar"></td><td><input type="text" data-an="' + i + '" value="' + esc(a.nome) + '"></td><td><input type="text" data-ao="' + i + '" value="' + esc(a.oab) + '" style="width:90px"></td><td><input type="text" data-au="' + i + '" value="' + esc(a.uf) + '" style="width:50px"></td><td><input type="email" data-ae="' + i + '" value="' + esc(a.email) + '"></td><td><button type="button" class="mini" data-ax="' + i + '" aria-label="Remover">×</button></td></tr>').join("");
    const at = S.cfg.advogados.filter(a => a.ativo && a.oab);
    $("#cfgResumo").textContent = "(" + at.length + (at.length === 1 ? " advogado" : " advogados") + " e " + S.cfg.clientes.length + (S.cfg.clientes.length === 1 ? " nome de cliente" : " nomes de clientes") + ")";
    $("#clientes").value = S.cfg.clientes.join("\n"); $("#ignorar").value = S.cfg.ignorar.join("\n");
    const sv = (sel, campo, fn) => $$(sel).forEach(x => x.onchange = () => { const a = S.cfg.advogados[+x.dataset[campo]]; fn(a, x); salvar(); telaCfg(); });
    sv("[data-aa]", "aa", (a, x) => { a.ativo = x.checked; }); sv("[data-an]", "an", (a, x) => { a.nome = x.value.trim(); }); sv("[data-ao]", "ao", (a, x) => { a.oab = dig(x.value); }); sv("[data-au]", "au", (a, x) => { a.uf = x.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2); }); sv("[data-ae]", "ae", (a, x) => { a.email = x.value.trim(); });
    $$("[data-ax]").forEach(b => b.onclick = () => { S.cfg.advogados.splice(+b.dataset.ax, 1); salvar(); telaCfg(); });
  }
  $("#novoAdv").onclick = () => { S.cfg.advogados.push({ nome: "", oab: "", uf: "MG", email: "", ativo: true }); salvar(); telaCfg(); };
  $("#clientes").onchange = () => { S.cfg.clientes = [...new Set($("#clientes").value.split("\n").map(x => x.trim().replace(/\s+/g, " ")).filter(x => x.length >= 5))]; salvar(); telaCfg(); };
  $("#ignorar").onchange = () => { S.cfg.ignorar = $("#ignorar").value.split("\n").map(x => x.trim()).filter(Boolean); salvar(); telaCfg(); render(); };
  $("#periodo").onchange = () => { const i = $("#periodo").value === "intervalo"; $("#campoDe").hidden = $("#campoAte").hidden = !i; };

  /* ------------------------------------------------------------------ busca */
  function prog(f, t) { $("#barra").hidden = f == null; if (f != null) $("#barra i").style.width = Math.round(f * 100) + "%"; if (t != null) $("#estado").textContent = t; }
  const espera = ms => new Promise(r => setTimeout(r, ms));
  let MODO = null; /* "direto" ou "servico" */
  async function pagina(params) {
    const qs = new URLSearchParams(params);
    const viaDireto = async () => { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 25000); try { const r = await fetch(API + "?" + qs, { signal: ctl.signal, headers: { Accept: "application/json" } }); if (r.status === 429) { const e = new Error("limite"); e.limite = true; throw e; } if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); } finally { clearTimeout(t); } };
    const viaServico = async () => {
      const q = new URLSearchParams(); if (params.numeroOab) { q.set("oab", params.numeroOab); q.set("uf", params.ufOab); } else q.set("nome", params.nomeParte);
      q.set("pagina", params.pagina); if (params.dataDisponibilizacaoInicio) q.set("desde", params.dataDisponibilizacaoInicio); if (params.dataDisponibilizacaoFim) q.set("ate", params.dataDisponibilizacaoFim);
      const r = await fetch(SERV + "/publico/djen?" + q, { headers: HS }); const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "HTTP " + r.status); if (j.http === 429) { const e = new Error("limite"); e.limite = true; throw e; } if (j.http && j.http !== 200) throw new Error(j.erro || "a fonte respondeu com o código " + j.http); return j.dados;
    };
    for (let tent = 0; tent < 4; tent++) {
      try {
        if (MODO !== "servico") { try { const d = await viaDireto(); MODO = "direto"; return d; } catch (e) { if (e.limite) throw e; if (MODO === "direto") throw e; MODO = "servico"; } }
        return await viaServico();
      } catch (e) { if (e.limite || tent < 3) { await espera(e.limite ? 4000 * (tent + 1) : 1500); continue; } throw e; }
    }
    throw new Error("o DJEN não respondeu");
  }
  const itensDe = d => (d && (d.items || d.itens || d.content || d.data)) || [];
  async function todasPaginas(base, rotulo) {
    const out = []; for (let pg = 1; pg <= 30; pg++) {
      if (CANCELAR) throw new Error("cancelado");
      const d = await pagina(Object.assign({}, base, { pagina: String(pg), itensPorPagina: "100" })), its = itensDe(d); out.push(...its);
      prog(null, rotulo + ": " + out.length + (out.length === 1 ? " comunicação" : " comunicações") + "…");
      if (its.length < 100 || (d && d.count && out.length >= d.count)) break; await espera(350);
    }
    return out;
  }
  /* normalização de uma comunicação do DJEN */
  function normalizar(c) {
    const num = dig(c.numero_processo || c.numeroProcesso || c.numeroprocessocommascara), disp = String(c.data_disponibilizacao || c.dataDisponibilizacao || "").slice(0, 10) || (/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c.datadisponibilizacao || "") || []).slice(1).reverse().join("-");
    const advs = (c.destinatarioadvogados || c.destinatarioAdvogados || []).map(x => { const a = x.advogado || x; return { nome: a.nome || "", oab: dig(a.numero_oab || a.numeroOab), uf: (a.uf_oab || a.ufOab || "").toUpperCase() }; });
    return { id: String(c.id || c.hash || (num + "|" + disp + "|" + (c.numeroComunicacao || "") + "|" + (c.tipoComunicacao || ""))), num, numFmt: c.numeroprocessocommascara || fmtCnj(num), disp, trib: c.siglaTribunal || "", orgao: c.nomeOrgao || "", tipo: c.tipoComunicacao || c.tipoDocumento || "", doc: c.tipoDocumento || "", classe: c.nomeClasse || "", texto: String(c.texto || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(), link: c.link || "", partes: (c.destinatarios || []).map(x => ({ nome: x.nome || "", polo: x.polo || "" })), advs, hash: c.hash || "" };
  }
  $("#cancelar").onclick = () => { CANCELAR = true; };
  $("#buscar").onclick = async () => {
    const advs = S.cfg.advogados.filter(a => a.ativo && a.oab && a.uf); if (!advs.length && !S.cfg.clientes.length) { window.HUB.toast("Informe ao menos uma OAB ou um nome em Advogados e nomes monitorados."); $("#cfgBloco").open = true; return; }
    const per = $("#periodo").value, ate = per === "intervalo" ? ($("#ate").value || hoje()) : hoje();
    let de = per === "intervalo" ? ($("#de").value || ate) : per === "ultima" ? (S.cfg.ultima ? menosDias(S.cfg.ultima.slice(0, 10), 1) : menosDias(hoje(), 7)) : menosDias(hoje(), +per);
    if (de > ate) de = ate;
    CANCELAR = false; $("#buscar").disabled = true; $("#cancelar").hidden = false;
    const alvos = advs.map(a => ({ rot: a.nome || "OAB " + a.oab + "/" + a.uf, base: { numeroOab: a.oab, ufOab: a.uf, dataDisponibilizacaoInicio: de, dataDisponibilizacaoFim: ate }, oab: a.oab + "/" + a.uf })).concat($("#porClientes").checked ? S.cfg.clientes.map(n => ({ rot: "Cliente " + n, base: { nomeParte: n, dataDisponibilizacaoInicio: de, dataDisponibilizacaoFim: ate }, cliente: n })) : []);
    let novas = 0, total = 0; const falhas = [];
    try {
      await carregarPastas();
      for (let i = 0; i < alvos.length; i++) {
        const a = alvos[i]; prog(i / alvos.length, a.rot + "…");
        let lista = []; try { lista = await todasPaginas(a.base, a.rot); } catch (e) { if (e.message === "cancelado") throw e; falhas.push(a.rot + " (" + (e.message || e) + ")"); continue; }
        lista.map(normalizar).forEach(c => {
          total++; const ja = S.itens[c.id];
          if (ja) { ja.oabs = [...new Set((ja.oabs || []).concat(a.oab ? [a.oab] : []))]; ja.clientes = [...new Set((ja.clientes || []).concat(a.cliente ? [a.cliente] : []))]; return; }
          novas++; S.itens[c.id] = Object.assign(c, { oabs: a.oab ? [a.oab] : [], clientes: a.cliente ? [a.cliente] : [], status: "nova", nota: "", capturada: new Date().toISOString(), prazo: PZ.estimar({ disp: c.disp, classe: c.classe, texto: c.texto }) });
        });
        await espera(300);
      }
      S.cfg.ultima = new Date().toISOString(); salvar();
      prog(null, (MODO === "servico" ? "Busca pelo serviço do escritório. " : "") + "Período de " + PZ.br(de) + " a " + PZ.br(ate) + ": " + total + (total === 1 ? " comunicação encontrada" : " comunicações encontradas") + ", " + novas + (novas === 1 ? " nova" : " novas") + "." + (falhas.length ? " Não foi possível consultar: " + falhas.join("; ") + "." : ""));
      if (falhas.length && falhas.length === alvos.length) window.HUB.toast("O DJEN não respondeu. A API do CNJ só atende a acessos do Brasil; confira a conexão e tente de novo em alguns minutos.", 8000);
      mostrar();
    } catch (e) { prog(null, e.message === "cancelado" ? "Busca cancelada; o que já foi encontrado ficou guardado." : "Erro na busca: " + (e.message || e)); salvar(); mostrar(); }
    finally { $("#buscar").disabled = false; $("#cancelar").hidden = true; }
  };

  /* ------------------------------------------------------------------ lista */
  const pastaDe = c => PASTAS.get(c.num) || null;
  const nomeAdv = oab => { const a = S.cfg.advogados.find(x => x.oab + "/" + x.uf === oab); return a ? a.nome || oab : oab; };
  const ignorada = c => S.cfg.ignorar.some(t => t && sem(c.texto + " " + c.partes.map(p => p.nome).join(" ") + " " + c.classe + " " + c.orgao).includes(sem(t)));
  const todos = () => Object.values(S.itens).filter(c => !ignorada(c)).sort((a, b) => (b.disp || "").localeCompare(a.disp || "") || a.numFmt.localeCompare(b.numFmt));
  function filtrados() {
    const sit = $("#fSit").value, adv = $("#fAdv").value, pa = $("#fPasta").value, tr = $("#fTrib").value, q = sem($("#fBusca").value.trim());
    return todos().filter(c => (!sit || (sit === "aberta" ? c.status !== "tratada" : c.status === sit)) && (!adv || c.oabs.includes(adv)) && (!pa || (pa === "com" ? !!pastaDe(c) : !pastaDe(c))) && (!tr || c.trib === tr) && (!q || sem([c.numFmt, c.num, c.orgao, c.classe, c.tipo, c.texto, c.partes.map(p => p.nome).join(" "), (pastaDe(c) || {}).cliente, (pastaDe(c) || {}).cod].join(" ")).includes(q)));
  }
  function mostrar() { $("#resBloco").hidden = !Object.keys(S.itens).length; $("#cmpBloco").hidden = $("#resBloco").hidden; opcoes(); render(); }
  function opcoes() {
    const set = (sel, vals, rot) => { const v = $(sel).value; $(sel).innerHTML = '<option value="">' + rot + "</option>" + vals.map(([k, t]) => '<option value="' + esc(k) + '">' + esc(t) + "</option>").join(""); if (vals.some(x => x[0] === v)) $(sel).value = v; };
    const its = todos(); set("#fAdv", [...new Set(its.flatMap(c => c.oabs))].map(o => [o, nomeAdv(o)]), "Todos"); set("#fTrib", [...new Set(its.map(c => c.trib).filter(Boolean))].sort().map(t => [t, t]), "Todos");
  }
  function kpis() {
    const its = todos(), novas = its.filter(c => c.status === "nova"), abertas = its.filter(c => c.status !== "tratada"), semPasta = abertas.filter(c => !pastaDe(c)), h = hoje();
    const ate3 = abertas.filter(c => c.prazo && c.prazo.fim && c.prazo.fim >= h && c.prazo.fim <= menosDias(h, -3));
    const evs = abertas.filter(c => c.prazo && c.prazo.evento && c.prazo.evento.data >= h);
    $("#kpis").innerHTML = '<div class="kpis"><div class="kpi' + (novas.length ? " alerta" : "") + '"><small>Novas</small><b>' + novas.length + '</b></div><div class="kpi"><small>Não tratadas</small><b>' + abertas.length + '</b></div><div class="kpi' + (ate3.length ? " alerta" : "") + '"><small>Prazo estimado em até 3 dias</small><b>' + ate3.length + '</b></div><div class="kpi"><small>Audiências e sessões marcadas</small><b>' + evs.length + '</b></div><div class="kpi' + (semPasta.length ? " alerta" : "") + '"><small>Sem pasta no ADVWin</small><b>' + semPasta.length + '</b></div><div class="kpi"><small>Total guardado</small><b>' + its.length + "</b></div></div>";
    const av = [];
    if (!PASTAS.size) av.push("A base do ADVWin não está carregada neste navegador: abra a Gestão da carteira e importe a planilha para que as publicações sejam ligadas às pastas e aos responsáveis.");
    if (semPasta.length && PASTAS.size) av.push(semPasta.length + (semPasta.length === 1 ? " publicação não tem" : " publicações não têm") + " pasta correspondente na base do ADVWin: pode ser processo novo, a cadastrar, ou número divergente no cadastro.");
    $("#avisos").innerHTML = av.map(a => '<p class="aviso">' + esc(a) + "</p>").join("");
  }
  function cartao(c) {
    const pa = pastaDe(c), pz = c.prazo || {}, ev = pz.evento, ia = c.ia;
    return '<div class="pub ' + c.status + '" data-id="' + esc(c.id) + '"><div class="cab"><div><span class="proc">' + esc(c.numFmt || "sem número") + "</span> " + (pa ? '<span class="etq pasta">Pasta ' + esc(pa.cod) + " · " + esc(pa.cliente) + "</span>" : '<span class="etq sem">sem pasta</span>') + (c.status === "nova" ? '<span class="etq">nova</span>' : "") + '</div><div class="pequeno mudo">Disponibilizada em ' + PZ.br(c.disp) + "</div></div>" +
      '<div class="meta">' + esc([c.trib, c.orgao, c.classe, c.tipo].filter(Boolean).join(" · ")) + "</div>" +
      '<div class="meta">' + (c.oabs.length ? "Advogados: " + esc(c.oabs.map(nomeAdv).join(", ")) : "") + (c.clientes && c.clientes.length ? (c.oabs.length ? " · " : "") + "Encontrada pelo nome: " + esc(c.clientes.join(", ")) : "") + (pa && pa.adv ? " · Responsável na pasta: " + esc(pa.adv) : "") + "</div>" +
      '<div style="margin-top:6px">' + (pz.fim ? '<span class="etq prazo">Prazo estimado: ' + PZ.br(pz.fim) + " (" + pz.dias + (pz.uteis ? " dias úteis" : " dias corridos") + ")</span>" : "") + (ev ? '<span class="etq prazo">' + esc(ev.tipo) + ": " + PZ.br(ev.data) + (ev.hora ? " às " + esc(ev.hora) : "") + "</span>" : "") + (pz.publicacao ? '<span class="etq">Publicação ' + PZ.br(pz.publicacao) + " · início " + PZ.br(pz.inicio) + "</span>" : "") + (pz.fim && pz.origem !== "texto" ? '<span class="etq">' + esc(pz.origem) + "</span>" : "") + (!pz.fim && !ev ? '<span class="etq">prazo não identificado no texto</span>' : "") + "</div>" +
      (pz.avisos && pz.avisos.length ? '<div class="meta" style="color:var(--warn)">' + esc(pz.avisos.join("; ")) + "</div>" : "") +
      (ia ? '<div style="margin-top:6px"><span class="etq ia">Claude</span> <b>' + esc(ia.ato || "") + "</b>" + (ia.urgencia ? " · urgência " + esc(ia.urgencia) : "") + (ia.prazo ? " · " + esc(ia.prazo) : "") + "<br>" + esc(ia.providencia || "") + (ia.resumo ? '<br><span class="mudo">' + esc(ia.resumo) + "</span>" : "") + "</div>" : "") +
      (c.partes.length ? '<div class="meta">Partes: ' + esc(c.partes.map(p => p.nome + (p.polo ? " (" + p.polo + ")" : "")).join("; ")) + "</div>" : "") +
      '<div class="texto">' + esc(c.texto || "(sem texto)") + "</div>" +
      '<div class="acoes"><button type="button" class="mini" data-abre>Texto completo</button><button type="button" class="mini" data-trata>' + (c.status === "tratada" ? "Reabrir" : "Marcar como tratada") + '</button><button type="button" class="mini" data-email>Enviar ao responsável</button>' + (c.link ? '<a class="mini" href="' + esc(c.link) + '" target="_blank" rel="noopener">Inteiro teor no DJEN</a>' : "") + '<input type="text" data-nota placeholder="Anotação da equipe" value="' + esc(c.nota || "") + '" style="flex:1;min-width:180px;font:inherit;padding:3px 6px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)"></div></div>';
  }
  let LIMITE = 60;
  function render() {
    kpis(); const fs = filtrados();
    $("#lista").innerHTML = fs.length ? fs.slice(0, LIMITE).map(cartao).join("") + (fs.length > LIMITE ? '<div class="linha-btns"><button type="button" class="btn sec" id="mais">Mostrar mais (' + (fs.length - LIMITE) + ")</button></div>" : "") : '<p class="pequeno mudo">Nenhuma publicação com estes filtros.</p>';
    const mais = $("#mais"); if (mais) mais.onclick = () => { LIMITE += 60; render(); };
    $$("#lista .pub").forEach(el => {
      const c = S.itens[el.dataset.id];
      el.querySelector("[data-abre]").onclick = e => { const t = el.querySelector(".texto"); t.classList.toggle("aberto"); e.target.textContent = t.classList.contains("aberto") ? "Recolher" : "Texto completo"; if (c.status === "nova") { c.status = "lida"; salvar(); } };
      el.querySelector("[data-trata]").onclick = () => { c.status = c.status === "tratada" ? "lida" : "tratada"; salvar(); render(); };
      el.querySelector("[data-email]").onclick = () => enviarUm(c);
      el.querySelector("[data-nota]").onchange = e => { c.nota = e.target.value.trim(); if (c.status === "nova") c.status = "lida"; salvar(); };
    });
  }
  ["#fSit", "#fAdv", "#fPasta", "#fTrib"].forEach(s => $(s).addEventListener("change", () => { LIMITE = 60; render(); }));
  let tmB = null; $("#fBusca").addEventListener("input", () => { clearTimeout(tmB); tmB = setTimeout(() => { LIMITE = 60; render(); }, 200); });
  $("#tratarTodas").onclick = () => { const fs = filtrados().filter(c => c.status !== "tratada"); if (!fs.length) return; if (!confirm("Marcar " + fs.length + (fs.length === 1 ? " publicação exibida" : " publicações exibidas") + " como tratada" + (fs.length === 1 ? "?" : "s?"))) return; fs.forEach(c => { c.status = "tratada"; }); salvar(); render(); };

  /* ------------------------------------------------------------------ e-mails */
  const cfgOutlook = () => { try { const l = JSON.parse(localStorage.getItem("relatorio_outlook") || "null"); if (l && l.clientId) return l; } catch (e) { /* ignora */ } return (window.HUB_CONFIG && window.HUB_CONFIG.outlook) || {}; };
  /* destinatário: advogados monitorados intimados e, se a pasta indicar outro responsável, o e-mail dele quando conhecido */
  function destinatarios(c) { const em = new Set(); c.oabs.forEach(o => { const a = S.cfg.advogados.find(x => x.oab + "/" + x.uf === o); if (a && a.email) em.add(a.email); }); return [...em]; }
  const linhaHtml = c => { const pa = pastaDe(c), pz = c.prazo || {}; return "<tr><td style='padding:6px;border-bottom:1px solid #ddd;vertical-align:top'>" + PZ.br(c.disp) + "</td><td style='padding:6px;border-bottom:1px solid #ddd;vertical-align:top'><b>" + esc(c.numFmt) + "</b><br>" + (pa ? "Pasta " + esc(pa.cod) + " · " + esc(pa.cliente) : "<i>sem pasta no ADVWin</i>") + "<br><span style='color:#666'>" + esc([c.trib, c.orgao].filter(Boolean).join(" · ")) + "</span></td><td style='padding:6px;border-bottom:1px solid #ddd;vertical-align:top'>" + esc(c.tipo) + (pz.fim ? "<br><b style='color:#b3261e'>Prazo estimado: " + PZ.br(pz.fim) + "</b>" : "") + (pz.evento ? "<br><b style='color:#b3261e'>" + esc(pz.evento.tipo) + ": " + PZ.br(pz.evento.data) + (pz.evento.hora ? " às " + esc(pz.evento.hora) : "") + "</b>" : "") + "</td><td style='padding:6px;border-bottom:1px solid #ddd;vertical-align:top;font-size:13px'>" + esc((c.ia && c.ia.providencia) || (c.texto || "").slice(0, 380) + ((c.texto || "").length > 380 ? "…" : "")) + (c.link ? "<br><a href='" + esc(c.link) + "'>Inteiro teor</a>" : "") + "</td></tr>"; };
  const tabelaHtml = lista => "<table style='border-collapse:collapse;font-family:Segoe UI,Arial,sans-serif;font-size:14px;width:100%'><thead><tr style='background:#f3f1ec'><th style='padding:6px;text-align:left'>Disponibilização</th><th style='padding:6px;text-align:left'>Processo e pasta</th><th style='padding:6px;text-align:left'>Ato e prazo</th><th style='padding:6px;text-align:left'>Conteúdo</th></tr></thead><tbody>" + lista.map(linhaHtml).join("") + "</tbody></table><p style='font-family:Segoe UI,Arial,sans-serif;font-size:12px;color:#777'>Prazos estimados pela Central de publicações do HUB (Lei 11.419/2006, art. 4º; CPP, art. 798; CPC, art. 219), sem feriados locais e suspensões de expediente. Confira no processo.</p>";
  async function enviar(msg) {
    const cfg = cfgOutlook();
    if (cfg.clientId) { try { await ENV.enviarGraph(cfg, msg); return "enviado"; } catch (e) { window.HUB.toast("Envio pelo Outlook falhou (" + (e.message || e) + "); será gerada a mensagem para abrir no Outlook.", 6000); } }
    const blob = await ENV.eml(msg), a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = msg.assunto.replace(/[\\/:*?"<>|]+/g, " ").normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/\s+/g, " ").trim().slice(0, 90) + ".eml"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); return "eml";
  }
  async function enviarUm(c) {
    let para = destinatarios(c).join("; "); para = prompt("Enviar esta publicação para (e-mails separados por ponto e vírgula):", para); if (para == null) return; if (!ENV.lista(para).length) { window.HUB.toast("Informe ao menos um e-mail válido."); return; }
    const pa = pastaDe(c), assunto = (pa ? "Pasta " + pa.cod + " · " : "") + "Publicação " + PZ.br(c.disp) + " · " + c.numFmt;
    const r = await enviar({ para, assunto, html: "<p style='font-family:Segoe UI,Arial,sans-serif'>Segue publicação capturada no DJEN" + (c.nota ? ". Anotação: " + esc(c.nota) : "") + ".</p>" + tabelaHtml([c]) + "<pre style='white-space:pre-wrap;font-family:Segoe UI,Arial,sans-serif;font-size:13px'>" + esc(c.texto) + "</pre>" });
    window.HUB.toast(r === "enviado" ? "E-mail enviado." : "Mensagem gerada: abra o arquivo no Outlook e envie.");
    if (c.status === "nova") { c.status = "lida"; salvar(); render(); }
  }
  $("#resumoBtn").onclick = async () => {
    const abertas = todos().filter(c => c.status !== "tratada"); if (!abertas.length) { window.HUB.toast("Não há publicações abertas."); return; }
    const porAdv = new Map(); S.cfg.advogados.filter(a => a.ativo).forEach(a => porAdv.set(a.oab + "/" + a.uf, []));
    abertas.forEach(c => c.oabs.forEach(o => { if (porAdv.has(o)) porAdv.get(o).push(c); }));
    const semEmail = [], gerados = [];
    for (const [oab, lista] of porAdv) {
      if (!lista.length) continue; const a = S.cfg.advogados.find(x => x.oab + "/" + x.uf === oab);
      if (!a.email) { semEmail.push(a.nome || oab); continue; }
      const novas = lista.filter(c => c.status === "nova").length;
      const r = await enviar({ para: a.email, assunto: "Publicações do DJEN · " + PZ.br(hoje()) + " · " + lista.length + (lista.length === 1 ? " em aberto" : " em aberto") + (novas ? " (" + novas + (novas === 1 ? " nova)" : " novas)") : ""), html: "<p style='font-family:Segoe UI,Arial,sans-serif'>Bom dia, " + esc((a.nome || "").split(" ")[0]) + ". Seguem as publicações do Diário de Justiça Eletrônico Nacional em seu nome ainda não tratadas na Central de publicações do HUB, da mais recente para a mais antiga.</p>" + tabelaHtml(lista) });
      gerados.push((a.nome || oab) + (r === "eml" ? " (arquivo .eml)" : ""));
    }
    window.HUB.toast((gerados.length ? "Resumo gerado para " + gerados.join(", ") + "." : "Nenhum advogado com publicações abertas.") + (semEmail.length ? " Sem e-mail cadastrado: " + semEmail.join(", ") + " (informe em Advogados e nomes monitorados)." : ""), 8000);
  };

  /* ------------------------------------------------------------------ exportações */
  function linhasExport(l) { return l.map(c => { const pa = pastaDe(c), pz = c.prazo || {}; return { "Disponibilização": PZ.br(c.disp), "Processo": c.numFmt, "Pasta": pa ? pa.cod : "", "Cliente da pasta": pa ? pa.cliente : "", "Tribunal": c.trib, "Órgão": c.orgao, "Classe": c.classe, "Tipo": c.tipo, "Advogados": c.oabs.map(nomeAdv).join(", "), "Encontrada pelo nome": (c.clientes || []).join(", "), "Prazo estimado": pz.fim ? PZ.br(pz.fim) : "", "Dias": pz.dias || "", "Contagem": pz.fim ? (pz.uteis ? "úteis" : "corridos") : "", "Audiência ou sessão": pz.evento ? pz.evento.tipo + " " + PZ.br(pz.evento.data) + (pz.evento.hora ? " " + pz.evento.hora : "") : "", "Triagem (Claude)": c.ia ? [c.ia.ato, c.ia.providencia, c.ia.prazo].filter(Boolean).join(" · ") : "", "Situação": c.status, "Anotação": c.nota || "", "Texto": c.texto, "Link": c.link }; }); }
  function baixar(blob, nome) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  const xlsxLib = () => new Promise((ok, falha) => { if (window.XLSX) return ok(); const s = document.createElement("script"); s.src = "../vendor/xlsx/xlsx.full.min.js"; s.onload = ok; s.onerror = () => falha(new Error("Não foi possível carregar o gerador de planilhas.")); document.head.appendChild(s); });
  $("#xlsx").onclick = async () => { await xlsxLib(); const ws = XLSX.utils.json_to_sheet(linhasExport(filtrados())), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Publicações"); baixar(new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "Publicacoes DJEN - " + hoje() + ".xlsx"); };
  $("#word").onclick = async () => {
    const l = filtrados(); if (!l.length) return;
    const b = [{ t: "tit", texto: "PUBLICAÇÕES DO DIÁRIO DE JUSTIÇA ELETRÔNICO NACIONAL" }];
    b.push({ t: "tab", larg: [1.5, 3], linhas: [["Advogados monitorados", S.cfg.advogados.filter(a => a.ativo).map(a => a.nome + " (OAB/" + a.uf + " " + a.oab + ")").join("; ")], ["Publicações no relatório", String(l.length)], ["Última busca", S.cfg.ultima ? new Date(S.cfg.ultima).toLocaleString("pt-BR") : "—"]] });
    b.push({ t: "tab", cab: ["Data", "Processo e pasta", "Ato e prazo", "Advogados"], larg: [0.8, 2, 1.6, 1.4], linhas: l.map(c => { const pa = pastaDe(c), pz = c.prazo || {}; return [PZ.br(c.disp), c.numFmt + (pa ? " · pasta " + pa.cod + " · " + pa.cliente : " · sem pasta") + " · " + [c.trib, c.orgao].filter(Boolean).join(", "), c.tipo + (pz.fim ? "; prazo estimado " + PZ.br(pz.fim) : "") + (pz.evento ? "; " + pz.evento.tipo + " em " + PZ.br(pz.evento.data) + (pz.evento.hora ? " às " + pz.evento.hora : "") : ""), c.oabs.map(nomeAdv).join(", ")]; }) });
    b.push({ t: "p", r: [["Ressalva: ", "bo"], ["prazos estimados a partir da data de disponibilização (Lei 11.419/2006, art. 4º), sem feriados locais e suspensões de expediente; confira cada prazo no processo.", "n"]] });
    b.push({ t: "data", texto: "Belo Horizonte, " + P.dataExtenso(new Date()) + "." });
    try { P.baixar(await P.docx(b), "Publicacoes DJEN - " + hoje()); } catch (e) { window.HUB.toast(e.message || "Não foi possível gerar o Word.", 5000); }
  };

  /* ------------------------------------------------------------------ teste em paralelo com o fornecedor */
  async function textoDoArquivo(f) {
    const n = f.name.toLowerCase(), buf = await f.arrayBuffer();
    if (/\.(xlsx|xls)$/.test(n)) { await xlsxLib(); const wb = XLSX.read(buf, { type: "array" }); return wb.SheetNames.map(s => XLSX.utils.sheet_to_csv(wb.Sheets[s])).join("\n"); }
    if (/\.docx$/.test(n)) { const z = await JSZip.loadAsync(buf); return (await z.file("word/document.xml").async("string")).replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, " "); }
    if (/\.pdf$/.test(n)) { await new Promise((ok, falha) => { if (window.pdfjsLib) return ok(); const s = document.createElement("script"); s.src = "../vendor/pdfjs/pdf.min.js"; s.onload = ok; s.onerror = falha; document.head.appendChild(s); }); window.pdfjsLib.GlobalWorkerOptions.workerSrc = "../vendor/pdfjs/pdf.worker.min.js"; const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise; let t = ""; for (let i = 1; i <= pdf.numPages; i++) t += (await (await pdf.getPage(i)).getTextContent()).items.map(x => x.str).join(" ") + "\n"; return t; }
    let s; try { s = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { s = new TextDecoder("windows-1252").decode(buf); } return s.replace(/<[^>]+>/g, " ");
  }
  $("#arqFornecedor").onchange = async e => {
    const f = e.target.files[0]; if (!f) return; $("#cmpEstado").textContent = "Lendo " + f.name + "…";
    try {
      const t = await textoDoArquivo(f), nums = new Set(); (t.match(/\d{7}\s*-?\s*\d{2}\s*\.?\s*\d{4}\s*\.?\s*\d\s*\.?\s*\d{2}\s*\.?\s*\d{4}/g) || []).forEach(x => { const d = dig(x); if (d.length === 20) nums.add(d); });
      const datas = (t.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || []).map(x => x.slice(6) + "-" + x.slice(3, 5) + "-" + x.slice(0, 2)).filter(x => x > "2000").sort();
      const de = datas[0], ate = datas[datas.length - 1];
      const djen = new Set(todos().filter(c => !de || (c.disp >= menosDias(de, 2) && c.disp <= menosDias(ate, -2))).map(c => c.num).filter(Boolean));
      const ambos = [...nums].filter(n => djen.has(n)), soForn = [...nums].filter(n => !djen.has(n)), soDjen = [...djen].filter(n => !nums.has(n));
      const cob = nums.size ? Math.round(ambos.length / nums.size * 100) : 0;
      $("#cmpEstado").textContent = nums.size + " processos no arquivo" + (de ? ", publicações de " + PZ.br(de) + " a " + PZ.br(ate) : "") + ".";
      const lst = (arr, rot) => arr.length ? "<h3 style=\"font-size:16px;margin:12px 0 4px\">" + rot + " (" + arr.length + ")</h3><div class=\"rolagem\" style=\"max-height:220px\"><table class=\"t\"><tbody>" + arr.map(n => { const pa = PASTAS.get(n); return "<tr><td style=\"font-family:var(--mono)\">" + fmtCnj(n) + "</td><td>" + (pa ? "Pasta " + esc(pa.cod) + " · " + esc(pa.cliente) : "") + "</td></tr>"; }).join("") + "</tbody></table></div>" : "";
      $("#cmp").innerHTML = '<div class="kpis"><div class="kpi"><small>Processos no serviço contratado</small><b>' + nums.size + '</b></div><div class="kpi"><small>Também encontrados no DJEN</small><b>' + ambos.length + '</b></div><div class="kpi' + (cob < 95 ? " alerta" : "") + '"><small>Cobertura do DJEN</small><b>' + cob + '%</b></div><div class="kpi"><small>Só no DJEN</small><b>' + soDjen.length + "</b></div></div>" +
        '<p class="pequeno">' + (cob >= 98 ? "No período comparado, o DJEN trouxe praticamente tudo o que o serviço contratado entregou." : "Há processos entregues pelo serviço contratado que o DJEN não trouxe: verifique, na lista abaixo, se são intimações de sistemas que exigem login, de diários ainda fora do DJEN ou de nomes não monitorados aqui.") + " Para uma conclusão segura, repita o teste por algumas semanas, sempre com a busca da Central cobrindo o mesmo período do arquivo.</p>" + lst(soForn, "Só no serviço contratado") + lst(soDjen, "Só no DJEN");
    } catch (x) { $("#cmpEstado").textContent = "Não foi possível ler o arquivo: " + (x.message || x); }
  };

  /* ------------------------------------------------------------------ início */
  window.PUB = { S, todos, salvar, render, pastaDe };
  (async () => {
    try { const reg = await DB.ler("estado"); if (reg) { const o = await decifrar(reg); S.cfg = Object.assign(S.cfg, o.cfg || {}); S.itens = o.itens || {}; window.PUB.S = S; } } catch (e) { $("#estado").textContent = "Há dados guardados que não puderam ser abertos com a senha atual do HUB."; }
    telaCfg(); await carregarPastas(); mostrar();
    if (S.cfg.ultima) $("#estado").textContent = "Última busca: " + new Date(S.cfg.ultima).toLocaleString("pt-BR") + ".";
    if (!Object.keys(S.itens).length) $("#cfgBloco").open = true;
  })();
})();
