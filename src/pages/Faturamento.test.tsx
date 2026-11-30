import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ExcelJS from "exceljs";
import { expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import Faturamento from "./Faturamento";
import type { Linha } from "@/lib/faturamento";

const movimento: Linha[] = [
  ["PLANILHA DE MOVIMENTO"],
  ["EMPRESA FICTÍCIA"],
  ["CAIXA MÊS DE OUTUBRO"],
  ["DÉB.", "CRÉD.", "VALOR", "DIA"],
  [28, 1715, 990, "01/10/2026", "MOVIMENTO FICTÍCIO"],
];
const mapa: Linha[] = [
  ["EMPRESA FICTÍCIA"],
  ["CONVÊNIOS", "", "", "IRF", "PIS", "COFINS", "IRPJ", "CSLL", "ISS/TX", "TAXAS", "LIQ.REC"],
  ["CONVÊNIO FICTÍCIO", "00123", 100, 0, 0, 0, 0, 0, 5, 0, 95, "01/10/2026", 900],
  ["TOTAL", null, 100, 0, 0, 0, 0, 0, 5, 0, 95],
];

function anexar(abas: Record<string, Linha[]>) {
  const livro = XLSX.utils.book_new();
  for (const [nome, linhas] of Object.entries(abas)) {
    XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(linhas), nome);
  }
  const arquivo = new NodeFile([XLSX.write(livro, { type: "buffer", bookType: "xlsx" })], "faturamento.xlsx");
  render(<Faturamento />);
  const campo = screen.getByLabelText(/planilha de faturamento/i);
  expect(campo).toBeEnabled();
  fireEvent.change(campo, { target: { files: [arquivo] } });
}

it("ignora a primeira aba de movimento e converte automaticamente o mapa com NF e data sem título", async () => {
  anexar({ "RECEITA ANO 2026": movimento, "MAPA OUTUBRO": mapa });

  expect(await screen.findByText("Abas ignoradas")).toBeInTheDocument();
  expect(screen.getByText("RECEITA ANO 2026")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "MAPA OUTUBRO" })).toBeInTheDocument();
  expect(screen.queryByLabelText(/competência|primeira linha de dados/i)).toBeNull();

  const createObjectURL = vi.fn((_blob: NodeBlob) => "blob:faturamento");
  let nomeBaixado = "";
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    nomeBaixado = this.download;
  });
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  vi.stubGlobal("Blob", NodeBlob);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Baixar importação" }));
    expect(await screen.findByRole("status")).toHaveTextContent("2 lançamento(s)");
    expect(nomeBaixado).toBe("Faturamento - MAPA OUTUBRO - Importação.xlsx");

    const livro = new ExcelJS.Workbook();
    const bytes = Buffer.from(await createObjectURL.mock.calls[0][0].arrayBuffer());
    await livro.xlsx.load(bytes as unknown as Parameters<typeof livro.xlsx.load>[0]);
    const aba = livro.getWorksheet("Planilha1")!;
    expect((aba.getRow(1).values as ExcelJS.CellValue[]).slice(1))
      .toEqual(["DATA", "VALOR", "DEBITO", "CREDITO", "Doc", "HISTORICO"]);
    expect(aba.rowCount).toBe(3);
    expect([aba.getCell("B2").value, aba.getCell("B3").value]).toEqual([5, 95]);
    expect(aba.getCell("E2").value).toBe("00123");
    expect(aba.getCell("A2").value).toEqual(new Date("2026-10-01T00:00:00Z"));
    expect(aba.getCell("F2").value).toMatch(/I\.S\.S\..*CONVÊNIO FICTÍCIO/);
  } finally {
    cleanup();
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("avisa quando o arquivo contém apenas a planilha de movimento", async () => {
  anexar({ "RECEITA ANO 2026": movimento });
  expect(await screen.findByRole("alert")).toHaveTextContent("Nenhum mapa de faturamento encontrado");
  expect(screen.getByText("RECEITA ANO 2026")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Baixar importação" })).toBeNull();
});

it("pede apenas a escolha da aba quando há mais de um mapa de faturamento", async () => {
  anexar({
    "MAPA A": mapa,
    "MAPA B": [
      ["Data de emissão", "Nº da NF", "Fornecedor", "Valor bruto", "INSS retido", "Valor líquido"],
      ["2026-10-02", "00200", "Fornecedor Fictício", 100, 10, 90],
    ],
  });
  expect(await screen.findByText("Escolha o mapa para baixar")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Baixar importação" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "MAPA B" }));
  expect(screen.getByRole("heading", { name: "MAPA B" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Baixar importação" })).toBeEnabled();
});

it("gera receita e mapa com contas vazias, separação e correspondências conferidas", async () => {
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet([
    ["DÉB.", "CRÉD.", "VALOR", "DIA", "HISTÓRICO"],
    [253, 1715, 5, "01/10/2026", "VALOR DO ISS A RECUPERAR CONVÊNIO FICTÍCIO NF. 00123"],
    [28, 1715, 40, "02/10/2026", "PESSOA FÍSICA NF. 321"],
  ]), "RECEITA");
  XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(mapa), "MAPA");
  const arquivo = new NodeFile([XLSX.write(livro, { type: "buffer", bookType: "xlsx" })], "faturamento.xlsx");
  render(<Faturamento />);
  fireEvent.click(screen.getByRole("radio", { name: "Receita + Mapa" }));
  fireEvent.change(screen.getByLabelText(/planilha de faturamento/i), { target: { files: [arquivo] } });
  expect(await screen.findByText(/1 correspondência\(s\)/)).toBeInTheDocument();

  const createObjectURL = vi.fn((_blob: NodeBlob) => "blob:faturamento");
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  vi.stubGlobal("Blob", NodeBlob);
  try {
    fireEvent.click(screen.getByRole("button", { name: "Baixar importação" }));
    expect(await screen.findByRole("status")).toHaveTextContent("3 lançamento(s)");
    const out = new ExcelJS.Workbook();
    const bytes = Buffer.from(await createObjectURL.mock.calls[0][0].arrayBuffer());
    await out.xlsx.load(bytes as unknown as Parameters<typeof out.xlsx.load>[0]);
    const sh = out.getWorksheet("Planilha1")!;
    expect(sh.getCell("B2").value).toBe(5);
    expect(sh.getCell("B3").value).toBe(95);
    expect(sh.getCell("B4").value).toBeNull();
    expect(sh.getCell("B5").value).toBe(40);
    expect(sh.getCell("E5").value).toBe("321");
    for (const linha of [2, 3, 5]) {
      expect(sh.getCell("C" + linha).value).toBeNull();
      expect(sh.getCell("D" + linha).value).toBeNull();
    }
  } finally {
    cleanup();
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});
