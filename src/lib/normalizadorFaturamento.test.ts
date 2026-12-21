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

it("lê modelos de receita com títulos de contas incompletos e cabeçalho repetido",()=>{
 for(const titulo of [["","CRÉD.","VALOR","DIA","COMPLEMENTO HISTÓRICO"],["DOC","DÉB.","VALOR","DIA","COMPLEMENTO DO HISTÓRICO"]]){
  const linhas:Linha[]=[titulo,[42,231,120,"01/11/2026","CONVÊNIO EXEMPLO NF 123"],titulo,[84,231,50,"02/11/2026","OUTRO EXEMPLO NF 124"]];
  const resultado=identificarReceitasFaturamento([linhas],false,[0])[0];
  expect(resultado.erro).toBe("");
  expect(resultado.receitas.map(r=>[r.valor,r.doc])).toEqual([[12000,"123"],[5000,"124"]]);
 }
});

it("lê retenções com nomes sob o título de lei e pula totais",()=>{
 const modelos:Linha[][]=[
  [["LEI","","APRES.","IRF","PIS","COFINS","TAXAS","CSLL","ISS/TX","LIQ.REC",""],["CLIENTE EXEMPLO","C\\NF",100,1,2,3,0,1,0,93,"01/11/2026"],["TOTAL GERAL","",100,1,2,3,0,1,0,93,"'"]],
  [["LEI 10.833","NOTA","VALOR","IR\\F","PIS","COFINS","IR\\OP","CSLL","ISS","TAXA","LÍQUIDO","PAGAMENTO"],["CLIENTE EXEMPLO",123,100,1,2,3,0,1,0,0,93,"01/11/2026"],["SUB TOTAL","",100,1,2,3,0,1,0,0,93,""]],
 ];
 for(const linhas of modelos){
  const resultado=identificarMapasFaturamento([linhas],false,[0])[0];
  expect(resultado.erro).toBe("");
  expect(resultado.notas).toHaveLength(1);
  expect(resultado.notas[0].valores).toMatchObject({irf:100,pis:200,cofins:300,csll:100,liquido:9300});
 }
 expect(identificarMapasFaturamento([modelos[0]],false,[0])[0].notas[0].doc).toBe("C/NF");
 const desconhecida=modelos[1].map(r=>[...r]);
 desconhecida[1][6]=5;
 expect(identificarMapasFaturamento([desconhecida],false,[0])[0].erro).toContain("colunas sem identificação");
});

it("organiza títulos vazios apenas quando os dados indicam colunas sem ambiguidade",()=>{
 const h=["CONVÊNIO","","","VALOR BRUTO","IRRF","LÍQUIDO"];
 const linhas:Linha[]=[h,["EMPRESA A",101,"01/11/2026",100,5,95],["EMPRESA B",102,"02/11/2026",200,10,190]];
 const resultado=identificarMapasFaturamento([linhas],false,[0])[0];
 expect(resultado.erro).toBe("");
 expect(resultado.notas.map(n=>[n.doc,dataISO(n.data)])).toEqual([["101","2026-11-01"],["102","2026-11-02"]]);
 const ambiguo=linhas.map((r,i)=>[...r,...(i===0?[""]:[i===1?"03/11/2026":"04/11/2026"])]);
 expect(identificarMapasFaturamento([ambiguo],false,[0])).toEqual([]);
});

it("permite resolver somente a coluna pendente e mantém IRPJ separado do IRRF",()=>{
 const linhas:Linha[]=[
  ["LEI 10.833","NOTA","VALOR","IR\\F","PIS","COFINS","IR\\OP","CSLL","ISS","TAXA","LÍQUIDO","PAGAMENTO"],
  ["CLIENTE EXEMPLO",123,100,1,0,0,2,0,0,0,97,"01/11/2026"],
 ];
 const antes=identificarMapasFaturamento([linhas],false,[0])[0];
 expect(antes.erro).toContain("colunas sem identificação");
 expect(antes.pendencias?.map(p=>[p.coluna,p.titulo])).toEqual([[6,"IR\\OP"]]);
 const depois=identificarMapasFaturamento([linhas],false,[0],{1:[{coluna:6,destino:"irpj"}]})[0];
 expect(depois.erro).toBe("");
 expect(depois.notas[0].valores).toMatchObject({irf:100,irpj:200,liquido:9700});
 expect(converterGrupoFaturamento({id:"1",rotulo:"exemplo",notas:depois.notas,receitas:[],abasMapa:1,classificar:false,avisos:[]}).pj.map(l=>l.historico)).toContain("VALOR I.R.P.J. À REC-ÓRG. PÚBLICO. NF 123 DO CONVÊNIO CLIENTE EXEMPLO REFERENTE SERVIÇOS PRESTADOS.");
 const indevido=identificarMapasFaturamento([linhas],false,[0],{1:[{coluna:6,destino:"irf"}]})[0];
 expect(indevido.erro).toContain("já está em uso");
});
