import {normalizarFaturamento,localizarCabecalhosNormalizados,naturezas,docNormal,dataISO,formatarData,type GrupoNormalizado,type NotaNormalizada,type Natureza,type ReceitaNormalizada} from "./normalizadorFaturamento";
export type Celula = string | number | Date | null | undefined;
export type Linha = Celula[];
export type LancamentoFaturamento = {data:number; valor:number; debito:number|null; credito:number|null; doc:string; historico:string; avisoData?:string; dataOriginal?:number; avisoRevisao?:string; cliente?:string; natureza?:string};
export type ResultadoFaturamento = {pf:LancamentoFaturamento[]; pj:LancamentoFaturamento[]; divergencias:number; datasAtipicas:string[]; abasPJ:number; duplicadosPrimeira:number; adicionaisPrimeira:number};

const regrasPJ=[
  {chave:"pis",prefixo:"VALOR DO PIS A COMPENSAR – LEI 10833"},
  {chave:"csll",prefixo:"VALOR DA CSLL A COMPENSAR – LEI 10833"},
  {chave:"irf",prefixo:"VALOR IRRF RETIDO NA FONTE"},
  {chave:"cofins",prefixo:"VALOR DO COFINS A COMPENSAR – LEI 10833"},
  {chave:"irpj",prefixo:"VALOR I.R.P.J. À REC-ÓRG. PÚBLICO."},
  {chave:"iss",prefixo:"VALOR DO I.S.S. Á RECUPERAR"},
  {chave:"inss",prefixo:"VALOR DO INSS RETIDO"},
  {chave:"taxas",prefixo:"VALOR REFERENTE TAXAS"},
  {chave:"juros",prefixo:"VALOR RECEBIDO DE JUROS"},
  {chave:"liquido",prefixo:"VALOR RECEBIDO"},
] as const;

export function historicoMapa(natureza:Natureza,nome:string,documento:string):string {
 const regra=regrasPJ.find(r=>r.chave===natureza)!;
 const doc=/^\d/.test(documento)?"NF "+documento:documento;
 return regra.prefixo+(doc?" "+doc:"")+" DO CONVÊNIO "+nome.toUpperCase()+" REFERENTE SERVIÇOS PRESTADOS.";
}

export const localizarCabecalhos=localizarCabecalhosNormalizados;
export function converterFaturamento(primeira:Linha[],segunda:Linha[],base1904=false):ResultadoFaturamento{
 localizarCabecalhosNormalizados(primeira,segunda);
 return converterAbasFaturamento([primeira,segunda],base1904);
}
export function converterAbasFaturamento(abas:Linha[][],base1904=false):ResultadoFaturamento{
 const t=normalizarFaturamento(abas,base1904);
 if(t.grupos.length!==1)throw new Error("Selecione o conjunto de faturamento.");
 return converterGrupoFaturamento(t.grupos[0]);
}
const nomeComparavel=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().split(/[^A-Z0-9]+/).filter(t=>t&&!["DE","DA","DO","DAS","DOS"].includes(t)).join("");
export function converterGrupoFaturamento(g:GrupoNormalizado,competencia?:string):ResultadoFaturamento{
 const pf:LancamentoFaturamento[]=[],pj:LancamentoFaturamento[]=[];
 const datasAtipicas:string[]=[];let divergencias=0,duplicadosPrimeira=0,adicionaisPrimeira=0;
 const candidatos:{nota:NotaNormalizada;natureza:Natureza;valor:number;usado:boolean}[]=[];
 const avisoData=({data,origem:o,dataOriginal}:NotaNormalizada|ReceitaNormalizada)=>{
  if(dataOriginal!==undefined)return {dataOriginal};
  if(competencia?dataISO(data).startsWith(competencia+"-"):data>=36526)return {};
  const local="Aba "+o.aba+", linha "+o.linha;if(!datasAtipicas.includes(local))datasAtipicas.push(local);
  return {avisoData:(competencia?"Data original fora da competência: "+formatarData(data)+". ":"Data atípica. ")+"Confira "+local+" do arquivo original."};
 };
 for(const n of g.notas){
  const soma=naturezas.reduce((s,k)=>s+(k==="juros"?-n.valores[k]:n.valores[k]),0);
  const pcc=n.valores.pis+n.valores.cofins+n.valores.csll;
  if((n.bruto!==null&&n.bruto!==soma)||(n.lei!==null&&n.lei!==pcc))divergencias++;
  for(const regra of regrasPJ){
   const valor=n.valores[regra.chave];if(!valor)continue;
   candidatos.push({nota:n,natureza:regra.chave,valor,usado:false});
   pj.push({data:n.data,valor:valor/100,debito:null,credito:null,doc:n.doc,cliente:n.nome,natureza:regra.chave,historico:historicoMapa(regra.chave,n.nome,n.doc),...avisoData(n)});
  }
 }
 for(const p of g.receitas){
  // A confirmação por conta contábil permanece válida para o modelo tradicional.
  const comDoc=!!p.doc&&/^\d/.test(p.doc);
  const encontrados=candidatos.filter(c=>!c.usado&&c.nota.data===p.data&&c.valor===p.valor&&(
   comDoc?docNormal(c.nota.doc)===docNormal(p.doc):!p.pfConfirmada&&c.natureza==="liquido"&&/^(S\/N|S\/NF|C\/NF)$/.test(c.nota.doc)&&nomeComparavel(c.nota.nome)===nomeComparavel(p.nome)
  )&&(p.natureza===null||p.natureza===c.natureza||(!p.pfConfirmada&&p.natureza==="liquido"&&c.natureza==="juros")));
  if(!p.pfConfirmada&&encontrados.length===1){encontrados[0].usado=true;duplicadosPrimeira++;continue;}
  if(p.pfConfirmada){
   pf.push({data:p.data,valor:p.valor/100,debito:42,credito:232,doc:p.doc,historico:"VALOR RECEBIDO PESSOA FISICA "+p.nome.toUpperCase()+" NF "+p.doc,...avisoData(p)});
  }else{
   adicionaisPrimeira++;
   pj.push({data:p.data,valor:p.valor/100,debito:null,credito:null,doc:p.doc,historico:p.historico,avisoRevisao:"Aba "+p.origem.aba+", linha "+p.origem.linha+": "+(encontrados.length?"mais de uma correspondência possível":"sem correspondência individual confirmada")+"; confira se o valor já está incluído em outro lançamento ou total.",...avisoData(p)});
  }
 }
 if(!pf.length&&!pj.length)throw new Error("Nenhum lançamento identificado.");
 return {pf,pj,divergencias,datasAtipicas,abasPJ:g.classificar?g.abasMapa:1,duplicadosPrimeira,adicionaisPrimeira};
}
