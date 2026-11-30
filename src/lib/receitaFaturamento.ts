import { docNormal, type ReceitaNormalizada } from "./normalizadorFaturamento";
import type { LancamentoFaturamento } from "./faturamento";

export function transformarReceita(receitas: ReceitaNormalizada[]): LancamentoFaturamento[] {
  return receitas.map(r => {
    const historicoOriginal = r.historico.trim();
    const nomeComNota = historicoOriginal.match(/^(.+?)\s+N\s*\.?\s*F\s*[.:\-]?\s*(\d+(?:\s*[/-]\s*\d+)*)\s*\.?$/i);
    const recebimentoSimples = !r.natureza && nomeComNota && !/^(?:VALOR|VR\.?|ISS|INSS|IRRF?|IRPJ|PIS|COFINS|CSLL|JUROS|TAXA)\b/i.test(historicoOriginal);
    const historico = recebimentoSimples
      ? `VALOR RECEBIDO NF ${r.doc} DO CONVÊNIO ${nomeComNota[1].trim().toUpperCase()} REFERENTE SERVIÇOS PRESTADOS.`
      : r.historico;
    return {
    data: r.data, valor: r.valor / 100, debito: null, credito: null, doc: r.doc,
    historico, cliente: r.nome, natureza: r.natureza ?? undefined,
    ...(r.data < 36526 ? { avisoData: `Data atípica na aba ${r.origem.aba}, linha ${r.origem.linha}.` } : {}),
    };
  });
}

export function conciliarReceita(mapa: LancamentoFaturamento[], receitas: LancamentoFaturamento[]) {
  const normalizarNome = (nome: string) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const usados = new Set<number>();
  let duplicados = 0;
  let revisar = 0;
  const restantes = receitas.flatMap(receita => {
    const candidatos = mapa.map((l, i) => ({ l, i })).filter(({ l, i }) =>
      !usados.has(i) && !!receita.doc && /^\d/.test(receita.doc) &&
      docNormal(l.doc) === docNormal(receita.doc) && l.data === receita.data &&
      Math.round(l.valor * 100) === Math.round(receita.valor * 100) &&
      !!l.cliente && normalizarNome(l.cliente).length >= 4 && normalizarNome(receita.historico).includes(normalizarNome(l.cliente)) &&
      !!receita.natureza && l.natureza === receita.natureza,
    );
    if (candidatos.length === 1) {
      usados.add(candidatos[0].i);
      duplicados++;
      return [];
    }
    const possivel = mapa.some(l => !!receita.doc && /^\d/.test(receita.doc) &&
      docNormal(l.doc) === docNormal(receita.doc));
    if (possivel) {
      revisar++;
      return [{ ...receita, avisoRevisao: "Possível lançamento também presente no mapa. Confira antes de importar." }];
    }
    return [receita];
  });
  return { restantes, duplicados, revisar };
}
