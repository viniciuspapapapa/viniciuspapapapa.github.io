/* Análise opcional do material pelo Claude: resumo dos fatos, cronologia dos fatos narrados (pela data em que
   ocorreram), classificação de cada documento, pontos relevantes e pendências a pedir ao cliente. Vão à Anthropic só
   as mensagens, as transcrições e os textos extraídos (e, se marcado, miniaturas das fotos); a chave fica no navegador. */
import Anthropic from "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.1.0/+esm";

const $ = s => document.querySelector(s), esc = s => window.HUB.esc(s);
const K = "hub_claude_chave";
const ler = () => { try { return localStorage.getItem(K) || ""; } catch (e) { return ""; } };
const gravar = v => { try { if (v) localStorage.setItem(K, v); else localStorage.removeItem(K); } catch (e) { /* indisponível */ } };
if (ler()) { $("#chave").value = ler(); $("#lembrarChave").checked = true; }
$("#lembrarChave").onchange = e => gravar(e.target.checked ? $("#chave").value.trim() : "");
$("#chave").oninput = () => { if ($("#lembrarChave").checked) gravar($("#chave").value.trim()); };

const SISTEMA = `Você auxilia advogados criminalistas brasileiros a organizar o material que um cliente enviou pelo WhatsApp: mensagens, transcrições automáticas de áudios e vídeos, textos extraídos de documentos e de fotos (OCR) e, às vezes, imagens. Analise com rigor e sem inventar: use apenas o que está no material, indique incerteza quando houver e não presuma culpa ou inocência.

Entregue:
1. "resumo": dois a quatro parágrafos objetivos sobre o que o cliente relata, quem são as pessoas envolvidas e o que os documentos mostram.
2. "fatos": a cronologia dos fatos narrados, ordenada pela data em que os fatos ocorreram (que pode ser diferente da data de envio da mensagem). Cada fato com "data" (como consta no material: dd/mm/aaaa, mês/ano ou "data não informada"), "descricao" e "fontes" (lista de referências como "Doc. 03" ou "mensagem de 14/03/2026 10:22").
3. "documentos": para cada documento numerado, "doc" (número inteiro), "categoria" (por exemplo: boletim de ocorrência, contrato, comprovante de pagamento, extrato bancário, print de conversa, fotografia do local, documento pessoal, laudo, intimação, decisão judicial, nota fiscal, relato em áudio, vídeo do fato, outro) e "descricao" (uma ou duas frases sobre o conteúdo e a relevância para o caso).
4. "pontos": pontos relevantes para a atuação do advogado, como contradições, datas sensíveis, valores, possíveis provas e riscos.
5. "pendencias": documentos, informações ou esclarecimentos que convém pedir ao cliente, cada um em uma frase objetiva.

Escreva em português formal, sem travessões. Transcrições automáticas podem trazer erros de nomes e números: quando um dado parecer duvidoso, diga isso. Responda somente com um objeto JSON com as chaves "resumo", "fatos", "documentos", "pontos" e "pendencias".`;

function material(Z, W) {
  const linhas = [], LIM = 170000; let total = 0;
  for (const it of Z.itens) {
    if (it.tipo === "sistema") continue;
    let l = "[" + it.data + " " + it.hora + "] " + (it.autor || "sem autor") + ": ";
    if (W.ehMidia(it)) {
      l += "[Doc. " + String(it.doc).padStart(2, "0") + " · " + (W.ROT[it.tipo] || "Arquivo") + " · " + it.arquivo + (it.duracao ? " · " + W.mmss(it.duracao) : "") + "]" + (it.texto ? " Legenda: " + it.texto : "");
      if (it.transcricao) l += "\n  Transcrição automática: " + it.transcricao.slice(0, 4000);
      if (it.extraido) l += "\n  Texto extraído" + (it.tipo === "imagem" ? " da imagem (OCR)" : "") + ": " + it.extraido.slice(0, 2500);
    } else l += W.ROT[it.tipo] && it.tipo !== "texto_msg" ? "(" + W.ROT[it.tipo] + ") " + (it.texto || "") : it.texto;
    if (total + l.length > LIM) { linhas.push("[material truncado por tamanho: " + (Z.itens.length - linhas.length) + " itens restantes não enviados]"); break; }
    linhas.push(l); total += l.length;
  }
  return linhas.join("\n");
}

$("#analisar").onclick = async () => {
  const W = window.ZAP, Z = W && W.Z, est = t => { $("#iaEstado").textContent = t; };
  if (!Z || !Z.itens.length) { est("Abra antes a conversa exportada."); return; }
  const chave = $("#chave").value.trim(); if (!chave) { $("#chave").focus(); est("Informe a chave da API da Anthropic."); return; }
  const pend = Z.itens.filter(i => W.ehMidia(i) && i.estado === "pendente").length;
  if (pend && !confirm(pend + " arquivo(s) ainda estão em leitura ou transcrição e serão analisados sem esse texto. Continuar?")) return;
  $("#analisar").disabled = true;
  try {
    const conteudo = [];
    if ($("#enviarFotos").checked) {
      const fotos = Z.itens.filter(i => i.tipo === "imagem").slice(0, 40);
      for (const it of fotos) {
        est("Preparando as miniaturas das fotos…");
        const m = await W.miniaturaJpeg(it, 768, 0.7); if (!m) continue;
        let s = ""; for (let i = 0; i < m.bytes.length; i += 32768) s += String.fromCharCode.apply(null, m.bytes.subarray(i, i + 32768));
        conteudo.push({ type: "text", text: "Imagem do Doc. " + String(it.doc).padStart(2, "0") + " (" + it.data + " " + it.hora + "):" });
        conteudo.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: btoa(s) } });
      }
    }
    conteudo.push({ type: "text", text: "Conversa: " + ($("#identificacao").value || Z.nome) + "\nParticipantes: " + Z.autores.join(", ") + "\n\nMaterial em ordem de envio:\n" + material(Z, W) });
    est("O Claude está analisando o material; pode levar alguns minutos…");
    const cli = new Anthropic({ apiKey: chave, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 10 * 60 * 1000 });
    const r = await cli.messages.create({ model: $("#modelo").value, max_tokens: 16000, thinking: { type: "adaptive" }, system: SISTEMA, messages: [{ role: "user", content: conteudo }] });
    if (r.stop_reason === "refusal") throw new Error("o modelo recusou a análise deste material");
    const txt = r.content.filter(b => b.type === "text").map(b => b.text).join("").replace(/```(?:json)?/g, "");
    let d; try { d = JSON.parse(txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1)); } catch (e) { throw new Error(r.stop_reason === "max_tokens" ? "a resposta ficou longa demais; tente com o Sonnet ou sem as miniaturas" : "a resposta não veio no formato esperado"); }
    const arr = v => Array.isArray(v) ? v : [];
    const a = { modelo: $("#modelo").value, quando: new Date().toLocaleString("pt-BR"), resumo: String(d.resumo || ""), fatos: arr(d.fatos).map(f => ({ data: String(f.data || ""), descricao: String(f.descricao || ""), fontes: arr(f.fontes).map(String) })).filter(f => f.descricao),
      pontos: arr(d.pontos).map(String).filter(Boolean), pendencias: arr(d.pendencias).map(String).filter(Boolean), porDoc: {} };
    arr(d.documentos).forEach(x => { const n = parseInt(String(x.doc).replace(/\D/g, ""), 10); if (n) a.porDoc[n] = { categoria: String(x.categoria || ""), descricao: String(x.descricao || "") }; });
    Z.analise = a; mostrar(a); W.redesenhar();
    est("Análise concluída em " + a.quando + ". As classificações aparecem na cronologia e entram nas entregas.");
  } catch (e) {
    est(e && e.status === 401 ? "A chave da API da Anthropic foi recusada." : e && e.status === 429 ? "Limite de uso da API atingido; aguarde um minuto." : "Não foi possível concluir a análise: " + (e && e.message || e));
  } finally { $("#analisar").disabled = false; }
};
function mostrar(a) {
  const lista = l => l.length ? "<ul>" + l.map(x => "<li>" + esc(x) + "</li>").join("") + "</ul>" : '<p class="pequeno mudo">Nada apontado.</p>';
  $("#analise").innerHTML = "<h3>Resumo</h3>" + a.resumo.split(/\n+/).filter(Boolean).map(p => "<p>" + esc(p) + "</p>").join("") +
    "<h3>Cronologia dos fatos narrados</h3>" + (a.fatos.length ? '<table class="t"><thead><tr><th>Data do fato</th><th>Fato</th><th>Fontes</th></tr></thead><tbody>' + a.fatos.map(f => "<tr><td>" + esc(f.data) + "</td><td>" + esc(f.descricao) + "</td><td>" + esc(f.fontes.join(", ")) + "</td></tr>").join("") + "</tbody></table>" : '<p class="pequeno mudo">Sem fatos datados.</p>') +
    "<h3>Pontos relevantes</h3>" + lista(a.pontos) + "<h3>Pendências a solicitar ao cliente</h3>" + lista(a.pendencias) +
    '<p class="pequeno mudo">Análise gerada pelo Claude (' + esc(a.modelo) + ") em " + esc(a.quando) + "; confira cada ponto no material original.</p>";
}
