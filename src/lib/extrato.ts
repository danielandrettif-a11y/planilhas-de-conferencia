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
 for(const aba of abas){let c:Colunas|null=null;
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
   const desc=chave(descricao);
   const classificacao:ClassificacaoExtrato=v<0&&/\b(TARIFA|TARIFAS|TAR|CESTA DE SERVICOS)\b/.test(desc)?"tarifa":v>0&&/\b(PIX|CIELO)\b/.test(desc)&&!/\b(ENVIADO|ENVIO|PAGAMENTO|PAGO|DEBITO|SAIDA)\b/.test(desc)?"pessoa-fisica":"nenhum";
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
