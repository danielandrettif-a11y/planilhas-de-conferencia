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

it("padroniza recebimentos e impostos com o mesmo convênio da nota", () => {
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
  "VALOR DO I.S.S. Á RECUPERAR NF 263 DO CONVÊNIO PLANO DE SAUDE EXEMPLO LTDA REFERENTE SERVIÇOS PRESTADOS.",
  "VALOR RECEBIDO NF 264 DO CONVÊNIO PLANO DE SAUDE EXEMPLO LTDA REFERENTE SERVIÇOS PRESTADOS.",
  "VALOR DO I.S.S. Á RECUPERAR NF 264 DO CONVÊNIO PLANO DE SAUDE EXEMPLO LTDA REFERENTE SERVIÇOS PRESTADOS.",
 ]);
 expect(saida.every(l => l.debito === null && l.credito === null)).toBe(true);
 expect(saida.map(l => l.doc)).toEqual(["263", "263", "264", "264"]);
});

it("concilia imposto por NF e associa retenções sem NF ao convênio confirmado", () => {
 const base = { data: 46000, debito: null, credito: null };
 const mapa:LancamentoFaturamento[]=[
  {...base,doc:"100",valor:95,natureza:"liquido",cliente:"EMPRESA TESTE",historico:""},
  {...base,doc:"100",valor:5,natureza:"pis",cliente:"EMPRESA TESTE",historico:""},
  {...base,doc:"",valor:190,natureza:"liquido",cliente:"ASSOC. EXEMPLOSAUDE",historico:""},
  {...base,doc:"",valor:10,natureza:"pis",cliente:"ASSOC. EXEMPLOSAUDE",historico:""},
 ];
 const receita:LancamentoFaturamento[]=[
  {...base,doc:"100",valor:95,natureza:"liquido",historico:"VALOR CREDITADO EMPRESA TESTE"},
  {...base,doc:"100",valor:5,natureza:"pis",historico:"VALOR DO PIS"},
  {...base,doc:"",valor:190,natureza:"liquido",historico:"VALOR CREDITADO ASSOCIACAO EXEMPLOSAUDE"},
  {...base,doc:"",valor:10,natureza:"pis",historico:"VALOR DO PIS"},
 ];
 expect(conciliarReceita(mapa,receita)).toMatchObject({duplicados:4,revisar:0,restantes:[]});
});

it("mantém retenção sem identificação suficiente e sinaliza a possível repetição",()=>{
 const base={data:46000,debito:null,credito:null,doc:"",valor:10,natureza:"pis"};
 const resultado=conciliarReceita([{...base,cliente:"EMPRESA TESTE",historico:""}],[{...base,historico:"PIS A COMPENSAR"}]);
 expect(resultado.duplicados).toBe(0);
 expect(resultado.revisar).toBe(1);
 expect(resultado.restantes).toHaveLength(1);
});

it("preserva impostos sem convênio identificável e sinaliza a conferência",()=>{
 const linhas=[["DÉB.","CRÉD.","VALOR","DIA","HISTÓRICO"],[253,1715,5,"01/10/2026","VALOR DO ISS NF 999"],[28,1715,10,"01/10/2026","PIX PESSOA EXEMPLO"]];
 const resultado=transformarReceita(identificarReceitasFaturamento([linhas],false,[0])[0].receitas);
 expect(resultado[0].historico).toBe("VALOR DO ISS NF 999");
 expect(resultado[0].avisoRevisao).toContain("convênio");
 expect(resultado[1].historico).toBe("PIX PESSOA EXEMPLO");
});

it("padroniza IR retido com convênio explícito e mantém IRPJ separado",()=>{
 const linhas=[["DÉB.","CRÉD.","VALOR","DIA","HISTÓRICO"],
  [253,1715,5,"01/10/2026","Valor do IR\\Retido   Do IMNE"],
  [253,1715,6,"01/10/2026","Valor do IRRF Retido Do EXEMPLO NF 2293"],
  [253,1715,7,"01/10/2026","VALOR IRPJ NF 2293"],
  [28,1715,100,"01/10/2026","EMPRESA EXEMPLO NF 2293"]];
 const saida=transformarReceita(identificarReceitasFaturamento([linhas],false,[0])[0].receitas);
 expect(saida[0].historico).toBe("VALOR IRRF RETIDO NA FONTE DO CONVÊNIO IMNE REFERENTE SERVIÇOS PRESTADOS.");
 expect(saida[1].historico).toBe("VALOR IRRF RETIDO NA FONTE NF 2293 DO CONVÊNIO EMPRESA EXEMPLO REFERENTE SERVIÇOS PRESTADOS.");
 expect(saida[2].historico).toContain("VALOR I.R.P.J. À REC-ÓRG. PÚBLICO.");
});

it("padroniza ISS com pontos e convênio no histórico, usando a NF da coluna",()=>{
 const linhas=[["DÉB.","CRÉD.","VALOR","DIA","DOC","HISTÓRICO"],
  [253,1715,5,"01/10/2026","4978","Valor do I.S.S. À Recuperar DO IMNE"],
  [253,1715,6,"01/10/2026","4956","Valor do I.S.S. À Recuperar do Plano Ases"],
  [253,1715,7,"01/10/2026","4866","Valor do I.S.S. À Recuperar DO Unimed Campos"]];
 const saida=transformarReceita(identificarReceitasFaturamento([linhas],false,[0])[0].receitas);
 expect(saida.map(x=>x.historico)).toEqual([
  "VALOR DO I.S.S. Á RECUPERAR NF 4978 DO CONVÊNIO IMNE REFERENTE SERVIÇOS PRESTADOS.",
  "VALOR DO I.S.S. Á RECUPERAR NF 4956 DO CONVÊNIO PLANO ASES REFERENTE SERVIÇOS PRESTADOS.",
  "VALOR DO I.S.S. Á RECUPERAR NF 4866 DO CONVÊNIO UNIMED CAMPOS REFERENTE SERVIÇOS PRESTADOS.",
 ]);
});
