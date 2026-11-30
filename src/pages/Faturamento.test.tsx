import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ExcelJS from "exceljs";
import { expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import Faturamento from "./Faturamento";
import type { Linha } from "@/lib/faturamento";

function arquivoDeTeste(abas: Record<string, Linha[]>) {
  const livro = XLSX.utils.book_new();
  for (const [nome, linhas] of Object.entries(abas)) {
    XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(linhas), nome);
  }
  return new NodeFile([XLSX.write(livro, { type: "buffer", bookType: "xlsx" })], "faturamento.xlsx");
}

function iniciar(empresa: string, arquivo: NodeFile) {
  render(<Faturamento />);
  const campo = screen.getByLabelText(/planilha de faturamento/i);
  expect(campo).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Empresa"), { target: { value: empresa } });
  fireEvent.change(screen.getByLabelText(/competência/i), { target: { value: "132026" } });
  expect(campo).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/competência/i), { target: { value: "092026" } });
  expect(campo).toBeEnabled();
  fireEvent.change(campo, { target: { files: [arquivo] } });
  fireEvent.click(screen.getByRole("button", { name: "Analisar faturamento" }));
}

it("isola a empresa, exige revisão das datas e gera o Excel com as retenções", async () => {
  iniciar("Empresa A", arquivoDeTeste({
    "RECEITA Empresa B": [["Planilha de outra empresa sem estrutura reconhecível"]],
    "MAPA Empresa B": [["Relatório que geraria erro"]],
    "MAPA Empresa A": [
      [],
      ["Data de emissão", "Nº da NF", "Fornecedor", "Valor bruto", "ISS retido", "Valor líquido", "INSS retido"],
      ["2026-08-31", "00123", "Fornecedor Fictício", 100, 5, 92, 3],
      ["2026-07-30", "00124", "Outro Fornecedor", 60, 0, 60, 0],
    ],
  }));

  expect(await screen.findByText("Datas fora da competência (2)")).toBeInTheDocument();
  expect(screen.getByText("MAPA Empresa A, linha 3")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Baixar importação" })).toBeNull();
  const aplicar = screen.getByRole("button", { name: "Aplicar revisão das datas" });
  expect(aplicar).toBeDisabled();
  const [primeira, segunda] = screen.getAllByLabelText("Decisão");
  fireEvent.change(primeira, { target: { value: "corrigir" } });
  fireEvent.change(segunda, { target: { value: "excluir" } });
  fireEvent.change(screen.getByLabelText("Data corrigida"), { target: { value: "2026-08-31" } });
  expect(aplicar).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Data corrigida"), { target: { value: "2026-09-02" } });
  fireEvent.click(aplicar);

  const createObjectURL = vi.fn((_blob: NodeBlob) => "blob:faturamento");
  let nomeBaixado = "";
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    nomeBaixado = this.download;
  });
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  vi.stubGlobal("Blob", NodeBlob);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Baixar importação" }));
    expect(await screen.findByRole("status")).toHaveTextContent("3 PJ");
    expect(nomeBaixado).toBe("Faturamento Empresa A 09-2026 - Importação.xlsx");

    const livro = new ExcelJS.Workbook();
    const bytes = Buffer.from(await createObjectURL.mock.calls[0][0].arrayBuffer());
    await livro.xlsx.load(bytes as unknown as Parameters<typeof livro.xlsx.load>[0]);
    const aba = livro.getWorksheet("Planilha1")!;
    expect((aba.getRow(1).values as ExcelJS.CellValue[]).slice(1))
      .toEqual(["DATA", "VALOR", "DEBITO", "CREDITO", "Doc", "HISTORICO"]);
    expect(aba.rowCount).toBe(4);
    expect([2, 3, 4].map(l => aba.getCell("B" + l).value)).toEqual([5, 3, 92]);
    expect(aba.getCell("E2").value).toBe("00123");
    expect(aba.getCell("A2").value).toEqual(new Date("2026-09-02T00:00:00Z"));
    expect(aba.getCell("A2").note).toBe("Data original: 31/08/2026");
    expect(aba.getCell("F3").value).toMatch(/INSS RETIDO NF 00123 DO CONVÊNIO FORNECEDOR FICTÍCIO/);
  } finally {
    cleanup();
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("sugere os campos reconhecidos e pede o destino de uma coluna monetária adicional", async () => {
  iniciar("Empresa fictícia", arquivoDeTeste({
    Faturamento: [
      ["DATA", "NF", "FORNECEDOR", "VALOR LÍQUIDO", "Retenção do relatório"],
      ["2026-09-02", "100", "Fornecedor Fictício", 90, 10],
    ],
  }));
  expect(await screen.findByRole("heading", { name: "Conferir colunas" })).toBeInTheDocument();
  expect(screen.getByLabelText(/nota fiscal/i)).toHaveValue("1");
  const aplicar = screen.getByRole("button", { name: "Aplicar mapeamento" });
  const confirmar = screen.getByLabelText("Conferi as colunas e o intervalo dos registros.");
  fireEvent.click(confirmar);
  expect(aplicar).toBeDisabled();
  fireEvent.change(screen.getByLabelText("INSS"), { target: { value: "4" } });
  fireEvent.click(confirmar);
  fireEvent.click(aplicar);

  expect(await screen.findByText(/INSS RETIDO NF 100/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Baixar importação" })).toBeEnabled();
});
