import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { pdfParaExcel } from "./conversorArquivos";

const mock = vi.hoisted(() => ({
  paginas: [] as { str: string; transform: number[]; width: number; height: number }[][],
  destroy: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker" }));
vi.mock("pdfjs-dist", () => ({
  GlobalWorkerOptions: { workerSrc: "" },
  getDocument: () => ({
    promise: Promise.resolve({
      numPages: mock.paginas.length,
      getPage: async (n: number) => ({
        getViewport: () => ({ convertToViewportPoint: (x: number, y: number) => [x, y] }),
        getTextContent: async () => ({ items: mock.paginas[n - 1] }),
        cleanup: vi.fn(),
      }),
    }),
    destroy: mock.destroy,
  }),
}));

describe("conversão de PDF para Excel", () => {
  it("gera uma aba por página e avisa sobre páginas sem texto", async () => {
    mock.paginas = [[
      { str: "Fornecedor", transform: [1, 0, 0, 1, 10, 20], width: 40, height: 10 },
      { str: "Valor", transform: [1, 0, 0, 1, 120, 20], width: 25, height: 10 },
      { str: "Empresa", transform: [1, 0, 0, 1, 10, 40], width: 40, height: 10 },
      { str: "100,00", transform: [1, 0, 0, 1, 120, 40], width: 30, height: 10 },
    ], []];
    const result = await pdfParaExcel(new Uint8Array([1, 2]));
    expect(result.paginasSemTexto).toEqual([2]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(result.saida as unknown as Parameters<typeof wb.xlsx.load>[0]);
    expect(wb.worksheets.map(aba => aba.name)).toEqual(["Página 1", "Página 2"]);
    expect(wb.getWorksheet("Página 1")!.getCell("A1").value).toBe("Fornecedor");
    expect(wb.getWorksheet("Página 1")!.getCell("B2").value).toBe("100,00");
    expect(mock.destroy).toHaveBeenCalled();
  });

  it("informa quando todas as páginas precisam de OCR", async () => {
    mock.paginas = [[], []];
    await expect(pdfParaExcel(new Uint8Array([1]))).rejects.toThrow("OCR");
    expect(mock.destroy).toHaveBeenCalled();
  });
});
