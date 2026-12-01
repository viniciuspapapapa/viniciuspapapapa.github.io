/* Calendário da escala de férias: feriados nacionais (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023 e Sexta-feira
   Santa), Carnaval e Corpus Christi como pontos facultativos, feriados locais informados pelo escritório, recesso
   forense (20/12 a 20/01; CPC, art. 220; Lei 5.010/1966, art. 62, I), contagem de dias corridos e úteis e as regras
   da CLT para as férias de empregados: início vedado nos dois dias que antecedem feriado ou repouso semanal (art. 134,
   § 3º) e fracionamento em até três períodos, um deles com pelo menos 14 dias e os demais com pelo menos 5 (art. 134,
   § 1º). Funções puras; datas como "aaaa-mm-dd". */
(function (root) {
  "use strict";
  const D = s => { const [a, m, d] = s.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d)); };
  const S = d => d.toISOString().slice(0, 10);
  const soma = (iso, n) => S(new Date(D(iso).getTime() + n * 864e5));
  const NAC = { "01-01": "Confraternização Universal", "04-21": "Tiradentes", "05-01": "Dia do Trabalho", "09-07": "Independência do Brasil", "10-12": "Nossa Senhora Aparecida", "11-02": "Finados", "11-15": "Proclamação da República", "11-20": "Dia Nacional de Zumbi e da Consciência Negra", "12-25": "Natal" };
  function pascoa(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1; return Date.UTC(y, mes - 1, dia); }
  const cache = {};
  function ano(y) {
    if (cache[y]) return cache[y];
    const fer = {}, fac = {}, P = pascoa(y), iso = t => S(new Date(t)), dia = 864e5;
    Object.entries(NAC).forEach(([md, n]) => { fer[y + "-" + md] = n; });
    fer[iso(P - 2 * dia)] = "Sexta-feira Santa";
    fac[iso(P - 48 * dia)] = "Carnaval"; fac[iso(P - 47 * dia)] = "Carnaval"; fac[iso(P - 46 * dia)] = "Quarta-feira de Cinzas (até 14h)"; fac[iso(P + 60 * dia)] = "Corpus Christi";
    return (cache[y] = { fer, fac });
  }
  /* "15/08 Assunção de Nossa Senhora" (todo ano) ou "15/08/2027 Nome" (só naquele ano), uma por linha */
  function lerLocais(txt) {
    const out = [];
    String(txt || "").split(/\n+/).forEach(l => { const m = /^\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*[-–:]?\s*(.*)$/.exec(l); if (m) out.push({ d: +m[1], m: +m[2], a: m[3] ? +m[3] : null, nome: (m[4] || "Feriado local").trim() }); });
    return out;
  }
  function infoDia(iso, locais) {
    const d = D(iso), w = d.getUTCDay(), y = d.getUTCFullYear(), A = ano(y), md = iso.slice(5);
    let feriado = A.fer[iso] || null;
    if (!feriado) for (const l of locais || []) if (l.d === d.getUTCDate() && l.m === d.getUTCMonth() + 1 && (!l.a || l.a === y)) { feriado = l.nome + " (local)"; break; }
    return { iso, dow: w, fds: w === 0 || w === 6, feriado, facultativo: A.fac[iso] || null, recesso: md >= "12-20" || md <= "01-20" };
  }
  const util = (iso, locais) => { const i = infoDia(iso, locais); return !i.fds && !i.feriado; };
  const diasCorridos = (ini, fim) => Math.round((D(fim) - D(ini)) / 864e5) + 1;
  const fimPorDias = (ini, dias) => soma(ini, Math.max(1, dias) - 1);
  function diasUteis(ini, fim, locais) { let n = 0; for (let x = ini; x <= fim; x = soma(x, 1)) if (util(x, locais)) n++; return n; }
  function lista(ini, fim) { const o = []; for (let x = ini; x <= fim; x = soma(x, 1)) o.push(x); return o; }
  /* CLT, art. 134, § 3º: o início não pode cair nos dois dias que antecedem feriado ou repouso semanal (sábado e domingo
     na rotina do escritório) */
  function inicioVedado(ini, locais) {
    for (const k of [1, 2]) { const i = infoDia(soma(ini, k), locais); if (i.fds || i.feriado) return i.feriado ? "véspera de " + i.feriado : (i.dow === 6 ? "sábado" : "domingo") + " em " + soma(ini, k).split("-").reverse().join("/"); }
    return "";
  }
  /* CLT, art. 134, § 1º: até três períodos, um com 14 dias corridos ou mais, os demais com 5 ou mais */
  function fracionamento(periodosDias, direito) {
    const av = [], total = periodosDias.reduce((s, x) => s + x, 0);
    if (periodosDias.length > 3) av.push("mais de três períodos de férias no mesmo ano (CLT, art. 134, § 1º)");
    if (periodosDias.some(x => x < 5)) av.push("período de férias com menos de 5 dias corridos (CLT, art. 134, § 1º)");
    if (periodosDias.length > 1 && total >= Math.min(direito || 30, 30) && !periodosDias.some(x => x >= 14)) av.push("nenhum dos períodos tem 14 dias corridos ou mais (CLT, art. 134, § 1º)");
    return av;
  }
  root.FERIAS_CAL = { infoDia, lerLocais, util, diasCorridos, fimPorDias, diasUteis, lista, soma, inicioVedado, fracionamento, D, S };
})(typeof window !== "undefined" ? window : globalThis);
