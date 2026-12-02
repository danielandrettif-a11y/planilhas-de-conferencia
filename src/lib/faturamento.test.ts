import {describe,it,expect} from "vitest";
import {converterFaturamento,converterAbasFaturamento,type Linha} from "./faturamento";
const pfHeader=["DÉB","CRÉD.","VALOR","DIA","COMPLEMENTO HISTÓRICO"];
const pjHeader=["CONVENIOS","","","IRF","PIS","COFINS","IRPJ","CSLL","ISS/TX","TAXAS","LIQ.REC","",""];
const primeira:Linha[]=[["Relatório fictício"],pfHeader,[42,232,120,"2026-10-01","PESSOA EXEMPLO NF.0007"],[42,999,300,"2026-10-01","IGNORAR NF.2"]];
const segunda:Linha[]=[["Empresa fictícia"],pjHeader,["CONVENIO EXEMPLO","123",100,1,2,3,4,5,6,7,72,"2026-10-02",900],["OUTRO EXEMPLO","S/NF",20,0,0,0,0,0,0,0,20,"2026-10-03"],["VALOR GERAL:",null,120,1,2,3,4,5,6,7,92],["", "RESUMO", 120]];
describe("Faturamento",()=>{
  it("filtra PF e lança todos os valores PJ exceto bruto e subtotal",()=>{
    const r=converterFaturamento(primeira,segunda);
    expect(r.pf).toHaveLength(1);
    expect(r.pf[0]).toMatchObject({valor:120,debito:42,credito:232,doc:"0007",historico:"VALOR RECEBIDO PESSOA FISICA PESSOA EXEMPLO NF 0007"});
    expect(r.pj.map(x=>x.valor)).toEqual([2,5,1,3,4,6,7,72,20]);
    expect(r.pj.every(x=>x.debito===null&&x.credito===null)).toBe(true);
    expect(r.pj[4].historico).toContain("VALOR I.R.P.J. À REC-ÓRG. PÚBLICO. NF 123");
    expect(r.pj[5].historico).toContain("VALOR DO I.S.S. Á RECUPERAR NF 123");
    expect(r.pj[8].doc).toBe("S/NF");
    expect(r.divergencias).toBe(0);
  });
  it("distingue os históricos de IRRF e IRPJ quando os dois aparecem na mesma nota",()=>{
    const h=["CONVENIOS","NF","DATA","BRUTO","IRRF","IRPJ","LIQ.REC"];
    const r=converterAbasFaturamento([[h,["FUNDO MUNICIPAL DE SAÚDE",2293,"2026-10-01",1000,15,12,973]]]);
    expect(r.pj.find(x=>x.natureza==="irf")).toMatchObject({valor:15,historico:"VALOR IRRF RETIDO NA FONTE NF 2293 DO CONVÊNIO FUNDO MUNICIPAL DE SAÚDE REFERENTE SERVIÇOS PRESTADOS."});
    expect(r.pj.find(x=>x.natureza==="irpj")).toMatchObject({valor:12,historico:"VALOR I.R.P.J. À REC-ÓRG. PÚBLICO. NF 2293 DO CONVÊNIO FUNDO MUNICIPAL DE SAÚDE REFERENTE SERVIÇOS PRESTADOS."});
  });
  it("recusa layout não reconhecido ou data ausente",()=>{
    expect(()=>converterFaturamento([],segunda)).toThrow();
    expect(()=>converterFaturamento(primeira,[pjHeader,["EXEMPLO",123,1,0,0,0,0,0,0,0,1]])).toThrow();
  });
  it("preserva valores originais quando há diferença",()=>{
    const r=converterFaturamento([pfHeader],[pjHeader,["EXEMPLO","9",100,0,0,0,0,0,0,0,99.99,"02/10/2026"]]);
    expect(r.divergencias).toBe(1);expect(r.pj[0].valor).toBe(99.99);
  });
  it("reconhece cabeçalhos em duas linhas e não duplica o subtotal LEI",()=>{
    const r=converterFaturamento([pfHeader,[42,231,100,"2026-10-01","CONVENIO EXEMPLO NF 1"]],[
      ["CONVENIOS","NOTA","VALOR","","DESCONTOS EFETUADOS","","","","","","","DATA"],
      ["","FISCAL","APRES.","IRF","PIS","COFINS","IRPJ","CSLL","LEI","GUIA ISS À PAGAR","LIQ.REC","PAGAMENTO"],
      ["LEI 10.833"],
      ["CONVENIO FICTICIO",1,100,1,2,3,0,4,9,5,90,"2026-10-02"],
      ["TOTAL",null,100,1,2,3,0,4,9,5,90]
    ]);
    expect(r.pf).toHaveLength(0);
    expect(r.pj.map(x=>x.valor)).toEqual([2,4,1,3,90]);
    expect(r.divergencias).toBe(0);
    expect(r.pj.some(x=>x.historico.includes("A PAGAR"))).toBe(false);
  });
  it("reconhece ordem diferente de colunas",()=>{
    const r=converterFaturamento([["DIA","HISTORICO","VALOR","CREDITO","DEBITO"],["2026-10-01","PESSOA EXEMPLO NF 3",10,232,42]],[["NF","DATA","CONVENIO","LIQUIDO","PIS","BRUTO"],[7,"2026-10-01","EXEMPLO",99,1,100]]);
    expect(r.pf[0].valor).toBe(10);expect(r.pj.map(x=>x.valor)).toEqual([1,99]);
  });
});

describe("Modelo de faturamento com abas adicionais",()=>{
  it("reconhece cabeçalhos repetidos, juros e terceira aba sem IRPJ",()=>{
    const h=["CONVENIOS","FISCAL","VR.BRUTO","IRRF","PIS","COFINS","CSLL","ISS/TX","JUROS","LIQ.REC","PAGAMENTO"];
    const h2=["CONVENIOS","NOTA FISCAL","VR.BRUTO","IRRF","PIS","COFINS","CSLL","ISS/TX","LIQ.REC","PAGAMENTO"];
    const r=converterAbasFaturamento([[["DEB","CRED","VALOR","DIA","CONVENIO"],[42,999,100,"2026-10-01","EXEMPLO NF 1"]],[["","NOTA"],h,["EXEMPLO A",1,100,2,0,0,0,0,5,103,"2026-10-01"],["TITULO"],["","NOTA"],h,["EXEMPLO B",2,100,0,0,0,0,0,0,100,"1904-05-01"]],[h2,["EXEMPLO C",3,100,0,0,0,0,0,100,"2026-10-01"]]]);
    expect(r.abasPJ).toBe(2);expect(r.pf).toHaveLength(0);expect(r.pj.map(x=>x.valor)).toEqual([2,5,103,100,100]);expect(r.divergencias).toBe(0);expect(r.datasAtipicas).toHaveLength(1);
  });
});

describe("Conferência cruzada da primeira aba",()=>{
  it("remove apenas correspondências inequívocas e preserva os demais registros",()=>{
    const h=["CONVENIOS","NF","BRUTO","IRRF","PIS","COFINS","CSLL","ISS/TX","JUROS","LIQ.REC","PAGAMENTO"];
    const r=converterAbasFaturamento([
      [pfHeader,[42,1715,5,"2026-10-01","EXEMPLO NF. 001"],[42,1715,100,"2026-10-02","CLIENTE (SERVICO SITE)"],[42,1715,12,"2026-10-03","RECEBIMENTO TOTAL"],[42,1715,7,"2026-10-04","OUTRO NF 3"]],
      [h,["EXEMPLO",1,100,0,0,0,0,0,5,105,"2026-10-01"],["CLIENTE (SERVICO DE SITE)","S/NF",100,0,0,0,0,0,0,100,"2026-10-02"],["OUTRO",3,100,0,0,0,0,0,8,108,"2026-10-04"]],
      [h,["EXEMPLO",9,10,0,0,0,0,0,0,10,"1904-05-01"]]
    ]);
    expect(r.duplicadosPrimeira).toBe(2);
    expect(r.adicionaisPrimeira).toBe(2);
    expect(r.pj.filter(x=>x.avisoRevisao).map(x=>[x.valor,x.doc,x.debito,x.credito])).toEqual([[12,"",null,null],[7,"3",null,null]]);
    expect(r.pj.filter(x=>x.avisoData)).toHaveLength(1);
    expect(r.datasAtipicas).toEqual(["Aba 3, linha 2"]);
  });
  it("não descarta correspondências ambíguas ou reutiliza uma mesma correspondência",()=>{
    const h=["CONVENIOS","NF","BRUTO","PIS","JUROS","LIQ.REC","PAGAMENTO"];
    const primeira:Linha[]=[pfHeader,[42,1715,5,"2026-10-01","EXEMPLO NF 1"],[42,1715,5,"2026-10-01","EXEMPLO NF 1"],[42,1715,6,"2026-10-01","EXEMPLO NF 2"]];
    const r=converterAbasFaturamento([primeira,[h,["EXEMPLO",1,100,0,5,105,"2026-10-01"],["EXEMPLO",2,100,0,6,106,"2026-10-01"],["EXEMPLO",2,200,0,6,206,"2026-10-01"]]]);
    expect(r.duplicadosPrimeira).toBe(1);
    expect(r.adicionaisPrimeira).toBe(2);
  });
});

describe("Faturamento direto na primeira aba",()=>{
 it("lê data crédito, subtotais sem título e cabeçalho inferior repetido",()=>{
 const h=["","CREDITO","NF","APRES.","IRF","PIS","COFINS","IRPJ","CSLL","ISS/TX","LIQ.REC"];
 const linhas:Linha[]=[["CONVENIOS","DATA","","VALOR","","DESCONTOS EFETUADOS"],h,["ORGAOS PUBLICOS"],["CLIENTE FICTICIO",46000,101,100,1,0,0,0,0,2,97],["","","",100,1,0,0,0,0,2,97],["LEI 10.833"],h,["OUTRO CLIENTE FICTICIO",46001,102,200,0,1,6,0,2,0,191],["TOTAL:",null,null,200,0,1,6,0,2,0,191]];
 const r=converterAbasFaturamento([linhas,[],[]]);
 expect(r.pf).toHaveLength(0);expect(r.abasPJ).toBe(1);expect(r.pj.map(l=>l.valor)).toEqual([1,2,97,1,2,6,191]);
 expect(r.pj.every(l=>l.debito===null&&l.credito===null)).toBe(true);
 expect(r.divergencias).toBe(0);expect(converterAbasFaturamento([linhas]).pj).toHaveLength(7);
 });
 it("não ignora linha sem identificação que não seja subtotal conferido",()=>{
 const h=["CONVENIOS","DATA CREDITO","NF","VALOR APRES","PIS","LIQ.REC"];
 expect(()=>converterAbasFaturamento([[h,["EXEMPLO",46000,1,100,1,99],["","","",500,5,495]]])).toThrow();
 });
});
