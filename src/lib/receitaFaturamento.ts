import { docNormal, type ReceitaNormalizada } from "./normalizadorFaturamento";
import type { LancamentoFaturamento } from "./faturamento";
import { historicoMapa } from "./faturamento";

export function transformarReceita(receitas: ReceitaNormalizada[]): LancamentoFaturamento[] {
  const convenios = new Map<string, Set<string>>();
  const nomeRecebimento = (historico: string) => {
    const texto = historico.trim();
    if (/\b(?:PIX|PARTICULAR|CART[AÃ]O|PESSOA F[IÍ]SICA)\b/i.test(texto)) return "";
    const simples = texto.match(/^(.+?)\s+N\s*\.?\s*F\s*[.:\-]?\s*\d+(?:\s*[/-]\s*\d+)*\s*\.?$/i);
    if (simples && !/^(?:VALOR|VR\.?|ISS|INSS|IRRF?|IRPJ|PIS|COFINS|CSLL|JUROS|TAXA)\b/i.test(texto)) return simples[1].trim();
    return texto.match(/(?:CONV[EÊ]NIO|CONVENIO)\s*(?:=|:|-|DO|DE)?\s*(.+?)(?:\s+N\s*\.?\s*F\s*[.:\-]?\s*\d+)?\s*\.?$/i)?.[1]?.trim() ?? "";
  };
  for (const r of receitas) {
    if (!r.doc || (r.natureza && r.natureza !== "liquido")) continue;
    const nome = nomeRecebimento(r.historico);
    if (!nome) continue;
    const chave = docNormal(r.doc);
    const nomes = convenios.get(chave) ?? new Set<string>();
    nomes.add(nome.toUpperCase());
    convenios.set(chave, nomes);
  }
  return receitas.map(r => {
    const historicoOriginal = r.historico.trim();
    const direto = (!r.natureza || r.natureza === "liquido") ? nomeRecebimento(historicoOriginal) : "";
    const candidatos = r.doc ? convenios.get(docNormal(r.doc)) : undefined;
    const nomeNoImposto = r.natureza && r.natureza !== "liquido" && r.doc
      ? historicoOriginal.match(/\b(?:A|À)\s+RECUPERAR\s+(.+?)\s+N\s*\.?\s*F\s*[.:\-]?\s*\d+\s*\.?$/i)?.[1]?.trim() ?? ""
      : "";
    const nomeIrRetido = r.natureza === "irf"
      ? historicoOriginal.match(/\bI\s*\.?\s*R(?:\s*\.?\s*R?\s*\.?\s*F)?\b[\s\\/.-]*RETID[OA]\s+(?:DO|DA|DE)\s+(.+?)(?:\s+N\s*\.?\s*F\s*[.:\-]?\s*\d+)?\s*\.?$/i)?.[1]?.trim() ?? ""
      : "";
    const nomeIss = r.natureza === "iss"
      ? historicoOriginal.match(/\bI\s*\.?\s*S\s*\.?\s*S\s*\.?\s+(?:A|À)\s+RECUPERAR\s+(?:DO|DA|DE)\s+(.+?)(?:\s+N\s*\.?\s*F\s*[.:\-]?\s*\d+)?\s*\.?$/i)?.[1]?.trim() ?? ""
      : "";
    const nome = direto || (candidatos?.size === 1 ? [...candidatos][0] : "") || (!candidatos?.size ? nomeIss || nomeNoImposto || nomeIrRetido : "");
    const particular = /\b(?:PIX|PARTICULAR|CART[AÃ]O|PESSOA F[IÍ]SICA)\b/i.test(historicoOriginal);
    const natureza = r.natureza ?? (direto ? "liquido" : null);
    const historico = nome && natureza && !particular ? historicoMapa(natureza, nome, r.doc) : r.historico;
    return {
    data: r.data, valor: r.valor / 100, debito: null, credito: null, doc: r.doc,
    historico, cliente: r.nome, natureza: r.natureza ?? undefined,
    ...(!particular && r.natureza && r.natureza !== "liquido" && !nome ? { avisoRevisao: "Não foi possível identificar com segurança o convênio deste imposto. Histórico original preservado para conferência." } : {}),
    ...(r.data < 36526 ? { avisoData: `Data atípica na aba ${r.origem.aba}, linha ${r.origem.linha}.` } : {}),
    };
  });
}

export function conciliarReceita(mapa: LancamentoFaturamento[], receitas: LancamentoFaturamento[]) {
  const normalizarNome = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const usados = new Set<number>();
  const conveniosConciliados = new Set<string>();
  let duplicados = 0;
  let revisar = 0;
  const restantes = receitas.flatMap(receita => {
    const nomeNoHistorico = (nome: string) => {
      const chave = normalizarNome(nome), historico = normalizarNome(receita.historico);
      if (chave.length >= 4 && historico.includes(chave)) return true;
      const genericos = new Set(["EMPRESA", "CONVENIO", "INSTITUTO", "ASSOCIACAO", "COOPERATIVA", "HOSPITAL", "CLINICA", "SERVICOS", "MEDICINA", "MEDICOS", "CONSULTORIO", "SEGURADORA", "ASSISTENCIA"]);
      return chave.split(" ").some(palavra => palavra.length >= 7 && !genericos.has(palavra) && historico.split(" ").includes(palavra));
    };
    const candidatos = mapa.map((l, i) => ({ l, i })).filter(({ l, i }) =>
      !usados.has(i) && l.data === receita.data &&
      Math.round(l.valor * 100) === Math.round(receita.valor * 100) &&
      (!!receita.natureza ? l.natureza === receita.natureza : true) &&
      ((!!receita.doc && /^\d/.test(receita.doc) && docNormal(l.doc) === docNormal(receita.doc) &&
        (!!receita.natureza && receita.natureza !== "liquido" || nomeNoHistorico(l.cliente ?? "") || /^VALOR\s+IMPOSTO\s+RETIDO/i.test(receita.historico))) ||
       (!l.doc && !receita.doc && !!receita.natureza &&
        (nomeNoHistorico(l.cliente ?? "") || (receita.natureza !== "liquido" && conveniosConciliados.has(l.data + ":" + normalizarNome(l.cliente ?? "")))))),
    );
    if (candidatos.length === 1) {
      usados.add(candidatos[0].i);
      if (candidatos[0].l.natureza === "liquido") conveniosConciliados.add(receita.data + ":" + normalizarNome(candidatos[0].l.cliente ?? ""));
      duplicados++;
      return [];
    }
    const possivel = mapa.some(l => (!!receita.doc && /^\d/.test(receita.doc) && docNormal(l.doc) === docNormal(receita.doc)) ||
      (!receita.doc && l.data === receita.data && Math.round(l.valor * 100) === Math.round(receita.valor * 100) && !!receita.natureza && l.natureza === receita.natureza));
    if (possivel) {
      revisar++;
      return [{ ...receita, avisoRevisao: "Possível lançamento também presente no mapa. Confira antes de importar." }];
    }
    return [receita];
  });
  return { restantes, duplicados, revisar };
}
