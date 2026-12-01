/* Férias da equipe: cadastro, lançamento de férias e ausências, quadro mensal clicável, linha do tempo, saldo e
   alertas (picos, substituto ausente, mínimo de pessoas, regras de férias da CLT), lista em texto, Excel, .ics e cópia
   de segurança. A escala fica cifrada (AES-GCM, chave do HUB) no IndexedDB deste navegador. */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], esc = s => window.HUB.esc(s), C = window.FERIAS_CAL;
  const TIPOS = { ferias: ["Férias", "var(--t-ferias)"], recesso: ["Recesso de estágio", "var(--t-recesso)"], folga: ["Folga ou compensação", "var(--t-folga)"], licenca: ["Licença", "var(--t-licenca)"], outro: ["Outra ausência", "var(--t-outro)"] };
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
  const REGIME = { clt: "CLT", associado: "sócio ou associado", estagio: "estágio", outro: "outro" };
  const br = iso => iso ? iso.split("-").reverse().join("/") : "";
  const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const PADRAO = () => ({ v: 1, pessoas: [], ausencias: [], cfg: { pico: 2, min: 0, planejadas: "sim", locais: "15/08 Assunção de Nossa Senhora (Belo Horizonte)\n08/12 Imaculada Conceição (Belo Horizonte)" } });
  let E = PADRAO(), SEL = null, EDIT_A = null, EDIT_P = null;

  /* ------------------------------------------------------------------ armazenamento cifrado (chave do HUB) */
  let CHAVE = null;
  async function chave() {
    if (CHAVE) return CHAVE;
    let k = null; try { k = sessionStorage.getItem("hub_chave"); if (!k) { const l = JSON.parse(localStorage.getItem("hub_chave") || "null"); if (l && l.ate > Date.now()) k = l.k; } } catch (e) { k = null; }
    if (!k) { location.replace("../login/?volta=" + encodeURIComponent(location.pathname)); throw new Error("Sessão expirada."); }
    return (CHAVE = await crypto.subtle.importKey("raw", Uint8Array.from(atob(k), c => c.charCodeAt(0)), "AES-GCM", false, ["encrypt", "decrypt"]));
  }
  const DB = {
    abrir() { return this.p || (this.p = new Promise((ok, falha) => { try { const r = indexedDB.open("hub_ferias", 1); r.onupgradeneeded = () => r.result.createObjectStore("dados"); r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); } catch (e) { falha(e); } })); },
    async ler() { const db = await this.abrir(); return new Promise(ok => { try { const r = db.transaction("dados").objectStore("dados").get("estado"); r.onsuccess = () => ok(r.result || null); r.onerror = () => ok(null); } catch (e) { ok(null); } }); },
    async gravar(v) { const db = await this.abrir(); return new Promise(ok => { const t = db.transaction("dados", "readwrite"); t.objectStore("dados").put(v, "estado"); t.oncomplete = ok; t.onerror = ok; }); }
  };
  async function salvar() {
    try { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await chave(), new TextEncoder().encode(JSON.stringify(E)))); await DB.gravar({ iv, ct, quando: Date.now() }); }
    catch (e) { window.HUB.toast("Não foi possível gravar neste navegador: " + (e.message || e), 5000); }
  }
  async function carregar() {
    try { const r = await DB.ler(); if (r) { const o = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: r.iv }, await chave(), r.ct))); E = Object.assign(PADRAO(), o); E.cfg = Object.assign(PADRAO().cfg, o.cfg || {}); } }
    catch (e) { window.HUB.toast("A escala guardada não pôde ser lida com a chave atual do HUB.", 6000); }
  }

  /* ------------------------------------------------------------------ cálculos */
  const locais = () => C.lerLocais(E.cfg.locais);
  const pessoa = id => E.pessoas.find(p => p.id === id);
  const nome = id => (pessoa(id) || {}).nome || "(pessoa removida)";
  const conta = a => a.status !== "cancelada" && (a.status === "aprovada" || E.cfg.planejadas === "sim");
  const ausentesEm = iso => E.ausencias.filter(a => conta(a) && a.ini <= iso && a.fim >= iso);
  const ativos = () => E.pessoas.filter(p => p.ativo !== false);
  function situacao(a) {
    if (a.status === "cancelada") return ["cancelada", "Cancelada"];
    if (a.status === "planejada") return ["planejada", "Planejada"];
    const h = hoje(); if (a.ini <= h && a.fim >= h) return ["emcurso", "Em curso"];
    if (a.fim < h) return ["concluida", "Concluída"];
    return ["aprovada", "Aprovada"];
  }
  function retorno(fim) { let x = C.soma(fim, 1); for (let k = 0; k < 30 && !C.util(x, locais()); k++) x = C.soma(x, 1); return x; }
  /* alertas de uma ausência (a pode ser um rascunho do formulário) */
  function alertas(a) {
    const out = [], p = pessoa(a.pessoaId), L = locais(); if (!p || !a.ini || !a.fim || a.fim < a.ini || a.status === "cancelada") return out;
    const outras = E.ausencias.filter(x => x.id !== a.id && x.pessoaId === a.pessoaId && x.status !== "cancelada" && x.ini <= a.fim && x.fim >= a.ini);
    if (outras.length) out.push("sobrepõe outra ausência da mesma pessoa (" + outras.map(x => br(x.ini) + " a " + br(x.fim)).join("; ") + ")");
    if (a.substitutoId) {
      if (a.substitutoId === a.pessoaId) out.push("o substituto é a própria pessoa");
      else { const s = E.ausencias.filter(x => x.pessoaId === a.substitutoId && conta(x) && x.ini <= a.fim && x.fim >= a.ini); if (s.length) out.push("o substituto, " + nome(a.substitutoId) + ", também estará fora entre " + br(s[0].ini > a.ini ? s[0].ini : a.ini) + " e " + br(s[0].fim < a.fim ? s[0].fim : a.fim)); }
    } else if (a.tipo === "ferias" || a.tipo === "recesso") out.push({ info: "sem substituto indicado para os processos" });
    /* picos e mínimo de pessoas trabalhando */
    const picos = [], falta = [], equipe = ativos().length;
    for (const d of C.lista(a.ini, a.fim)) {
      const fora = new Set(ausentesEm(d).filter(x => x.id !== a.id).map(x => x.pessoaId)); fora.add(a.pessoaId);
      if (fora.size >= E.cfg.pico) picos.push(d);
      if (E.cfg.min > 0 && C.util(d, L) && equipe - fora.size < E.cfg.min) falta.push(d);
    }
    if (picos.length) out.push(picos.length + (picos.length === 1 ? " dia" : " dias") + " de pico, com " + E.cfg.pico + " ou mais pessoas fora (a partir de " + br(picos[0]) + ")");
    if (falta.length) out.push("abaixo do mínimo de " + E.cfg.min + " pessoas trabalhando em " + falta.length + (falta.length === 1 ? " dia útil" : " dias úteis") + " (a partir de " + br(falta[0]) + ")");
    /* regras de férias */
    if (a.tipo === "ferias") {
      if (p.regime === "clt") {
        const v = C.inicioVedado(a.ini, L); if (v) out.push("início vedado: cai nos dois dias que antecedem " + v + " (CLT, art. 134, § 3º)");
        const ano = a.ini.slice(0, 4), per = E.ausencias.filter(x => x.pessoaId === a.pessoaId && x.tipo === "ferias" && x.status !== "cancelada" && x.id !== a.id && x.ini.slice(0, 4) === ano).map(x => C.diasCorridos(x.ini, x.fim)).concat([C.diasCorridos(a.ini, a.fim)]);
        C.fracionamento(per, p.direito).forEach(t => out.push(t + " em " + ano));
      }
      if (p.regime === "estagio") out.push({ info: "para estagiário, o descanso é o recesso de estágio (Lei 11.788/2008, art. 13); use o tipo Recesso de estágio" });
      const usados = diasNoAno(a.pessoaId, a.ini.slice(0, 4), a.id) + C.diasCorridos(a.ini, a.fim);
      if (p.direito && usados > p.direito) out.push("ultrapassa os " + p.direito + " dias de férias do ano (" + usados + " dias lançados em " + a.ini.slice(0, 4) + ")");
    }
    const rec = C.lista(a.ini, a.fim).some(d => C.infoDia(d, L).recesso);
    if (rec) out.push({ info: "coincide com o recesso forense (20/12 a 20/01), em que os prazos processuais ficam suspensos" });
    return out;
  }
  function diasNoAno(pid, ano, excluir) {
    let n = 0; const ini = ano + "-01-01", fim = ano + "-12-31";
    for (const a of E.ausencias) if (a.pessoaId === pid && (a.tipo === "ferias" || a.tipo === "recesso") && a.status !== "cancelada" && a.id !== excluir && a.ini <= fim && a.fim >= ini) n += C.diasCorridos(a.ini < ini ? ini : a.ini, a.fim > fim ? fim : a.fim);
    return n;
  }
  function aquisitivo(p) {
    if (!p.aquis) return "";
    const h = hoje(); let ini = p.aquis;
    while (C.soma(ini, 0) <= h) { const prox = (+ini.slice(0, 4) + 1) + ini.slice(4); if (prox > h) break; ini = prox; }
    if (ini > h) return "a partir de " + br(ini);
    const fim = C.soma((+ini.slice(0, 4) + 1) + ini.slice(4), -1);
    return br(ini) + " a " + br(fim);
  }

  /* ------------------------------------------------------------------ interface comum */
  function selectsPessoas() {
    const ops = ativos().sort((a, b) => a.nome.localeCompare(b.nome)).map(p => '<option value="' + p.id + '">' + esc(p.nome) + "</option>").join("");
    const todos = E.pessoas.slice().sort((a, b) => a.nome.localeCompare(b.nome)).map(p => '<option value="' + p.id + '">' + esc(p.nome) + (p.ativo === false ? " (inativo)" : "") + "</option>").join("");
    const v1 = $("#aPessoa").value, v2 = $("#aSubst").value, v3 = $("#fPessoa").value, v4 = $("#qPessoa").value;
    $("#aPessoa").innerHTML = ops || '<option value="">Cadastre a equipe primeiro</option>'; $("#aSubst").innerHTML = '<option value="">Sem substituto</option>' + ops;
    $("#fPessoa").innerHTML = '<option value="">Todas</option>' + todos; $("#qPessoa").innerHTML = '<option value="">Toda a equipe</option>' + todos;
    if (v1 && pessoa(v1)) $("#aPessoa").value = v1; if (v2 && pessoa(v2)) $("#aSubst").value = v2; if (v3) $("#fPessoa").value = v3; if (v4) $("#qPessoa").value = v4;
  }
  function tudo() { selectsPessoas(); kpis(); quadro(); linha(); tabelaAus(); tabelaEq(); calcForm(); $("#contAus").textContent = E.ausencias.filter(a => a.status !== "cancelada").length || ""; $("#contEq").textContent = ativos().length || ""; }
  const mudou = async () => { tudo(); await salvar(); };
  $("#abas").addEventListener("click", e => { const b = e.target.closest("[data-aba]"); if (!b) return; $$("#abas .aba").forEach(x => x.setAttribute("aria-selected", String(x === b))); $$(".painel").forEach(p => { p.hidden = p.id !== "p-" + b.dataset.aba; }); if (b.dataset.aba === "linha") { delete $("#gantt").dataset.pronto; gantt(); } });
  const irAba = a => $('#abas [data-aba="' + a + '"]').click();

  function kpis() {
    const h = hoje(), fora = new Set(ausentesEm(h).map(a => a.pessoaId)), em30 = C.soma(h, 30);
    const prox = E.ausencias.filter(a => conta(a) && a.ini > h && a.ini <= em30).length;
    const periodo = periodoQuadro(); let picos = 0; for (const d of C.lista(periodo.ini, periodo.fim)) if (new Set(ausentesEm(d).map(a => a.pessoaId)).size >= E.cfg.pico) picos++;
    const comAlerta = E.ausencias.filter(a => a.fim >= h && alertas(a).some(x => typeof x === "string")).length;
    const pend = E.ausencias.filter(a => a.status === "planejada" && a.fim >= h).length;
    $("#kpis").innerHTML = [["Equipe ativa", ativos().length], ["Fora hoje", fora.size + (fora.size ? ": " + [...fora].map(nome).map(n => n.split(" ")[0]).join(", ") : "")], ["Saídas nos próximos 30 dias", prox], ["Dias de pico no quadro", picos, picos > 0], ["Aguardando aprovação", pend, pend > 0], ["Lançamentos com alerta", comAlerta, comAlerta > 0]]
      .map(([r, v, al]) => '<div class="kpi' + (al ? " alerta" : "") + '"><small>' + r + "</small><b>" + esc(String(v)) + "</b></div>").join("");
  }

  /* ------------------------------------------------------------------ quadro mensal */
  function periodoQuadro() {
    const [a, m] = ($("#qIni").value || hoje().slice(0, 7)).split("-").map(Number), n = +$("#qMeses").value || 4;
    const ini = a + "-" + String(m).padStart(2, "0") + "-01", fimM = new Date(Date.UTC(a, m - 1 + n, 0));
    return { ini, fim: C.S(fimM), a, m, n };
  }
  function legenda() {
    $("#legenda").innerHTML = Object.entries(TIPOS).map(([k, [r, c]]) => '<span><i style="background:' + c + '"></i>' + r + "</span>").join("") +
      '<span><i style="background:var(--accent-soft);border:1px solid var(--accent)"></i>Fora no dia escolhido</span><span><i style="background:var(--surface-3)"></i>Fim de semana</span><span><i style="background:color-mix(in oklab,var(--info) 16%,var(--surface))"></i>Feriado nacional, local ou Carnaval</span><span><i style="box-shadow:inset 0 0 0 2px var(--pico)"></i>Pico de ausências</span>';
  }
  function quadro() {
    const P = periodoQuadro(), L = locais(), h = hoje(), filtro = $("#qPessoa").value;
    const foraSel = SEL ? new Set(ausentesEm(SEL).map(a => a.pessoaId)) : new Set();
    let html = "";
    for (let k = 0; k < P.n; k++) {
      const dt = new Date(Date.UTC(P.a, P.m - 1 + k, 1)), y = dt.getUTCFullYear(), mo = dt.getUTCMonth(), dias = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
      html += '<div class="mes"><h3>' + MESES[mo].replace(/^./, c => c.toUpperCase()) + " de " + y + '</h3><div class="grade7">' + ["D", "S", "T", "Q", "Q", "S", "S"].map(d => '<div class="cab">' + d + "</div>").join("") + '<div class="dia vazio"></div>'.repeat(dt.getUTCDay());
      for (let d = 1; d <= dias; d++) {
        const iso = y + "-" + String(mo + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0"), i = C.infoDia(iso, L);
        let aus = ausentesEm(iso); if (filtro) aus = aus.filter(a => a.pessoaId === filtro);
        const pessoas = new Set(ausentesEm(iso).map(a => a.pessoaId)).size;
        const cls = ["dia", i.fds ? "fds" : "", i.feriado ? "feriado" : i.facultativo ? "facultativo" : "", iso === h ? "hoje" : "", pessoas >= E.cfg.pico ? "pico" : "", iso === SEL ? "sel" : "", SEL && iso !== SEL && ausentesEm(iso).some(a => foraSel.has(a.pessoaId)) ? "fora" : ""].filter(Boolean).join(" ");
        const tit = [br(iso), i.feriado || i.facultativo || "", aus.length ? "Fora: " + aus.map(a => nome(a.pessoaId)).join(", ") : ""].filter(Boolean).join(" · ");
        html += '<button type="button" class="' + cls + '" data-dia="' + iso + '" title="' + esc(tit) + '"><span class="n">' + d + '</span><span class="pts">' + aus.slice(0, 8).map(a => '<i style="background:' + TIPOS[a.tipo][1] + '"></i>').join("") + "</span>" + (aus.length > 1 ? '<span class="qt">' + aus.length + " fora</span>" : "") + "</button>";
      }
      html += "</div></div>";
    }
    $("#meses").innerHTML = html;
    if (SEL) painelDia(SEL); else if (P.ini <= h && P.fim >= h) painelDia(h, true);
  }
  function painelDia(iso, automatico) {
    const i = C.infoDia(iso, locais()), aus = ausentesEm(iso), fora = new Set(aus.map(a => a.pessoaId));
    const trab = ativos().filter(p => !fora.has(p.id)).sort((a, b) => a.nome.localeCompare(b.nome));
    const [y, m, d] = iso.split("-").map(Number), dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    $("#painelDia").innerHTML = "<h3>" + DIAS[dow].replace(/^./, c => c.toUpperCase()) + ", " + d + " de " + MESES[m - 1] + " de " + y + "</h3>" +
      '<p class="pequeno mudo" style="margin:0 0 8px">' + [i.feriado ? "Feriado: " + esc(i.feriado) : "", i.facultativo ? "Ponto facultativo: " + esc(i.facultativo) : "", i.fds ? "Fim de semana" : "", i.recesso ? "Recesso forense" : "", automatico ? "hoje" : ""].filter(Boolean).join(" · ") + "</p>" +
      "<b>Fora (" + aus.length + ")</b>" + (aus.length ? "<ul>" + aus.map(a => '<li><i style="background:' + TIPOS[a.tipo][1] + '"></i><span><b>' + esc(nome(a.pessoaId)) + "</b> · " + esc(TIPOS[a.tipo][0].toLowerCase()) + (a.status === "planejada" ? " (planejada)" : "") + "<br><small>" + br(a.ini) + " a " + br(a.fim) + " · volta em " + br(retorno(a.fim)) + (a.substitutoId ? " · substituto: " + esc(nome(a.substitutoId)) : "") + "</small></span></li>").join("") + "</ul>" : '<p class="pequeno mudo">Ninguém fora.</p>') +
      "<b>Trabalhando (" + trab.length + ")</b>" + (trab.length ? "<ul>" + trab.map(p => '<li><i style="background:var(--ok)"></i><span>' + esc(p.nome) + " <small>" + esc(p.cargo || "") + "</small></span></li>").join("") + "</ul>" : '<p class="pequeno mudo">Ninguém trabalhando.</p>') +
      '<button type="button" class="btn sec peq" data-lancar="' + iso + '">Lançar ausência a partir deste dia</button>';
  }
  $("#meses").addEventListener("click", e => { const b = e.target.closest("[data-dia]"); if (!b) return; SEL = b.dataset.dia; quadro(); gantt(); });
  $("#painelDia").addEventListener("click", e => { const b = e.target.closest("[data-lancar]"); if (!b) return; novoForm(); $("#aIni").value = b.dataset.lancar; sincronizar("dias"); irAba("ausencias"); $("#aPessoa").focus(); });
  ["#qIni", "#qMeses", "#qPessoa"].forEach(s => $(s).addEventListener("change", () => { quadro(); linha(); kpis(); }));
  $$("[data-mover]").forEach(b => b.addEventListener("click", () => { const [a, m] = ($("#qIni").value || hoje().slice(0, 7)).split("-").map(Number), d = new Date(Date.UTC(a, m - 1 + +b.dataset.mover, 1)); $("#qIni").value = d.toISOString().slice(0, 7); quadro(); linha(); kpis(); }));
  $("#hojeBtn").onclick = () => { $("#qIni").value = hoje().slice(0, 7); SEL = hoje(); quadro(); linha(); kpis(); };

  /* ------------------------------------------------------------------ gráfico de Gantt */
  const DIAS_CURTO = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const ddmm = iso => iso.slice(8) + "/" + iso.slice(5, 7);
  const contagem = iso => new Set(ausentesEm(iso).map(a => a.pessoaId)).size;
  function relativo(a, h) {
    const dif = (x, y) => Math.round((C.D(x) - C.D(y)) / 864e5);
    if (a.ini > h) { const n = dif(a.ini, h); return n === 1 ? "sai amanhã" : "sai em " + n + " dias"; }
    if (a.fim >= h) { const r = retorno(a.fim), n = dif(r, h); return "fora agora; volta " + (n === 1 ? "amanhã" : "em " + n + " dias"); }
    const n = dif(h, a.fim); return "voltou há " + n + (n === 1 ? " dia" : " dias");
  }
  function diaSelecionado(P) { const h = hoje(); return SEL && SEL >= P.ini && SEL <= P.fim ? SEL : h >= P.ini && h <= P.fim ? h : P.ini; }
  function resumoDia(iso) {
    const aus = ausentesEm(iso), fora = [...new Set(aus.map(a => a.pessoaId))], trab = ativos().filter(p => !fora.includes(p.id)).map(p => p.nome.split(" ")[0]).sort();
    const i = C.infoDia(iso, locais()), lista = n => n.length > 1 ? n.slice(0, -1).join(", ") + " e " + n[n.length - 1] : n.join("");
    $("#gResumo").innerHTML = "<h3>" + DIAS_CURTO[i.dow] + ", " + br(iso) + (i.feriado ? ' <small class="mudo" style="font-size:13px;font-weight:500">· ' + esc(i.feriado) + "</small>" : i.facultativo ? ' <small class="mudo" style="font-size:13px;font-weight:500">· ' + esc(i.facultativo) + "</small>" : "") + "</h3>" +
      (fora.length ? '<div class="chips-fora">' + fora.map(id => { const a = aus.find(x => x.pessoaId === id); return "<span>" + esc(nome(id).split(" ").slice(0, 2).join(" ")) + "<small>volta " + ddmm(retorno(a.fim)) + "</small></span>"; }).join("") + "</div>" : "") +
      "<p>" + fora.length + " de " + ativos().length + " fora" + (trab.length ? " · Trabalhando: " + esc(lista(trab)) : " · ninguém trabalhando") + "</p>";
  }
  function gantt() {
    const box = $("#gantt"); if (!box) return;
    const P = periodoQuadro(), L = locais(), dias = C.lista(P.ini, P.fim), h = hoje(), sel = diaSelecionado(P);
    const estreito = innerWidth <= 640, NOME = estreito ? 130 : 190, DW = estreito ? 8 : 10, W = NOME + dias.length * DW + 96;
    const xd = iso => NOME + Math.round((C.D(iso) - C.D(P.ini)) / 864e5) * DW;
    $("#gDia").value = sel; $("#gDia").min = P.ini; $("#gDia").max = P.fim;
    resumoDia(sel);
    const vis = E.ausencias.filter(a => a.status !== "cancelada" && a.ini <= P.fim && a.fim >= P.ini);
    const foraSel = new Set(ausentesEm(sel).map(a => a.pessoaId));
    let ids = [...new Set(vis.slice().sort((a, b) => a.ini.localeCompare(b.ini)).map(a => a.pessoaId))];
    if ($("#gTodos").checked) ids = ids.concat(ativos().map(p => p.id).filter(id => !ids.includes(id)).sort((a, b) => nome(a).localeCompare(nome(b))));
    if ($("#qPessoa").value) ids = ids.filter(id => id === $("#qPessoa").value);
    const linhasH = 46 + ids.length * 70 + 92 + 30;
    let fundo = "";
    dias.forEach(d => { const i = C.infoDia(d, L); if (i.feriado || i.facultativo) fundo += '<div class="g-col fer" style="left:' + xd(d) + "px;width:" + DW + 'px" title="' + esc(br(d) + " · " + (i.feriado || i.facultativo)) + '"></div>'; else if (i.fds) fundo += '<div class="g-col fds" style="left:' + xd(d) + "px;width:" + DW + 'px"></div>'; });
    if (h >= P.ini && h <= P.fim) fundo += '<div class="g-linha-v hoje" style="left:' + (xd(h) + DW / 2) + 'px"></div>';
    fundo += '<div class="g-linha-v sel" style="left:' + (xd(sel) + DW / 2) + 'px"></div>';
    let cab = '<div class="g-cab"><div class="rot">Seg. de cada semana</div>';
    const hx = h >= P.ini && h <= P.fim ? xd(h) + DW / 2 : -999;
    dias.forEach((d, k) => { if (k === 0 || d.endsWith("-01")) cab += '<div class="g-mes" style="left:' + (Math.abs(xd(d) - hx) < 44 ? hx + 36 : xd(d)) + 'px">' + MESES[+d.slice(5, 7) - 1] + " " + d.slice(0, 4) + "</div>"; if (C.D(d).getUTCDay() === 1) cab += '<div class="g-seg" style="left:' + xd(d) + 'px">' + +d.slice(8) + "</div>"; });
    if (h >= P.ini && h <= P.fim) cab += '<div class="g-hoje-rot" style="left:' + (xd(h) + DW / 2) + 'px">hoje</div>';
    cab += "</div>";
    let linhas = "";
    for (const id of ids) {
      const minhas = vis.filter(a => a.pessoaId === id).sort((a, b) => a.ini.localeCompare(b.ini));
      const ref = minhas.find(a => a.ini <= sel && a.fim >= sel) || minhas.find(a => a.ini > h) || minhas[minhas.length - 1];
      linhas += '<div class="g-row"><div class="g-nome" title="' + esc(nome(id)) + '"><b>' + esc(nome(id)) + "</b>" + (ref ? "<small>" + ddmm(ref.ini) + " a " + ddmm(ref.fim) + " · <strong>" + C.diasCorridos(ref.ini, ref.fim) + " dias</strong></small><small>" + esc(relativo(ref, h)) + (minhas.length > 1 ? " · " + minhas.length + " períodos" : "") + "</small>" : "<small>sem ausência no período</small>") + "</div>";
      for (const a of minhas) {
        const ini = a.ini < P.ini ? P.ini : a.ini, fim = a.fim > P.fim ? P.fim : a.fim, l = xd(ini), w = C.diasCorridos(ini, fim) * DW;
        const escuro = conta(a) && a.ini <= sel && a.fim >= sel;
        linhas += '<div class="g-barra' + (escuro ? " sel" : "") + (a.status === "planejada" ? " plan" : "") + '" style="left:' + l + "px;width:" + w + 'px" title="' + esc(nome(id) + " · " + TIPOS[a.tipo][0] + " · " + br(a.ini) + " a " + br(a.fim) + " (" + C.diasCorridos(a.ini, a.fim) + " dias)" + (a.substitutoId ? " · substituto: " + nome(a.substitutoId) : "") + (a.status === "planejada" ? " · planejada" : "")) + '"></div>';
        linhas += '<div class="g-volta" style="left:' + (l + w) + 'px">volta ' + ddmm(retorno(a.fim)) + "</div>";
      }
      linhas += "</div>";
    }
    if (!ids.length) linhas = '<div class="g-row" style="height:60px"><div class="g-nome" style="width:auto;right:0;border:0"><small style="padding-top:12px">Nenhuma ausência no período. Lance as férias na aba Férias e ausências ou marque "Mostrar toda a equipe".</small></div></div>';
    /* histograma: pessoas fora por dia; o pico (o maior número do período) em amarelo */
    const cont = dias.map(contagem), max = Math.max(0, ...cont);
    let hist = '<div class="g-hist"><div class="g-nome"><b>Pessoas fora</b><small>por dia</small></div>';
    cont.forEach((n, k) => {
      if (!n) return; const d = dias[k], alt = Math.max(4, Math.round(n / Math.max(max, 1) * 62)), pico = n === max && max >= 2;
      hist += '<div class="g-h' + (pico ? " pico" : "") + (d === sel ? " sel" : "") + '" style="left:' + (xd(d) + 1) + "px;width:" + (DW - 2) + "px;height:" + alt + 'px" title="' + br(d) + ": " + n + (n === 1 ? " pessoa fora" : " pessoas fora") + '"></div>';
      const inicioPico = pico && (k === 0 || cont[k - 1] !== max);
      if (d === sel || inicioPico) hist += '<div class="g-hn" style="left:' + (xd(d) + DW / 2) + "px;bottom:" + (alt + 8) + 'px">' + n + "</div>";
    });
    hist += '<div class="g-dsel" style="left:' + (xd(sel) + DW / 2) + 'px">' + ddmm(sel) + "</div></div>";
    const rolagem = box.scrollLeft, primeira = !box.dataset.pronto;
    box.innerHTML = '<div class="g-in" style="width:' + W + "px;height:" + linhasH + 'px">' + fundo + cab + linhas + hist + '<div class="g-fundo"></div></div>';
    if (primeira) { box.dataset.pronto = "1"; box.scrollLeft = Math.max(0, xd(sel) - NOME - box.clientWidth / 3); } else box.scrollLeft = rolagem;
    box.dataset.ini = P.ini; box.dataset.nome = NOME; box.dataset.dw = DW;
  }
  function escolher(iso) {
    const P = periodoQuadro();
    if (iso < P.ini || iso > P.fim) { $("#qIni").value = iso.slice(0, 7); delete $("#gantt").dataset.pronto; }
    SEL = iso; quadro(); gantt(); kpis();
    const box = $("#gantt"), NOME = +box.dataset.nome, DW = +box.dataset.dw, x = NOME + Math.round((C.D(iso) - C.D(box.dataset.ini)) / 864e5) * DW;
    if (x - box.scrollLeft < NOME + 20 || x - box.scrollLeft > box.clientWidth - 60) box.scrollTo({ left: Math.max(0, x - NOME - box.clientWidth / 3), behavior: "smooth" });
  }
  $("#gantt").addEventListener("click", e => {
    const box = $("#gantt"), r = box.getBoundingClientRect(), NOME = +box.dataset.nome, DW = +box.dataset.dw;
    if (e.clientX - r.left < NOME) return;
    const px = e.clientX - r.left + box.scrollLeft - NOME, k = Math.floor(px / DW); if (k < 0) return;
    const iso = C.soma(box.dataset.ini, k), P = periodoQuadro(); if (iso > P.fim) return;
    escolher(iso);
  });
  $("#gantt").addEventListener("keydown", e => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault(); escolher(C.soma(diaSelecionado(periodoQuadro()), e.key === "ArrowLeft" ? -1 : 1)); });
  $$("[data-gdia]").forEach(b => b.addEventListener("click", () => escolher(C.soma(diaSelecionado(periodoQuadro()), +b.dataset.gdia))));
  $("#gDia").addEventListener("change", () => { if ($("#gDia").value) escolher($("#gDia").value); });
  $("#gHoje").onclick = () => escolher(hoje());
  $("#gPico").onclick = () => {
    const P = periodoQuadro(), dias = C.lista(P.ini, P.fim); let melhor = null, max = 0;
    for (const d of dias) { const n = contagem(d); if (n > max) { max = n; melhor = d; } }
    if (melhor) escolher(melhor); else window.HUB.toast("Ninguém fora no período do quadro.");
  };
  $("#gTodos").addEventListener("change", gantt);
  let tRes = 0; addEventListener("resize", () => { clearTimeout(tRes); tRes = setTimeout(() => { if (!$("#p-linha").hidden) gantt(); }, 150); });
  const linha = gantt;

  /* ------------------------------------------------------------------ formulário de ausência */
  $("#aTipo").innerHTML = Object.entries(TIPOS).map(([k, [r]]) => '<option value="' + k + '">' + r + "</option>").join("");
  $("#fTipo").innerHTML = '<option value="">Todos</option>' + $("#aTipo").innerHTML;
  function sincronizar(origem) {
    const ini = $("#aIni").value; if (!ini) { calcForm(); return; }
    if (origem === "fim" && $("#aFim").value) { if ($("#aFim").value < ini) $("#aFim").value = ini; $("#aDias").value = C.diasCorridos(ini, $("#aFim").value); }
    else { const n = Math.max(1, +$("#aDias").value || 1); $("#aFim").value = C.fimPorDias(ini, n); }
    calcForm();
  }
  $("#aIni").addEventListener("change", () => sincronizar("dias"));
  $("#aDias").addEventListener("input", () => sincronizar("dias"));
  $("#aFim").addEventListener("change", () => sincronizar("fim"));
  ["#aPessoa", "#aTipo", "#aSubst", "#aStatus"].forEach(s => $(s).addEventListener("change", calcForm));
  $("#aPessoa").addEventListener("change", () => { const p = pessoa($("#aPessoa").value); if (p && p.regime === "estagio" && $("#aTipo").value === "ferias" && !EDIT_A) $("#aTipo").value = "recesso"; calcForm(); });
  function rascunho() { return { id: EDIT_A || "__novo__", pessoaId: $("#aPessoa").value, tipo: $("#aTipo").value, ini: $("#aIni").value, fim: $("#aFim").value, substitutoId: $("#aSubst").value, status: $("#aStatus").value, obs: $("#aObs").value.trim(), aquisitivo: $("#aAquisitivo").value.trim() }; }
  function calcForm() {
    const a = rascunho();
    if (!a.ini || !a.fim || a.fim < a.ini) { $("#aCalc").textContent = ""; $("#aRetorno").value = ""; $("#aAvisos").innerHTML = ""; return; }
    const L = locais(), uteis = C.diasUteis(a.ini, a.fim, L), p = pessoa(a.pessoaId);
    $("#aRetorno").value = br(retorno(a.fim)) + " (" + DIAS[C.D(retorno(a.fim)).getUTCDay()] + ")";
    const ano = a.ini.slice(0, 4), usados = p ? diasNoAno(p.id, ano, EDIT_A) + (a.tipo === "ferias" || a.tipo === "recesso" ? C.diasCorridos(a.ini, a.fim) : 0) : 0;
    $("#aCalc").innerHTML = "<b>" + C.diasCorridos(a.ini, a.fim) + " dias corridos</b>, " + uteis + (uteis === 1 ? " dia útil" : " dias úteis") + " fora; retorno em " + br(retorno(a.fim)) + "." + (p && p.direito && (a.tipo === "ferias" || a.tipo === "recesso") ? " Com este lançamento, " + esc(p.nome.split(" ")[0]) + " soma " + usados + " de " + p.direito + " dias em " + ano + " (saldo de " + (p.direito - usados) + ")." : "");
    $("#aAvisos").innerHTML = alertas(a).map(x => typeof x === "string" ? "<li>" + esc(x) + "</li>" : '<li class="info">' + esc(x.info) + "</li>").join("");
  }
  function novoForm() { EDIT_A = null; $("#fAus").reset(); $("#aDias").value = 15; $("#aSalvar").textContent = "Lançar"; $("#aCancelar").hidden = true; $("#tituloForm").textContent = "Lançar férias ou ausência"; calcForm(); }
  $("#aCancelar").onclick = novoForm;
  $("#fAus").addEventListener("submit", async e => {
    e.preventDefault();
    const a = rascunho(); if (!a.pessoaId || !pessoa(a.pessoaId)) { window.HUB.toast("Cadastre a pessoa na aba Equipe antes de lançar."); irAba("equipe"); return; }
    if (!a.ini || !a.fim || a.fim < a.ini) { window.HUB.toast("Confira o início e o fim."); return; }
    const graves = alertas(a).filter(x => typeof x === "string" && /sobrepõe|vedado|própria pessoa/.test(x));
    if (graves.length && !confirm("Atenção:\n\n" + graves.join("\n") + "\n\nLançar mesmo assim?")) return;
    if (EDIT_A) { const i = E.ausencias.findIndex(x => x.id === EDIT_A); E.ausencias[i] = Object.assign(E.ausencias[i], a, { id: EDIT_A, alterado: Date.now() }); }
    else E.ausencias.push(Object.assign(a, { id: uid(), criado: Date.now() }));
    const nomeP = nome(a.pessoaId); novoForm(); await mudou(); window.HUB.toast("Lançado: " + nomeP + ", " + br(a.ini) + " a " + br(a.fim) + ".");
  });
  function tabelaAus() {
    const fp = $("#fPessoa").value, ft = $("#fTipo").value, fs = $("#fStatus").value, fa = $("#fAno").value;
    const anos = [...new Set(E.ausencias.flatMap(a => [a.ini.slice(0, 4), a.fim.slice(0, 4)]))].sort(); const va = $("#fAno").value;
    $("#fAno").innerHTML = '<option value="">Todos</option>' + anos.map(a => "<option>" + a + "</option>").join(""); if (va) $("#fAno").value = va;
    const l = E.ausencias.filter(a => (!fp || a.pessoaId === fp) && (!ft || a.tipo === ft) && (!fs || situacao(a)[0] === fs) && (!fa || a.ini.slice(0, 4) === fa || a.fim.slice(0, 4) === fa)).sort((a, b) => a.ini.localeCompare(b.ini));
    const L = locais();
    $("#tbAus").innerHTML = l.length ? l.map(a => { const s = situacao(a), al = alertas(a); return "<tr><td><b>" + esc(nome(a.pessoaId)) + '</b></td><td><span class="tag-t" style="background:' + TIPOS[a.tipo][1] + '">' + esc(TIPOS[a.tipo][0]) + "</span></td><td>" + br(a.ini) + " a " + br(a.fim) + '<br><small class="mudo">volta em ' + br(retorno(a.fim)) + "</small></td><td>" + C.diasCorridos(a.ini, a.fim) + ' corridos<br><small class="mudo">' + C.diasUteis(a.ini, a.fim, L) + " úteis</small></td><td>" + s[1] + "</td><td>" + (a.substitutoId ? esc(nome(a.substitutoId)) : '<span class="mudo">—</span>') + "</td><td>" + esc(a.obs || "") + (a.aquisitivo ? '<br><small class="mudo">Período aquisitivo: ' + esc(a.aquisitivo) + "</small>" : "") + (al.length ? '<ul class="alertas">' + al.map(x => typeof x === "string" ? "<li>" + esc(x) + "</li>" : '<li class="info">' + esc(x.info) + "</li>").join("") + "</ul>" : "") + '</td><td style="white-space:nowrap">' + (a.status === "planejada" ? '<button type="button" class="mini" data-aprovar="' + a.id + '">Aprovar</button> ' : "") + '<button type="button" class="mini" data-editar="' + a.id + '">Editar</button> <button type="button" class="mini perigo" data-excluir="' + a.id + '">Excluir</button></td></tr>'; }).join("") : '<tr><td colspan="8" class="mudo">Nenhuma ausência lançada' + (fp || ft || fs || fa ? " com esses filtros" : "") + ".</td></tr>";
  }
  ["#fPessoa", "#fTipo", "#fStatus", "#fAno"].forEach(s => $(s).addEventListener("change", tabelaAus));
  $("#tbAus").addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.excluir) { const a = E.ausencias.find(x => x.id === b.dataset.excluir); if (!confirm("Excluir a ausência de " + nome(a.pessoaId) + " (" + br(a.ini) + " a " + br(a.fim) + ")?")) return; E.ausencias = E.ausencias.filter(x => x.id !== a.id); await mudou(); }
    else if (b.dataset.aprovar) { const a = E.ausencias.find(x => x.id === b.dataset.aprovar); a.status = "aprovada"; await mudou(); }
    else if (b.dataset.editar) {
      const a = E.ausencias.find(x => x.id === b.dataset.editar); EDIT_A = a.id;
      if (pessoa(a.pessoaId) && pessoa(a.pessoaId).ativo === false) $("#aPessoa").insertAdjacentHTML("beforeend", '<option value="' + a.pessoaId + '">' + esc(nome(a.pessoaId)) + "</option>");
      $("#aPessoa").value = a.pessoaId; $("#aTipo").value = a.tipo; $("#aIni").value = a.ini; $("#aFim").value = a.fim; $("#aDias").value = C.diasCorridos(a.ini, a.fim); $("#aSubst").value = a.substitutoId || ""; $("#aStatus").value = a.status; $("#aObs").value = a.obs || ""; $("#aAquisitivo").value = a.aquisitivo || "";
      $("#aSalvar").textContent = "Salvar a alteração"; $("#aCancelar").hidden = false; $("#tituloForm").textContent = "Editar a ausência de " + nome(a.pessoaId); calcForm(); $("#fAus").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  /* ------------------------------------------------------------------ equipe */
  function novoPessoa() { EDIT_P = null; $("#fPes").reset(); $("#pDireito").value = 30; $("#pAtivo").checked = true; $("#pSalvar").textContent = "Incluir"; $("#pCancelar").hidden = true; $("#tituloPessoa").textContent = "Incluir pessoa na equipe"; }
  $("#pCancelar").onclick = novoPessoa;
  $("#pCargo").addEventListener("change", () => { const c = $("#pCargo").value; if (!EDIT_P) $("#pRegime").value = c === "Estagiário" ? "estagio" : /Sócio|associado/.test(c) ? "associado" : c === "Advogado" ? "clt" : $("#pRegime").value; });
  $("#fPes").addEventListener("submit", async e => {
    e.preventDefault();
    const nm = $("#pNome").value.trim().replace(/\s+/g, " "); if (!nm) return;
    if (!EDIT_P && E.pessoas.some(p => p.nome.toLowerCase() === nm.toLowerCase())) { window.HUB.toast("Essa pessoa já está cadastrada."); return; }
    const p = { nome: nm, cargo: $("#pCargo").value, regime: $("#pRegime").value, oab: $("#pOab").value.trim(), area: $("#pArea").value.trim(), email: $("#pEmail").value.trim(), direito: Math.max(0, +$("#pDireito").value || 0), aquis: $("#pAquis").value, limite: $("#pLimite").value, ativo: $("#pAtivo").checked };
    if (EDIT_P) Object.assign(pessoa(EDIT_P), p); else E.pessoas.push(Object.assign(p, { id: uid() }));
    novoPessoa(); await mudou(); window.HUB.toast("Equipe atualizada.");
  });
  function tabelaEq() {
    const h = hoje(), anos = [...new Set([h.slice(0, 4), String(+h.slice(0, 4) + 1)].concat(E.ausencias.map(a => a.ini.slice(0, 4))))].sort(), va = $("#eAno").value || h.slice(0, 4);
    $("#eAno").innerHTML = anos.map(a => "<option>" + a + "</option>").join(""); $("#eAno").value = anos.includes(va) ? va : h.slice(0, 4);
    const ano = $("#eAno").value;
    const l = E.pessoas.slice().sort((a, b) => (a.ativo === false) - (b.ativo === false) || a.nome.localeCompare(b.nome));
    $("#tbEq").innerHTML = l.length ? l.map(p => {
      const usados = diasNoAno(p.id, ano), saldo = (p.direito || 0) - usados, prox = E.ausencias.filter(a => a.pessoaId === p.id && conta(a) && a.fim >= h).sort((a, b) => a.ini.localeCompare(b.ini))[0];
      const al = [];
      if (p.limite) { const falta = Math.round((C.D(p.limite) - C.D(h)) / 864e5); if (falta < 0) al.push("prazo para gozar as férias vencido em " + br(p.limite) + (p.regime === "clt" ? " (pagamento em dobro, CLT, art. 137)" : "")); else if (falta <= 90 && saldo > 0) al.push("prazo para gozar as férias vence em " + falta + " dias (" + br(p.limite) + ")"); }
      if (saldo < 0) al.push("ultrapassa em " + -saldo + " dias o direito do ano");
      E.ausencias.filter(a => a.pessoaId === p.id && a.fim >= h).forEach(a => alertas(a).filter(x => typeof x === "string").forEach(x => al.push(br(a.ini) + ": " + x)));
      return "<tr" + (p.ativo === false ? ' style="opacity:.55"' : "") + "><td><b>" + esc(p.nome) + "</b>" + (p.oab ? '<br><small class="mudo">OAB ' + esc(p.oab) + "</small>" : "") + (p.email ? '<br><small class="mudo">' + esc(p.email) + "</small>" : "") + "</td><td>" + esc(p.cargo || "") + '<br><small class="mudo">' + esc(REGIME[p.regime] || "") + (p.area ? " · " + esc(p.area) : "") + (p.ativo === false ? " · inativo" : "") + "</small></td><td>" + (p.direito || 0) + " dias</td><td>" + usados + " dias</td><td><b" + (saldo < 0 ? ' style="color:var(--bad)"' : "") + ">" + saldo + "</b></td><td>" + (aquisitivo(p) || '<span class="mudo">—</span>') + "</td><td>" + (prox ? br(prox.ini) + " a " + br(prox.fim) + '<br><small class="mudo">' + esc(TIPOS[prox.tipo][0].toLowerCase()) + "</small>" : '<span class="mudo">nenhuma</span>') + "</td><td>" + (al.length ? '<ul class="alertas">' + al.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : '<span class="mudo">—</span>') + '</td><td style="white-space:nowrap"><button type="button" class="mini" data-pedit="' + p.id + '">Editar</button> <button type="button" class="mini perigo" data-pexcl="' + p.id + '">Excluir</button></td></tr>';
    }).join("") : '<tr><td colspan="9" class="mudo">Nenhuma pessoa cadastrada. Inclua a equipe acima ou importe uma lista em texto na aba Férias e ausências.</td></tr>';
  }
  $("#eAno").addEventListener("change", tabelaEq);
  $("#tbEq").addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.pexcl) {
      const p = pessoa(b.dataset.pexcl), n = E.ausencias.filter(a => a.pessoaId === p.id).length;
      if (!confirm("Excluir " + p.nome + (n ? " e as " + n + " ausências lançadas para essa pessoa" : "") + "? Para manter o histórico, prefira desmarcar \"Ativo na equipe\".")) return;
      E.pessoas = E.pessoas.filter(x => x.id !== p.id); E.ausencias = E.ausencias.filter(a => a.pessoaId !== p.id).map(a => a.substitutoId === p.id ? Object.assign(a, { substitutoId: "" }) : a); await mudou();
    } else if (b.dataset.pedit) {
      const p = pessoa(b.dataset.pedit); EDIT_P = p.id;
      $("#pNome").value = p.nome; $("#pCargo").value = p.cargo || "Advogado"; $("#pRegime").value = p.regime || "clt"; $("#pOab").value = p.oab || ""; $("#pArea").value = p.area || ""; $("#pEmail").value = p.email || ""; $("#pDireito").value = p.direito ?? 30; $("#pAquis").value = p.aquis || ""; $("#pLimite").value = p.limite || ""; $("#pAtivo").checked = p.ativo !== false;
      $("#pSalvar").textContent = "Salvar a alteração"; $("#pCancelar").hidden = false; $("#tituloPessoa").textContent = "Editar " + p.nome; $("#fPes").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  /* ------------------------------------------------------------------ lista em texto (formato do quadro original) */
  const isoDe = s => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s.trim()); if (!m) return ""; const a = m[3].length === 2 ? "20" + m[3] : m[3]; return a + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0"); };
  $("#importarLista").onclick = async () => {
    let n = 0, novos = 0; const erros = [];
    for (const l of $("#txtLista").value.split(/\n+/)) {
      const m = /^\s*([^:]+?)\s*:\s*(.+)$/.exec(l); if (!m) { if (l.trim()) erros.push(l.trim()); continue; }
      let p = E.pessoas.find(x => x.nome.toLowerCase() === m[1].trim().toLowerCase());
      if (!p) { p = { id: uid(), nome: m[1].trim(), cargo: "Advogado", regime: "clt", direito: 30, ativo: true }; E.pessoas.push(p); novos++; }
      for (const per of m[2].split(/[;,]/)) {
        const q = /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:a|até|-|–)\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/.exec(per); if (!q) { if (per.trim()) erros.push(m[1] + ": " + per.trim()); continue; }
        const ini = isoDe(q[1]), fim = isoDe(q[2]); if (!ini || !fim || fim < ini) { erros.push(m[1] + ": " + per.trim()); continue; }
        if (E.ausencias.some(a => a.pessoaId === p.id && a.ini === ini && a.fim === fim)) continue;
        E.ausencias.push({ id: uid(), pessoaId: p.id, tipo: p.regime === "estagio" ? "recesso" : "ferias", ini, fim, substitutoId: "", status: "aprovada", obs: "importado da lista em texto", criado: Date.now() }); n++;
      }
    }
    await mudou();
    $("#estLista").textContent = n + (n === 1 ? " período importado" : " períodos importados") + (novos ? ", " + novos + (novos === 1 ? " pessoa nova cadastrada" : " pessoas novas cadastradas") + " (confira cargo e vínculo na aba Equipe)" : "") + "." + (erros.length ? " Linhas não reconhecidas: " + erros.slice(0, 4).join(" | ") : "");
  };
  $("#gerarLista").onclick = () => {
    const por = {}; E.ausencias.filter(a => a.status !== "cancelada").sort((a, b) => a.ini.localeCompare(b.ini)).forEach(a => { (por[nome(a.pessoaId)] = por[nome(a.pessoaId)] || []).push(br(a.ini) + " a " + br(a.fim)); });
    $("#txtLista").value = Object.keys(por).sort().map(n => n + ": " + por[n].join("; ")).join("\n");
    $("#estLista").textContent = "Lista atual gerada; copie e envie à equipe.";
  };

  /* ------------------------------------------------------------------ configurações e dados */
  function cfgParaTela() { $("#cPico").value = E.cfg.pico; $("#cMin").value = E.cfg.min; $("#cPlanej").value = E.cfg.planejadas; $("#cLocais").value = E.cfg.locais; }
  ["#cPico", "#cMin", "#cPlanej", "#cLocais"].forEach(s => $(s).addEventListener("change", async () => { E.cfg.pico = Math.max(1, +$("#cPico").value || 2); E.cfg.min = Math.max(0, +$("#cMin").value || 0); E.cfg.planejadas = $("#cPlanej").value; E.cfg.locais = $("#cLocais").value; await mudou(); $("#estDados").textContent = "Configurações salvas."; }));
  const semAcento = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function baixar(blob, nomeArq) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = semAcento(nomeArq); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000); }
  const carregarXlsx = () => window.XLSX ? Promise.resolve() : new Promise((ok, falha) => { const s = document.createElement("script"); s.src = "../vendor/xlsx/xlsx.full.min.js"; s.onload = ok; s.onerror = () => { s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"; s.onerror = () => falha(new Error("Não foi possível carregar o gerador de planilhas.")); }; document.head.appendChild(s); });
  $("#xlsx").onclick = async () => {
    try {
      await carregarXlsx(); const X = window.XLSX, wb = X.utils.book_new(), L = locais(), P = periodoQuadro();
      const aus = [["Pessoa", "Cargo", "Vínculo", "Tipo", "Início", "Fim", "Retorno", "Dias corridos", "Dias úteis", "Situação", "Substituto", "Período aquisitivo", "Observações", "Alertas"]].concat(E.ausencias.slice().sort((a, b) => a.ini.localeCompare(b.ini)).map(a => { const p = pessoa(a.pessoaId) || {}; return [p.nome || "", p.cargo || "", REGIME[p.regime] || "", TIPOS[a.tipo][0], br(a.ini), br(a.fim), br(retorno(a.fim)), C.diasCorridos(a.ini, a.fim), C.diasUteis(a.ini, a.fim, L), situacao(a)[1], a.substitutoId ? nome(a.substitutoId) : "", a.aquisitivo || "", a.obs || "", alertas(a).map(x => typeof x === "string" ? x : x.info).join("; ")]; }));
      const w1 = X.utils.aoa_to_sheet(aus); w1["!cols"] = [26, 16, 14, 18, 11, 11, 11, 8, 8, 11, 22, 18, 30, 60].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, w1, "Ausências");
      const ano = hoje().slice(0, 4);
      const eq = [["Nome", "Cargo", "Vínculo", "OAB", "Núcleo", "E-mail", "Dias por ano", "Férias e recesso em " + ano, "Saldo " + ano, "Período aquisitivo vigente", "Prazo para gozar", "Ativo"]].concat(E.pessoas.map(p => [p.nome, p.cargo || "", REGIME[p.regime] || "", p.oab || "", p.area || "", p.email || "", p.direito || 0, diasNoAno(p.id, ano), (p.direito || 0) - diasNoAno(p.id, ano), aquisitivo(p), br(p.limite || ""), p.ativo === false ? "não" : "sim"]));
      const w2 = X.utils.aoa_to_sheet(eq); w2["!cols"] = [26, 16, 14, 14, 14, 26, 10, 14, 10, 24, 12, 6].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, w2, "Equipe");
      const esc2 = [["Data", "Dia", "Feriado ou ponto facultativo", "Fora", "Quantos fora", "Trabalhando", "Pico"]].concat(C.lista(P.ini, P.fim).map(d => { const i = C.infoDia(d, L), f = ausentesEm(d), fora = new Set(f.map(a => a.pessoaId)); return [br(d), DIAS[i.dow], i.feriado || i.facultativo || "", f.map(a => nome(a.pessoaId) + " (" + TIPOS[a.tipo][0].toLowerCase() + ")").join(", "), fora.size, ativos().filter(p => !fora.has(p.id)).map(p => p.nome).join(", "), fora.size >= E.cfg.pico ? "sim" : ""]; }));
      const w3 = X.utils.aoa_to_sheet(esc2); w3["!cols"] = [11, 14, 30, 50, 8, 60, 6].map(w => ({ wch: w })); X.utils.book_append_sheet(wb, w3, "Escala diária");
      baixar(new Blob([X.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "Ferias da equipe - " + hoje() + ".xlsx");
      $("#estDados").textContent = "Planilha gerada com as ausências, a equipe e a escala diária do período do quadro.";
    } catch (e) { $("#estDados").textContent = e.message || String(e); }
  };
  $("#ics").onclick = () => {
    const ics = s => String(s || "").replace(/\\/g, "\\\\").replace(/[,;]/g, m => "\\" + m).replace(/\n/g, "\\n"), d8 = iso => iso.replace(/-/g, "");
    const agora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const ev = E.ausencias.filter(a => a.status !== "cancelada").map(a => ["BEGIN:VEVENT", "UID:" + a.id + "@hub-tpc-ferias", "DTSTAMP:" + agora, "DTSTART;VALUE=DATE:" + d8(a.ini), "DTEND;VALUE=DATE:" + d8(C.soma(a.fim, 1)), "SUMMARY:" + ics(TIPOS[a.tipo][0] + ": " + nome(a.pessoaId) + (a.status === "planejada" ? " (planejada)" : "")), "DESCRIPTION:" + ics("Retorno em " + br(retorno(a.fim)) + (a.substitutoId ? ". Substituto: " + nome(a.substitutoId) : "") + (a.obs ? ". " + a.obs : "")), "TRANSP:TRANSPARENT", "END:VEVENT"].join("\r\n"));
    baixar(new Blob(["BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//TPC Advogados//HUB Ferias//PT\r\nCALSCALE:GREGORIAN\r\nX-WR-CALNAME:Férias da equipe\r\n" + ev.join("\r\n") + "\r\nEND:VCALENDAR\r\n"], { type: "text/calendar" }), "Ferias da equipe.ics");
    $("#estDados").textContent = ev.length + " ausências exportadas; abra o arquivo no Outlook ou importe-o no Google Agenda.";
  };
  $("#backup").onclick = () => { baixar(new Blob([JSON.stringify(Object.assign({ app: "hub-ferias", gerado: new Date().toISOString() }, E), null, 1)], { type: "application/json" }), "Ferias da equipe - copia " + hoje() + ".json"); $("#estDados").textContent = "Cópia de segurança baixada. Ela não é cifrada: guarde-a em local de acesso restrito."; };
  $("#restaurarBtn").onclick = () => $("#restaurar").click();
  $("#restaurar").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try {
      const o = JSON.parse(await f.text()); if (!Array.isArray(o.pessoas) || !Array.isArray(o.ausencias)) throw new Error("arquivo sem a escala de férias");
      if (!confirm("Substituir a escala deste navegador pela da cópia (" + o.pessoas.length + " pessoas, " + o.ausencias.length + " ausências)?")) return;
      E = Object.assign(PADRAO(), { pessoas: o.pessoas, ausencias: o.ausencias, cfg: Object.assign(PADRAO().cfg, o.cfg || {}) }); cfgParaTela(); await mudou(); $("#estDados").textContent = "Cópia restaurada.";
    } catch (err) { $("#estDados").textContent = "Não foi possível restaurar: " + (err.message || err); }
  };
  $("#apagarTudo").onclick = async () => { if (!confirm("Apagar toda a escala e a equipe deste navegador? Baixe antes a cópia de segurança, se quiser guardar.")) return; E = PADRAO(); cfgParaTela(); SEL = null; await mudou(); $("#estDados").textContent = "Dados apagados."; };

  /* ------------------------------------------------------------------ início */
  (async () => {
    await carregar();
    $("#qIni").value = hoje().slice(0, 7); cfgParaTela(); legenda(); novoForm(); novoPessoa(); tudo();
    if (!E.pessoas.length) irAba("equipe");
    window.FERIAS = { get E() { return E; }, alertas, diasNoAno, tudo };
  })();
})();
