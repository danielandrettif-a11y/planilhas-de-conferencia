export type CelulaExtrato = string | number | Date | null | undefined;
export type LinhaExtrato = CelulaExtrato[];
export type ClassificacaoExtrato = "nenhum" | "tarifa" | "pessoa-fisica";
export type RegistroExtrato = { aba:string; linha:number; data:number; descricao:string; documento:string; valor:number; classificacao:ClassificacaoExtrato };

const texto=(x:CelulaExtrato)=>String(x??"").trim();
const chave=(x:CelulaExtrato)=>texto(x).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g," ").trim();
function dataExcel(v:CelulaExtrato, base1904:boolean):number|null {
 if(typeof v==="number")return v>=30000&&v<100000?Math.floor(v)+(base1904?1462:0):null;
 if(v instanceof Date && !isNaN(v.getTime()))return Math.round((Date.UTC(v.getFullYear(),v.getMonth(),v.getDate())-Date.UTC(1899,11,30))/86400000);
 const m=texto(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if(!m)return null;
 const dia=+m[1],mes=+m[2],ano=+m[3], d=new Date(Date.UTC(ano,mes-1,dia));
 return d.getUTCFullYear()===ano&&d.getUTCMonth()===mes-1&&d.getUTCDate()===dia?Math.round((d.getTime()-Date.UTC(1899,11,30))/86400000):null;
}
function valor(v:CelulaExtrato):number|null {
 if(typeof v==="number")return Number.isFinite(v)?Math.round(v*100):null;
 let s=texto(v).toUpperCase();if(!s||s==="-")return null;
 const negativo=/(?:D|DEBITO)$|-$|^\(.*\)$/.test(s);
 s=s.replace(/R\$/g,"").replace(/\s+/g,"").replace(/[()]/g,"").replace(/(?:DEBITO|CREDITO|D|C)$/g,"").replace(/-$/,"");
 if(!/^-?[\d.,]+$/.test(s))return null;
 if(s.includes(","))s=s.replace(/\./g,"").replace(",",".");
 const n=Number(s);return Number.isFinite(n)?Math.round((negativo?-Math.abs(n):n)*100):null;
}
type Colunas={data:number;descricao:number;documento:number;valor:number;debito:number;credito:number};
function classificar(descricao:string,v:number):ClassificacaoExtrato {
 const desc=chave(descricao);
 if(v<0&&/\b(TARIFA|TARIFAS|TAR|CESTA DE SERVICOS)\b/.test(desc))return "tarifa";
 if(v>0&&/\bCIELO\b/.test(desc)&&/\bVENDAS?\b/.test(desc)&&!/\b(ENVIADO|ENVIO|PAGAMENTO|PAGO|SAIDA)\b/.test(desc))return "pessoa-fisica";
 return "nenhum";
}
// Extrato convertido do Banco do Brasil: títulos e valores podem estar unidos a outras células.
function lerExtratoBB(nome:string,linhas:LinhaExtrato[],base1904:boolean):RegistroExtrato[]|null {
 const inicio=linhas.findIndex(row=>{
  const cab=row.map(chave).join(" ");
  return /\bDT BALANCETE\b/.test(cab)&&/\bLOTE HISTORICO\b/.test(cab)&&/\bDOCUMENTO\b/.test(cab)&&/\bVALOR R\b/.test(cab);
 });
 if(inicio<0)return null;
 const cab=linhas[inicio];
 const colunaData=cab.findIndex(c=>/\bDT BALANCETE\b/.test(chave(c)));
 const colunaDescricao=cab.findIndex(c=>/\bLOTE HISTORICO\b/.test(chave(c)));
 const registros:RegistroExtrato[]=[];
 for(let i=inicio+1;i<linhas.length;i++){
  const row=linhas[i],data=dataExcel(row[colunaData],base1904);if(!data)continue;
  const descricao=texto(row[colunaDescricao]);
  if(!descricao)throw Error(`Aba ${nome}, linha ${i+1}: histórico ausente.`);
  const descricaoLimpa=chave(descricao).replace(/^\d+\s+\d+\s+/,"");
  if(/^(SALDO|S A L D O)\b/.test(descricaoLimpa))continue;
  const candidatos=row.slice(colunaDescricao+1).flatMap((celula,j)=>{
   const conteudo=texto(celula);
   return [...conteudo.matchAll(/(?:^|\s)(\d[\d.]*,\d{2}\s*[CD])(?=\s|$)/gi)].map(m=>({coluna:colunaDescricao+1+j,valor:valor(m[1]),prefixo:conteudo.slice(0,m.index).trim()}));
  });
  // Quando a linha também contém o saldo, o primeiro valor é o movimento e o segundo é o saldo.
  if(candidatos.length<1||candidatos.length>2||candidatos[0].valor===null||candidatos[0].valor===0)throw Error(`Aba ${nome}, linha ${i+1}: não foi possível identificar com segurança o valor do lançamento.`);
  const candidato=candidatos[0],v=candidato.valor!;
  const partes=row.slice(colunaDescricao+1,candidato.coluna).map(texto).filter(Boolean);
  if(candidato.prefixo)partes.push(candidato.prefixo);
  const documento=partes.join(" ");
  const seguinte=linhas[i+1];
  const detalhe=seguinte&&!dataExcel(seguinte[colunaData],base1904)?texto(seguinte[colunaDescricao+1]):"";
  registros.push({aba:nome,linha:i+1,data,descricao:detalhe?`${descricao} — ${detalhe}`:descricao,documento,valor:v,classificacao:classificar(descricao,v)});
 }
 return registros;
}
function cabecalho(l:LinhaExtrato):Colunas|null {
 const c:Colunas={data:-1,descricao:-1,documento:-1,valor:-1,debito:-1,credito:-1};
 l.forEach((v,i)=>{const s=chave(v);
  if(/^(DATA|DATA LANCAMENTO|DATA MOVIMENTO|DT LANCAMENTO|DT MOVIMENTO)$/.test(s))c.data=i;
  else if(/^(HISTORICO|DESCRICAO|LANCAMENTO|DESCRICAO LANCAMENTO|MOVIMENTACAO|DESCRICAO MOVIMENTACAO)$/.test(s))c.descricao=i;
  else if(/^(DOC|DOCUMENTO|NUM DOCUMENTO|NUMERO DOCUMENTO)$/.test(s))c.documento=i;
  else if(/^(VALOR|VALOR R|VALOR RS|VALOR LANCAMENTO|VALOR MOVIMENTO)$/.test(s))c.valor=i;
  else if(/^(DEBITO|SAIDA|SAIDAS|VALOR DEBITO)$/.test(s))c.debito=i;
  else if(/^(CREDITO|ENTRADA|ENTRADAS|VALOR CREDITO)$/.test(s))c.credito=i;
 });
 return c.data>=0&&c.descricao>=0&&(c.valor>=0||c.debito>=0||c.credito>=0)?c:null;
}
export function lerExtrato(abas:{nome:string;linhas:LinhaExtrato[]}[],base1904=false):RegistroExtrato[] {
 const registros:RegistroExtrato[]=[]; let encontrou=false;
 for(const aba of abas){const bb=lerExtratoBB(aba.nome,aba.linhas,base1904);if(bb){encontrou=true;registros.push(...bb);continue;}let c:Colunas|null=null;
  for(let i=0;i<aba.linhas.length;i++){
   const row=aba.linhas[i],novo=cabecalho(row);if(novo){c=novo;encontrou=true;continue;}if(!c)continue;
   const data=dataExcel(row[c.data],base1904);
   if(!data){if(/^\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?$/.test(texto(row[c.data])))throw Error(`Aba ${aba.nome}, linha ${i+1}: data não reconhecida. Use DD/MM/AAAA.`);continue;}
   const descricao=texto(row[c.descricao]);if(!descricao)throw Error(`Aba ${aba.nome}, linha ${i+1}: descrição ausente.`);
   if(/^(SALDO|SALDO ANTERIOR|SALDO DO DIA|SALDO FINAL|SALDO DISPONIVEL|SALDO TOTAL)\b/.test(chave(descricao)))continue;
   const deb=c.debito>=0?valor(row[c.debito]):null, cred=c.credito>=0?valor(row[c.credito]):null;
   if(deb!==null&&cred!==null&&deb!==0&&cred!==0)throw Error(`Aba ${aba.nome}, linha ${i+1}: débito e crédito preenchidos; confira o extrato.`);
   const v=deb? -Math.abs(deb) : cred?Math.abs(cred):c.valor>=0?valor(row[c.valor]):null;
   if(v===null||v===0)throw Error(`Aba ${aba.nome}, linha ${i+1}: valor do lançamento não identificado.`);
   const classificacao=classificar(descricao,v);
   registros.push({aba:aba.nome,linha:i+1,data,descricao,documento:c.documento>=0?texto(row[c.documento]):"",valor:v,classificacao});
  }
 }
 if(!encontrou)throw Error("Não encontrei os títulos de data, histórico e valor do extrato. Confira o arquivo e o formato das colunas.");
 if(!registros.length)throw Error("Não encontrei lançamentos no extrato.");return registros;
}
export function linhasImportacao(registros:RegistroExtrato[],competencia:string,contaBanco:number|null){
 if(!/^(0[1-9]|1[0-2])\/\d{4}$/.test(competencia))throw Error("Informe a competência no formato MM/AAAA.");
 return registros.filter(r=>r.classificacao!=="nenhum").map(r=>({data:r.data,valor:Math.abs(r.valor)/100,debito:r.classificacao==="tarifa"?2646:contaBanco,credito:r.classificacao==="tarifa"?contaBanco:232,doc:r.documento,historico:r.classificacao==="tarifa"?"VALOR DEBITADO NESTA DATA REFERENTE TARIFA BANCARIA.":`VALOR RECEBIDO SERVIÇOS PRESTADOS A PESSOA FISICA REFERENTE MES ${competencia}`}));
}

/** A busca considera cada termo separado por vírgula ou ponto e vírgula. */
export function filtrarExtrato(registros:RegistroExtrato[], busca:string):RegistroExtrato[] {
 const termos=busca.split(/[,;\n]+/).map(chave).filter(Boolean);
 if(!termos.length)return [];
 return registros.filter(r=>termos.some(termo=>chave(r.descricao).includes(termo)));
}

export function linhasImportacaoPorBusca(registros:RegistroExtrato[], competencia:string) {
 if(registros.some(r=>r.classificacao==="pessoa-fisica")&&!/^(0[1-9]|1[0-2])\/\d{4}$/.test(competencia))
  throw Error("Informe a competência no formato MM/AAAA para os lançamentos de vendas Cielo.");
 return registros.map(r=>({
  data:r.data,valor:Math.abs(r.valor)/100,
  debito:r.classificacao==="tarifa"?2646:null,
  credito:r.classificacao==="pessoa-fisica"?232:null,
  doc:r.classificacao==="tarifa"?"":r.documento,
  historico:r.classificacao==="tarifa"?"VALOR DEBITADO NESTA DATA REFERENTE TARIFA BANCARIA.":r.classificacao==="pessoa-fisica"?`VALOR RECEBIDO SERVIÇOS PRESTADOS A PESSOA FISICA REFERENTE MES ${competencia}`:r.descricao,
 }));
}
