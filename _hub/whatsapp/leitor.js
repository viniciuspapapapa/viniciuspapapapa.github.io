/* Leitura do arquivo _chat.txt exportado pelo WhatsApp ("Exportar conversa", com ou sem mídia), nos formatos do Android
   ("14/03/2026 10:22 - Nome: texto") e do iPhone ("[14/03/2026, 10:22:15] Nome: texto"), em português, inglês e
   espanhol, com relógio de 24 horas ou AM/PM. Liga cada arquivo da exportação à mensagem que o cita e classifica o tipo.
   Funções puras: recebem o texto e a lista de nomes de arquivo; não leem o conteúdo das mídias. */
(function (root) {
  "use strict";
  const INVIS = /[‎‏‪-‮⁦-⁩﻿]/g;
  const RE_AND = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?\s+[-–]\s+([\s\S]*)$/i;
  const RE_IOS = /^\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?\]\s+([\s\S]*)$/i;
  const MARCA_ANEXO = /\s*\((?:arquivo anexado|file attached|archivo adjunto)\)\s*/gi;
  const MARCA_IOS = /<(?:anexado|attached|adjunto):\s*([^>]+)>/gi;
  const OCULTA = /^<?\s*(?:m[íi]dia oculta|media omitted|multimedia omitido|arquivo de m[íi]dia oculto|imagem ocultada|[áa]udio ocultado|v[íi]deo ocultado|figurinha omitida|sticker omitted|documento omitido|document omitted|image omitted|audio omitted|video omitted)\s*>?$/i;
  const APAGADA = /^(?:esta mensagem foi apagada|mensagem apagada|voc[êe] apagou esta mensagem|this message was deleted|you deleted this message|se elimin[óo] este mensaje|eliminaste este mensaje)\.?$/i;
  const EDITADA = /\s*<(?:mensagem editada|this message was edited|se edit[óo] este mensaje)>\s*$/i;
  const MAPS = /https?:\/\/(?:maps\.google\.[a-z.]+|www\.google\.[a-z.]+\/maps|goo\.gl\/maps|maps\.app\.goo\.gl)\S*/i;

  const EXT = {
    imagem: /^(jpe?g|png|gif|bmp|heic|heif|tiff?)$/, figurinha: /^webp$/, audio: /^(opus|ogg|oga|m4a|mp3|aac|wav|amr|weba)$/,
    video: /^(mp4|3gp|mov|mkv|webm|avi|m4v)$/, pdf: /^pdf$/, texto: /^(docx|doc|odt|rtf|txt|csv|xlsx|xls|ods|pptx|ppt)$/, contato: /^vcf$/
  };
  function tipoDe(nome) {
    const ext = (String(nome).split(".").pop() || "").toLowerCase(), base = String(nome).toUpperCase();
    if (EXT.figurinha.test(ext)) return /STK-|STICKER/.test(base) ? "figurinha" : "imagem";
    if (EXT.audio.test(ext)) return /PTT-|-AUDIO-|^AUD-|AUDIO/.test(base) && /opus|ogg|m4a|aac/.test(ext) ? "voz" : "audio";
    for (const [t, re] of Object.entries(EXT)) if (re.test(ext)) return t;
    return "outro";
  }
  const ROTULO = { texto_msg: "Mensagem", imagem: "Fotografia", figurinha: "Figurinha", voz: "Mensagem de voz", audio: "Áudio", video: "Vídeo", pdf: "Documento PDF", texto: "Documento", contato: "Contato", local: "Localização", outro: "Arquivo", oculta: "Mídia não exportada", apagada: "Mensagem apagada", sistema: "Aviso do WhatsApp" };

  /* data do nome do arquivo (IMG-20260314-WA0003.jpg, 00000012-PHOTO-2026-03-14-10-22-15.jpg, WhatsApp Image 2026-03-14 at 10.22.15) */
  function dataDoNome(nome) {
    let m = /(20\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})/.exec(nome); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    m = /(20\d{2})-(\d{2})-(\d{2}) at (\d{1,2})\.(\d{2})\.(\d{2})/.exec(nome); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    m = /-(20\d{2})(\d{2})(\d{2})-WA/.exec(nome); if (m) return new Date(+m[1], m[2] - 1, +m[3], 12, 0, 0);
    return null;
  }

  function linhasDeMensagem(texto) {
    const linhas = String(texto || "").replace(/\r\n?/g, "\n").split("\n"), out = [];
    for (const bruta of linhas) {
      const l = bruta.replace(INVIS, "");
      const m = RE_IOS.exec(l) || RE_AND.exec(l);
      if (m) out.push({ m, extra: [] });
      else if (out.length) out[out.length - 1].extra.push(l);
    }
    return out;
  }
  /* ordem dia/mês ou mês/dia: decidida pelos valores acima de 12 em toda a conversa (padrão brasileiro: dia/mês) */
  function ordemDatas(regs) {
    let a = false, b = false;
    for (const { m } of regs) { if (+m[1] > 12) a = true; if (+m[2] > 12) b = true; }
    return !a && b ? "mdy" : "dmy";
  }
  function hora(h, ampm) {
    h = +h; if (!ampm) return h;
    const pm = /^p/i.test(ampm); if (pm && h < 12) return h + 12; if (!pm && h === 12) return 0; return h;
  }
  const p2 = n => String(n).padStart(2, "0");

  /* texto do _chat.txt + nomes dos arquivos da exportação -> itens em ordem cronológica */
  function ler(texto, nomesArquivos) {
    const regs = linhasDeMensagem(texto), ordem = ordemDatas(regs);
    const nomes = (nomesArquivos || []).filter(n => !/(^|\/)_chat\.txt$|\.txt$/i.test(n) || !/chat|conversa/i.test(n.split("/").pop()))
      .sort((x, y) => y.length - x.length);
    const curto = n => n.split("/").pop();
    const usados = new Set(), itens = [];
    let seq = 0;
    for (const { m, extra } of regs) {
      const d = ordem === "dmy" ? +m[1] : +m[2], mes = ordem === "dmy" ? +m[2] : +m[1];
      let ano = +m[3]; if (ano < 100) ano += 2000;
      const H = hora(m[4], m[7]), ts = new Date(ano, mes - 1, d, H, +m[5], +(m[6] || 0));
      if (isNaN(ts)) continue;
      let corpo = [m[8]].concat(extra).join("\n");
      let autor = "", sistema = false;
      const dp = /^([^:\n]{1,80}?):\s([\s\S]*)$/.exec(corpo) || /^([^:\n]{1,80}?):$/.exec(corpo);
      if (dp && !/^https?$/i.test(dp[1])) { autor = dp[1].trim(); corpo = dp[2] || ""; } else sistema = true;
      corpo = corpo.replace(INVIS, "");
      let editada = false; if (EDITADA.test(corpo)) { editada = true; corpo = corpo.replace(EDITADA, ""); }
      const base = { ts: ts.getTime(), data: p2(d) + "/" + p2(mes) + "/" + ano, hora: p2(H) + ":" + p2(m[5]), iso: ano + "-" + p2(mes) + "-" + p2(d), autor, editada };
      /* arquivos citados nesta mensagem */
      const anexos = [];
      corpo = corpo.replace(MARCA_IOS, (t, n) => { anexos.push(n.trim()); return " "; });
      for (const n of nomes) { const c = curto(n); if (!usados.has(n) && c.length > 3 && corpo.includes(c)) { anexos.push(c); corpo = corpo.split(c).join(" "); } }
      corpo = corpo.replace(MARCA_ANEXO, " ").replace(/^\s*[•·]\s*\d+\s*(?:páginas?|pages?)\s*/i, "").replace(/[ \t]+/g, " ").replace(/^\s+|\s+$/g, "");
      if (anexos.length) {
        anexos.forEach((a, k) => {
          const nomeZip = nomes.find(n => curto(n) === a) || null; if (nomeZip) usados.add(nomeZip);
          itens.push(Object.assign({}, base, { id: ++seq, tipo: nomeZip ? tipoDe(a) : "oculta", arquivo: a, caminho: nomeZip, texto: k === 0 ? corpo : "", faltando: !nomeZip }));
        });
        continue;
      }
      if (sistema) { itens.push(Object.assign({}, base, { id: ++seq, tipo: "sistema", texto: corpo })); continue; }
      if (OCULTA.test(corpo)) { itens.push(Object.assign({}, base, { id: ++seq, tipo: "oculta", texto: "" })); continue; }
      if (APAGADA.test(corpo)) { itens.push(Object.assign({}, base, { id: ++seq, tipo: "apagada", texto: "" })); continue; }
      const mp = MAPS.exec(corpo);
      if (mp) {
        const c = /[?&@](?:q=|ll=)?(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(mp[0]) || /(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(mp[0]);
        itens.push(Object.assign({}, base, { id: ++seq, tipo: "local", texto: corpo, link: mp[0], lat: c ? +c[1] : null, lon: c ? +c[2] : null }));
        continue;
      }
      if (!corpo && !editada) continue;
      itens.push(Object.assign({}, base, { id: ++seq, tipo: "texto_msg", texto: corpo }));
    }
    /* arquivos da exportação que nenhuma mensagem cita: entram pela data do nome, quando houver */
    for (const n of nomes) {
      if (usados.has(n) || /\/$/.test(n)) continue;
      const c = curto(n), dt = dataDoNome(c); if (!dt) continue;
      itens.push({ id: ++seq, ts: dt.getTime(), data: p2(dt.getDate()) + "/" + p2(dt.getMonth() + 1) + "/" + dt.getFullYear(), hora: p2(dt.getHours()) + ":" + p2(dt.getMinutes()), iso: dt.getFullYear() + "-" + p2(dt.getMonth() + 1) + "-" + p2(dt.getDate()), autor: "", tipo: tipoDe(c), arquivo: c, caminho: n, texto: "", semMensagem: true });
    }
    itens.sort((x, y) => x.ts - y.ts || x.id - y.id);
    /* numeração dos documentos (mídias presentes) na ordem cronológica */
    let doc = 0; itens.forEach(it => { if (it.caminho) it.doc = ++doc; });
    const autores = [...new Set(itens.map(i => i.autor).filter(Boolean))];
    return { itens, autores, ordem, total: regs.length };
  }
  root.ZAP_LEITOR = { ler, tipoDe, dataDoNome, ROTULO };
})(typeof window !== "undefined" ? window : globalThis);
