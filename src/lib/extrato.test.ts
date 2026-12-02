import {describe,it,expect} from "vitest";
import {lerExtrato,linhasImportacao} from "./extrato";

describe("simplificação de extrato",()=>{
 it("identifica movimentos, separa saldos e sugere tarifas e créditos PIX e Cielo",()=>{
  const linhas=[
   ["Relatório de banco"],["Data","Histórico","Documento","Valor","Saldo"],
   ["01/10/2026","SALDO ANTERIOR","",2000,2000],
   ["01/10/2026","TARIFA BANCARIA","001","15,99 D",1984.01],
   ["02/10/2026","PIX RECEBIDO","002","1.250,50 C",3234.51],
   ["02/10/2026","PIX ENVIADO","003","100,00 D",3134.51],
   ["03/10/2026","CIELO RECEBIMENTO","004",450,3584.51],
   ["03/10/2026","PAGAMENTO","005",-100,3484.51],
  ];
  const r=lerExtrato([{nome:"Extrato",linhas}]);
  expect(r.map(x=>x.valor)).toEqual([-1599,125050,-10000,45000,-10000]);
  expect(r.map(x=>x.classificacao)).toEqual(["tarifa","pessoa-fisica","nenhum","pessoa-fisica","nenhum"]);
  const l=linhasImportacao(r,"10/2026",null);
  expect(l).toHaveLength(3);
  expect(l[0]).toMatchObject({valor:15.99,debito:2646,credito:null,historico:"VALOR DEBITADO NESTA DATA REFERENTE TARIFA BANCARIA."});
  expect(l[1]).toMatchObject({valor:1250.5,debito:null,credito:232,historico:"VALOR RECEBIDO SERVIÇOS PRESTADOS A PESSOA FISICA REFERENTE MES 10/2026"});
 });
 it("aceita colunas separadas e não confunde débitos PIX com recebimentos",()=>{
  const r=lerExtrato([{nome:"B",linhas:[["Data","Descrição","Débito","Crédito"],["10/10/2026","PIX enviado",100,null],["10/10/2026","PIX recebido",null,25]]}]);
  expect(r.map(x=>[x.valor,x.classificacao])).toEqual([[-10000,"nenhum"],[2500,"pessoa-fisica"]]);
 });
 it("avisa quando o formato ou valor não podem ser identificados",()=>{
  expect(()=>lerExtrato([{nome:"B",linhas:[["sem cabeçalho"]]}])).toThrow("títulos");
  expect(()=>lerExtrato([{nome:"B",linhas:[["Data","Histórico","Valor"],["01/10/2026","PIX","não informado"]]}])).toThrow("linha 2");
  expect(()=>lerExtrato([{nome:"B",linhas:[["Data","Histórico","Valor"],["01/10","PIX",10]]}])).toThrow("data não reconhecida");
 });
});
