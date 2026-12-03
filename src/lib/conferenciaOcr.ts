import type { GradeOcr, TextoOcr } from "./ocrPdf";

export type LinhaGradeOcr = { valores: string[]; y: number; altura: number; dentro: boolean };
export type LeituraCelula = (linha: LinhaGradeOcr, coluna: number) => Promise<string>;

function centavos(texto: string): number | null {
  const valor = texto.trim().replace(/[!?:|]+$/, "").replace(/\.(\d{2})$/, ",$1");
  if (!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}$/.test(valor)) return null;
  const inteiro = Number(valor.replace(/\./g, "").replace(",", ""));
  return Number.isSafeInteger(inteiro) ? inteiro : null;
}

function chave(texto: string) {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
}

const data = /^\d{1,2}\/\d{1,2}\/\d{2,4}[!,.)]?$/;
const rotulos = ["Bruto", "IRF", "PIS", "COFINS", "IRPJ", "CSLL", "ISS/TX", "Líquido"];
const colunas = [3, 4, 5, 6, 7, 8, 9, 10];
const tolerancia = 5; // centavos para acomodar arredondamentos independentes

const monetarios = (linha: string[]) => colunas.map(i => centavos(linha[i] ?? ""));
function fecha(valores: (number | null)[]) {
  if (valores.some(v => v === null)) return false;
  const [bruto, ...resto] = valores as number[];
  return Math.abs(bruto - resto.reduce((a, b) => a + b, 0)) <= tolerancia;
}

export async function conferirGradeOcr(linhas: LinhaGradeOcr[], reler: LeituraCelula) {
  const saida = linhas.map(l => ({ valores: [...l.valores] as (string | number)[], aviso: "" }));
  // Só aplica a aritmética quando a grade corresponde ao mapa de retenções.
  const mapa = linhas.some(({ valores: v }) => v.length === 11 &&
    /DATA/.test(chave(v[2])) && /PIS/.test(chave(v[5])) && /COFINS/.test(chave(v[6])) &&
    linhas.some(l => l.valores.length === 11 && chave(l.valores[0]) === "TOTAL"));
  if (!mapa) return saida;

  let bloco: (number | null)[][] = [];
  let blocoIncompleto = false;
  for (const [i, linha] of linhas.entries()) {
    const v = [...linha.valores];
    const total = chave(v[0] ?? "") === "TOTAL";
    if (!linha.dentro || v.length !== 11) continue;
    if (!total && !data.test(v[2])) {
      if (monetarios(v).filter(n => n !== null).length >= 3) {
        saida[i].aviso = "Data ou identificação da linha a conferir";
        blocoIncompleto = true;
      }
      continue;
    }
    const avisos: string[] = [];
    if (!total && v[1] && /^[\p{L} ]+[—–. ]*$/u.test(v[1]) && /^[\p{L} ]+$/u.test(v[0])) {
      v[0] = `${v[0]} ${v[1].replace(/[—–. ]+$/u, "")}`;
      v[1] = "";
    }
    if (!total && v[1] && !/^\d+$/.test(v[1])) avisos.push("NF a conferir");
    if (!total && /[!,.)]$/.test(v[2])) avisos.push("Data a conferir");

    let valores = monetarios(v);
    const somaBloco = total && bloco.length && !blocoIncompleto
      ? colunas.map((_, k) => bloco.some(registro => registro[k] === null)
        ? null : bloco.reduce((soma, registro) => soma + registro[k]!, 0))
      : null;
    if (!fecha(valores) || somaBloco?.some((soma, k) => soma !== null && Math.abs(soma - (valores[k] ?? Infinity)) > tolerancia)) {
      const candidatos: (number | null)[] = [];
      for (const [k, coluna] of colunas.entries()) {
        const atual = valores[k];
        const soma = somaBloco?.[k];
        candidatos.push(soma != null && atual !== null && Math.abs(soma - atual) <= tolerancia
          ? atual : centavos(await reler(linha, coluna)));
      }
      const combinados = candidatos.map((valor, k) => valor ?? valores[k]);
      // Uma leitura alternativa só altera dígitos se os valores observados fecharem a conta.
      if (fecha(combinados) && (!somaBloco || combinados.every((n, k) => somaBloco[k] === null || Math.abs(n! - somaBloco[k]!) <= tolerancia))) {
        valores = combinados;
      } else {
        const reparos = candidatos.flatMap((n, k) => {
          if (n === null || n === valores[k]) return [];
          const alternativa = [...valores];
          alternativa[k] = n;
          return fecha(alternativa) && (!somaBloco || alternativa.every((x, j) => somaBloco[j] === null || Math.abs(x! - somaBloco[j]!) <= tolerancia))
            ? [alternativa] : [];
        });
        if (reparos.length === 1) valores = reparos[0];
      }
    }
    const ilegivel = valores.flatMap((n, k) => n === null ? [rotulos[k]] : []);
    if (ilegivel.length) avisos.push(`Valor ilegível em ${ilegivel.join(", ")}`);
    else if (!fecha(valores)) avisos.push("Bruto menos descontos difere do líquido");
    if (somaBloco) {
      const divergentes = valores.flatMap((n, k) => n !== null && somaBloco[k] !== null && Math.abs(n - somaBloco[k]!) > tolerancia ? [rotulos[k]] : []);
      if (somaBloco.includes(null)) avisos.push("Subtotal sem soma completa para conferir");
      if (divergentes.length) avisos.push(`Subtotal difere da soma em ${divergentes.join(", ")}`);
    } else if (total) avisos.push("Subtotal sem soma completa para conferir");

    saida[i] = {
      valores: v.map((texto, k) => k >= 3 && valores[k - 3] !== null ? valores[k - 3]! / 100 : texto),
      aviso: avisos.join(" | "),
    };
    if (total) {
      bloco = [];
      blocoIncompleto = false;
    } else bloco.push(valores);
  }
  return saida;
}

export function localizarLinhasGrade(itens: TextoOcr[], grade: GradeOcr): LinhaGradeOcr[] {
  const linhas: { y: number; itens: TextoOcr[] }[] = [];
  for (const item of [...itens].sort((a, b) => a.y - b.y)) {
    const linha = linhas.at(-1);
    if (linha && Math.abs(linha.y - item.y) <= 4) linha.itens.push(item);
    else linhas.push({ y: item.y, itens: [item] });
  }
  return linhas.map(({ y, itens }) => {
    const altura = Math.max(...itens.map(item => item.altura));
    if (y < grade.topo || y > grade.fundo) {
      return { y, altura, dentro: false, valores: [itens.sort((a, b) => a.x - b.x).map(item => item.texto).join(" ")] };
    }
    const celulas = Array<string>(grade.limites.length - 1).fill("");
    for (const item of itens.sort((a, b) => a.x - b.x)) {
      const texto = item.texto.replace(/^[|\[\]]+|[|\[\]]+$/g, "");
      if (!texto) continue;
      const centro = item.x + item.largura / 2;
      const limite = grade.limites.findIndex(x => x > centro);
      const coluna = limite < 0 ? celulas.length - 1 : Math.max(0, limite - 1);
      celulas[coluna] = [celulas[coluna], texto].filter(Boolean).join(" ");
    }
    return { y, altura, dentro: true, valores: celulas.map(celula => celula.replace(/(\d[,.])\s+(?=\d)/g, "$1")) };
  }).filter(linha => linha.valores.some(Boolean));
}

