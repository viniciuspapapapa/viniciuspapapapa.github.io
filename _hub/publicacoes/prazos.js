/* Prazos estimados das publicações do DJEN: dia útil da publicação e do início da contagem (Lei 11.419/2006, art. 4º,
   §§ 3º e 4º), dias corridos nos processos penais (CPP, art. 798) e dias úteis nos demais (CPC, art. 219), com os
   feriados nacionais e a Sexta-feira Santa; prazos citados no texto e prazos usuais do CPP pelo tipo de ato; audiências
   e sessões de julgamento. Funções puras. Datas como "aaaa-mm-dd". */
(function (root) {
  "use strict";
  const sem = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const D = s => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const S = d => d.toISOString().slice(0, 10);
  const mais = (d, n) => new Date(d.getTime() + n * 864e5);
  function pascoa(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1; return new Date(Date.UTC(y, mes - 1, dia)); }
  const cacheFer = {};
  function feriados(y) {
    if (cacheFer[y]) return cacheFer[y];
    const f = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map(x => y + "-" + x));
    f.add(S(mais(pascoa(y), -2)));
    return (cacheFer[y] = f);
  }
  const util = d => { const w = d.getUTCDay(); return w !== 0 && w !== 6 && !feriados(d.getUTCFullYear()).has(S(d)); };
  const proxUtil = d => { let x = mais(d, 1); while (!util(x)) x = mais(x, 1); return x; };
  const ajustaUtil = d => { let x = d; while (!util(x)) x = mais(x, 1); return x; };
  const recesso = d => { const m = d.getUTCMonth() + 1, dd = d.getUTCDate(); return (m === 12 && dd >= 20) || (m === 1 && dd <= 20); };

  const NUM = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, quinze: 15, vinte: 20, trinta: 30, sessenta: 60 };
  function prazoNoTexto(t) {
    const s = sem(t); const m = /prazo\s+(?:legal\s+|comum\s+|sucessivo\s+)?de\s+(\d{1,3}|[a-z]+)\s*(?:\([^)]{0,20}\)\s*)?dias?(\s+uteis|\s+corridos)?/.exec(s) || /\bem\s+(\d{1,3}|[a-z]+)\s*(?:\([^)]{0,20}\)\s*)?dias?(\s+uteis|\s+corridos)?/.exec(s);
    if (!m) return null; const n = /^\d+$/.test(m[1]) ? +m[1] : NUM[m[1]]; if (!n || n > 120) return null;
    return { n, uteis: m[2] ? /uteis/.test(m[2]) : null };
  }
  const penal = (classe, texto) => /penal|criminal|inquerito|habeas|termo circunstanciado|execucao da pena|medidas? protetivas?|queixa|crime/.test(sem(classe + " " + (texto || "").slice(0, 400)));
  /* prazo usual do CPP pelo tipo de ato, quando o texto não traz o prazo */
  function prazoUsual(t) {
    const s = sem(t);
    if (/resposta\s+a\s+acusacao|apresentar\s+resposta|art\.?\s*396/.test(s)) return { n: 10, rot: "resposta à acusação (CPP, art. 396)" };
    if (/alegacoes\s+finais|memoriais/.test(s)) return { n: 5, rot: "alegações finais por memoriais (CPP, art. 403, § 3º)" };
    if (/acordao|ementa:/.test(s)) return { n: 2, rot: "embargos de declaração (CPP, art. 619); recurso especial e extraordinário em 15 dias" };
    if (/\bsentenca\b|julgo\s+(procedente|improcedente)|condeno|absolvo/.test(s)) return { n: 5, rot: "apelação (CPP, art. 593); embargos de declaração em 2 dias (art. 382)" };
    if (/rejeito\s+a\s+denuncia|pronuncio|impronuncio|recurso\s+em\s+sentido\s+estrito/.test(s)) return { n: 5, rot: "recurso em sentido estrito (CPP, art. 586)" };
    return null;
  }
  const RE_DATA_HORA = /(\d{1,2})\/(\d{1,2})\/(\d{4})[^\d]{0,40}?(?:as|a partir das)?\s*(\d{1,2})\s*[:h]\s*(\d{2})?/;
  function evento(t) {
    const s = sem(t); let m;
    const i = s.search(/audiencia|sessao\s+(?:virtual\s+)?de\s+julgamento|pauta\s+de\s+julgamento|julgamento\s+virtual|incluido\s+em\s+pauta|juri/);
    if (i < 0) return null;
    const trecho = s.slice(i, i + 400); m = RE_DATA_HORA.exec(trecho) || /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(trecho);
    if (!m) return null;
    const tipo = /audiencia/.test(trecho.slice(0, 30)) ? (/custodia/.test(trecho.slice(0, 60)) ? "Audiência de custódia" : /instrucao/.test(trecho.slice(0, 80)) ? "Audiência de instrução" : "Audiência") : /juri/.test(trecho.slice(0, 20)) ? "Sessão do júri" : "Sessão de julgamento";
    return { tipo, data: m[3] + "-" + String(m[2]).padStart(2, "0") + "-" + String(m[1]).padStart(2, "0"), hora: m[4] ? String(m[4]).padStart(2, "0") + ":" + (m[5] || "00") : "" };
  }
  /* estimativa completa de uma publicação */
  function estimar(c) {
    const disp = c.disp; if (!/^\d{4}-\d{2}-\d{2}$/.test(disp || "")) return { avisos: ["data de disponibilização não informada"] };
    const pub = proxUtil(D(disp)), ini = proxUtil(pub), ehPenal = penal(c.classe, c.texto), out = { publicacao: S(pub), inicio: S(ini), penal: ehPenal, avisos: [] };
    const ev = evento(c.texto); if (ev) out.evento = ev;
    let p = prazoNoTexto(c.texto), origem = "texto";
    if (!p && ehPenal) { const u = prazoUsual(c.texto); if (u) { p = { n: u.n, uteis: false }; origem = u.rot; } }
    if (p) {
      const uteis = p.uteis != null ? p.uteis : !ehPenal;
      let fim;
      if (uteis) { fim = ini; let k = 1; while (k < p.n) { fim = proxUtil(fim); k++; } }
      else fim = ajustaUtil(mais(ini, p.n - 1));
      Object.assign(out, { dias: p.n, uteis, fim: S(fim), origem });
      if ([...Array(Math.round((fim - pub) / 864e5) + 1)].some((_, k) => recesso(mais(pub, k)))) out.avisos.push("o prazo atravessa o período de 20/12 a 20/01 (CPC, art. 220; CPP, art. 798-A): verifique a suspensão");
    }
    return out;
  }
  const br = s => s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "";
  root.PUB_PRAZOS = { estimar, prazoNoTexto, prazoUsual, evento, util, proxUtil, br, penal };
})(typeof window !== "undefined" ? window : globalThis);
