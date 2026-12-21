import type {Celula,Linha} from "./faturamento";

export type Origem={aba:number;linha:number};
export type Natureza="pis"|"csll"|"irf"|"cofins"|"irpj"|"iss"|"inss"|"taxas"|"juros"|"liquido";
export const naturezas:readonly Natureza[]=["pis","csll","irf","cofins","irpj","iss","inss","taxas","juros","liquido"];
type RegistroDatado={origem:Origem;data:number;dataOriginal?:number};
export type NotaNormalizada=RegistroDatado&{nome:string;doc:string;bruto:number|null;valores:Record<Natureza,number>;lei:number|null};
export type ReceitaNormalizada=RegistroDatado&{doc:string;valor:number;debito:number;credito:number;historico:string;nome:string;natureza:Natureza|null;pfConfirmada:boolean};
export type GrupoNormalizado={id:string;rotulo:string;notas:NotaNormalizada[];receitas:ReceitaNormalizada[];abasMapa:number;classificar:boolean;avisos:string[]};
export type Tratamento={grupos:GrupoNormalizado[];tabelas:{aba:number;tipo:"mapa"|"receita"|"vazia";registros:number}[]};

export const texto=(v:Celula)=>String(v??"").trim();
export const normal=(v:Celula)=>texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const vazio=(v:Celula)=>texto(v)==="";
const falha=(o:Origem,m:string)=>new Error("Aba "+o.aba+", linha "+o.linha+": "+m);
export function centavos(v:Celula,o:Origem):number{
 if(vazio(v))return 0;
 let n:number;
 if(typeof v==="number")n=v;
 else{const s=texto(v).replace(/^R\$\s*/,"").replace(/\s/g,"");if(!/^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(s))throw falha(o,"valor monetário inválido.");n=Number(s.replace(/\./g,"").replace(",","."));}
 const c=Math.sign(n)*Math.round((Math.abs(n)+Number.EPSILON)*100);
 if(!Number.isSafeInteger(c))throw falha(o,"valor monetário inválido.");
 return c;
}
export function dataSerial(v:Celula,o:Origem,base1904=false):number{
 if(typeof v==="number"&&Number.isFinite(v)){const n=Math.floor(v)+(base1904?1462:0);if(n>=61&&n<=2958465)return n;}
 let y=0,m=0,d=0;
 if(v instanceof Date){y=v.getUTCFullYear();m=v.getUTCMonth()+1;d=v.getUTCDate();}
 else{const s=texto(v).replace(/\.$/,""),br=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),iso=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);if(br){d=+br[1];m=+br[2];y=+br[3];}if(iso){y=+iso[1];m=+iso[2];d=+iso[3];}}
 const t=new Date(Date.UTC(y,m-1,d));if(y>=1900&&y<=9999&&t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d)return (t.getTime()-Date.UTC(1899,11,30))/86400000;
 throw falha(o,"data inválida ou ausente.");
}
export const dataISO=(serial:number)=>new Date(Date.UTC(1899,11,30)+serial*86400000).toISOString().slice(0,10);
export const formatarData=(serial:number)=>dataISO(serial).split("-").reverse().join("/");
export type CampoMapa=Natureza|"nome"|"doc"|"data"|"bruto"|"lei"|"guiaIss";
export type CampoReceita="debito"|"credito"|"valor"|"data"|"historico"|"doc";
export type Mapa<T extends string>=Partial<Record<T,number>>;
export const mapaAliases:Record<CampoMapa,string[]>={
 nome:["CONVENIO","CONVENIOS","RAZAOSOCIAL","EMPRESA","CLIENTE","NOMECLIENTE","NOMEDOCLIENTE","NOME","FORNECEDOR","NOMEFORNECEDOR","NOMEDOFORNECEDOR","TOMADOR","TOMADORDOSERVICO","PRESTADOR"],
 doc:["NOTA","FISCAL","NOTAFISCAL","NF","NFSE","NNF","NDANF","NDANOTA","NNOTAFISCAL","NUMERONF","NUMERODANF","NUMERODANOTA","NUMERODANOTAFISCAL","NUMERONFSE","DOC","DOCUMENTO"],
 bruto:["BRUTODANF","BRUTONF","VALORBRUTO","VRBRUTO","VLBRUTO","VALORAPRES","APRES","VALORAPRESENTADO","VALORDANF","VALORDANOTA","BRUTO","VALORORIGINAL"],
 data:["DATA","DATACREDITO","DATADOCREDITO","DATAPAGAMENTO","DATADOPAGAMENTO","DATARECEBIMENTO","DATADERECEBIMENTO","PAGAMENTO","DIA","DATAEMISSAO","DATADEEMISSAO","EMISSAO"],
 irf:["IRF","IRRF","IRRFRETIDO","VALORIRRF"],pis:["PIS","PISRETIDO","VALORPIS"],cofins:["COFINS","COFINSRETIDO","VALORCOFINS"],irpj:["IRPJ","IRPJRETIDO","VALORIRPJ"],csll:["CSLL","CSLLRETIDA","CSLLRETIDO","VALORCSLL"],iss:["ISS","ISSQN","ISSTX","ISSRETIDO","ISSQNRETIDO","VALORISS"],inss:["INSS","INSSRETIDO","RETENCAOINSS","VALORINSS"],taxas:["TAXAS","TAXA"],juros:["JUROS","VALORJUROS","JUROSRECEBIDOS"],
 guiaIss:["GUIAISSAPAGAR","GUIAISSAPAG","ISSAPAGAR"],liquido:["LIQREC","LIQUIDORECEBIDO","LIQUIDO","VALORLIQUIDO","VRLIQUIDO","VLLIQUIDO","VALORLIQUIDODANF"],lei:["LEI","LEI10833","TOTALLEI10833","TOTALPCC"]
};
export const receitaAliases:Record<CampoReceita,string[]>={debito:["DEB","DEBITO"],credito:["CRED","CREDITO"],valor:["VALOR","VPAGO","VRPAGO","VALORPAGO"],data:["DIA","DATA","DATACREDITO"],historico:["COMPLEMENTOHISTORICO","COMPLEMENTODOHISTORICO","HISTORICO","CONVENIO","CONVENIOS","NOMECONVENIO","NOMEDOCONVENIO"],doc:["DOC","NF","NOTAFISCAL"]};
function mapear<T extends string>(linhas:Linha[],i:number,altura:number,aliases:Record<T,string[]>):Mapa<T>|null{
 const m:Mapa<T>={};const trecho=linhas.slice(i,i+altura);
 const largura=Math.max(0,...trecho.map(r=>r.length));
 for(let c=0;c<largura;c++){
  const p=trecho.map(r=>normal(r[c])).filter(Boolean);
  const chaves=Object.keys(aliases) as T[];
  const juntas=chaves.filter(k=>aliases[k].includes(p.join("")));
  const candidatos=juntas.length?juntas:chaves.filter(k=>p.some(v=>aliases[k].includes(v)));
  if(candidatos.length>1)return null;
  if(candidatos.length){const k=candidatos[0];if(m[k]!==undefined)return null;m[k]=c;}
 }
 return m;
}
type CabMapa={inicio:number;fim:number;mapa:Mapa<CampoMapa>;legado?:boolean};
type CabReceita={inicio:number;fim:number;mapa:Mapa<CampoReceita>;legado:boolean};
// Preenche apenas títulos vazios quando os próprios registros apontam uma única coluna possível.
function completarTitulosMapa(linhas:Linha[], fim:number, original:Mapa<CampoMapa>):Mapa<CampoMapa>{
 const m={...original};
 if(m.nome===undefined||m.liquido===undefined||!naturezas.some(k=>k!=="liquido"&&k!=="juros"&&k!=="taxas"&&m[k]!==undefined))return m;
 const amostras=linhas.slice(fim+1,fim+31).filter(r=>typeof r[m.nome!]==="string"&&!!texto(r[m.nome!])&&!/^(TOTAL|SUBTOTAL)/.test(normal(r[m.nome!]))&&!vazio(r[m.liquido!]));
 if(amostras.length<2)return m;
 const largura=Math.max(linhas[fim]?.length??0,...amostras.map(r=>r.length));
 const candidatas=()=>Array.from({length:largura},(_,c)=>c).filter(c=>vazio(linhas[fim]?.[c])&&!Object.values(m).includes(c));
 if(m.data===undefined){
  const datas=candidatas().filter(c=>{
   const valores=amostras.map(r=>r[c]).filter(v=>!vazio(v));
   if(valores.length<2)return false;
   const convertidos=valores.map(v=>{try{return dataDoMapa(v,{aba:0,linha:0},false);}catch{return 0;}});
   return convertidos.every(n=>n>=36526&&n<=73415)&&new Set(convertidos).size>=2;
  });
  if(datas.length===1)m.data=datas[0];
 }
 if(m.doc===undefined){
  const docs=candidatas().filter(c=>{
   const valores=amostras.map(r=>r[c]).filter(v=>!vazio(v));
   return valores.length>=2&&valores.every(v=>docValido(texto(v).toUpperCase().replace(/\\/g,"/")));
  });
  if(docs.length===1)m.doc=docs[0];
 }
 return m;
}
function detectarMapa(linhas:Linha[],inicio=0,soInicio=false):CabMapa|null{
 for(let i=inicio;i<linhas.length&&(!soInicio||i===inicio);i++)for(const altura of [1,2,3]){
  if(i+altura>linhas.length)continue;
  if(altura>1&&linhas.slice(i,i+altura).some(r=>r.filter(v=>typeof v==="number"||v instanceof Date).length>1))continue;
  let m=mapear(linhas,i,altura,mapaAliases);
  // Alguns mapas de retenção trazem “LEI” sobre a coluna de nomes e omitem os títulos da NF e da data.
  if(altura===1){
   const r=linhas[i], h=Array.from({length:12},(_,c)=>normal(r[c]));
   if(h[0]==="LEI"&&h[1]===""&&h[2]==="APRES"&&h[3]==="IRF"&&h[4]==="PIS"&&h[5]==="COFINS"&&h[6]==="TAXAS"&&h[7]==="CSLL"&&h[8]==="ISSTX"&&h[9]==="LIQREC"&&h[10]==="")
    m={nome:0,doc:1,bruto:2,irf:3,pis:4,cofins:5,taxas:6,csll:7,iss:8,liquido:9,data:10};
   if(h[0]==="LEI10833"&&h[1]==="NOTA"&&h[2]==="VALOR"&&h[3]==="IRF"&&h[4]==="PIS"&&h[5]==="COFINS"&&h[6]==="IROP"&&h[7]==="CSLL"&&h[8]==="ISS"&&h[9]==="TAXA"&&h[10]==="LIQUIDO"&&h[11]==="PAGAMENTO")
    m={nome:0,doc:1,bruto:2,irf:3,pis:4,cofins:5,csll:7,iss:8,taxas:9,liquido:10,data:11};
  }
  if(!m||m.liquido===undefined)continue;
  if(m.nome===undefined&&altura===1&&vazio(linhas[i][0])){
   // Mapa com o título de convênio em branco e todas as demais colunas identificadas.
   const ordem:CampoMapa[]=["doc","data","bruto","irf","pis","cofins","irpj","csll","iss","liquido"];
   if(ordem.every((campo,coluna)=>m[campo]===coluna+1))m.nome=0;
  }
  if(m.nome===undefined)continue;
  const r=linhas[i];
  const legado=altura===1&&m.nome===0&&m.irf===3&&m.pis===4&&m.cofins===5&&m.irpj===6&&m.csll===7&&m.iss===8&&m.taxas===9&&m.liquido===10&&[1,2,11].every(c=>vazio(r[c]));
  if(legado){m.doc=1;m.bruto=2;m.data=11;}
  if(altura===1)m=completarTitulosMapa(linhas,i,m);
  if(m.doc===undefined||m.data===undefined)continue;
  if(new Set(Object.values(m)).size!==Object.values(m).length)continue;
  return {inicio:i,fim:i+altura-1,mapa:m,legado};
 }
 return null;
}
function conta(v:Celula):boolean{return /^\d+$/.test(texto(v))&&Number(v)>0&&Number.isSafeInteger(Number(v));}
function detectarReceita(linhas:Linha[]):CabReceita|null{
 for(let i=0;i<linhas.length;i++){
  let m=mapear(linhas,i,1,receitaAliases);
  const h=Array.from({length:5},(_,c)=>normal(linhas[i][c]));
  // Neste formato os títulos das contas são incompletos ou deslocados; a saída não usa as contas de origem.
  if((h[0]===""&&h[1]==="CRED"||h[0]==="DOC"&&h[1]==="DEB")&&h[2]==="VALOR"&&h[3]==="DIA"&&["COMPLEMENTOHISTORICO","COMPLEMENTODOHISTORICO"].includes(h[4]))
   m={debito:0,credito:1,valor:2,data:3,historico:4};
  if(m&&m.debito!==undefined&&m.credito!==undefined&&m.valor!==undefined){
   const legado=m.doc===undefined;
   // Tabelas com títulos parciais só aceitam a posição omitida quando o restante do esquema coincide.
   if(m.debito===1&&m.credito===2&&m.valor===4&&m.doc===3&&m.historico===5&&vazio(linhas[i][0]))m.data=0;
   if(m.debito===1&&m.credito===2&&m.valor===3&&m.doc===0&&m.data===4&&vazio(linhas[i][5]))m.historico=5;
   if(m.debito===0&&m.credito===1&&m.valor===2&&m.data===3&&m.historico===undefined)m.historico=4;
   if(m.data!==undefined&&m.historico!==undefined)return {inicio:i,fim:i,mapa:m,legado};
  }
 }
 // Estrutura sem cabeçalho: exige pelo menos dois registros consecutivos com data, contas, valor e histórico.
 const valido=(r:Linha)=>{try{return conta(r[1])&&conta(r[2])&&typeof r[4]==="number"&&r[4]!==0&&typeof r[5]==="string"&&!!dataSerial(r[0],{aba:0,linha:0});}catch{return false;}};
 for(let i=0;i+1<linhas.length;i++)if(valido(linhas[i])&&valido(linhas[i+1]))return {inicio:i,fim:i-1,mapa:{data:0,debito:1,credito:2,doc:3,valor:4,historico:5},legado:false};
 return null;
}
export const docValido=(d:string)=>/^(?:\d+(?:\s*[/-]\s*\d+)*|S\/N|S\/NF|C\/NF)$/.test(d);
export const docNormal=(d:string)=>d.toUpperCase().replace(/\s/g,"").replace(/\d+/g,n=>n.replace(/^0+(?=\d)/,""));
const camposValores:CampoMapa[]=["bruto",...naturezas,"lei","guiaIss"];
function temNumero(v:Celula,o:Origem):boolean{
 try{return centavos(v,o)!==0;}catch{return false;}
}
function dataDoMapa(v:Celula,o:Origem,base1904:boolean):number{
 if(typeof v==="string"){
  const brasileira=texto(v).match(/^(\d{1,2}\/\d{1,2}\/)(\d{2}|\d{4})[.,]?$/);
  if(brasileira){
   const ano=brasileira[2];
   return dataSerial(brasileira[1]+(ano.length===2?"20"+ano:ano),o,base1904);
  }
 }
 return dataSerial(v,o,base1904);
}
function lerMapa(linhas:Linha[],cab:CabMapa,aba:number,base1904:boolean,linhaInicial:number,manual?:MapeamentoManual, ajustes?:AjusteColunaMapa[]):NotaNormalizada[]{
 const notas:NotaNormalizada[]=[];let b=cab;const acumulados=new Map<CampoMapa,number>();let n=0;
 const aplicarAjustes=(mapa:Mapa<CampoMapa>):Mapa<CampoMapa>=>{
  const resultado={...mapa};
  for(const ajuste of ajustes??[]){
   if(ajuste.destino==="ignorar")continue;
   if(resultado[ajuste.destino]!==undefined||Object.values(resultado).includes(ajuste.coluna))throw new Error("Não foi possível associar a coluna: o campo já está em uso.");
   resultado[ajuste.destino]=ajuste.coluna;
  }
  return resultado;
 };
 if(ajustes?.length)b={...cab,mapa:aplicarAjustes(cab.mapa)};
 const pendentes=new Set<number>();
 const reset=()=>{acumulados.clear();n=0;};
 for(let i=b.fim+1;i<linhas.length;i++){
  const r=linhas[i],o={aba,linha:i+1+linhaInicial};
  const repetido=detectarMapa(linhas,i,true);
  if(repetido&&(!manual||["nome","doc","data","liquido"].every(k=>repetido.mapa[k as CampoMapa]===b.mapa[k as CampoMapa]))){
   if(ajustes?.length && (Object.keys(cab.mapa) as CampoMapa[]).some(k=>repetido.mapa[k]!==cab.mapa[k]))throw falha(o,"o cabeçalho mudou após a revisão das colunas; separe as tabelas para conferir.");
   if(ajustes?.some(a=>normal(linhas[repetido.fim]?.[a.coluna])!==normal(linhas[cab.fim]?.[a.coluna])))throw falha(o,"o título de uma coluna revisada mudou; separe as tabelas para conferir.");
   if(!manual)b={...repetido,mapa:aplicarAjustes(repetido.mapa)};
   i=repetido.fim;reset();continue;
  }
  const m=b.mapa,cel=(k:CampoMapa):Celula=>m[k]===undefined?undefined:r[m[k]!];
  const nome=texto(cel("nome")),docOriginal=texto(cel("doc")).toUpperCase();
  const doc=docOriginal==="-"?"":docOriginal.replace(/\\/g,"/");
  const semId=!doc&&vazio(cel("data"));
  if(!doc&&/^(VALORGERAL|TOTAL|SUBTOTAL)/.test(normal(nome))){reset();continue;}
  const preenchidas=Array.from(r.entries()).filter(([,v])=>!vazio(v));
  if(!preenchidas.length)continue;
  if(normal(cel("doc"))==="NF"&&mapaAliases.liquido.includes(normal(cel("liquido")))&&
   preenchidas.filter(([c,v])=>{const k=(Object.keys(m) as CampoMapa[]).find(k=>m[k]===c);return k!==undefined&&mapaAliases[k].includes(normal(v));}).length>=4){reset();continue;}
  const parciais:Partial<Record<CampoMapa,string[]>>={data:["CREDITO"],bruto:["APRES","VALOR"]};
  if(preenchidas.length>=3&&preenchidas.every(([c,v])=>{const k=(Object.keys(m) as CampoMapa[]).find(k=>m[k]===c);return k!==undefined&&(mapaAliases[k].includes(normal(v))||(parciais[k]??[]).includes(normal(v)));})&&normal(cel("doc"))==="NF"&&mapaAliases.liquido.includes(normal(cel("liquido")))){reset();continue;}
  if(!nome&&semId&&n){const ks=camposValores.filter(k=>!vazio(cel(k)));const cols=new Set(ks.map(k=>m[k]));if(ks.length>=2&&preenchidas.every(([c,v])=>cols.has(c)||(typeof v==="number"&&v===0))&&ks.every(k=>Math.abs(centavos(cel(k),o)-(acumulados.get(k)??0))<=n)){reset();continue;}}
  if(semId&&camposValores.every(k=>vazio(cel(k))||centavos(cel(k),o)===0)&&Array.from(r.entries()).every(([c,v])=>vazio(v)||c===m.nome||camposValores.some(k=>m[k]===c)))continue;
  // Resumo auxiliar do modelo antigo, sem identificação nem valores nas colunas monetárias mapeadas.
  if(!nome&&vazio(cel("data"))&&naturezas.every(k=>vazio(cel(k)))&&normal(cel("doc"))==="RESUMO")continue;
  if(!nome||vazio(cel("data")))throw falha(o,"registro incompleto; confira cliente e data.");
  if(doc&&!docValido(doc))throw falha(o,"identificação de NF não reconhecida.");
  const conhecidas=new Set(Object.values(m)),ultima=Math.max(...conhecidas);
  for(const [c,v] of preenchidas){
   if(conhecidas.has(c)||manual?.ignorarColunas?.includes(c)||ajustes?.some(a=>a.coluna===c&&a.destino==="ignorar"))continue;
   // A coluna M sem título é auxiliar no modelo legado de posições fixas.
   if(b.legado&&c>ultima&&c===12&&vazio(linhas[b.fim][c]))continue;
   if(temNumero(v,o))pendentes.add(c);
  }
  const data=dataDoMapa(cel("data"),o,base1904);
  const valores=Object.fromEntries(naturezas.map(k=>[k,centavos(cel(k),o)])) as Record<Natureza,number>;
  const bruto=vazio(cel("bruto"))?null:centavos(cel("bruto"),o),lei=vazio(cel("lei"))?null:centavos(cel("lei"),o);
  for(const k of camposValores)if(!vazio(cel(k)))acumulados.set(k,(acumulados.get(k)??0)+centavos(cel(k),o));
  n++;notas.push({origem:o,nome,doc,data,bruto,valores,lei});
 }
 if(pendentes.size){
  const sugestao=manual??{aba,tipo:"mapa" as const,inicio:cab.fim+2,fim:linhas.length,colunas:cab.mapa};
  throw new EstruturaDesconhecida(aba,sugestao,[...pendentes].sort((a,b)=>a-b),cab.fim);
 }
 return notas;
}

export type AjusteColunaMapa={coluna:number;destino:Natureza|"bruto"|"lei"|"guiaIss"|"ignorar"};
export type ColunaPendenteMapa={coluna:number;titulo:string;destinos:AjusteColunaMapa["destino"][]};
type MapaIdentificado={aba:number;notas:NotaNormalizada[];erro:string;pendencias?:ColunaPendenteMapa[]};
export function identificarMapasFaturamento(abas: Linha[][], base1904: boolean, linhasIniciais: number[], escolhas: Record<number,AjusteColunaMapa[]> = {}):MapaIdentificado[] {
  return abas.flatMap<MapaIdentificado>((linhas, i) => {
    const cabecalho = detectarMapa(linhas);
    if (!cabecalho || !naturezas.some(c => c !== "liquido" && c !== "juros" && c !== "taxas" && cabecalho.mapa[c] !== undefined)) return [];
    const aba = i + 1;
    try {
      let notas:NotaNormalizada[];
      try { notas = lerMapa(linhas, cabecalho, aba, base1904, linhasIniciais[i] ?? 0); }
      catch(e){
        if(!(e instanceof EstruturaDesconhecida)||!escolhas[aba]?.length)throw e;
        const ajustes=escolhas[aba];
        if(new Set(ajustes.map(a=>a.coluna)).size!==ajustes.length||ajustes.some(a=>!e.colunasPendentes.includes(a.coluna))||e.colunasPendentes.some(c=>!ajustes.some(a=>a.coluna===c)))throw e;
        notas=lerMapa(linhas,cabecalho,aba,base1904,linhasIniciais[i]??0,undefined,ajustes);
      }
      if (!notas.length) return [{ aba, notas, erro: "O mapa está sem registros de faturamento." }];
      return [{ aba, notas, erro: "" }];
    } catch (e) {
      const erro = e instanceof EstruturaDesconhecida
        ? "O mapa tem valores em colunas sem identificação. Confira os títulos dessas colunas no arquivo."
        : e instanceof Error ? e.message : "Não foi possível ler este mapa.";
      const campos:AjusteColunaMapa["destino"][]=[...naturezas,"bruto","lei","guiaIss","ignorar"];
      const destinos=campos.filter(c=>c==="ignorar"||cabecalho.mapa[c]===undefined);
      const pendencias:ColunaPendenteMapa[]=e instanceof EstruturaDesconhecida?e.colunasPendentes.map(coluna=>({coluna,titulo:texto(linhas[cabecalho.fim]?.[coluna]),destinos})):[];
      return [{ aba, notas: [], erro, pendencias }];
    }
  });
}
function naturezaHistorico(h:string):Natureza|null{
 const n=h.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase();
 if(/\bI\s*\.?\s*R\s*\.?\s*P\s*\.?\s*J\b/.test(n))return "irpj";
 if(/\bI\s*\.?\s*R\s*\.?\s*R?\s*\.?\s*F\b/.test(n))return "irf";
 if(/\bI\s*\.?\s*R\b[\s\\/.-]*(?:RETID[OA]|NA\s+FONTE)\b/.test(n))return "irf";
 if(/\bI\s*\.?\s*S\s*\.?\s*S\b/.test(n))return "iss";
 for(const k of ["cofins","csll","pis","iss","inss","juros","taxas"] as const)if(new RegExp("\\b"+k.toUpperCase()+"\\b").test(n))return k;
 if(/RECEB|CREDIT|QUITAC|ANTEC/.test(n))return "liquido";
 return null;
}
function lerReceita(linhas:Linha[],cab:CabReceita,aba:number,base1904:boolean,linhaInicial:number,todas=false):ReceitaNormalizada[]{
 const registros:ReceitaNormalizada[]=[];let m=cab.mapa;
 for(let i=cab.fim+1;i<linhas.length;i++){
  const r=linhas[i],o={aba,linha:i+1+linhaInicial};
  const repetido=detectarReceita([r]);
  if(repetido){m=repetido.mapa;continue;}
  const parcial=mapear([r],0,1,receitaAliases);
  if(parcial&&parcial.debito!==undefined&&parcial.credito!==undefined&&parcial.valor!==undefined)continue;
  const cel=(k:CampoReceita)=>m[k]===undefined?undefined:r[m[k]!];
  const d=cel("debito"),c=cel("credito"),v=cel("valor");
  if(r.every(vazio))continue;
  if(!conta(d)&&!conta(c)&&vazio(v)&&vazio(cel("doc"))&&typeof cel("data")==="string"&&
   !/\d{1,2}\/\d{1,2}\/\d{4}/.test(texto(cel("data")))&&r.every(x=>typeof x!=="number"))continue;
  // Resumos fiscais podem ocupar a coluna de débito e apresentar valores na coluna de data.
  if(typeof r[0]==="string"&&!conta(d)&&!conta(c)&&vazio(v)&&vazio(cel("doc"))&&
   /^(BASEDECALCULO|BASEDECALC|BASEP(?:ARA)?|TOTAL|SUBTOTAL)/.test(normal(r[0])))continue;
  if(typeof r[0]==="string"&&!conta(d)&&!conta(c)&&vazio(cel("doc"))&&(m.data===0||vazio(cel("data")))&&
   /^(TOTAL|SUBTOTAL|EXCLUSAO|BASE|VALORDO|VALORDA|IRRF?|IRPJ|PIS|COFINS|CSLL|ISS|INSS|VRCSLL|VRIRPJ)/.test(normal(r[0])))continue;
  if(!conta(d)&&!conta(c)&&vazio(cel("doc"))&&vazio(cel("data"))&&typeof v==="string"&&
   /^.+,\s*\d{1,2}\s+de\s+\p{L}+/iu.test(v.trim()))continue;
  if(!conta(d)&&!conta(c)&&vazio(v)&&vazio(cel("doc"))&&typeof cel("data")==="string"&&
   /^.+,\s*\d{1,2}\s+de\s+\p{L}+/iu.test(texto(cel("data"))))continue;
  // Resumo fiscal fora da tabela: rótulo textual na primeira coluna e valores auxiliares, sem contas, NF, data válida ou valor de lançamento.
  if(vazio(d)&&vazio(c)&&vazio(v)&&vazio(cel("doc"))&&typeof r[0]==="string"){
   const rotulo=normal(r[0]);
   if(/^(BASE|VALORDO|VALORDA|VALORRECEBIDO|PIS|COFINS|CSLL|IRPJ|IRF|IRRF|ISS|INSS|TOTAL|APURAC|IMPOSTO|RETEN|DEDU|OBS|SALDO|RECEITA|FATURAMENTO|SIMPLES|ENCERR|EXCLUSAODOISS)/.test(rotulo)||/^.+,\s*\d{1,2}\s+de\s+\p{L}+/iu.test(r[0].trim()))continue;
  }
  if(!conta(d)&&!conta(c)&&vazio(cel("data"))){if(!vazio(v)&&centavos(v,o)!==0)throw falha(o,"valor sem contas na tabela de receita.");continue;}
  if(!conta(d)||!conta(c))throw falha(o,"conta contábil não reconhecida.");
  const debito=Number(d),credito=Number(c);
  // No modelo antigo, somente PF e os recebimentos adicionais previamente aprovados são elegíveis.
  if(!todas&&cab.legado&&(debito!==42||![232,1715].includes(credito)))continue;
  const valor=centavos(v,o);if(!valor)continue;
  const historico=texto(cel("historico"));if(!historico)throw falha(o,"histórico ausente.");
  const h=historico.replace(/^VALOR RECEBIDO PESSOA F[IÍ]SICA\s+/i,"");
  const match=h.match(/^(.+?)\s+N\s*\.?\s*F\s*[.:\-]?\s*(\d+(?:\s*[/-]\s*\d+)*)\s*\.?$/i);
  const doc=texto(cel("doc")).toUpperCase()||match?.[2]||"";
  if(doc&&!docValido(doc))throw falha(o,"identificação de documento não reconhecida na receita.");
  const nome=match?.[1]?.trim()??h.replace(/^(?:VR\.?|VALOR)\s*(?:RECEBIDO|RECEBITO|CREDITADO)\s*(?:DE|CONVÊNIO\s*=)?\s*/i,"").trim();
  const pfConfirmada=!todas&&cab.legado&&debito===42&&credito===232&&!!match&&!/TOTAL|GISS/i.test(h);
  if(!todas&&cab.legado&&credito===232&&!pfConfirmada)throw falha(o,"nome ou NF da pessoa física não reconhecido.");
  registros.push({origem:o,data:dataSerial(cel("data"),o,base1904),doc,valor,debito,credito,historico,nome,natureza:naturezaHistorico(h),pfConfirmada});
 }
 return registros;
}
export function identificarReceitasFaturamento(abas:Linha[][],base1904:boolean,linhasIniciais:number[]){
 return abas.flatMap((linhas,i)=>{
  const cabecalho=detectarReceita(linhas);
  if(!cabecalho||detectarMapa(linhas))return [];
  try {
   const receitas=lerReceita(linhas,cabecalho,i+1,base1904,linhasIniciais[i]??0,true);
   return [{aba:i+1,receitas,erro:receitas.length?"":"A aba de receita não contém lançamentos."}];
  } catch(e){return [{aba:i+1,receitas:[],erro:e instanceof Error?e.message:"Não foi possível ler a receita."}];}
 });
}
export function localizarCabecalhosNormalizados(a:Linha[],b:Linha[]):[number,number]{const x=detectarReceita(a),y=detectarMapa(b);if(!x||!y)throw new Error("Cabeçalhos não reconhecidos.");return [x.fim,y.fim];}
export type MapeamentoManual={aba:number;tipo:"mapa"|"receita";inicio:number;fim:number;colunas:Mapa<CampoMapa|CampoReceita>;ignorarColunas?:number[]};
export class EstruturaDesconhecida extends Error{
 constructor(public aba:number,public sugestao?:MapeamentoManual,public colunasPendentes:number[]=[],public cabecalho?:number){
  super("Aba "+aba+": "+(sugestao?"confirme as colunas com valores ainda sem destino.":"estrutura não reconhecida; configure o mapeamento de colunas."));
 }
}
export function validarMapeamento(m:MapeamentoManual,linhas:Linha[]):void{
 if(!Number.isInteger(m.inicio)||!Number.isInteger(m.fim)||m.inicio<1||m.fim<m.inicio||m.fim>linhas.length)throw new Error("Informe um intervalo válido de linhas de dados.");
 const obrigatorios=m.tipo==="mapa"?["nome","doc","data","liquido"]:["debito","credito","valor","data","historico"];
 const permitidos=m.tipo==="mapa"?Object.keys(mapaAliases):Object.keys(receitaAliases);
 const valores=Object.values(m.colunas);
 const largura=linhas.slice(m.inicio-1,m.fim).reduce((max,r)=>Math.max(max,r.length),0);
 if(obrigatorios.some(k=>m.colunas[k as CampoMapa|CampoReceita]===undefined)||Object.keys(m.colunas).some(k=>!permitidos.includes(k))||valores.some(c=>!Number.isInteger(c)||c<0||c>=largura)||new Set(valores).size!==valores.length)throw new Error("Associe os campos obrigatórios a colunas distintas e válidas.");
 if(m.ignorarColunas?.some(c=>!Number.isInteger(c)||c<0||c>=largura||valores.includes(c)))throw new Error("Selecione para ignorar somente colunas válidas e sem destino.");
}
export function normalizarFaturamento(abas:Linha[][],base1904=false,nomes:string[]=[],manuais:MapeamentoManual[]=[],linhasIniciais:number[]=[]):Tratamento{
 if(!abas.length)throw new Error("Envie o modelo com pelo menos uma aba.");
 const tabelas:Tratamento["tabelas"]=[],grupos:GrupoNormalizado[]=[];
 const itens:{aba:number;tipo:"mapa"|"receita";notas:NotaNormalizada[];receitas:ReceitaNormalizada[];legado:boolean}[]=[];
 for(let i=0;i<abas.length;i++){
  const linhas=abas[i],aba=i+1;
  if(linhas.every(r=>r.every(vazio))){tabelas.push({aba,tipo:"vazia",registros:0});continue;}
  const manual=manuais.find(m=>m.aba===aba);
  if(manual)validarMapeamento(manual,linhas);
  const dados=manual?linhas.slice(0,manual.fim):linhas;
  const mapa=manual?(manual.tipo==="mapa"?{inicio:manual.inicio-1,fim:manual.inicio-2,mapa:manual.colunas as Mapa<CampoMapa>}:null):detectarMapa(linhas),receita=manual?(manual.tipo==="receita"?{inicio:manual.inicio-1,fim:manual.inicio-2,mapa:manual.colunas as Mapa<CampoReceita>,legado:false}:null):detectarReceita(linhas);
  if(mapa&&receita)throw new EstruturaDesconhecida(aba);
  if(mapa){const notas=lerMapa(dados,mapa,aba,base1904,linhasIniciais[i]??0,manual);itens.push({aba,tipo:"mapa",notas,receitas:[],legado:false});tabelas.push({aba,tipo:"mapa",registros:notas.length});}
  else if(receita){const receitas=lerReceita(dados,receita,aba,base1904,linhasIniciais[i]??0);itens.push({aba,tipo:"receita",notas:[],receitas,legado:receita.legado});tabelas.push({aba,tipo:"receita",registros:receitas.length});}
  else throw new EstruturaDesconhecida(aba);
 }
 const receitas=itens.filter(i=>i.tipo==="receita");
 const criar=(id:string,rotulo:string,lista:typeof itens)=>{const mapas=lista.filter(i=>i.tipo==="mapa");if(!mapas.length)throw new Error("Aba "+lista[0].aba+": receita sem mapa associado.");grupos.push({id,rotulo,notas:mapas.flatMap(i=>i.notas),receitas:lista.flatMap(i=>i.receitas),abasMapa:mapas.length,classificar:mapas.length>=2,avisos:[]});};
 if(receitas.length<=1){if(!itens.length)throw new Error("Nenhum lançamento identificado.");const nomeados=itens.filter(i=>i.tipo==="mapa"&&/^MAPA\s+/i.test(nomes[i.aba-1]??""));if(nomeados.length>1&&new Set(nomeados.map(i=>normal(nomes[i.aba-1].replace(/^MAPA\s+/i,"")))).size>1)throw new Error("Aba "+nomeados[0].aba+": existem mapas de empresas distintas sem receitas associadas; separe os conjuntos antes de importar.");criar("unico","Faturamento",itens);}
 else{
  // Arquivos com várias receitas: associação explícita pelo sufixo do nome da aba, nunca por NF global.
  const chave=(n:string)=>normal(n.replace(/^\s*(?:RECEITA|MAPA)\s*[-_ ]*/i,""));
  const usados=new Set<number>();
  for(const rec of receitas){
   const nome=nomes[rec.aba-1]??"",k=chave(nome);
   if(!/^RECEITA\b/i.test(nome)||!k)throw new Error("Aba "+rec.aba+": não foi possível associar a receita à empresa.");
   const mapas=itens.filter(i=>i.tipo==="mapa"&&/^MAPA\b/i.test(nomes[i.aba-1]??"")&&chave(nomes[i.aba-1]??"")===k);
   if(mapas.length!==1||mapas.some(i=>usados.has(i.aba)))throw new Error("Aba "+rec.aba+": associação Receita/Mapa ambígua ou ausente.");
   usados.add(mapas[0].aba);criar("grupo-"+rec.aba,nome.replace(/^\s*RECEITA\s*[-_ ]*/i,""),[rec,...mapas]);
  }
  if(itens.some(i=>i.tipo==="mapa"&&!usados.has(i.aba)))throw new Error("Aba "+itens.find(i=>i.tipo==="mapa"&&!usados.has(i.aba))!.aba+": mapa sem receita associada.");
 }
 return {grupos,tabelas};
}
