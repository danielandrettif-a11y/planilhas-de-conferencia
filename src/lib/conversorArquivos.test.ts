import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import * as XLSX from "xlsx";
import { excelParaPdf, organizarTextoPdf } from "./conversorArquivos";

describe("conversor de arquivos", () => {
  it("agrupa texto do PDF por linha e posição", () => {
    const linhas = organizarTextoPdf([
      { texto: "Empresa", x: 10, y: 20, largura: 40, altura: 10 },
      { texto: "Valor", x: 120, y: 20, largura: 25, altura: 10 },
      { texto: "Exemplo", x: 10, y: 40, largura: 42, altura: 10 },
      { texto: "100,00", x: 120, y: 40, largura: 30, altura: 10 },
    ]);
    expect(linhas).toEqual([["Empresa", "Valor"], ["Exemplo", "100,00"]]);
  });

  it("gera PDF de várias abas e pagina colunas e textos longos", async () => {
    const livro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([
      ["Data", "Fornecedor", "NF", "Valor", "ISS", "PIS", "COFINS"],
      ["01/10/2026", "Empresa de exemplo", "00123", 500, 25, 0, 0],
      ["Texto longo ".repeat(500)],
    ]), "Outubro");
    XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([["Conteúdo da segunda aba"]]), "Novembro");
    const bytes = XLSX.write(livro, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const resultado = await excelParaPdf(new Uint8Array(bytes));
    const pdf = await PDFDocument.load(resultado.saida);
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3);
    expect(resultado.substituicoes).toBe(false);
  });
});
