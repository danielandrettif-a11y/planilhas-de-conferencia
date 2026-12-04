import { expect, it } from "vitest";
import { extrairProvisoes } from "./decimoTerceiroMensal";

it("lê a provisão mensal do total de cada empresa e identifica valores ausentes", () => {
  const titulo = "Base Avos Anterior Transferido Ajuste Provisão Pago Adiantado Indenizado Saldo";
  const linha = "Mensal 21.958,00 70,0000 16.037,25 0,00 431,25 1.829,83 0,00 0,00 0,00 18.298,33";
  const paginas = [
    { numero: 1, cabecalho: ["0001 EMPRESA ALFA Pág. 1"], linhas: ["0001 EMPRESA ALFA Pág. 1", "Total Empresa:", titulo, linha] },
    { numero: 2, cabecalho: ["0002 EMPRESA BETA Pág. 1"], linhas: ["0002 EMPRESA BETA Pág. 1", "Total Empresa:", titulo, linha.replace("1.829,83", "2.000,00")] },
    { numero: 3, cabecalho: ["0003 EMPRESA GAMA Pág. 1"], linhas: ["Total Empresa:", titulo, "Mensal 1,00"] },
  ];
  const resultado = extrairProvisoes(paginas);
  expect(resultado.map(e => e.valor)).toEqual([182983, 200000, null]);
  expect(resultado[2].erro).toContain("segurança");
});
