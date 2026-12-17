import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { acoplarPdfs } from "./acopladorPdf";

async function pdf(nome: string, larguras: number[]): Promise<File> {
  const doc = await PDFDocument.create();
  larguras.forEach(largura => doc.addPage([largura, 300]));
  const bytes = await doc.save();
  return { name: nome, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) } as File;
}

describe("acoplador de PDF", () => {
  it("mantém todas as páginas e segue a ordem selecionada", async () => {
    const primeiro = await pdf("primeiro.pdf", [101, 102]);
    const segundo = await pdf("segundo.pdf", [201]);
    const bytes = await acoplarPdfs([segundo, primeiro]);
    const resultado = await PDFDocument.load(bytes);
    expect(resultado.getPages().map(pagina => pagina.getWidth())).toEqual([201, 101, 102]);
  });
  it("identifica o arquivo inválido sem gerar um PDF parcial", async () => {
    const valido = await pdf("valido.pdf", [100]);
    const invalido = { name: "invalido.pdf", arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer } as File;
    await expect(acoplarPdfs([valido, invalido])).rejects.toThrow("invalido.pdf");
  });
  it("exige pelo menos dois arquivos", async () => {
    await expect(acoplarPdfs([])).rejects.toThrow("pelo menos dois");
  });
});
