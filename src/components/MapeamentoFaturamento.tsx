import {useState} from "react";
import {mapaAliases,receitaAliases,type MapeamentoManual,type CampoMapa,type CampoReceita} from "@/lib/normalizadorFaturamento";
type Campo=CampoMapa|CampoReceita;
export type PreviaMapeamento={aba:number;nome:string;linhas:number;largura:number;amostra:string[][]};
const rotulos:Record<Campo,string>={nome:"Cliente / Convênio",doc:"Nota fiscal / Documento",data:"Data",bruto:"Valor bruto",liquido:"Líquido recebido",irf:"IRRF",pis:"PIS",cofins:"COFINS",irpj:"IRPJ",csll:"CSLL",iss:"ISS",taxas:"Taxas",juros:"Juros",lei:"Total PCC / LEI (conferência)",guiaIss:"Guia ISS a pagar (não lança)",debito:"Débito",credito:"Crédito",valor:"Valor",historico:"Histórico"};
function letra(i:number){let s="";for(let n=i+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;}
export default function MapeamentoFaturamento({previa,ocupado,confirmar}:{previa:PreviaMapeamento;ocupado:boolean;confirmar:(m:MapeamentoManual)=>void}){
 const [tipo,setTipo]=useState<"mapa"|"receita">("mapa"),[inicio,setInicio]=useState(2),[fim,setFim]=useState(previa.linhas),[colunas,setColunas]=useState<MapeamentoManual["colunas"]>({}),[ciente,setCiente]=useState(false);
 const campos=Object.keys(tipo==="mapa"?mapaAliases:receitaAliases) as Campo[];
 const obrigatorios:Campo[]=tipo==="mapa"?["nome","doc","data","bruto","liquido"]:["debito","credito","valor","data","historico"];
 const usados=Object.values(colunas),valido=obrigatorios.every(k=>colunas[k]!==undefined)&&new Set(usados).size===usados.length&&Number.isInteger(inicio)&&Number.isInteger(fim)&&inicio>=1&&fim>=inicio&&fim<=previa.linhas;
 return <section className="space-y-4 rounded-2xl border bg-card p-6">
 <h2 className="text-xl font-semibold">Mapeamento manual — aba {previa.aba}</h2><p className="text-sm break-words">{previa.nome} · {previa.linhas} linhas</p>
 <p className="text-sm text-muted-foreground">Selecione somente o intervalo da tabela de dados. Não inclua títulos, totais ou resumos. Confira as colunas monetárias antes de prosseguir.</p>
 <div className="max-h-64 overflow-auto rounded border"><table className="text-xs"><thead><tr><th>Linha</th>{Array.from({length:previa.largura},(_,i)=><th key={i} className="border p-2">{letra(i)}</th>)}</tr></thead><tbody>{previa.amostra.map((r,i)=><tr key={i}><td className="border p-2">{i+1}</td>{Array.from({length:previa.largura},(_,j)=><td key={j} className="min-w-24 max-w-48 truncate border p-2" title={r[j]}>{r[j]}</td>)}</tr>)}</tbody></table></div>
 <label className="block text-sm">Tipo da tabela<select className="ml-2 rounded border bg-background p-2" disabled={ocupado} value={tipo} onChange={e=>{setTipo(e.target.value as typeof tipo);setColunas({});setCiente(false);}}><option value="mapa">Mapa de faturamento</option><option value="receita">Lançamentos de receita</option></select></label>
 <div className="grid grid-cols-2 gap-3">{([["Primeira linha de dados",inicio,setInicio],["Última linha de dados",fim,setFim]] as const).map(([label,v,set])=><label key={label} className="text-sm">{label}<input type="number" min={1} max={previa.linhas} disabled={ocupado} value={v} onChange={e=>{set(Number(e.target.value));setCiente(false);}} className="block w-full rounded border bg-background p-2"/></label>)}</div>
 <div className="grid gap-3 sm:grid-cols-2">{campos.map(k=><label key={k} className="text-sm">{rotulos[k]}{obrigatorios.includes(k)?" *":""}<select value={colunas[k]??""} disabled={ocupado} onChange={e=>{const v=e.target.value;setColunas(old=>{const n={...old};if(v==="")delete n[k];else n[k]=Number(v);return n;});setCiente(false);}} className="block w-full rounded border bg-background p-2"><option value="">Não existe / selecionar</option>{Array.from({length:previa.largura},(_,i)=><option key={i} value={i}>Coluna {letra(i)}</option>)}</select></label>)}</div>
 {!valido&&<p className="text-sm text-destructive">Preencha os campos obrigatórios, sem repetir colunas, e informe um intervalo válido.</p>}
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={ciente} onChange={e=>setCiente(e.target.checked)} disabled={ocupado}/>Confirmei o intervalo e as colunas; nenhuma informação contábil relevante ficou de fora.</label>
 <button type="button" disabled={ocupado||!valido||!ciente} onClick={()=>confirmar({aba:previa.aba,tipo,inicio,fim,colunas})} className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">Aplicar mapeamento</button>
 </section>;
}
