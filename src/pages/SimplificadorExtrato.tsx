import {useEffect,useRef,useState} from "react";
import {lerExtrato,filtrarExtrato,linhasImportacaoPorBusca,type RegistroExtrato,type LinhaExtrato} from "@/lib/extrato";

const botao="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export default function SimplificadorExtrato(){
 const [comp,setComp]=useState(""),[busca,setBusca]=useState(""),[registros,setRegistros]=useState<RegistroExtrato[]>([]),[erro,setErro]=useState(""),[status,setStatus]=useState(""),[ocupado,setOcupado]=useState(false);
 const [download,setDownload]=useState("");
 const [etapa,setEtapa]=useState("");
 const versao=useRef(0),campo=useRef<HTMLInputElement>(null),urls=useRef(new Set<string>());
 useEffect(()=>()=>{versao.current++;urls.current.forEach(u=>URL.revokeObjectURL(u));},[]);
 function limparDownload(){urls.current.forEach(u=>URL.revokeObjectURL(u));urls.current.clear();setDownload("");}
 function limpar(){versao.current++;limparDownload();setRegistros([]);setComp("");setBusca("");setErro("");setStatus("");setEtapa("");setOcupado(false);if(campo.current)campo.current.value="";}
 async function ler(arquivo:File){
  const v=++versao.current;limparDownload();setRegistros([]);setErro("");setStatus("");setOcupado(true);setEtapa("Abrindo o arquivo...");let bytes:Uint8Array|undefined;let convertido:Uint8Array|undefined;
  try{
   bytes=new Uint8Array(await arquivo.arrayBuffer());if(v!==versao.current)return;
   let semTexto:number[]=[];
   if(/\.pdf$/i.test(arquivo.name)){setEtapa("Lendo as páginas do PDF...");const conv=await import("@/lib/conversorArquivos");const result=await conv.pdfParaExcel(bytes,m=>{if(v===versao.current)setEtapa(m);});convertido=result.saida;semTexto=result.paginasSemTexto;}
   if(v!==versao.current)return;
   setEtapa("Identificando os lançamentos...");const XLSX=await import("xlsx");const livro=XLSX.read(convertido??bytes,{type:"array",cellDates:false,cellFormula:false,cellHTML:false});
   const abas=livro.SheetNames.map(nome=>({nome,linhas:XLSX.utils.sheet_to_json<LinhaExtrato>(livro.Sheets[nome],{header:1,raw:true,blankrows:true})}));
   const achados=lerExtrato(abas,!!livro.Workbook?.WBProps?.date1904);if(v!==versao.current)return;setRegistros(achados);
   if(semTexto.length)setStatus("Atenção: não foi possível identificar texto nas páginas "+semTexto.join(", ")+". Confira o arquivo original.");
  }catch(e){if(v===versao.current)setErro(e instanceof Error?e.message:"Não foi possível ler o extrato.");}
  finally{
   if(v===versao.current){setOcupado(false);setEtapa("");}
   // O PDF.js pode transferir o buffer de entrada ao worker e invalidar esta cópia.
   if(bytes?.byteLength)bytes.fill(0);
   if(convertido?.byteLength)convertido.fill(0);
  }
 }
 async function baixar(){
  if(!selecionados.length||ocupado)return;const v=++versao.current;limparDownload();setOcupado(true);setEtapa("Preparando os lançamentos...");setErro("");setStatus("");let bytes:Uint8Array|undefined;
  try{
   const lanc=linhasImportacaoPorBusca(selecionados,comp);const XLSX=await import("xlsx");if(v!==versao.current)return;
   setEtapa("Gerando a planilha de importação...");
   await new Promise(resolve=>setTimeout(resolve,0));if(v!==versao.current)return;
   const imp=XLSX.utils.aoa_to_sheet([["DATA","VALOR","DEBITO","CREDITO","Doc","HISTORICO"],...lanc.map(r=>[r.data,r.valor,r.debito,r.credito,r.doc,r.historico])]);
   lanc.forEach((_,i)=>{imp[`A${i+2}`].z="dd/mm/yyyy";imp[`B${i+2}`].z="#,##0.00";imp[`B${i+2}`].c=[{a:"Extrato",t:selecionados[i].valor<0?"Saída no extrato bancário.":"Entrada no extrato bancário."}];});
   imp["!cols"]=[15,20,14,14,20,100].map(wch=>({wch}));
   const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,imp,"Importacao");
   bytes=new Uint8Array(XLSX.write(w,{type:"array",bookType:"xlsx"}));if(v!==versao.current)return;
   const u=URL.createObjectURL(new Blob([bytes as BlobPart],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));urls.current.add(u);setDownload(u);
   setStatus(`Planilha pronta: ${lanc.length} lançamentos. Clique em Baixar planilha para salvar o arquivo.`);
  }catch(e){if(v===versao.current)setErro(e instanceof Error?e.message:"Não foi possível gerar a planilha.");}
  finally{bytes?.fill(0);if(v===versao.current){setOcupado(false);setEtapa("");}}
 }
 const selecionados=filtrarExtrato(registros,busca);
 const precisaComp=selecionados.some(r=>r.classificacao==="pessoa-fisica");
 const valido=!precisaComp||/^(0[1-9]|1[0-2])\/\d{4}$/.test(comp);
 return <section className="space-y-5">
  <div><h1 className="text-3xl font-semibold">Separador de lançamentos</h1><p className="mt-2 text-muted-foreground">Busque palavras no histórico do extrato e gere uma planilha para importação.</p></div>
  <div className="space-y-4 rounded-2xl border bg-card p-5">
   <label className="block text-sm font-medium">Palavras ou expressões para buscar<input placeholder="Ex.: tarifa, Cielo" value={busca} disabled={ocupado} onChange={e=>{limparDownload();setStatus("");setBusca(e.target.value);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>
   <p className="text-sm text-muted-foreground">Separe as buscas por vírgula. Qualquer lançamento que contenha uma delas será incluído.</p>
   <label className="block text-sm font-medium">Extrato bancário em PDF ou Excel<input ref={campo} type="file" accept=".pdf,.xlsx,.xls,.ods,application/pdf" disabled={ocupado} onChange={e=>{const f=e.target.files?.[0];if(f)void ler(f);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>
   <p className="text-sm text-muted-foreground">O PDF pode ser digitalizado. Quando disponível, prefira o extrato em Excel: a leitura costuma ser mais rápida. Confira os lançamentos e preencha as contas antes de importar.</p>
   <button type="button" className="text-sm underline" onClick={limpar}>Limpar / cancelar</button>
  </div>
  {ocupado&&<div className="space-y-2 rounded-2xl border bg-card p-5" aria-live="polite"><p className="text-sm font-medium">{etapa}</p><progress aria-label="Processamento em andamento" className="h-3 w-full accent-primary" /><p className="text-xs text-muted-foreground">Aguarde. O tempo depende do tamanho e do formato do arquivo.</p></div>}
  {!!registros.length&&<div className="space-y-4 rounded-2xl border bg-card p-5">
   <h2 className="text-lg font-semibold">Lançamentos identificados</h2>
   <p className="text-sm">{selecionados.length} lançamento(s) encontrado(s): {selecionados.filter(r=>r.valor<0).length} saída(s) e {selecionados.filter(r=>r.valor>0).length} entrada(s).</p>
   {!busca.trim()&&<p className="text-sm">Digite uma palavra para filtrar o extrato.</p>}
   {busca.trim()&&!selecionados.length&&<p className="text-sm">Nenhum lançamento encontrado para essa busca.</p>}
   {!!selecionados.length&&<p className="text-sm text-muted-foreground">Tarifas e vendas Cielo reconhecidas usam os históricos e contas já configurados; os demais mantêm o histórico do extrato e ficam com as contas em branco. Os valores saem positivos, com uma observação na célula indicando se são entradas ou saídas; confira as contas antes de importar.</p>}
   {precisaComp&&<label className="block text-sm font-medium">Competência das vendas Cielo (MM/AAAA)<input inputMode="numeric" placeholder="10/2026" maxLength={7} value={comp} disabled={ocupado} onChange={e=>{limparDownload();setStatus("");const d=e.target.value.replace(/\D/g,"").slice(0,6);setComp(d.length>2?d.slice(0,2)+"/"+d.slice(2):d);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>}
   {erro&&<p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}
   {status&&<p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
   <div className="flex flex-wrap items-center gap-3">
    <button className={botao} type="button" disabled={!valido||ocupado||!selecionados.length} onClick={()=>void baixar()}>{ocupado?"Preparando planilha…":"Gerar planilha de importação"}</button>
    {download&&<a className={botao} href={download} download="Lancamentos filtrados - Importacao.xlsx">Baixar planilha</a>}
   </div>
  </div>}
  {!registros.length&&erro&&<p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}{!registros.length&&status&&<p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
  <p className="text-xs text-muted-foreground">O processamento é feito no navegador.</p>
 </section>;
}
