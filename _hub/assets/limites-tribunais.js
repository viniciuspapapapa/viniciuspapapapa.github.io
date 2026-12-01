/* Limites de tamanho de arquivo do peticionamento eletrônico nos tribunais brasileiros, para dividir PDFs antes do
   protocolo (Ferramentas de PDF e Organizador de documentos). Levantamento feito em 01/12/2026 nas páginas oficiais
   dos tribunais e, onde não havia página oficial atual, em fontes secundárias (marcadas "conferir"). Os tribunais
   mudam esses limites sem alterar todos os manuais; a tela de envio de cada sistema é sempre a referência final.

   O divisor mede o arquivo realmente gerado (pdf-lib) e procura, a partir de cada ponto, o maior bloco que cabe no
   limite (avanço exponencial e busca binária). Com "blocos", mantém juntos os documentos (capa e páginas) sempre que
   couberem, e só divide por páginas o documento que, sozinho, passa do limite. */
(function (root) {
  "use strict";
  const LISTA = [
    { id: "minimo", grupo: "Universal", nome: "Menor limite encontrado (aceito em todos os sistemas pesquisados)", sistema: "", mb: 1.5, extra: "Use quando não souber o sistema ou quando o mesmo arquivo servir a vários tribunais.", fonte: "Limite do PJe do TJMG, o menor entre os pesquisados", url: "https://www.tjmg.jus.br/portal-tjmg/acoes-e-programas/gestao-de-primeira/processo-judicial-eletronico-fluxo-unificado-civel/anexar-arquivosno-pje.htm" },
    { id: "stf", grupo: "Tribunais superiores", nome: "STF", sistema: "Peticionamento eletrônico", mb: 10, extra: "PDF de até 10 MB por arquivo assinado.", fonte: "Perguntas frequentes do portal do STF (Resolução STF 427/2010)", url: "https://portal.stf.jus.br/textos/verTexto.asp?servico=processoFAQV2&pagina=faqv2" },
    { id: "stj", grupo: "Tribunais superiores", nome: "STJ", sistema: "Central do Processo Eletrônico", mb: 10, extra: "Até 30 arquivos ou 300 MB por peticionamento; o excedente segue em petição incidental.", fonte: "Central de Ajuda do STJ, Central do Processo Eletrônico", url: "https://centraldeajuda.stj.jus.br/cat_perguntas/central-do-processo-eletronico/" },
    { id: "pjejt", grupo: "Tribunais superiores", nome: "TST e TRTs", sistema: "PJe-JT", mb: 10, extra: "Petição inicial em PDF/A; áudio e vídeo até 200 MB.", fonte: "Ato Conjunto TST.CSJT.GP.SG.SETIC 48/2021", url: "https://trt15.jus.br/pje/peticionamento" },
    { id: "trf1", grupo: "Justiça Federal", nome: "TRF1", sistema: "PJe", mb: 20, extra: "Até 40 arquivos por peticionamento.", fonte: "Perguntas frequentes do PJe do TRF1", url: "https://www.trf1.jus.br/trf1/pje/perguntas-frequentes" },
    { id: "trf2", grupo: "Justiça Federal", nome: "TRF2", sistema: "eproc", mb: 11, extra: "PDF e imagens até 11 MB.", fonte: "Carta de serviços da JFRJ, peticionamento eletrônico", url: "https://www.trf2.jus.br/jfrj/carta-de-servicos/peticionamento-eletronico" },
    { id: "trf3", grupo: "Justiça Federal", nome: "TRF3", sistema: "PJe", mb: 10, extra: "", fonte: "Perguntas frequentes do PJe do TRF3", url: "https://www.trf3.jus.br/pje/perguntas-frequentes-faq" },
    { id: "trf4", grupo: "Justiça Federal", nome: "TRF4", sistema: "eproc", mb: 10, extra: "Página antiga do TRF4 ainda cita 3 MB.", fonte: "Tutoriais do eproc do TRF4, peticionamento", url: "https://tutoriaiseproc.trf4.jus.br/?page_id=33", conferir: true },
    { id: "trf5", grupo: "Justiça Federal", nome: "TRF5", sistema: "PJe", mb: 5, extra: "Sem página oficial atual localizada.", fonte: "Fonte secundária", url: "", conferir: true },
    { id: "trf6", grupo: "Justiça Federal", nome: "TRF6", sistema: "eproc", mb: 11, extra: "Sem página oficial atual localizada; padrão do eproc.", fonte: "Fonte secundária", url: "", conferir: true },
    { id: "tjmg-pje", grupo: "Justiça estadual", nome: "TJMG", sistema: "PJe", mb: 1.5, extra: "Outras páginas do TJMG citam 3 MB e 5 MB; a página oficial mais recente indica 1,5 MB.", fonte: "TJMG, Anexar arquivos no PJe", url: "https://www.tjmg.jus.br/portal-tjmg/acoes-e-programas/gestao-de-primeira/processo-judicial-eletronico-fluxo-unificado-civel/anexar-arquivosno-pje.htm", conferir: true },
    { id: "tjmg-eproc", grupo: "Justiça estadual", nome: "TJMG", sistema: "eproc", mb: 40, extra: "Áudio e vídeo até 70 MB.", fonte: "TJMG, Manual do Jus Postulandi do eproc (março de 2026)", url: "https://www.tjmg.jus.br/data/files/E0/62/88/B6/4BC9D91097A339D99208CCA8/Manual%20do%20Jus%20Postulandi%20-%20Mar%2026.pdf", conferir: true },
    { id: "tjsp-esaj", grupo: "Justiça estadual", nome: "TJSP", sistema: "e-SAJ", mb: 30, extra: "Também 300 KB por página e 80 MB por petição; divida também pelo número de páginas se for preciso.", fonte: "TJSP, manual de petição inicial do e-SAJ", url: "https://www.tjsp.jus.br/download/spi/downloads/passopasso3.pdf" },
    { id: "tjsp-eproc", grupo: "Justiça estadual", nome: "TJSP", sistema: "eproc", mb: 11, extra: "Áudio e vídeo até 250 MB.", fonte: "TJSP, manuais do eproc (novembro de 2025 e abril de 2026)", url: "https://www.tjsp.jus.br/download/EPROC/ManuaisPublicoExterno/1-4%20-%20EPROC%20CARTORIOS%20EXTRAJUD%20-%20Prazos%20e%20peticionamento_19-11-2025.pdf" },
    { id: "tjrj", grupo: "Justiça estadual", nome: "TJRJ", sistema: "PJe e peticionamento eletrônico", mb: 6, extra: "", fonte: "TJRJ, manual da petição eletrônica intercorrente", url: "https://www.tjrj.jus.br/documents/10136/133823279/Manual-do-Usuario-Peticao-Eletronica-Intercorrente-PETLET-v.1.6.pdf" },
    { id: "tjrs", grupo: "Justiça estadual", nome: "TJRS", sistema: "eproc", mb: 11, extra: "Sem página oficial atual localizada; padrão do eproc.", fonte: "Fonte secundária", url: "", conferir: true },
    { id: "tjsc", grupo: "Justiça estadual", nome: "TJSC", sistema: "eproc", mb: 11, extra: "", fonte: "TJSC, perguntas frequentes do eproc", url: "https://www.tjsc.jus.br/web/processo-eletronico-eproc/perguntas-frequentes" },
    { id: "tjpr", grupo: "Justiça estadual", nome: "TJPR", sistema: "Projudi", mb: 4, extra: "", fonte: "Fonte secundária (referência oficial de 2019)", url: "", conferir: true },
    { id: "tjgo", grupo: "Justiça estadual", nome: "TJGO", sistema: "Projudi", mb: 12, extra: "Entre 4 MB e 12 MB, só com média de até 2 MB por página.", fonte: "Fonte secundária", url: "", conferir: true },
    { id: "tjdft", grupo: "Justiça estadual", nome: "TJDFT", sistema: "PJe", mb: 10, extra: "", fonte: "TJDFT, perguntas frequentes do PJe", url: "https://www.tjdft.jus.br/informacoes/perguntas-mais-frequentes/processo-judicial-eletronico-pje" },
    { id: "tjce", grupo: "Justiça estadual", nome: "TJCE", sistema: "PJe", mb: 3.6, extra: "", fonte: "TJCE, dúvidas frequentes do PJe", url: "https://www.tjce.jus.br/pje/duvidas-frequentes/", conferir: true },
    { id: "tjba", grupo: "Justiça estadual", nome: "TJBA", sistema: "Projudi", mb: 5, extra: "", fonte: "TJBA, manual do novo assinador do Projudi", url: "https://www.tjba.jus.br/portal/wp-content/uploads/2017/10/manual_projudi_novoassinador.pdf", conferir: true }
  ];
  const CONSULTA = "01/12/2026";
  /* folga de 3% sobre o MB decimal, para a assinatura digital e para sistemas que contam 1 MB como 1.000.000 bytes */
  const alvoBytes = mb => Math.floor(mb * 1e6 * 0.97);
  const fmtMb = mb => String(mb).replace(".", ",") + " MB";
  const rotulo = t => t.nome + (t.sistema ? " · " + t.sistema : "") + " · " + fmtMb(t.mb);
  const porId = id => LISTA.find(t => t.id === id) || null;
  const valoresSelect = () => LISTA.map(t => [t.id, (t.grupo === "Universal" ? "" : t.grupo + ": ") + rotulo(t) + (t.conferir ? " (conferir)" : "")]);
  function opcoesHtml(esc) {
    const grupos = [...new Set(LISTA.map(t => t.grupo))];
    return grupos.map(g => '<optgroup label="' + esc(g) + '">' + LISTA.filter(t => t.grupo === g).map(t => '<option value="' + t.id + '">' + esc(rotulo(t) + (t.conferir ? " (conferir)" : "")) + "</option>").join("") + "</optgroup>").join("");
  }
  function descricao(t) {
    return "Limite de " + t.nome + (t.sistema ? " (" + t.sistema + ")" : "") + ": " + fmtMb(t.mb) + " por arquivo" + (t.extra ? ". " + t.extra.replace(/\.$/, "") : "") + ". Fonte: " + t.fonte + ", consulta em " + CONSULTA + "." + (t.conferir ? " Valor a conferir na tela de envio do sistema, porque as fontes divergem ou não são oficiais." : "");
  }

  /* divide um PDFDocument (pdf-lib) em partes de até "lim" bytes. opc.blocos: intervalos [ini, fim) de páginas
     (base 0) a manter juntos quando possível. Devolve { partes: [{ ini, fim, bytes }], grandes: [páginas] } */
  async function dividir(PDFLib, src, lim, opc) {
    opc = opc || {};
    const n = src.getPageCount(), prog = opc.prog || (() => {});
    const gerar = async (a, b) => {
      const o = await PDFLib.PDFDocument.create();
      (await o.copyPages(src, Array.from({ length: b - a }, (_, j) => a + j))).forEach(p => o.addPage(p));
      if (opc.titulo) o.setTitle(opc.titulo);
      return o.save({ useObjectStreams: true });
    };
    const partes = [], grandes = [];
    async function empacotar(unid) {
      let i = 0;
      while (i < unid.length) {
        prog("Medindo a parte " + (partes.length + 1) + " (a partir da página " + (unid[i][0] + 1) + " de " + n + ")", unid[i][0] / n);
        const fim = k => unid[i + k - 1][1];
        const b1 = await gerar(unid[i][0], fim(1));
        if (b1.length > lim) {
          /* o documento sozinho não cabe: passa a ser contado página a página, e a sobra dele segue com os próximos */
          if (unid[i][1] - unid[i][0] > 1) { const [a, z] = unid[i]; unid.splice(i, 1, ...Array.from({ length: z - a }, (_, j) => [a + j, a + j + 1])); continue; }
          grandes.push(unid[i][0] + 1); partes.push({ ini: unid[i][0], fim: unid[i][1], bytes: b1 });
          i++; continue;
        }
        let bom = 1, bytesBom = b1, ruim = 0, k = 2;
        while (i + bom < unid.length) {
          const q = Math.min(k, unid.length - i), b = await gerar(unid[i][0], fim(q));
          if (b.length <= lim) { bom = q; bytesBom = b; if (q === unid.length - i) break; k *= 2; } else { ruim = q; break; }
        }
        while (ruim && ruim - bom > 1) {
          const q = Math.floor((bom + ruim) / 2), b = await gerar(unid[i][0], fim(q));
          if (b.length <= lim) { bom = q; bytesBom = b; } else ruim = q;
        }
        partes.push({ ini: unid[i][0], fim: fim(bom), bytes: bytesBom });
        i += bom;
      }
    }
    const blocos = (opc.blocos || []).filter(([a, b]) => b > a);
    await empacotar(blocos.length ? blocos.map(x => x.slice()) : Array.from({ length: n }, (_, j) => [j, j + 1]));
    return { partes, grandes };
  }
  /* blocos a partir das páginas de capa (base 1), cada documento da sua capa até a página anterior à próxima */
  function blocosDeCapas(capas, n) {
    const c = [...new Set(capas)].map(x => x - 1).filter(x => x >= 0 && x < n).sort((a, b) => a - b);
    if (!c.length) return [];
    const out = []; if (c[0] > 0) out.push([0, c[0]]);
    c.forEach((x, k) => out.push([x, k + 1 < c.length ? c[k + 1] : n]));
    return out;
  }
  root.LIMITES_TRIBUNAIS = { LISTA, CONSULTA, alvoBytes, fmtMb, rotulo, porId, valoresSelect, opcoesHtml, descricao, dividir, blocosDeCapas };
})(typeof window !== "undefined" ? window : globalThis);
