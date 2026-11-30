import { expect, it } from "vitest";
import { conciliarReceita, transformarReceita } from "./receitaFaturamento";
import type { LancamentoFaturamento } from "./faturamento";
import { identificarReceitasFaturamento } from "./normalizadorFaturamento";

it("mantém lançamentos com NF igual de clientes diferentes para conferência", () => {
  const mapa: LancamentoFaturamento[] = [{ data: 46000, valor: 100, doc: "7", debito: null, credito: null, cliente: "EMPRESA ALFA", natureza: "liquido", historico: "EMPRESA ALFA" }];
  const receita: LancamentoFaturamento[] = [{ data: 46000, valor: 100, doc: "7", debito: null, credito: null, natureza: "liquido", historico: "VALOR RECEBIDO EMPRESA BETA NF 7" }];
  const resultado = conciliarReceita(mapa, receita);
  expect(resultado.duplicados).toBe(0);
  expect(resultado.revisar).toBe(1);
  expect(resultado.restantes[0].avisoRevisao).toContain("Possível lançamento");
});

it("padroniza o recebimento simples sem alterar os históricos de impostos", () => {
 const linhas = [
  ["DÉB.", "CRÉD.", "VALOR", "DIA", "HISTÓRICO"],
  [28, 1715, 5234, "01/10/2026", "PLANO DE SAUDE EXEMPLO LTDA NF. 263"],
  [253, 1715, 275.47, "01/10/2026", "VALOR DO ISS A RECUPERAR PLANO DE SAUDE NF. 263"],
  [28, 1715, 4000, "07/10/2026", "PLANO DE SAUDE EXEMPLO LTDA NF. 264"],
  [253, 1715, 210.53, "07/01/2026", "VALOR DO ISS A RECUPERAR PLANO DE SAUDE NF. 264"],
 ];
 const resultado = identificarReceitasFaturamento([linhas], false, [0])[0];
 const saida = transformarReceita(resultado.receitas);
 expect(saida.map(l => l.historico)).toEqual([
  "VALOR RECEBIDO NF 263 DO CONVÊNIO PLANO DE SAUDE EXEMPLO LTDA REFERENTE SERVIÇOS PRESTADOS.",
  "VALOR DO ISS A RECUPERAR PLANO DE SAUDE NF. 263",
  "VALOR RECEBIDO NF 264 DO CONVÊNIO PLANO DE SAUDE EXEMPLO LTDA REFERENTE SERVIÇOS PRESTADOS.",
  "VALOR DO ISS A RECUPERAR PLANO DE SAUDE NF. 264",
 ]);
 expect(saida.every(l => l.debito === null && l.credito === null)).toBe(true);
 expect(saida.map(l => l.doc)).toEqual(["263", "263", "264", "264"]);
});
