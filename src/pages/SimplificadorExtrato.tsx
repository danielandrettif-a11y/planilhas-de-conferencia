import {useEffect,useRef,useState} from "react";
import {lerExtrato,linhasImportacao,type RegistroExtrato,type ClassificacaoExtrato,type LinhaExtrato} from "@/lib/extrato";

const moeda=(n:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n/100);
const data=(n:number)=>new Date(Date.UTC(1899,11,30)+n*86400000).toLocaleDateString("pt-BR",{timeZone:"UTC"});
const botao="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export default function SimplificadorExtrato(){
 const [comp,setComp]=useState(""),[registros,setRegistros]=useState<RegistroExtrato[]>([]),[erro,setErro]=useState(""),[status,setStatus]=useState(""),[ocupado,setOcupado]=useState(false),[revisado,setRevisado]=useState(false);
 const versao=useRef(0),campo=useRef<HTMLInputElement>(null),urls=useRef(new Set<string>());
 useEffect(()=>()=>{versao.current++;urls.current.forEach(u=>URL.revokeObjectURL(u));},[]);
 function limpar(){versao.current++;setRegistros([]);setComp("");setErro("");setStatus("");setRevisado(false);setOcupado(false);if(campo.current)campo.current.value="";}
 async function ler(arquivo:File){
  const v=++versao.current;setRegistros([]);setErro("");setStatus("");setRevisado(false);setOcupado(true);let bytes:Uint8Array|undefined;let convertido:Uint8Array|undefined;
  try{
   bytes=new Uint8Array(await arquivo.arrayBuffer());if(v!==versao.current)return;
   let semTexto:number[]=[];
   if(/\.pdf$/i.test(arquivo.name)){const conv=await import("@/lib/conversorArquivos");const result=await conv.pdfParaExcel(bytes);convertido=result.saida;semTexto=result.paginasSemTexto;}
   if(v!==versao.current)return;
   const XLSX=await import("xlsx");const livro=XLSX.read(convertido??bytes,{type:"array",cellDates:false,cellFormula:false,cellHTML:false});
   const abas=livro.SheetNames.map(nome=>({nome,linhas:XLSX.utils.sheet_to_json<LinhaExtrato>(livro.Sheets[nome],{header:1,raw:true,blankrows:true})}));
   const achados=lerExtrato(abas,!!livro.Workbook?.WBProps?.date1904);if(v!==versao.current)return;setRegistros(achados);
   if(semTexto.length)setStatus("Atenção: as páginas "+semTexto.join(", ")+" não possuem texto selecionável e não foram lidas. Confira o arquivo original.");
  }catch(e){if(v===versao.current)setErro(e instanceof Error?e.message:"Não foi possível ler o extrato.");}
  finally{bytes?.fill(0);convertido?.fill(0);if(v===versao.current)setOcupado(false);}
 }
 function classificar(i:number,valor:ClassificacaoExtrato){setRegistros(atual=>atual.map((r,j)=>i===j?{...r,classificacao:valor}:r));setRevisado(false);}
 async function baixar(){
  if(!revisado||!registros.length||ocupado)return;const v=++versao.current;setOcupado(true);setErro("");let bytes:Uint8Array|undefined;
  try{
   const lanc=linhasImportacao(registros,comp,null);const ExcelJS=(await import("exceljs")).default;if(v!==versao.current)return;
   const w=new ExcelJS.Workbook(),extrato=w.addWorksheet("Extrato simplificado"),imp=w.addWorksheet("Importacao");
   extrato.addRow(["DATA","HISTÓRICO","DOCUMENTO","VALOR"]);
   registros.forEach(r=>extrato.addRow([r.data,r.descricao,r.documento,r.valor/100]));
   imp.addRow(["DATA","VALOR","DEBITO","CREDITO","Doc","HISTORICO"]);
   lanc.forEach(r=>imp.addRow([r.data,r.valor,r.debito,r.credito,r.doc,r.historico]));
   extrato.getColumn(1).numFmt="dd/mm/yyyy";extrato.getColumn(4).numFmt="#,##0.00;[Red]-#,##0.00";
   extrato.getColumn(3).numFmt="@";[15,75,22,20].forEach((n,i)=>extrato.getColumn(i+1).width=n);
   imp.getColumn(1).numFmt="dd/mm/yyyy";imp.getColumn(2).numFmt="#,##0.00";imp.getColumn(5).numFmt="@";[15,20,14,14,20,100].forEach((n,i)=>imp.getColumn(i+1).width=n);
   for(const s of [extrato,imp]){s.views=[{state:"frozen",ySplit:1}];s.getRow(1).font={bold:true};}
   bytes=new Uint8Array(await w.xlsx.writeBuffer() as unknown as ArrayBuffer);if(v!==versao.current)return;
   const u=URL.createObjectURL(new Blob([bytes as BlobPart],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));urls.current.add(u);const a=document.createElement("a");a.href=u;a.download=`Extrato simplificado ${comp.replace("/","-")}.xlsx`;document.body.appendChild(a);try{a.click();}finally{a.remove();setTimeout(()=>{URL.revokeObjectURL(u);urls.current.delete(u);},1000);}
   setRegistros([]);setRevisado(false);setComp("");if(campo.current)campo.current.value="";setStatus(`Download iniciado: ${lanc.length} lançamentos. Preencha a conta bancária na aba Importacao.`);
  }catch(e){if(v===versao.current)setErro(e instanceof Error?e.message:"Não foi possível gerar a planilha.");}
  finally{bytes?.fill(0);if(v===versao.current)setOcupado(false);}
 }
 const valido=/^(0[1-9]|1[0-2])\/\d{4}$/.test(comp);
 return <section className="space-y-5">
  <div><h1 className="text-3xl font-semibold">Simplificador de extrato</h1><p className="mt-2 text-muted-foreground">Organize o extrato e prepare os lançamentos para importação.</p></div>
  <div className="space-y-4 rounded-2xl border bg-card p-5">
   <label className="block text-sm font-medium">Competência (MM/AAAA)<input inputMode="numeric" placeholder="10/2026" maxLength={7} value={comp} disabled={ocupado} onChange={e=>{const d=e.target.value.replace(/\D/g,"").slice(0,6);setComp(d.length>2?d.slice(0,2)+"/"+d.slice(2):d);setRevisado(false);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>
   <label className="block text-sm font-medium">Extrato bancário em PDF ou Excel<input ref={campo} type="file" accept=".pdf,.xlsx,.xls,.ods,application/pdf" disabled={ocupado} onChange={e=>{const f=e.target.files?.[0];if(f)void ler(f);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>
   <p className="text-sm text-muted-foreground">O PDF precisa ter texto selecionável. A conta do banco ficará em branco para preenchimento.</p>
   <button type="button" className="text-sm underline" onClick={limpar}>Limpar / cancelar</button>
  </div>
  {!!registros.length&&<div className="space-y-4 rounded-2xl border bg-card p-5">
   <h2 className="text-lg font-semibold">Confira os lançamentos</h2><p className="text-sm">Tarifas debitadas e créditos com PIX ou Cielo são sugeridos para importação. Confira e altere a classificação quando necessário; nem todo PIX ou Cielo é recebimento de serviço de pessoa física.</p>
   <p className="text-sm">{registros.length} movimentos · {registros.filter(r=>r.classificacao==="tarifa").length} tarifas · {registros.filter(r=>r.classificacao==="pessoa-fisica").length} pessoa física</p>
   <div className="max-h-96 overflow-auto divide-y">{registros.map((r,i)=><div key={i} className="grid gap-2 py-3 text-sm sm:grid-cols-[1fr_12rem]"><div><strong>{data(r.data)} · {moeda(r.valor)}</strong><p>{r.descricao}</p><p className="text-xs text-muted-foreground">{r.aba}, linha {r.linha}{r.documento?" · Doc "+r.documento:""}</p></div><label>Classificação<select aria-label={`Classificação da linha ${r.linha} da aba ${r.aba}`} value={r.classificacao} onChange={e=>classificar(i,e.target.value as ClassificacaoExtrato)} className="mt-1 block w-full rounded-lg border bg-background p-2"><option value="nenhum">Não importar</option><option value="tarifa">Tarifa bancária</option><option value="pessoa-fisica">Pessoa física</option></select></label></div>)}</div>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={revisado} onChange={e=>setRevisado(e.target.checked)}/> Conferi as classificações e preencherei a conta bancária antes da importação.</label>
   <button className={botao} type="button" disabled={!revisado||!valido||ocupado} onClick={()=>void baixar()}>Gerar planilha</button>
  </div>}
  {erro&&<p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}{status&&<p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
  <p className="text-xs text-muted-foreground">O processamento é feito no navegador.</p>
 </section>;
}
