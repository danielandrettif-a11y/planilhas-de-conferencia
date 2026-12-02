import {useEffect,useRef,useState} from "react";
import {lerExtrato,linhasImportacao,type RegistroExtrato,type LinhaExtrato} from "@/lib/extrato";

const botao="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export default function SimplificadorExtrato(){
 const [comp,setComp]=useState(""),[registros,setRegistros]=useState<RegistroExtrato[]>([]),[erro,setErro]=useState(""),[status,setStatus]=useState(""),[ocupado,setOcupado]=useState(false);
 const versao=useRef(0),campo=useRef<HTMLInputElement>(null),urls=useRef(new Set<string>());
 useEffect(()=>()=>{versao.current++;urls.current.forEach(u=>URL.revokeObjectURL(u));},[]);
 function limpar(){versao.current++;setRegistros([]);setComp("");setErro("");setStatus("");setOcupado(false);if(campo.current)campo.current.value="";}
 async function ler(arquivo:File){
  const v=++versao.current;setRegistros([]);setErro("");setStatus("");setOcupado(true);let bytes:Uint8Array|undefined;let convertido:Uint8Array|undefined;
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
 async function baixar(){
  if(!registros.some(r=>r.classificacao!=="nenhum")||ocupado)return;const v=++versao.current;setOcupado(true);setErro("");let bytes:Uint8Array|undefined;
  try{
   const lanc=linhasImportacao(registros,comp,null);const ExcelJS=(await import("exceljs")).default;if(v!==versao.current)return;
   const w=new ExcelJS.Workbook(),imp=w.addWorksheet("Importacao");
   imp.addRow(["DATA","VALOR","DEBITO","CREDITO","Doc","HISTORICO"]);
   lanc.forEach(r=>imp.addRow([r.data,r.valor,r.debito,r.credito,r.doc,r.historico]));
   imp.getColumn(1).numFmt="dd/mm/yyyy";imp.getColumn(2).numFmt="#,##0.00";imp.getColumn(5).numFmt="@";[15,20,14,14,20,100].forEach((n,i)=>imp.getColumn(i+1).width=n);
   imp.views=[{state:"frozen",ySplit:1}];imp.getRow(1).font={bold:true};
   bytes=new Uint8Array(await w.xlsx.writeBuffer() as unknown as ArrayBuffer);if(v!==versao.current)return;
   const u=URL.createObjectURL(new Blob([bytes as BlobPart],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));urls.current.add(u);const a=document.createElement("a");a.href=u;a.download=`Tarifas e Cielo ${comp.replace("/","-")}.xlsx`;document.body.appendChild(a);try{a.click();}finally{a.remove();setTimeout(()=>{URL.revokeObjectURL(u);urls.current.delete(u);},1000);}
   setRegistros([]);setComp("");if(campo.current)campo.current.value="";setStatus(`Download iniciado: ${lanc.length} lançamentos. Preencha a conta bancária na aba Importacao.`);
  }catch(e){if(v===versao.current)setErro(e instanceof Error?e.message:"Não foi possível gerar a planilha.");}
  finally{bytes?.fill(0);if(v===versao.current)setOcupado(false);}
 }
 const valido=/^(0[1-9]|1[0-2])\/\d{4}$/.test(comp);
 const selecionados=registros.filter(r=>r.classificacao!=="nenhum").length;
 return <section className="space-y-5">
  <div><h1 className="text-3xl font-semibold">Separador de tarifas e Cielo</h1><p className="mt-2 text-muted-foreground">Separe tarifas e vendas Cielo do extrato para importação.</p></div>
  <div className="space-y-4 rounded-2xl border bg-card p-5">
   <label className="block text-sm font-medium">Competência (MM/AAAA)<input inputMode="numeric" placeholder="10/2026" maxLength={7} value={comp} disabled={ocupado} onChange={e=>{const d=e.target.value.replace(/\D/g,"").slice(0,6);setComp(d.length>2?d.slice(0,2)+"/"+d.slice(2):d);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>
   <label className="block text-sm font-medium">Extrato bancário em PDF ou Excel<input ref={campo} type="file" accept=".pdf,.xlsx,.xls,.ods,application/pdf" disabled={ocupado} onChange={e=>{const f=e.target.files?.[0];if(f)void ler(f);}} className="mt-2 block w-full rounded-lg border bg-background p-3"/></label>
   <p className="text-sm text-muted-foreground">O PDF precisa ter texto selecionável. A conta do banco ficará em branco para preenchimento.</p>
   <button type="button" className="text-sm underline" onClick={limpar}>Limpar / cancelar</button>
  </div>
  {!!registros.length&&<div className="space-y-4 rounded-2xl border bg-card p-5">
   <h2 className="text-lg font-semibold">Lançamentos identificados</h2>
   <p className="text-sm">{registros.filter(r=>r.classificacao==="tarifa").length} tarifas · {registros.filter(r=>r.classificacao==="pessoa-fisica").length} vendas Cielo</p>
   {!selecionados&&<p className="text-sm">Nenhuma tarifa ou venda Cielo identificada no extrato.</p>}
   <button className={botao} type="button" disabled={!valido||ocupado||!selecionados} onClick={()=>void baixar()}>Gerar planilha de importação</button>
  </div>}
  {erro&&<p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}{status&&<p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
  <p className="text-xs text-muted-foreground">O processamento é feito no navegador.</p>
 </section>;
}
