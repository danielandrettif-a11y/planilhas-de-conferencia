import { useState } from "react";
import {
  mapaAliases, receitaAliases, type MapeamentoManual, type CampoMapa, type CampoReceita,
} from "@/lib/normalizadorFaturamento";

type Campo = CampoMapa | CampoReceita;
export type PreviaMapeamento = {
  aba: number;
  nome: string;
  linhas: number;
  largura: number;
  primeiraLinha: number;
  primeiraColuna: number;
  amostra: { linha: number; valores: string[] }[];
  sugestao?: MapeamentoManual;
  colunasPendentes: number[];
};

const rotulos: Record<Campo, string> = {
  nome: "Cliente / Fornecedor / Convênio",
  doc: "Nota fiscal / Documento",
  data: "Data do lançamento",
  bruto: "Valor bruto",
  liquido: "Líquido recebido",
  irf: "IRRF",
  pis: "PIS",
  cofins: "COFINS",
  irpj: "IRPJ",
  csll: "CSLL",
  iss: "ISS",
  inss: "INSS",
  taxas: "Taxas",
  juros: "Juros",
  lei: "Total PCC / LEI (conferência)",
  guiaIss: "Guia ISS a pagar (conferência)",
  debito: "Débito",
  credito: "Crédito",
  valor: "Valor",
  historico: "Histórico",
};

function letra(indice: number) {
  let resultado = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    resultado = String.fromCharCode(65 + (n - 1) % 26) + resultado;
  }
  return resultado;
}

export default function MapeamentoFaturamento({ previa, ocupado, confirmar }: {
  previa: PreviaMapeamento;
  ocupado: boolean;
  confirmar: (m: MapeamentoManual) => void;
}) {
  const sugestao = previa.sugestao;
  const [tipo, setTipo] = useState<"mapa" | "receita">(sugestao?.tipo ?? "mapa");
  const [inicio, setInicio] = useState((sugestao?.inicio ?? Math.min(2, previa.linhas)) + previa.primeiraLinha);
  const [fim, setFim] = useState((sugestao?.fim ?? previa.linhas) + previa.primeiraLinha);
  const [colunas, setColunas] = useState<MapeamentoManual["colunas"]>(sugestao?.colunas ?? {});
  const [ignorar, setIgnorar] = useState(sugestao?.ignorarColunas ?? []);
  const [ciente, setCiente] = useState(false);

  const campos = Object.keys(tipo === "mapa" ? mapaAliases : receitaAliases) as Campo[];
  const obrigatorios: Campo[] = tipo === "mapa"
    ? ["nome", "doc", "data", "liquido"]
    : ["debito", "credito", "valor", "data", "historico"];
  const usados = Object.values(colunas);
  const pendentes = previa.colunasPendentes.filter(c => !usados.includes(c));
  const valido = obrigatorios.every(k => colunas[k] !== undefined)
    && new Set(usados).size === usados.length
    && Number.isInteger(inicio) && Number.isInteger(fim)
    && inicio > previa.primeiraLinha && fim >= inicio && fim <= previa.linhas + previa.primeiraLinha
    && pendentes.every(c => ignorar.includes(c));
  const coluna = (i: number) => letra(i + previa.primeiraColuna);

  return <section className="space-y-4 rounded-2xl border bg-card p-6">
    <h2 className="text-xl font-semibold">Conferir colunas</h2>
    <p className="text-sm break-words">{previa.nome}</p>
    <p className="text-sm text-muted-foreground">
      {sugestao ? "Confira as sugestões e indique o destino das colunas pendentes." : "Associe as colunas da planilha aos campos abaixo."}
      {" "}Informe o intervalo dos registros na planilha.
    </p>
    <div className="max-h-64 overflow-auto rounded border">
      <table className="text-xs">
        <thead><tr><th>Linha</th>{Array.from({ length: previa.largura }, (_, i) =>
          <th key={i} className="border p-2">{coluna(i)}</th>)}</tr></thead>
        <tbody>{previa.amostra.map(({ linha, valores }) =>
          <tr key={linha}><td className="border p-2">{linha}</td>{Array.from({ length: previa.largura }, (_, j) =>
            <td key={j} className="min-w-24 max-w-48 truncate border p-2" title={valores[j]}>{valores[j]}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <label className="block text-sm">Tipo da tabela
      <select className="ml-2 rounded border bg-background p-2" disabled={ocupado} value={tipo} onChange={e => {
        setTipo(e.target.value as typeof tipo);
        setColunas({});
        setIgnorar([]);
        setCiente(false);
      }}>
        <option value="mapa">Mapa de faturamento</option>
        <option value="receita">Lançamentos de receita</option>
      </select>
    </label>
    <div className="grid grid-cols-2 gap-3">
      {([["Primeira linha de dados", inicio, setInicio], ["Última linha de dados", fim, setFim]] as const).map(([r, v, set]) =>
        <label key={r} className="text-sm">{r}
          <input type="number" min={previa.primeiraLinha + 1} max={previa.primeiraLinha + previa.linhas}
            disabled={ocupado} value={v} onChange={e => { set(Number(e.target.value)); setCiente(false); }}
            className="block w-full rounded border bg-background p-2" />
        </label>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      {campos.map(k => <label key={k} className="text-sm">{rotulos[k]}{obrigatorios.includes(k) ? " *" : ""}
        <select value={colunas[k] ?? ""} disabled={ocupado} onChange={e => {
          const v = e.target.value;
          setColunas(atuais => {
            const novas = { ...atuais };
            if (v === "") delete novas[k];
            else novas[k] = Number(v);
            return novas;
          });
          setCiente(false);
        }} className="block w-full rounded border bg-background p-2">
          <option value="">Selecionar</option>
          {Array.from({ length: previa.largura }, (_, i) => <option key={i} value={i}>Coluna {coluna(i)}</option>)}
        </select>
      </label>)}
    </div>
    {pendentes.length > 0 && <fieldset className="space-y-2 rounded-lg border border-amber-500/40 p-3">
      <legend className="px-1 text-sm font-medium">Colunas com valores sem destino</legend>
      <p className="text-sm">Associe cada coluna a um campo acima ou confirme individualmente que ela fica fora da importação.</p>
      {pendentes.map(c => <label key={c} className="flex gap-2 text-sm">
        <input type="checkbox" checked={ignorar.includes(c)} disabled={ocupado} onChange={e => {
          setIgnorar(atuais => e.target.checked ? [...atuais, c] : atuais.filter(i => i !== c));
          setCiente(false);
        }} />
        Ignorar coluna {coluna(c)}
      </label>)}
    </fieldset>}
    <label className="flex gap-2 text-sm">
      <input type="checkbox" checked={ciente} onChange={e => setCiente(e.target.checked)} disabled={ocupado} />
      Conferi as colunas e o intervalo dos registros.
    </label>
    <button type="button" disabled={ocupado || !valido || !ciente} onClick={() => confirmar({
      aba: previa.aba, tipo, inicio: inicio - previa.primeiraLinha, fim: fim - previa.primeiraLinha, colunas,
      ignorarColunas: ignorar.filter(c => !usados.includes(c)),
    })} className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">
      Aplicar mapeamento
    </button>
  </section>;
}
