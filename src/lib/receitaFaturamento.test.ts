import { expect, it } from "vitest";
import { conciliarReceita } from "./receitaFaturamento";
import type { LancamentoFaturamento } from "./faturamento";

it("mantém lançamentos com NF igual de clientes diferentes para conferência", () => {
  const mapa: LancamentoFaturamento[] = [{ data: 46000, valor: 100, doc: "7", debito: null, credito: null, cliente: "EMPRESA ALFA", natureza: "liquido", historico: "EMPRESA ALFA" }];
  const receita: LancamentoFaturamento[] = [{ data: 46000, valor: 100, doc: "7", debito: null, credito: null, natureza: "liquido", historico: "VALOR RECEBIDO EMPRESA BETA NF 7" }];
  const resultado = conciliarReceita(mapa, receita);
  expect(resultado.duplicados).toBe(0);
  expect(resultado.revisar).toBe(1);
  expect(resultado.restantes[0].avisoRevisao).toContain("Possível lançamento");
});
