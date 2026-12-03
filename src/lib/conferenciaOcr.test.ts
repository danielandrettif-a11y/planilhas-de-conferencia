import { describe, expect, it, vi } from "vitest";
import { conferirGradeOcr } from "./conferenciaOcr";

const linha = (...valores: string[]) => ({ valores, y: 20, altura: 8, dentro: true });
const cab = linha("Convênio", "NF", "DATA", "APRES.", "IRF", "PIS", "COFINS", "IRPJ", "CSLL", "ISS/TX", "Líquido");

describe("conferência de mapa digitalizado", () => {
  it("relê divergências de valores, preserva zeros da NF e recupera nome em célula mesclada", async () => {
    const reler = vi.fn(async (_, coluna: number) => coluna === 4 ? "0,00" : "");
    const resultado = await conferirGradeOcr([
      cab,
      linha("EMPRESA", "00017", "01/10/26", "100,00", "9,00", "0,00", "0,00", "10,00", "0,00", "0,00", "90,00"),
      linha("PORTO", "SEGURO —", "02/10/26", "20,00", "0,00", "0,00", "0,00", "0,00", "0,00", "0,00", "20,00"),
      linha("TOTAL", "", "", "120,00", "0,00", "0,00", "0,00", "10,00", "0,00", "0,00", "110,00"),
    ], reler);
    expect(resultado[1]).toEqual({ valores: ["EMPRESA", "00017", "01/10/26", 100, 0, 0, 0, 10, 0, 0, 90], aviso: "" });
    expect(resultado[2].valores.slice(0, 2)).toEqual(["PORTO SEGURO", ""]);
    expect(resultado[3].aviso).toBe("");
  });

  it("preserva o texto ilegível e sinaliza divergências quando a releitura não confirma o valor", async () => {
    const resultado = await conferirGradeOcr([
      cab, linha("EMPRESA", "", "01/10/26", "100,00", "0,00", "0,00", "0,00", "10,00", "0,00", "0,00", "A GBA"),
      linha("TOTAL", "", "", "100,00", "0,00", "0,00", "0,00", "10,00", "0,00", "0,00", "90,00"),
    ], async () => "1,00");
    expect(resultado[1].valores[10]).toBe("A GBA");
    expect(resultado[1].aviso).toContain("Valor ilegível");
    expect(resultado[2].aviso).toContain("Subtotal sem soma completa");
  });
});
