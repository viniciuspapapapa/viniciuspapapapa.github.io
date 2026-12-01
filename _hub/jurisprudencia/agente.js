/* Agente de jurisprudência: o Claude pesquisa na web, restrito aos domínios oficiais dos tribunais marcados (.jus.br),
   abre cada página que pretende citar e devolve os acórdãos com a ementa copiada da página. A página confere o que veio:
   só aceita link https do próprio tribunal e marca como conferida a ementa encontrada no texto da página que o agente
   efetivamente abriu. A chave da API fica só neste navegador, como nas demais ferramentas do HUB; vão à Anthropic apenas
   a expressão pesquisada, os tribunais e o período. */
import Anthropic from "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.1.0/+esm";

const $ = s => document.querySelector(s);
const K = "hub_claude_chave", KM = "juris_agente_modelo";
const ler = k => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } };
const gravar = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* indisponível */ } };
if (ler(K)) { $("#chave").value = ler(K); $("#lembrarChave").checked = true; }
if (ler(KM)) $("#modelo").value = ler(KM);
$("#lembrarChave").onchange = e => gravar(K, e.target.checked ? $("#chave").value.trim() : "");
$("#chave").oninput = () => { if ($("#lembrarChave").checked) gravar(K, $("#chave").value.trim()); };
$("#modelo").onchange = () => gravar(KM, $("#modelo").value);

/* domínio oficial de cada tribunal (os subdomínios entram junto) */
const DOMINIO = { stf: "stf.jus.br", stj: "stj.jus.br", stm: "stm.jus.br", tse: "tse.jus.br", tst: "tst.jus.br", tjdft: "tjdft.jus.br" };
const dominio = t => DOMINIO[t] || (/^tj[a-z]{2}$/.test(t) ? t + ".jus.br" : "");
const NOMES = { stf: "Supremo Tribunal Federal", stj: "Superior Tribunal de Justiça", stm: "Superior Tribunal Militar", tse: "Tribunal Superior Eleitoral", tst: "Tribunal Superior do Trabalho" };
const nomeDe = t => NOMES[t] || t.toUpperCase();

const SISTEMA = `Você é um agente de pesquisa de jurisprudência para um escritório de advocacia criminal brasileiro. Sua tarefa é encontrar acórdãos reais, publicados nos portais oficiais dos tribunais indicados, que tratem do tema pesquisado, e devolver os dados copiados das páginas oficiais.

Método:
1. Para cada tribunal, use a pesquisa na web com formulações variadas do tema (sinônimos, termos técnicos, dispositivo legal, classe processual usual em matéria penal, como HC, RHC, AgRg, REsp, apelação criminal), procurando páginas de acórdão, ementa, espelho ou inteiro teor do próprio tribunal.
2. Abra com a ferramenta de leitura cada página que pretende citar e copie a ementa literalmente, como está na página, sem resumir, corrigir, traduzir ou completar.
3. Nunca invente número de processo, classe, relator, órgão julgador, data, ementa ou link. Se um dado não estiver na página que você abriu, deixe o campo vazio.
4. Inclua apenas acórdãos cuja página você efetivamente abriu e que sejam do tribunal pedido. Notícias, informativos e decisões monocráticas não entram como acórdão; se forem a única fonte encontrada, mencione-os em "observacao".
5. Respeite o período informado, quando houver, e prefira os julgados mais recentes e mais pertinentes ao tema.
6. Escreva em português, sem travessões.

Responda ao final somente com um objeto JSON, sem texto antes ou depois, no formato:
{"resultados":[{"tribunal":"sigla em minúsculas, como stj","acordaos":[{"numero":"classe e número, como AgRg no HC 123.456/MG","classe":"","orgao":"órgão julgador","relator":"","julgamento":"dd/mm/aaaa","publicacao":"dd/mm/aaaa","ementa":"texto literal da ementa","link":"endereço https da página oficial que você abriu"}],"observacao":"uma frase sobre a pesquisa neste tribunal, sobretudo quando nada foi encontrado"}]}`;

/* textos que a pesquisa realmente percorreu: endereços buscados e lidos, e o texto das páginas lidas */
function vasculhar(blocos) {
  const lidos = new Map(), vistos = new Set();
  const andar = (o, dentroLeitura) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(x => andar(x, dentroLeitura)); return; }
    const leitura = dentroLeitura || /fetch/.test(String(o.type || ""));
    if (typeof o.url === "string") {
      vistos.add(o.url);
      if (leitura) {
        let txt = "";
        const fonte = o.content && o.content.source;
        if (fonte && typeof fonte.data === "string" && fonte.type !== "base64") txt = fonte.data;
        else if (typeof o.text === "string") txt = o.text;
        if (txt || !lidos.has(o.url)) lidos.set(o.url, (lidos.get(o.url) || "") + txt);
      }
    }
    for (const [k, v] of Object.entries(o)) {
      if (k !== "url" && typeof v === "object") andar(v, leitura);
      else if (typeof v === "string" && k !== "encrypted_content" && /https:\/\//.test(v)) (v.match(/https:\/\/[^\s"'<>)\]]+/g) || []).forEach(u => vistos.add(u.replace(/[.,;]+$/, "")));
    }
  };
  /* só os resultados devolvidos pelas ferramentas; os pedidos do próprio modelo (server_tool_use) não contam */
  blocos.filter(b => !/^(text|thinking|redacted_thinking|server_tool_use)$/.test(b.type)).forEach(b => andar(b, false));
  return { lidos, vistos };
}
const semMarca = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const urlBase = u => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, "") + x.search; } catch (e) { return String(u || ""); } };
function oficial(u, trib) {
  try { const x = new URL(u), d = dominio(trib); return x.protocol === "https:" && !!d && (x.hostname === d || x.hostname.endsWith("." + d)) ? x.href : ""; } catch (e) { return ""; }
}
/* a ementa conta como conferida quando um trecho dela aparece no texto da página lida */
function conferir(ementa, texto) {
  const e = semMarca(ementa), t = semMarca(texto); if (!e || !t) return false;
  const pal = e.split(" ");
  for (const ini of [0, Math.floor(pal.length / 3), Math.floor(pal.length * 2 / 3)]) {
    const trecho = pal.slice(ini, ini + 14).join(" ");
    if (trecho.split(" ").length >= 8 && t.includes(trecho)) return true;
  }
  return false;
}
function extrairJson(txt) {
  const s = String(txt || "").replace(/```(?:json)?/g, ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { return null; }
}

async function buscar({ expressao, descricao, tribunais, de, ate, limite, progresso }) {
  const chave = $("#chave").value.trim();
  if (!chave) { $("#chave").focus(); throw new Error("Informe a chave da API da Anthropic, logo abaixo, para a busca ao vivo pelo agente."); }
  const tribs = tribunais.filter(dominio), n = Math.min(Math.max(+limite || 5, 1), 5);
  if (!tribs.length) throw new Error("Escolha ao menos um tribunal.");
  const cli = new Anthropic({ apiKey: chave, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 10 * 60 * 1000 });
  const dominios = tribs.map(dominio);
  const tools = [
    { type: "web_search_20260209", name: "web_search", max_uses: 3 * tribs.length + 2, allowed_domains: dominios },
    { type: "web_fetch_20260209", name: "web_fetch", max_uses: (n + 1) * tribs.length + 2, allowed_domains: dominios, max_content_tokens: 6000 }
  ];
  const pedido = "Tema da pesquisa, na sintaxe de operadores do STJ (e, ou, não, adj, prox, $ para truncamento, aspas para expressão exata): " + expressao +
    "\nLeitura da expressão: " + descricao +
    "\nTribunais e domínios oficiais: " + tribs.map(t => nomeDe(t) + " (" + dominio(t) + ")").join("; ") +
    "\nAté " + n + " acórdãos por tribunal." + (de || ate ? "\nPeríodo de julgamento: " + (de ? "desde " + de.split("-").reverse().join("/") : "") + (de && ate ? " " : "") + (ate ? "até " + ate.split("-").reverse().join("/") : "") + "." : "");
  const mensagens = [{ role: "user", content: pedido }];
  const todos = []; let final = null;
  for (let volta = 0; volta < 5; volta++) {
    progresso && progresso(volta ? "O agente continua a leitura dos portais…" : "O agente está pesquisando nos portais oficiais dos tribunais…");
    const r = await cli.messages.create({ model: $("#modelo").value, max_tokens: 16000, thinking: { type: "adaptive" }, system: SISTEMA, tools, messages: mensagens });
    todos.push(...r.content);
    if (r.stop_reason === "refusal") throw new Error("o modelo recusou esta pesquisa");
    if (r.stop_reason === "pause_turn") { mensagens.push({ role: "assistant", content: r.content }); continue; }
    final = r; break;
  }
  if (!final) throw new Error("A pesquisa não terminou a tempo; tente com menos tribunais.");
  const texto = final.content.filter(b => b.type === "text").map(b => b.text).join("");
  const dados = extrairJson(texto);
  if (!dados || !Array.isArray(dados.resultados)) throw new Error("O agente não devolveu a lista no formato esperado. Tente novamente.");
  const { lidos, vistos } = vasculhar(todos);
  const lidosBase = new Map([...lidos].map(([u, t]) => [urlBase(u), t])), vistosBase = new Set([...vistos].map(urlBase));
  return tribs.map(t => {
    const bloco = dados.resultados.find(x => String(x.tribunal || "").toLowerCase() === t) || { acordaos: [] };
    const acordaos = [], vistosNum = new Set();
    for (const a of (Array.isArray(bloco.acordaos) ? bloco.acordaos : [])) {
      const link = oficial(a.link, t), ementa = String(a.ementa || "").replace(/\s+/g, " ").trim();
      if (!link || ementa.length < 40) continue;
      const k = semMarca(a.numero) + "|" + semMarca(ementa).slice(0, 80); if (vistosNum.has(k)) continue; vistosNum.add(k);
      const base = urlBase(link), lido = lidosBase.has(base), conferida = lido && conferir(ementa, lidosBase.get(base));
      if (!lido && !vistosBase.has(base)) continue; /* link que não saiu da pesquisa nem da leitura: descartado */
      acordaos.push({ tribunal: t, numero: String(a.numero || "").trim() || "Acórdão sem número informado", classe: String(a.classe || ""), relator: String(a.relator || ""), orgao: String(a.orgao || ""), julgamento: String(a.julgamento || ""), publicacao: String(a.publicacao || ""), ementa, link,
        conferencia: conferida ? "ementa conferida na página oficial" : lido ? "página oficial aberta pelo agente; confira a ementa" : "link oficial localizado na pesquisa; ementa não conferida" });
    }
    const vazio = !acordaos.length;
    return { tribunal: t, nome: nomeDe(t), acordaos, qualificados: [], aviso: vazio ? (String(bloco.observacao || "").trim() || "O agente não localizou acórdão deste tribunal com página oficial acessível para o tema.") : "" };
  });
}
window.JURIS_AGENTE = { buscar };
