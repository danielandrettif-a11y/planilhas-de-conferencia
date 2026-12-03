import {describe,it,expect} from "vitest";
import {dataISO,normalizarFaturamento,identificarReceitasFaturamento,identificarMapasFaturamento,EstruturaDesconhecida,type MapeamentoManual} from "./normalizadorFaturamento";
import {converterGrupoFaturamento,type Linha} from "./faturamento";
import {exportarPerfil,lerPerfil} from "./perfisFaturamento";
const mapa:Linha[]=[["CONVENIOS","NF","DATA CREDITO","BRUTO","IRF","PIS","LIQ.REC"],["CLIENTE FICTICIO",1,"2026-10-02",100,2,3,95]];
describe("Normalizador de faturamento",()=>{
 it("separa três empresas com estruturas de receita diferentes",()=>{
 const receitas:Linha[][]=[
 [["DOC","DÉB.","CRÉD.","VALOR","DIA"],[1,42,1715,95,"2026-10-02","VR RECEBIDO CLIENTE FICTICIO"]],
 [["","DÉB","CRÉD","N.F","V. PAGO","NOME CONVÊNIO"],["2026-10-02",42,1715,1,95,"VR RECEBIDO CLIENTE FICTICIO"],["2026-10-02",42,100,1,3,"PIS A COMPENSAR"]],
 [["2026-10-02",42,1715,1,95,"VR RECEBIDO CLIENTE FICTICIO"],["2026-10-02",42,100,1,2,"IRRF"]]
 ];
 const t=normalizarFaturamento(receitas.flatMap(r=>[r,mapa]),false,["RECEITA A","MAPA A","RECEITA B","MAPA B","RECEITA C","MAPA C"]);
 expect(t.grupos).toHaveLength(3);
 expect(t.grupos.map(g=>g.notas.length)).toEqual([1,1,1]);
 expect(t.grupos.map(g=>converterGrupoFaturamento(g).duplicadosPrimeira)).toEqual([1,2,2]);
 });
 it("permite mapear formato desconhecido e recusa colunas repetidas",()=>{
 const linhas:Linha[]=[["X","Y","Z","W","Q"],["CLIENTE FICTICIO",1,"2026-10-02",100,100]];
 expect(()=>normalizarFaturamento([linhas])).toThrow(EstruturaDesconhecida);
 const m:MapeamentoManual={aba:1,tipo:"mapa",inicio:2,fim:2,colunas:{nome:0,doc:1,data:2,bruto:3,liquido:4}};
 expect(converterGrupoFaturamento(normalizarFaturamento([linhas],false,[],[m]).grupos[0]).pj[0].valor).toBe(100);
 expect(()=>normalizarFaturamento([linhas],false,[],[{...m,colunas:{...m.colunas,liquido:3}}])).toThrow();
 expect(lerPerfil(exportarPerfil([m]))).toEqual([m]);
 expect(()=>lerPerfil('{"versao":1,"mapeamentos":[{"aba":1,"tipo":"mapa","inicio":2,"fim":4,"colunas":{"cliente":"texto"}}]}')).toThrow();
 });
});

it("ignora resumos fiscais e rodapé da receita sem descartar lançamentos incompletos", () => {
 const linhas:Linha[]=[
  ["DÉB.","CRÉD.","VALOR","DIA","HISTÓRICO"],
  [28,1715,100,"2026-10-01","RECEBIMENTO FICTÍCIO NF 123"],
  ["BASE DE CÁLCULO ISS",null,null,200,10],
  [null,null,null,"CAMPOS DOS GOYTACAZES, 31 DE OUTUBRO DE 2026"],
 ];
 const resultado=identificarReceitasFaturamento([linhas],false,[0])[0];
 expect(resultado.erro).toBe("");
 expect(resultado.receitas).toHaveLength(1);
 const invalida=[...linhas,[null,1715,70,"2026-10-02","RECEBIMENTO FICTÍCIO NF 124"]];
 expect(identificarReceitasFaturamento([invalida],false,[0])[0].erro).toContain("conta contábil não reconhecida");
});

it("ignora rodapé de cidade na coluna de valor e preserva a validação de lançamentos", () => {
 const linhas:Linha[]=[
  ["DÉB.","CRÉD.","VALOR","DIA","HISTÓRICO"],
  [28,1715,100,"2026-10-01","RECEBIMENTO FICTÍCIO NF 123"],
  [null,null,"CAMPOS DOS GOYTACAZES/RJ, 31 DE OUTUBRO DE 2026"],
 ];
 const resultado=identificarReceitasFaturamento([linhas],false,[0])[0];
 expect(resultado.erro).toBe("");
 expect(resultado.receitas).toHaveLength(1);
 const invalida=[...linhas,[28,1715,"valor inválido","2026-10-02","RECEBIMENTO FICTÍCIO NF 124"]];
 expect(identificarReceitasFaturamento([invalida],false,[0])[0].erro).toContain("valor monetário inválido");
});

it("reconhece receita com cabeçalhos repetidos e resumo sem gerar lançamentos extras",()=>{
 const linhas:Linha[]=[
  ["DATA","DÉB.","CRÉD.","NF","VR.PAGO","NOME CONVÊNIO"],
  ["01/10/2026",42,231,1,95,"VR RECEBIDO CLIENTE EXEMPLO"],
  ["EMPRESA EXEMPLO"],
  ["RECEBIMENTOS DO MÊS DE OUTUBRO"],
  ["DATA","DÉB.","CRÉD.","NF","VR.PAGO","NOME CONVÊNIO"],
  ["02/10/2026",42,231,"",42,"Valor Creditado PIX EXEMPLO"],
  ["TOTAL DA RECEITA",null,null,null,137],
 ];
 const r=identificarReceitasFaturamento([linhas],false,[0])[0];
 expect(r.erro).toBe("");
 expect(r.receitas.map(x=>x.valor)).toEqual([9500,4200]);
});

it("preserva NF ausente no mapa com subtotal e cabeçalho repetido",()=>{
 const linhas:Linha[]=[
  ["CONVENIOS","DATA","NF","VALOR","","DESCONTOS"],
  ["","CREDITO","","APRES.","IRF","PIS","COFINS","IRPJ","CSLL","ISS/TX","","LIQ.REC"],
  ["CLIENTE EXEMPLO","01/10/2026",123,100,0,0,0,0,0,5,0,95],
  [null,null,null,100,0,0,0,0,0,5,0,95],
  ["","CREDITO","NF","APRES.","IRF","PIS","COFINS","IRPJ","CSLL","ISS/TX","GLOSA","LIQ.REC"],
  ["OUTRO EXEMPLO","02/10/2026","-",200,0,0,0,0,0,10,0,190],
 ];
 const resultado=identificarMapasFaturamento([linhas],false,[0])[0];
 expect(resultado.erro).toBe("");
 expect(resultado.notas.map(n=>n.doc)).toEqual(["123",""]);
});

it("reconhece mapa de retenções com cabeçalho de convênio vazio e datas mistas",()=>{
 const h=["","NF","DATA","APRES","IRRF","PIS","COFINS","IRPJ","CSLL","ISS/TX","LIQUIDO"];
 const linhas:Linha[]=[h,
  ["CONVÊNIO A","001",new Date(Date.UTC(2026,9,1)),100,0,0,0,2,0,0,98],
  ["CONVÊNIO B","","29/10/26,",120,3,0,0,0,0,0,117],
  ["TOTAL","","",220,3,0,0,2,0,0,215]];
 const [mapa]=identificarMapasFaturamento([linhas],false,[0]);
 expect(mapa.erro).toBe("");
 expect(mapa.notas.map(n=>[n.nome,n.doc,dataISO(n.data),n.valores.irf,n.valores.irpj])).toEqual([
  ["CONVÊNIO A","001","2026-10-01",0,200],["CONVÊNIO B","","2026-10-29",300,0],
 ]);
 expect(identificarMapasFaturamento([[h,["CONVÊNIO","1","31/02/26",100,0,0,0,0,0,0,100]]],false,[0])[0].erro).toContain("data inválida");
 expect(identificarMapasFaturamento([[h.slice(0,7).concat(["CSLL","ISS/TX","LIQUIDO"])]],false,[0])).toEqual([]);
});
