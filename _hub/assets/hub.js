/* Utilidades comuns do HUB: tema, toast e escape de HTML. */
(function () {
  "use strict";
  const CHAVE = "hub_tema";
  function aplicar(t) {
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
    else document.documentElement.removeAttribute("data-theme");
  }
  try { aplicar(localStorage.getItem(CHAVE)); } catch (e) { /* armazenamento indisponível */ }
  function atual() {
    const t = document.documentElement.getAttribute("data-theme");
    if (t) return t;
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  window.HUB = {
    alternarTema() {
      const novo = atual() === "dark" ? "light" : "dark";
      aplicar(novo);
      try { localStorage.setItem(CHAVE, novo); } catch (e) { /* ignora */ }
      document.querySelectorAll("[data-tema-icone]").forEach(el => el.textContent = novo === "dark" ? "☀" : "☾");
    },
    iconeTema() { return atual() === "dark" ? "☀" : "☾"; },
    esc(s) {
      return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
    sair() {
      try { sessionStorage.removeItem("hub_chave"); localStorage.removeItem("hub_chave"); } catch (e) { /* ignora */ }
      location.href = "/hub/login/";
    },
    toast(msg, ms) {
      let el = document.getElementById("hub-toast");
      if (!el) { el = document.createElement("div"); el.id = "hub-toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
      el.textContent = msg; el.classList.add("on");
      clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("on"), ms || 2600);
    }
  };
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-tema-icone]").forEach(el => el.textContent = window.HUB.iconeTema());
  });

  /* O login guarda a senha com o usuário fixo "HUB Criminal TPC". Nos navegadores que salvaram a senha, o
     preenchimento automático cola esse usuário no primeiro campo de texto das páginas (por exemplo, a busca da
     ferramenta de PDF, que deixava de listar as ferramentas). Aqui os campos recusam o preenchimento e, se o
     navegador insistir, o valor é apagado e o campo avisa a página da mudança. */
  const USUARIO_LOGIN = "HUB Criminal TPC";
  function limparAutofill() {
    if (/\/login\/?$/.test(location.pathname)) return;
    document.querySelectorAll('input:not([type]), input[type="text"], input[type="search"], input[type="email"]').forEach(el => {
      if (!el.hasAttribute("autocomplete")) el.setAttribute("autocomplete", "off");
      if (el.value.trim() === USUARIO_LOGIN) {
        el.value = "";
        el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  }
  const vigiarAutofill = () => { limparAutofill(); [150, 600, 1500, 3000].forEach(ms => setTimeout(limparAutofill, ms)); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", vigiarAutofill); else vigiarAutofill();
  window.addEventListener("pageshow", vigiarAutofill);
  document.addEventListener("input", e => { const el = e.target; if (el && el.tagName === "INPUT" && el.type !== "password" && el.value.trim() === USUARIO_LOGIN) setTimeout(limparAutofill, 0); }, true);
})();

/* Movimento e navegação do HUB (sistema visual 3.0). Só apresentação: não lê nem altera dados das ferramentas.
   Entrada da página, cabeçalho que reage à rolagem, luz que acompanha o ponteiro nos cartões, indicador deslizante das
   abas, contagem animada dos indicadores dos painéis, padrão visual dos gráficos (Chart.js) e a busca rápida Ctrl+K. */
(function () {
  "use strict";
  const raiz = document.documentElement;
  const reduz = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const pronto = fn => { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn); else fn(); };
  const css = (nome, padrao) => (getComputedStyle(raiz).getPropertyValue(nome).trim() || padrao);

  /* 1. Entrada da página: as seções sobem em sequência só na abertura */
  if (!reduz) { raiz.classList.add("od-entrada"); setTimeout(() => raiz.classList.remove("od-entrada"), 1400); }

  /* 2. Cabeçalho: sombra suave depois de rolar */
  let quadroRol = 0;
  const aoRolar = () => { if (quadroRol) return; quadroRol = requestAnimationFrame(() => { quadroRol = 0; const t = document.querySelector(".topo"); if (t) t.classList.toggle("rolou", scrollY > 6); }); };
  addEventListener("scroll", aoRolar, { passive: true });

  /* 3. Luz que acompanha o ponteiro nos cartões */
  let cartaoLuz = null;
  document.addEventListener("pointermove", e => {
    if (e.pointerType && e.pointerType !== "mouse") return;
    const c = e.target && e.target.closest ? e.target.closest(".card") : null;
    if (cartaoLuz && cartaoLuz !== c) { cartaoLuz.style.removeProperty("--mx"); cartaoLuz.style.removeProperty("--my"); }
    cartaoLuz = c;
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", (e.clientX - r.left).toFixed(0) + "px");
    c.style.setProperty("--my", (e.clientY - r.top).toFixed(0) + "px");
  }, { passive: true });

  /* 4. Abas: indicador que desliza até a aba escolhida */
  const posicionarAbas = lista => {
    const sel = lista.querySelector(':scope > [aria-selected="true"]');
    let ind = lista.querySelector(":scope > .aba-ind");
    if (!sel || sel.offsetParent === null) { if (ind) ind.style.opacity = "0"; return; }
    if (!ind) { ind = document.createElement("span"); ind.className = "aba-ind"; ind.setAttribute("aria-hidden", "true"); lista.appendChild(ind); lista.classList.add("com-ind"); }
    const primeira = !ind.dataset.pos;
    if (primeira) ind.style.transition = "none";
    ind.style.opacity = "1";
    ind.style.width = sel.offsetWidth + "px";
    ind.style.transform = "translateX(" + sel.offsetLeft + "px)";
    ind.dataset.pos = "1";
    if (primeira) { void ind.offsetWidth; ind.style.transition = ""; }
  };
  const todasAbas = () => document.querySelectorAll(".abas").forEach(posicionarAbas);

  /* 5. Indicadores: entrada com mola e contagem do valor anterior ao novo */
  const ALVOS = ".kpi b, .kpi .v, .numero b, .selo .linha b";
  const CARTOES = ".kpis > *, .numeros > *";
  const ultimo = new Map(), vistos = new WeakSet(), cartoesVistos = new Set();
  const RE_NUM = /^([^\d-]*?)(-?\d{1,3}(?:\.\d{3})+|-?\d+)(,\d+)?([^\d]*)$/;
  const chaveDe = el => { const c = el.closest(".kpi, .numero, .linha"); const r = c && c.querySelector("small, .rot, span, .r"); return (location.pathname + "|" + (r ? r.textContent.trim() : "") + "|" + (c && c.parentNode ? Array.prototype.indexOf.call(c.parentNode.children, c) : 0)); };
  function contar(el) {
    if (vistos.has(el)) return; vistos.add(el);
    if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) return;
    const txt = el.textContent.trim(), m = RE_NUM.exec(txt); if (!m) return;
    const dec = m[3] ? m[3].length - 1 : 0, alvo = parseFloat(m[2].replace(/\./g, "") + (m[3] ? "." + m[3].slice(1) : ""));
    if (!isFinite(alvo)) return;
    const k = chaveDe(el), de = ultimo.has(k) ? ultimo.get(k) : 0; ultimo.set(k, alvo);
    if (reduz || de === alvo || Math.abs(alvo) > 1e12) return;
    const milhar = /\./.test(m[2]) || Math.abs(alvo) >= 10000;
    const fmt = v => m[1] + (milhar ? v.toLocaleString("pt-BR", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : (dec ? v.toFixed(dec).replace(".", ",") : String(Math.round(v)))) + m[4];
    const no = el.firstChild, t0 = performance.now(), dur = 720;
    let escrito = no.nodeValue;
    const passo = agora => {
      if (no.nodeValue !== escrito || !no.parentNode) return; /* a página mudou o valor: para a animação */
      const p = Math.min(1, (agora - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      escrito = no.nodeValue = p >= 1 ? txt : fmt(de + (alvo - de) * e);
      if (p < 1) requestAnimationFrame(passo);
    };
    escrito = no.nodeValue = fmt(de);
    requestAnimationFrame(passo);
  }
  function examinar(raizBusca) {
    if (!raizBusca.querySelectorAll) return;
    raizBusca.querySelectorAll(ALVOS).forEach(contar);
    if (raizBusca.matches && raizBusca.matches(ALVOS)) contar(raizBusca);
    if (reduz) return;
    raizBusca.querySelectorAll(CARTOES).forEach(c => {
      const k = location.pathname + "|" + c.textContent.replace(/[\d.,%]+/g, "#").trim().slice(0, 60);
      if (cartoesVistos.has(k)) return; cartoesVistos.add(k);
      c.classList.add("od-novo"); c.addEventListener("animationend", () => c.classList.remove("od-novo"), { once: true });
    });
  }

  /* 6. Gráficos: padrão visual comum, aplicado quando o Chart.js é carregado (cores próprias de cada gráfico são mantidas) */
  function estilizarGraficos(C) {
    if (!C || !C.defaults || C.__hubEstilo) return; C.__hubEstilo = true;
    try {
      const d = C.defaults, tinta = css("--ink-3", "#666"), linha = css("--line", "#ddd"), fundo = css("--ink", "#222"), texto = css("--on-ink", "#fff");
      d.font.family = css("--sans", "Inter, system-ui, sans-serif"); d.font.size = 12;
      d.color = tinta; d.borderColor = linha;
      if (d.animation && typeof d.animation === "object") { d.animation.duration = reduz ? 0 : 760; d.animation.easing = "easeOutQuart"; }
      if (d.transitions && d.transitions.active && d.transitions.active.animation) d.transitions.active.animation.duration = reduz ? 0 : 220;
      const tt = d.plugins && d.plugins.tooltip;
      if (tt) Object.assign(tt, { backgroundColor: fundo, titleColor: texto, bodyColor: texto, footerColor: texto, borderColor: "transparent", borderWidth: 0, cornerRadius: 10, padding: 10, boxPadding: 5, usePointStyle: true, caretSize: 6, titleFont: { weight: "600" } });
      const lg = d.plugins && d.plugins.legend;
      if (lg && lg.labels) Object.assign(lg.labels, { usePointStyle: true, pointStyle: "circle", boxWidth: 8, boxHeight: 8, padding: 14 });
      const el = d.elements || {};
      if (el.bar) { el.bar.borderRadius = 6; el.bar.borderSkipped = "start"; }
      if (el.arc) { el.arc.borderWidth = 2; el.arc.borderColor = css("--surface", "#fff"); el.arc.hoverOffset = 10; }
      if (el.point) { el.point.hoverRadius = 6; el.point.hoverBorderWidth = 2; }
      if (el.line) { el.line.borderWidth = 2.25; el.line.tension = 0.32; el.line.borderCapStyle = "round"; }
      if (d.scale && d.scale.grid) { d.scale.grid.color = linha; d.scale.grid.tickColor = "transparent"; }
      if (d.scale && d.scale.border) d.scale.border.display = false;
    } catch (e) { /* versão do Chart.js sem estas opções */ }
  }
  if (window.Chart) estilizarGraficos(window.Chart);
  else {
    try {
      let guardado;
      Object.defineProperty(window, "Chart", { configurable: true, enumerable: true, get: () => guardado, set: v => { guardado = v; estilizarGraficos(v); } });
    } catch (e) { /* propriedade já definida */ }
  }

  /* 7. Busca rápida Ctrl+K: a lista vem da página inicial, guardada neste navegador quando ela é aberta */
  const CH_LISTA = "hub_ferramentas";
  function guardarLista() {
    const fs = document.querySelectorAll("a.ferr[href]"); if (!fs.length) return;
    const base = location.pathname.replace(/[^/]*$/, "");
    const lista = Array.prototype.map.call(fs, a => { const sec = a.closest(".categoria"); return { n: (a.querySelector(".num") || {}).textContent || "", t: (a.querySelector("h3") || {}).textContent || "", d: ((a.querySelector("p") || {}).textContent || "").slice(0, 160), c: sec ? (sec.querySelector("h2") || {}).textContent || "" : "", h: new URL(a.getAttribute("href"), location.origin + base).pathname }; });
    try { localStorage.setItem(CH_LISTA, JSON.stringify(lista)); } catch (e) { /* ignora */ }
  }
  function lerLista() { try { return JSON.parse(localStorage.getItem(CH_LISTA) || "[]"); } catch (e) { return []; } }
  const semAcento = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let paleta = null;
  function abrirPaleta() {
    if (paleta) return;
    const lista = lerLista(), esc = window.HUB.esc, antes = document.activeElement;
    const fundo = document.createElement("div"); fundo.className = "od-paleta-fundo";
    fundo.innerHTML = '<div class="od-paleta" role="dialog" aria-modal="true" aria-label="Ir para uma ferramenta"><input type="search" placeholder="Ir para uma ferramenta…" aria-label="Ir para uma ferramenta" autocomplete="off" spellcheck="false"><ul role="listbox"></ul><div class="pe"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div></div>';
    document.body.appendChild(fundo); paleta = fundo;
    const campo = fundo.querySelector("input"), ul = fundo.querySelector("ul");
    let itens = [], sel = 0;
    const desenhar = () => {
      const q = semAcento(campo.value).trim().split(/\s+/).filter(Boolean);
      itens = [{ n: "⌂", t: "Página inicial do HUB", c: "", d: "", h: "/hub/" }].concat(lista).filter(f => q.every(p => semAcento(f.n + " " + f.t + " " + f.c + " " + f.d).indexOf(p) >= 0))
        .map((f, i) => ({ f, i, r: q.length && q.every(p => semAcento(f.n + " " + f.t).indexOf(p) >= 0) ? 0 : 1 })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.f);
      sel = Math.min(sel, Math.max(0, itens.length - 1));
      ul.innerHTML = itens.length ? itens.map((f, i) => '<li><a role="option" href="' + esc(f.h) + '" aria-selected="' + (i === sel) + '"><span class="n">' + esc(f.n) + '</span><span class="t">' + esc(f.t) + '</span><span class="c">' + esc(f.c) + "</span></a></li>").join("") : '<li class="vazio">' + (lista.length ? "Nenhuma ferramenta corresponde à busca." : "Abra a página inicial do HUB uma vez para carregar a lista de ferramentas.") + "</li>";
    };
    const marcar = () => { ul.querySelectorAll("a").forEach((a, i) => a.setAttribute("aria-selected", String(i === sel))); const a = ul.querySelectorAll("a")[sel]; if (a) a.scrollIntoView({ block: "nearest" }); };
    const fechar = () => { fundo.remove(); paleta = null; if (antes && antes.focus) antes.focus(); };
    campo.addEventListener("input", () => { sel = 0; desenhar(); });
    campo.addEventListener("keydown", e => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(itens.length - 1, sel + 1); marcar(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); marcar(); }
      else if (e.key === "Enter") { e.preventDefault(); const f = itens[sel]; if (f) location.href = f.h; }
      else if (e.key === "Escape") { e.preventDefault(); fechar(); }
    });
    ul.addEventListener("mousemove", e => { const a = e.target.closest("a"); if (!a) return; const i = Array.prototype.indexOf.call(ul.querySelectorAll("a"), a); if (i >= 0 && i !== sel) { sel = i; marcar(); } });
    fundo.addEventListener("mousedown", e => { if (e.target === fundo) fechar(); });
    desenhar(); campo.focus();
  }
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "k" || e.key === "K") && document.querySelector(".topo-in")) { e.preventDefault(); if (paleta) paleta.remove(), paleta = null; else abrirPaleta(); }
  });

  pronto(() => {
    guardarLista();
    const topo = document.querySelector(".topo-in"), tema = topo && topo.querySelector(".btn-icone");
    if (topo && tema && !topo.querySelector(".od-atalho")) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "od-atalho"; b.title = "Ir para uma ferramenta (Ctrl+K)"; b.setAttribute("aria-label", "Ir para uma ferramenta");
      b.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>Ir para…</span><kbd>' + (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl") + " K</kbd>";
      b.addEventListener("click", abrirPaleta);
      topo.insertBefore(b, tema);
    }
    aoRolar(); todasAbas(); examinar(document);
    /* acompanha as mudanças feitas pelas ferramentas: abas que trocam, painéis e indicadores redesenhados */
    let pendente = false; const novos = new Set();
    new MutationObserver(lista => {
      lista.forEach(m => {
        if (m.type === "attributes") { const l = m.target.parentNode; if (l && l.classList && l.classList.contains("abas")) novos.add(l); }
        else m.addedNodes.forEach(n => { if (n.nodeType === 1 && n.tagName !== "TR" && n.tagName !== "OPTION" && !n.classList.contains("aba-ind")) novos.add(n); });
      });
      if (pendente) return; pendente = true;
      requestAnimationFrame(() => {
        pendente = false;
        novos.forEach(n => { if (n.classList.contains("abas")) posicionarAbas(n); else { examinar(n); if (n.querySelectorAll) n.querySelectorAll(".abas").forEach(posicionarAbas); const pai = n.closest && n.closest(".abas"); if (pai) posicionarAbas(pai); } });
        novos.clear();
      });
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-selected"] });
    let tRes = 0; addEventListener("resize", () => { clearTimeout(tRes); tRes = setTimeout(todasAbas, 120); }, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(todasAbas);
    /* painéis que passam a ser exibidos (hidden retirado) podem conter abas ainda sem posição */
    new MutationObserver(ms => ms.forEach(m => { if (!m.target.hidden && m.target.querySelectorAll) requestAnimationFrame(() => m.target.querySelectorAll(".abas").forEach(posicionarAbas)); })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  });
})();
