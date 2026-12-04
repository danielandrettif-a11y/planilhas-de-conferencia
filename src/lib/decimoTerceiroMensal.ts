import { lerPaginasPdf, type PaginaPdf } from "./desacopladorPdf";

export type ProvisaoEmpresa = { codigo: string; nome: string; valor: number | null; erro?: string };

/** Identifica o total da empresa e a coluna Provisão na linha Mensal. */
export function extrairProvisoes(paginas: PaginaPdf[]): ProvisaoEmpresa[] {
  const empresas = new Map<string, ProvisaoEmpresa>();
  let atual: ProvisaoEmpresa | undefined;
  for (const pagina of paginas) {
    const cabecalho = pagina.cabecalho.join("\n");
    const identificacao = cabecalho.match(/(?:^|\n)\s*(\d{3,6})\s*[-–]?\s+(.+?)\s+P[aá]g(?:ina)?\.?\s*[:\d]/i)
      ?? cabecalho.match(/(?:^|\n)\s*Empresa\s*[:\-]\s*(\d+)\s*[-–]\s*(.+?)(?:\n|$)/i);
    if (identificacao) {
      const codigo = identificacao[1], nome = identificacao[2].trim();
      atual = empresas.get(codigo);
      if (!atual) { atual = { codigo, nome, valor: null }; empresas.set(codigo, atual); }
      else if (atual.nome !== nome) atual.erro = "O código aparece com nomes diferentes no PDF.";
    } else if (/\b(?:empresa|raz[aã]o social)\s*[:\-]/i.test(cabecalho)) {
      atual = undefined;
    }
    const total = pagina.linhas.findIndex(l => /\btotal\s+(?:da\s+)?empresa\s*:/i.test(l));
    if (total < 0 || !atual) continue;
    const proximas = pagina.linhas.slice(total, total + 7);
    const titulos = proximas.find(l => /\bprovis[aã]o\b/i.test(l) && /\bbase\b/i.test(l));
    const mensal = proximas.find(l => /^\s*mensal\b/i.test(l));
    if (!titulos || !mensal) { atual.erro = "Não foi possível identificar a linha Mensal e a coluna Provisão."; continue; }
    const colunas = titulos.trim().split(/\s+/);
    const indice = colunas.findIndex(c => /^provis[aã]o$/i.test(c));
    const valores = mensal.replace(/^\s*mensal\s*/i, "").match(/-?\d[\d.]*,\d+/g) ?? [];
    if (indice < 0 || valores.length !== colunas.length || !/^\d[\d.]*,\d{2}$/.test(valores[indice] ?? "")) {
      atual.erro = "Não foi possível identificar o valor de provisão mensal com segurança."; continue;
    }
    const valor = Math.round(Number(valores[indice].replace(/\./g, "").replace(",", ".")) * 100);
    if (atual.valor !== null) atual.erro = "Há mais de um total mensal para esta empresa no PDF.";
    else atual.valor = valor;
  }
  return [...empresas.values()];
}

export async function lerProvisoes(file: File, signal?: AbortSignal): Promise<ProvisaoEmpresa[]> {
  return extrairProvisoes(await lerPaginasPdf(file, signal));
}
