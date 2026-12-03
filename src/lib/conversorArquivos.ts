import type { GradeOcr } from "./ocrPdf";

type TextoPdf = { texto: string; x: number; y: number; largura: number; altura: number };
type LinhaPdf = { y: number; itens: TextoPdf[] };

function agruparTextoPdf(itens: TextoPdf[]) {
  const linhas: LinhaPdf[] = [];
  for (const item of [...itens].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const linha = linhas.find(l => Math.abs(l.y - item.y) <= Math.max(3, item.altura * 0.35));
    if (linha) linha.itens.push(item);
    else linhas.push({ y: item.y, itens: [item] });
  }
  return linhas.map(linha => {
    const celulas: { x: number; texto: string; fim: number }[] = [];
    for (const item of linha.itens.sort((a, b) => a.x - b.x)) {
      const anterior = celulas[celulas.length - 1];
      if (anterior && item.x - anterior.fim < Math.max(5, item.altura * 0.65)) {
        anterior.texto += " " + item.texto;
        anterior.fim = Math.max(anterior.fim, item.x + item.largura);
      } else celulas.push({ x: item.x, texto: item.texto, fim: item.x + item.largura });
    }
    return celulas;
  });
}

function organizarPaginasPdf(paginas: TextoPdf[][]) {
  const gruposPorPagina = paginas.map(agruparTextoPdf);
  const posicoes: number[] = [];
  for (const celula of gruposPorPagina.flat(2).sort((a, b) => a.x - b.x)) {
    if (!posicoes.some(x => Math.abs(x - celula.x) <= 12)) posicoes.push(celula.x);
  }
  return gruposPorPagina.map(grupos => grupos.map(celulas => {
    const linha: string[] = [];
    for (const celula of celulas) {
      const indice = posicoes.reduce((melhor, x, i) =>
        Math.abs(x - celula.x) < Math.abs(posicoes[melhor] - celula.x) ? i : melhor, 0);
      linha[indice] = linha[indice] ? linha[indice] + " " + celula.texto : celula.texto;
    }
    return linha;
  }));
}

export function organizarTextoPdf(itens: TextoPdf[]) {
  return organizarPaginasPdf([itens])[0];
}

export function organizarGradeDigitalizada(itens: TextoPdf[], grade: GradeOcr) {
  const linhas: LinhaPdf[] = [];
  for (const item of [...itens].sort((a, b) => a.y - b.y)) {
    const linha = linhas.at(-1);
    if (linha && Math.abs(linha.y - item.y) <= 4) linha.itens.push(item);
    else linhas.push({ y: item.y, itens: [item] });
  }
  return linhas.map(({ y, itens }) => {
    if (y < grade.topo || y > grade.fundo) {
      return [itens.sort((a, b) => a.x - b.x).map(item => item.texto).join(" ")];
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
    return celulas.map(celula => celula.replace(/(\d[,.])\s+(?=\d)/g, "$1"));
  }).filter(linha => linha.some(Boolean));
}

export async function pdfParaExcel(bytes: Uint8Array, progresso?: (mensagem:string)=>void) {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const tarefa = pdfjs.getDocument({ data: bytes });
  let ocr:Awaited<ReturnType<typeof import("./ocrPdf").iniciarOcr>>|undefined;
  try {
    const pdf = await tarefa.promise;
    const ExcelJS = (await import("exceljs")).default;
    const livro = new ExcelJS.Workbook();
    const aba = livro.addWorksheet("Planilha1");
    const paginasSemTexto: number[] = [];
    const paginasOcr: number[] = [];
    const paginas: TextoPdf[][] = [];
    const grades = new Map<number, string[][]>();
    for (let n = 1; n <= pdf.numPages; n++) {
      const pagina = await pdf.getPage(n);
      const viewport = pagina.getViewport({ scale: 1 });
      const conteudo = await pagina.getTextContent();
      let itens: TextoPdf[] = conteudo.items.flatMap(item => {
        if (!("str" in item) || !item.str.trim()) return [];
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        return [{ texto: item.str.trim(), x, y, largura: item.width, altura: item.height }];
      });
      if (!itens.length) {
        progresso?.(`Lendo página digitalizada ${n} de ${pdf.numPages}...`);
        ocr ??= await (await import("./ocrPdf")).iniciarOcr();
        const resultado = await ocr.reconhecer(pagina);
        itens = resultado.itens;
        if (resultado.grade) grades.set(n - 1, organizarGradeDigitalizada(itens, resultado.grade));
        paginasOcr.push(n);
      }
      if (!itens.length) paginasSemTexto.push(n);
      paginas.push(itens);
      pagina.cleanup();
    }
    if (paginasSemTexto.length === pdf.numPages) {
      throw new Error("Não foi possível identificar texto nas páginas deste PDF. Confira a qualidade da digitalização.");
    }
    const linhasPorPagina = organizarPaginasPdf(paginas.map((itens, i) => grades.has(i) ? [] : itens));
    for (const [i, linhasComuns] of linhasPorPagina.entries()) {
      const linhas = grades.get(i) ?? linhasComuns;
      for (const linha of linhas) aba.addRow(Array.from(linha, texto => texto ?? ""));
    }
    aba.columns?.forEach(coluna => { coluna.width = 22; });
    const saida = new Uint8Array(await livro.xlsx.writeBuffer() as unknown as ArrayBuffer);
    return { saida, paginasSemTexto, paginasOcr };
  } finally {
    await ocr?.encerrar().catch(() => {});
    await tarefa.destroy().catch(() => {});
    if (bytes.byteLength) bytes.fill(0);
  }
}

export async function excelParaPdf(bytes: Uint8Array) {
  const XLSX = await import("xlsx");
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const origem = XLSX.read(bytes, { type: "array", cellDates: true, cellFormula: false });
  if (!origem.SheetNames.length) throw new Error("A planilha não possui abas.");
  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const largura = 842, altura = 595, margem = 28, colunasPorPagina = 6;
  const larguraColuna = (largura - margem * 2) / colunasPorPagina;
  let substituicoes = false;
  let totalLinhas = 0;

  const textoSeguro = (valor: string) => Array.from(valor).map(c => {
    try { fonte.encodeText(c); return c; }
    catch { substituicoes = true; return "?"; }
  }).join("");

  function quebrar(valor: string, limite: number) {
    const resultado: string[] = [];
    let linha = "";
    for (const palavra of textoSeguro(valor).replace(/\s+/g, " ").trim().split(" ")) {
      let trecho = palavra;
      while (trecho && fonte.widthOfTextAtSize(trecho, 8) > limite) {
        let fim = 1;
        while (fim < trecho.length && fonte.widthOfTextAtSize(trecho.slice(0, fim + 1), 8) <= limite) fim++;
        if (linha) { resultado.push(linha); linha = ""; }
        resultado.push(trecho.slice(0, fim));
        trecho = trecho.slice(fim);
      }
      const proxima = linha ? linha + " " + trecho : trecho;
      if (linha && fonte.widthOfTextAtSize(proxima, 8) > limite) { resultado.push(linha); linha = trecho; }
      else linha = proxima;
    }
    if (linha || !resultado.length) resultado.push(linha);
    return resultado;
  }

  for (const nome of origem.SheetNames) {
    const sheet = origem.Sheets[nome];
    if (!sheet["!ref"]) continue;
    const area = XLSX.utils.decode_range(sheet["!ref"]);
    if (area.e.r - area.s.r > 50000 || area.e.c - area.s.c > 500) {
      throw new Error("A área da planilha é muito grande para converter no navegador.");
    }
    for (let colunaInicial = area.s.c; colunaInicial <= area.e.c; colunaInicial += colunasPorPagina) {
      let pagina = pdf.addPage([largura, altura]);
      let y = altura - margem;
      const titulo = textoSeguro(nome);
      const tituloPagina = () => {
        pagina.drawText(titulo.slice(0, 80), { x: margem, y, size: 11, font: negrito });
        y -= 22;
      };
      tituloPagina();
      const ultimaColuna = Math.min(colunaInicial + colunasPorPagina - 1, area.e.c);
      for (let r = area.s.r; r <= area.e.r; r++) {
        const textos: string[][] = [];
        let preenchida = false;
        for (let c = colunaInicial; c <= ultimaColuna; c++) {
          const celula = sheet[XLSX.utils.encode_cell({ r, c })];
          const valor = celula ? XLSX.utils.format_cell(celula) : "";
          if (valor) preenchida = true;
          textos.push(quebrar(valor, larguraColuna - 10));
        }
        if (!preenchida) continue;
        totalLinhas++;
        let restante = Math.max(...textos.map(t => t.length));
        let indice = 0;
        while (restante > 0) {
          const disponiveis = Math.floor((y - margem - 6) / 11);
          if (disponiveis < 1) { pagina = pdf.addPage([largura, altura]); y = altura - margem; tituloPagina(); continue; }
          const quantidade = Math.min(restante, disponiveis);
          const alturaLinha = quantidade * 11 + 6;
          for (let c = 0; c < textos.length; c++) {
            const x = margem + c * larguraColuna;
            pagina.drawRectangle({ x, y: y - alturaLinha, width: larguraColuna, height: alturaLinha, borderWidth: 0.4, borderColor: rgb(0.75, 0.78, 0.8) });
            textos[c].slice(indice, indice + quantidade).forEach((linha, i) => {
              if (linha) pagina.drawText(linha, { x: x + 5, y: y - 11 - i * 11, size: 8, font: fonte });
            });
          }
          y -= alturaLinha;
          restante -= quantidade;
          indice += quantidade;
        }
      }
    }
  }
  if (!totalLinhas) throw new Error("A planilha não contém células preenchidas para converter.");
  return { saida: await pdf.save(), substituicoes };
}
