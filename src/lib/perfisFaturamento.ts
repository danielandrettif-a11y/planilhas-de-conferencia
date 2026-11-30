import {mapaAliases,receitaAliases,type MapeamentoManual} from "./normalizadorFaturamento";
export function lerPerfil(texto:string):MapeamentoManual[]{
 if(texto.length>100000)throw new Error("Perfil muito grande.");
 const p=JSON.parse(texto);
 if(p?.versao!==1||!Array.isArray(p.mapeamentos)||p.mapeamentos.length>100)throw new Error("Perfil estrutural inválido.");
 const vistos=new Set<number>();
 return p.mapeamentos.map((m:MapeamentoManual)=>{
  if(!m||!Number.isInteger(m.aba)||m.aba<1||vistos.has(m.aba)||!["mapa","receita"].includes(m.tipo)||!Number.isInteger(m.inicio)||!Number.isInteger(m.fim)||m.inicio<1||m.fim<m.inicio||!m.colunas||typeof m.colunas!=="object"||Array.isArray(m.colunas))throw new Error("Mapeamento inválido.");
  vistos.add(m.aba);
  const campos=Object.keys(m.tipo==="mapa"?mapaAliases:receitaAliases);
  const entradas=Object.entries(m.colunas);
  if(entradas.some(([k,v])=>!campos.includes(k)||!Number.isInteger(v)||Number(v)<0||Number(v)>16383)||new Set(entradas.map(e=>e[1])).size!==entradas.length)throw new Error("Colunas inválidas.");
  const ignorar=m.ignorarColunas;
  if(ignorar!==undefined&&(!Array.isArray(ignorar)||ignorar.some(c=>!Number.isInteger(c)||c<0||c>16383||entradas.some(([,v])=>v===c))||new Set(ignorar).size!==ignorar.length))throw new Error("Colunas ignoradas inválidas.");
  return {aba:m.aba,tipo:m.tipo,inicio:m.inicio,fim:m.fim,colunas:Object.fromEntries(entradas),...(ignorar?.length?{ignorarColunas:ignorar}:{})};
 });
}
export function exportarPerfil(mapeamentos:MapeamentoManual[]):string{
 const limpo=mapeamentos.map(({aba,tipo,inicio,fim,colunas,ignorarColunas})=>({aba,tipo,inicio,fim,colunas,ignorarColunas}));
 return JSON.stringify({versao:1,mapeamentos:lerPerfil(JSON.stringify({versao:1,mapeamentos:limpo}))},null,2);
}
