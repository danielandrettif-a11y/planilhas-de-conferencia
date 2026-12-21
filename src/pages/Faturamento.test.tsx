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

function anexar(abas: Record<string, Linha[]>, formato: "xlsx" | "xls" | "ods" = "xlsx", modo: "Receita" | "Mapa" = "Mapa") {
  const livro = XLSX.utils.book_new();
  for (const [nome, linhas] of Object.entries(abas)) {
    XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(linhas, { cellDates: true }), nome);
  }
  const arquivo = new NodeFile([XLSX.write(livro, { type: "buffer", bookType: formato })], `faturamento.${formato}`);
  render(<Faturamento />);
  if (modo === "Receita") fireEvent.click(screen.getByRole("radio", { name: "Receita" }));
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

it.each(["ods", "xlsx", "xls"] as const)("mantém as datas originais do mapa e da receita em %s", async formato => {
  const datas = [new Date("2026-11-03T00:00:00Z"), new Date("2027-01-01T00:00:00Z")];
  for (const modo of ["Mapa", "Receita"] as const) {
    const cabecalho = modo === "Mapa"
      ? ["CONVÊNIO", "NF", "DATA", "VALOR BRUTO", "IRRF", "LÍQUIDO"]
      : ["DÉB.", "CRÉD.", "VALOR", "DIA", "HISTÓRICO"];
    const linhas = datas.map((data, indice): Linha => {
      // XLS e XLSX guardam datas como números de série; ODS guarda datas explícitas.
      const valorData = formato === "ods" ? data : (data.getTime() - Date.UTC(1899, 11, 30)) / 86400000;
      return modo === "Mapa" ? ["CLIENTE FICTÍCIO", indice + 1, valorData, 100, 5, 95]
        : [42, 231, 100, valorData, `CLIENTE FICTÍCIO NF ${indice + 1}`];
    });
    const createObjectURL = vi.fn((_blob: NodeBlob) => "blob:faturamento-data");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    vi.stubGlobal("Blob", NodeBlob);
    try {
      anexar({ MOVIMENTOS: [cabecalho, ...linhas] }, formato, modo);
      fireEvent.click(await screen.findByRole("button", { name: "Baixar importação" }));
      await screen.findByText(/Importação baixada/);
      const arquivo = new ExcelJS.Workbook();
      const bytes = Buffer.from(await createObjectURL.mock.calls[0][0].arrayBuffer());
      await arquivo.xlsx.load(bytes as unknown as Parameters<typeof arquivo.xlsx.load>[0]);
      const aba = arquivo.getWorksheet("Planilha1")!;
      const encontradas = new Set<string>();
      aba.eachRow((linha, numero) => { if (numero > 1 && linha.getCell(1).value instanceof Date) encontradas.add((linha.getCell(1).value as Date).toISOString().slice(0, 10)); });
      expect([...encontradas]).toEqual(["2026-11-03", "2027-01-01"]);
    } finally {
      cleanup(); click.mockRestore(); vi.unstubAllGlobals();
    }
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

it("oferece somente Receita e Mapa",()=>{
  render(<Faturamento />);
  expect(screen.getByRole("radio", {name:"Receita"})).toBeInTheDocument();
  expect(screen.getByRole("radio", {name:"Mapa"})).toBeInTheDocument();
  expect(screen.queryByRole("radio", {name:"Receita + Mapa"})).toBeNull();
});

it("pede apenas o destino da coluna com valores não identificados antes de liberar o download", async () => {
  anexar({ RETENCOES: [
    ["LEI 10.833", "NOTA", "VALOR", "IR\\F", "PIS", "COFINS", "IR\\OP", "CSLL", "ISS", "TAXA", "LÍQUIDO", "PAGAMENTO"],
    ["CONVÊNIO FICTÍCIO", 123, 100, 1, 0, 0, 2, 0, 0, 0, 97, "01/11/2026"],
  ] });
  expect(await screen.findByText("Confira somente estas colunas")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Baixar importação" })).toBeNull();
  const confirmar = screen.getByRole("button", { name: "Confirmar e organizar" });
  expect(confirmar).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/coluna G/i), { target: { value: "irpj" } });
  expect(confirmar).toBeEnabled();
  fireEvent.click(confirmar);
  expect(await screen.findByText("Organização concluída")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Baixar importação" })).toBeEnabled();
});
