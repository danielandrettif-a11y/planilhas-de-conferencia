import { it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

it("lê o novo modelo com saldo e mantém título, saldo e datas nas colunas corretas", async () => {
  globalThis.DOMMatrix = class {} as typeof DOMMatrix;
  const bytesPrototype = Uint8Array.prototype as Uint8Array & { toHex?: () => string };
  bytesPrototype.toHex ??= function () { return Array.from(this as Uint8Array, n => n.toString(16).padStart(2, "0")).join(""); };
  const math = Math as typeof Math & { sumPrecise?: (values: Iterable<number>) => number };
  math.sumPrecise ??= values => Array.from(values).reduce((sum, value) => sum + value, 0);
  const { parsePagamentosPdfDetailed } = await import("./parsePagamentosPdf");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(resolve("node_modules/pdfjs-dist/build/pdf.worker.min.mjs")).href;

  const doc = await PDFDocument.create();
  const page = doc.addPage([792, 612]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const text = (value: string, x: number, y: number) => page.drawText(value, { x, y, size: 8, font });
  text("Número título", 55, 570); text("Título", 155, 570); text("Data emissão", 380, 570);
  text("Data vencimento programado", 465, 570); text("Valor aberto", 550, 555);
  text("Valor título", 611, 555); text("Data baixa", 685, 555);
  text("12345", 55, 525); text("FORNECEDOR EXEMPLO", 155, 525);
  text("01/10/2026", 398, 525); text("12/11/2026", 484, 525);
  text("300,00", 570, 525); text("1.000,00", 640, 525);
  text("67890", 55, 500); text("OUTRO FORNECEDOR", 155, 500);
  text("01/10/2026", 398, 500); text("15/11/2026", 484, 500);
  text("0,00", 588, 500); text("2.000,00", 640, 500); text("15/11/2026", 696, 500);
  const bytes = await doc.save();
  const result = await parsePagamentosPdfDetailed({ arrayBuffer: async () => Uint8Array.from(bytes).buffer } as File);
  expect(result.linhasSuspeitas).toBe(0);
  expect(result.rows).toHaveLength(2);
  expect(result.rows[0]).toMatchObject({ numero: "12345", fornecedor: "FORNECEDOR EXEMPLO", valorTitulo: 1000, valorAberto: 300, dataBaixa: null, dataProgramada: new Date(2026, 10, 12) });
  expect(result.rows[1]).toMatchObject({ numero: "67890", valorTitulo: 2000, valorAberto: 0, dataBaixa: new Date(2026, 10, 15) });
});
