import {
  dataISO,
  dataSerial,
  normal,
  type GrupoNormalizado,
  type NotaNormalizada,
  type ReceitaNormalizada,
} from "./normalizadorFaturamento";

export type AbasDaEmpresa = { id: string; rotulo: string; indices: number[] };

export function agruparAbasPorEmpresa(nomes: string[]): AbasDaEmpresa[] {
  const grupos = new Map<string, AbasDaEmpresa & { tipos: Set<string> }>();
  const titulosGenericos = new Set(["DEFATURAMENTO", "FATURAMENTO", "FISCAL", "GERAL", "PJ", "PF"]);
  nomes.forEach((nome, indice) => {
    const partes = nome.trim().match(/^(RECEITA|MAPA)[\s_-]+(.+)$/i);
    if (!partes) return;
    const rotulo = partes[2].trim();
    const id = normal(rotulo);
    if (!id || titulosGenericos.has(id)) return;
    const atual = grupos.get(id) ?? { id, rotulo, indices: [], tipos: new Set() };
    atual.indices.push(indice);
    atual.tipos.add(partes[1].toUpperCase());
    grupos.set(id, atual);
  });
  const encontrados = [...grupos.values()];
  if (encontrados.length === 1 && encontrados[0].tipos.size === 1 && nomes.length > 1) return [];
  return encontrados.map(({ id, rotulo, indices }) => ({ id, rotulo, indices }));
}

export function sugerirAbasDaEmpresa(grupos: AbasDaEmpresa[], empresa: string) {
  const exato = grupos.find(g => g.id === normal(empresa));
  if (exato) return exato;
  const tokens: string[] = empresa.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const encontrados = grupos.filter(g => g.id.length >= 3 && tokens.includes(g.id));
  return encontrados.length === 1 ? encontrados[0] : undefined;
}

export type RegistroFaturamento = NotaNormalizada | ReceitaNormalizada;
export type DecisaoData = { acao: "" | "manter" | "corrigir" | "excluir"; data?: string };

export function identificadorDaLinha({ origem }: RegistroFaturamento) {
  return `${origem.aba}:${origem.linha}`;
}

export function datasForaDaCompetencia(grupo: GrupoNormalizado, competencia: string) {
  return [...grupo.notas, ...grupo.receitas].filter(registro => !dataISO(registro.data).startsWith(competencia + "-"));
}

export function decisaoDataValida(decisao: DecisaoData | undefined, competencia: string) {
  if (decisao?.acao === "manter" || decisao?.acao === "excluir") return true;
  if (decisao?.acao !== "corrigir" || !decisao.data || !/^\d{4}-\d{2}-\d{2}$/.test(decisao.data)) return false;
  try {
    return dataISO(dataSerial(decisao.data, { aba: 0, linha: 0 })).startsWith(competencia + "-");
  } catch {
    return false;
  }
}

export function aplicarRevisaoDasDatas(
  grupo: GrupoNormalizado, competencia: string, decisoes: Record<string, DecisaoData>,
): GrupoNormalizado {
  function revisar<T extends RegistroFaturamento>(registros: T[]): T[] {
    return registros.flatMap(registro => {
      if (dataISO(registro.data).startsWith(competencia + "-")) return [registro];
      const decisao = decisoes[identificadorDaLinha(registro)];
      if (!decisaoDataValida(decisao, competencia)) throw new Error("Revise as datas fora da competência.");
      if (decisao.acao === "excluir") return [];
      if (decisao.acao === "corrigir") {
        const data = dataSerial(decisao.data, registro.origem);
        return [{ ...registro, data, dataOriginal: registro.data }];
      }
      return [registro];
    });
  }
  return { ...grupo, notas: revisar(grupo.notas), receitas: revisar(grupo.receitas) };
}
