/* Triagem das publicações pelo Claude (opcional): tipo de ato, providência, prazo e urgência. Vai à Anthropic apenas o
   texto público de cada publicação e os dados do processo; a chave fica no navegador, como nas demais ferramentas. */
import Anthropic from "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.1.0/+esm";
const $ = s => document.querySelector(s);
const K = "hub_claude_chave";
const ler = () => { try { return localStorage.getItem(K) || ""; } catch (e) { return ""; } };
const gravar = v => { try { if (v) localStorage.setItem(K, v); else localStorage.removeItem(K); } catch (e) { /* indisponível */ } };
if (ler()) { $("#chave").value = ler(); $("#lembrarChave").checked = true; }
$("#lembrarChave").onchange = e => gravar(e.target.checked ? $("#chave").value.trim() : "");
$("#chave").oninput = () => { if ($("#lembrarChave").checked) gravar($("#chave").value.trim()); };

const SISTEMA = `Você faz a triagem de publicações do Diário de Justiça Eletrônico Nacional para um escritório de advocacia criminal e empresarial brasileiro. Para cada publicação recebida, identifique: o ato publicado (por exemplo: intimação para apresentar resposta à acusação, sentença condenatória, acórdão, despacho de mero expediente, designação de audiência, pauta de julgamento, edital); a providência que o advogado deve tomar, em uma frase objetiva no imperativo; o prazo, com a quantidade de dias, a forma de contagem e o fundamento legal quando o texto ou a lei permitirem identificá-lo, ou "sem prazo" quando não houver providência com prazo; a urgência (alta, média ou baixa); e um resumo de até duas frases. Use apenas o que está no texto e na legislação; não invente datas nem números. Escreva em português formal, sem travessões. Responda somente com um array JSON, um objeto por publicação, com as chaves "id", "ato", "providencia", "prazo", "urgencia" e "resumo".`;

$("#triar").onclick = async () => {
  const pub = window.PUB, chave = $("#chave").value.trim(), est = t => { $("#iaEstado").textContent = t; };
  if (!chave) { $("#chave").focus(); est("Informe a chave da API da Anthropic."); return; }
  const pend = pub.todos().filter(c => !c.ia && c.status !== "tratada");
  if (!pend.length) { est("Todas as publicações abertas já têm triagem."); return; }
  $("#triar").disabled = true;
  try {
    const cli = new Anthropic({ apiKey: chave, dangerouslyAllowBrowser: true, maxRetries: 3 });
    let feitas = 0;
    for (let i = 0; i < pend.length; i += 12) {
      const lote = pend.slice(i, i + 12);
      est("Triagem pelo Claude: " + feitas + " de " + pend.length + "…");
      const corpo = lote.map(c => ({ id: c.id, processo: c.numFmt, tribunal: c.trib, orgao: c.orgao, classe: c.classe, tipo: c.tipo, disponibilizacao: c.disp, texto: (c.texto || "").slice(0, 3500) }));
      const r = await cli.messages.create({ model: $("#modelo").value, max_tokens: 6000, system: SISTEMA, messages: [{ role: "user", content: JSON.stringify(corpo) }] });
      if (r.stop_reason === "refusal") throw new Error("o modelo recusou a triagem deste lote");
      const txt = r.content.filter(b => b.type === "text").map(b => b.text).join("").replace(/^```(?:json)?\s*|\s*```$/g, "");
      let arr = []; try { arr = JSON.parse(txt.slice(txt.indexOf("["), txt.lastIndexOf("]") + 1)); } catch (e) { arr = []; }
      arr.forEach(o => { const c = pub.S.itens[o.id]; if (c) c.ia = { ato: o.ato || "", providencia: o.providencia || "", prazo: o.prazo || "", urgencia: o.urgencia || "", resumo: o.resumo || "", modelo: $("#modelo").value }; });
      feitas += lote.length; pub.salvar(); pub.render();
    }
    est("Triagem concluída: " + feitas + (feitas === 1 ? " publicação." : " publicações.") + " Confira cada providência e prazo no processo.");
  } catch (e) { est("Não foi possível concluir a triagem: " + (e && e.message || e)); }
  finally { $("#triar").disabled = false; }
};
