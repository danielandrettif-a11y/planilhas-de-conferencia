import { baixarPdf, baixarZip, separarPdf, nomeArquivo, nomeZip, nomeInternoZip, abreviarEmpresaZip, type ArquivoZip } from "@/lib/arquivos";
import { SeletorEmpresas, PainelLote, useSelecaoEmpresas, resolverLote, baixarLote, type ItemLote } from "@/components/SelecaoEmpresas";
import { useEffect, useRef, useState } from "react";
import { modeloFolha } from "@/lib/modeloFolha";
import { calcularFolha, codigoEfetivoFolha, lerFolha, type EmpresaFolha, type ResultadoFolha } from "@/lib/folha";

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", {style:"currency",currency:"BRL"});
const normalize = (s:string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const input = "mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 outline-none focus-visible:ring-2 focus-visible:ring-ring";
const button = "rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";
function ultimoDiaDoMes(competencia: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) return "";
  const [ano, mes] = competencia.split("-").map(Number);
  const date = new Date(0);
  date.setFullYear(ano, mes, 0);
  return `${competencia}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function FolhaPagamento() {
  const selecao = useSelecaoEmpresas();
  const [lote, setLote] = useState<ItemLote<{empresa:EmpresaFolha; calculo:ResultadoFolha}>[]>([]);
  const [empresa, setEmpresa] = useState("");
  const [incluirFerias, setIncluirFerias] = useState(false);
  const [competencia, setCompetencia] = useState("");
  const [competenciaDigitada, setCompetenciaDigitada] = useState("");
  const [data, setData] = useState("");
  const [resultado, setResultado] = useState<{empresa:EmpresaFolha; calculo:ResultadoFolha}|null>(null);
  const [erro, setErro] = useState("");
  const [loading, setLoading] = useState(false);
  const [gerandoZip, setGerandoZip] = useState(false);
  const [baixados, setBaixados] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const pdfOriginal = useRef<File | null>(null);
  useEffect(() => () => { controller.current?.abort(); generation.current++; }, []);
  const invalidate = () => {setLote([]);controller.current?.abort();controller.current=null;generation.current++;pdfOriginal.current=null;setLoading(false);setResultado(null);setErro("");setBaixados([]);};
  const reset = () => {setLote([]);selecao.limparSelecao();controller.current?.abort();controller.current=null;generation.current++;pdfOriginal.current=null;setLoading(false);setEmpresa("");setCompetencia("");setCompetenciaDigitada("");setData("");setResultado(null);setErro("");setBaixados([]);};
  const processar = async (file:File, modoFerias = incluirFerias) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    generation.current++;
    pdfOriginal.current=null;
    setLote([]);
    setResultado(null);setErro("");setBaixados([]);setLoading(true);
    try {
      const all=await lerFolha(file, current.signal);
      if (current.signal.aborted) return;
      if (selecao.multipla) {
        const itens = resolverLote(selecao.lista, all, e => {
          const company = all.find(c => c.codigo === e.codigo)!;
          if (company.competencia !== competencia) throw new Error("Competência incompatível com o PDF.");
          if (company.errosLeitura.length) throw new Error(company.errosLeitura.join(" "));
          if (company.liquido === null || !company.eventos.length) throw new Error("Relatório sem líquido ou eventos identificáveis.");
          const calculo = calcularFolha(company, modoFerias);
          if (calculo.diferenca !== 0 || calculo.pendentes.length) throw new Error(`Diferença: ${money(calculo.diferenca ?? 0)}; ${calculo.pendentes.length} evento(s) pendente(s). Revise individualmente.`);
          return {empresa:company,calculo};
        });
        pdfOriginal.current=file;setLote(itens);return;
      }
      const found=all.filter(e=> e.codigo===empresa.trim() || normalize(e.nome).includes(normalize(empresa)));
      if(found.length!==1) throw new Error(found.length ? `Mais de uma empresa encontrada (${found.map(e=>`${e.codigo} - ${e.nome}`).join("; ")}). Informe o código ou nome completo.` : "Empresa não encontrada. Confira o código ou nome informado.");
      const company=found[0];
      if(company.competencia!==competencia) throw new Error(`A competência do PDF (${company.competencia}) não corresponde à selecionada (${competencia}).`);
      if(company.errosLeitura.length) throw new Error(company.errosLeitura.join(" "));
      if(company.liquido===null || !company.eventos.length) throw new Error("O relatório não possui líquido ou eventos identificáveis para esta empresa.");
      pdfOriginal.current=file;
      setResultado({empresa:company,calculo:calcularFolha(company, modoFerias)});
    } catch(e) {if (!current.signal.aborted) setErro(e instanceof Error?e.message:"Não foi possível ler o PDF.");} finally {if (controller.current === current) {controller.current=null;setLoading(false);}}
  };
  const download = async (tipo:"importacao"|"conferencia", coletar = false, resultadoSelecionado = resultado): Promise<Uint8Array | undefined> => {
    if(!resultadoSelecionado) return;
    const version = generation.current;
    const ExcelJS = (await import("exceljs")).default;
    const wb=new ExcelJS.Workbook();
    wb.calcProperties.fullCalcOnLoad=true;
    const {empresa:company, calculo}=resultadoSelecionado;
    const dateParts=data.split("-").map(Number); const date=new Date(dateParts[0],dateParts[1]-1,dateParts[2]);
    if(tipo==="importacao") {
      const sh=wb.addWorksheet("Planilha1");
      sh.addRow(["DATA","VALOR","DEBITO","CREDITO","Doc","HISTORICO"]);
      for(const l of calculo.lancamentos) sh.addRow([date,l.valor/100,Number(l.debito),Number(l.credito),"",l.historico]);
      for(const l of calculo.lancamentosFerias ?? []) sh.addRow([date,l.valor/100,Number(l.debito),Number(l.credito),"",l.historico]);
      sh.getColumn(1).numFmt="dd/mm/yyyy";sh.getColumn(2).numFmt="#,##0.00";
      [15,18,15,15,16,65].forEach((n,i)=>{sh.getColumn(i+1).width=n;});
    } else {
      const sh=wb.addWorksheet("FOLHA");
      const details=wb.addWorksheet("planilha folha");
      const headers=["VR. BRUTO - CLC 1000","SALÁRIO MATERNIDADE - CLC 1004","SALÁRIO FAMÍLIA - CLC 1002","PLANO DE SAÚDE - CLC 1006","FALTAS - CLC 1007","INSS FUNCIONÁRIO - CLC 1008","ASSOCIADOS - CLC 1009","CONTRIBUIÇÃO SINDICAL","PENSÃO - CLC 1011","SEGURO DE VIDA - CLC 1012","RECEBIDOS - CLC 1015","VALE-TRANSPORTE - CLC 1013","MEDICAMENTOS","ALIMENTAÇÃO - CLC 1016","IRRF - CLC 1017","INSS/EMPRESA","FGTS","DEVOLUÇÃO INSS","EMPRÉSTIMO GOV","EMPRÉSTIMO SANTANDER","ADIANTAMENTO SALARIAL - CLC 1023"];
      details.addRow(headers);
      const colByCode:Record<string,number>={"1000":1,"1004":2,"1002":3,"1006":4,"1007":5,"1008":6,"1009":7,"1011":9,"1012":10,"1015":11,"1013":12,"1016":14,"1017":15,"devolucao-inss":18,"1023":21};
      const values:number[][]=headers.map(()=>[]); const excluded=new Set([...calculo.ignorados,...calculo.pendentes]);
      for(const e of company.eventos) {
        if(excluded.has(e)) continue;
        const col=e.clc==="1036" ? (/gov/i.test(e.descricao)?19:20) : colByCode[codigoEfetivoFolha(e, company.codigo, !!calculo.lancamentosFerias)];
        if(col) values[col-1].push(e.valor/100);
      }
      // Mantém o espaço de 17 linhas do modelo, expandindo se houver mais eventos.
      const lines=Math.max(17,...values.map(v=>v.length));
      for(let i=0;i<lines;i++) details.addRow(values.map(v=>v[i] ?? null));
      const totalRow=lines+2;
      const total=details.getRow(totalRow);
      const bordaFina = {style:"thin" as const,color:{argb:"FF000000"}};
      const formatoContabil = '_-"R$ "* #,##0.00_-;\\-"R$ "* #,##0.00_-;_-"R$ "* \\-??_-;_-@_-';
      values.forEach((v,i)=>{const col=details.getColumn(i+1);col.width=17;col.numFmt=formatoContabil;const letter=col.letter;total.getCell(i+1).value={formula:`SUM(${letter}2:${letter}${totalRow-1})`,result:v.reduce((a,b)=>a+b,0)};});
      details.getRow(1).height=90;
      for(let r=1;r<=totalRow;r++) {
        const row=details.getRow(r);
        for(let c=1;c<=headers.length;c++) {
          const cell=row.getCell(c);
          cell.border={top:bordaFina,bottom:bordaFina,left:bordaFina,right:bordaFina};
          cell.font={name:"Calibri",size:10,bold:r===totalRow};
          cell.alignment={horizontal:r===1?"center":"right",vertical:"middle",wrapText:r===1};
        }
      }
      details.views=[{state:"frozen",ySplit:1,showGridLines:false}];
      sh.addRow(["PLANILHAS DE MOVIMENTOS", "", "", "", "", "FOLHA DE PAGAMENTO"]);
      sh.addRow([`EMPRESA: ${company.nome}`, "", "", "", "", `MÊS: ${competencia.slice(5)}/${competencia.slice(0,4)}`]);
      sh.addRow([]);sh.addRow(["","DEBITO","CREDITO","VALOR","DIA","HISTÓRICO"]);
      const mes=competencia.slice(5);
      for (const item of modeloFolha) {
        const lancamento=calculo.lancamentos.find(l=>l.descricao===item.descricao);
        const valor=lancamento?.valor ?? 0;
        // Guias de INSS patronal e FGTS são lançadas posteriormente.
        const celulaValor = item.valorExterno ? null : {formula:`'planilha folha'!${item.coluna}${totalRow}`,result:valor/100};
        sh.addRow(["",Number(item.debito),Number(item.credito),celulaValor,date,item.historico(mes)]);
      }
      let linhaAjuste: number | undefined;
      if (calculo.lancamentosFerias) {
        const ferias=wb.addWorksheet("FÉRIAS");
        ferias.addRow(["DÉBITO","CRÉDITO","VALOR","HISTÓRICO"]);
        for (const l of calculo.lancamentosFerias) ferias.addRow([Number(l.debito),Number(l.credito),l.valor/100,l.historico]);
        ferias.getColumn(3).numFmt="#,##0.00";
        [15,15,18,75].forEach((width,i)=>{ferias.getColumn(i+1).width=width;});
        const ajuste=calculo.lancamentos.find(l=>l.descricao==="AJUSTE DE FÉRIAS");
        const row=sh.addRow(["",1239,1246,ajuste ? ajuste.valor/100 : null,date,"VALOR QUE SE TRANSFERE REF. AJUSTE DE FÉRIAS."]);
        linhaAjuste=row.number;
      }
      const line=sh.lastRow!.number+1;
      const terms=modeloFolha.map((l,i)=>`${l.credito==="1239"?"+":l.debito==="1239"?"-":"+0*"}D${i+5}`).join("")+(linhaAjuste?`-D${linhaAjuste}`:"");
      sh.addRow(["","Total", "",{formula:terms.replace(/^\+/,""),result:calculo.liquidoCalculado/100}]);
      if (calculo.pendentes.length) {
        sh.addRow([]);
        sh.addRow(["","PENDÊNCIAS PARA REVISÃO", "", "", "", "Lançamentos abaixo não compõem o total. Informe as contas e ajuste a planilha antes de importar."]);
        for (const e of calculo.pendentes) sh.addRow(["", "", "", e.valor/100, date, `REVISAR: ${e.descricao} — CLC ${e.clc || "não informado"}`]);
      }
      // Segue o modelo enviado: cabeçalhos mesclados, quadro contábil
      // centralizado, bordas finas e históricos com quebra de linha.
      sh.mergeCells("A1:E1");
      sh.mergeCells("A2:E2");
      for (const cell of ["A1", "A2", "F1", "F2"]) {
        sh.getCell(cell).font = {name:"Arial",size:11,bold:true};
        sh.getCell(cell).alignment = {horizontal:cell.startsWith("F") ? "right" : "center",vertical:"middle",wrapText:true};
      }
      sh.getRow(1).height=20;
      sh.getRow(2).height=22;
      sh.getRow(4).height=25.5;
      [4,10,10,16,13,50].forEach((width,i)=>{sh.getColumn(i+1).width=width;});
      sh.getColumn(4).numFmt="#,##0.00";
      sh.getColumn(5).numFmt="[$-416]d/mmm";
      const thin = {style:"thin" as const, color:{argb:"FF000000"}};
      for (let rowNumber=4;rowNumber<=sh.rowCount;rowNumber++) {
        const row=sh.getRow(rowNumber);
        if (rowNumber > 4 && rowNumber < line) {
          const historico=String(row.getCell(6).value ?? "");
          row.height=Math.max(27, Math.ceil(historico.length/53)*13);
        }
        for (let col=2;col<=6;col++) {
          const cell=row.getCell(col);
          cell.border={top:thin,bottom:thin,left:thin,right:thin};
          cell.alignment={horizontal:"center",vertical:"middle",wrapText:true};
          cell.font={name:"Arial",size:col===6 ? 9 : 10,bold:rowNumber===4 || rowNumber>=line || col===2 || col===3};
        }
      }
      sh.mergeCells(line,2,line,3);
      sh.getRow(line).height=20;
      sh.views=[{state:"normal",showGridLines:false}];
      sh.pageSetup={orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0};

    }
    const bytes=await wb.xlsx.writeBuffer();
    const dataBuffer = bytes as unknown as ArrayBuffer | Uint8Array;
    const clearBytes = () => { if (dataBuffer instanceof Uint8Array) dataBuffer.fill(0); else new Uint8Array(dataBuffer).fill(0); };
    if (version !== generation.current) { clearBytes(); return; }
    if (coletar) return dataBuffer instanceof Uint8Array ? dataBuffer : new Uint8Array(dataBuffer);
    const url=URL.createObjectURL(new Blob([bytes],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    clearBytes();
    const link=document.createElement("a");link.href=url;link.download=nomeArquivo("Folha",company.nome,competencia,"xlsx",tipo === "importacao" ? "Importação" : "Conferência");link.click();URL.revokeObjectURL(url);
    const next=[...new Set([...baixados,tipo])];setBaixados(next);if(next.length===3) reset();
  };
  const downloadPdf = async () => {
    if (!resultado || !pdfOriginal.current) return;
    const version = generation.current;
    try {
      const ok = await baixarPdf(pdfOriginal.current, resultado.empresa.paginas ?? [], nomeArquivo("Folha", resultado.empresa.nome, competencia, "pdf"), () => version === generation.current);
      if (ok) { const next = [...new Set([...baixados, "pdf"])]; setBaixados(next); if (next.length === 3) reset(); }
    } catch (e) { if (version === generation.current) setErro(e instanceof Error ? e.message : "Não foi possível separar o PDF."); }
  };
  const downloadZip = async () => {
    if (!resultado || !pdfOriginal.current || resultado.calculo.diferenca !== 0 || resultado.calculo.pendentes.length || gerandoZip) return;
    const version = generation.current, arquivos: ArquivoZip[] = [], company = resultado.empresa;
    setGerandoZip(true); setErro("");
    try {
      arquivos.push({ nome: nomeInternoZip("Folha","pdf",abreviarEmpresaZip(company.nome),competencia), bytes: await separarPdf(pdfOriginal.current, company.paginas ?? []) });
      for (const tipo of ["conferencia", "importacao"] as const) {
        if (version !== generation.current) return;
        const bytes = await download(tipo, true);
        if (!bytes) return;
        arquivos.push({ nome: nomeInternoZip("Folha",tipo,abreviarEmpresaZip(company.nome),competencia), bytes });
      }
      if (await baixarZip(arquivos, nomeZip("Folha",competencia,company.nome), () => version === generation.current)) reset();
    } catch (e) { if (version === generation.current) setErro(e instanceof Error ? e.message : "Não foi possível gerar o ZIP."); }
    finally { arquivos.forEach(a => a.bytes.fill(0)); setGerandoZip(false); }
  };
  const baixarTodas = async () => {
    if (!pdfOriginal.current || gerandoZip) return;
    const version = generation.current;
    setGerandoZip(true);setErro("");
    try {
      if (await baixarLote("Folha", competencia, lote, pdfOriginal.current, r => r.empresa.paginas ?? [], async (r, alias) => {
        const arquivos: ArquivoZip[] = [];
        try { for (const tipo of ["conferencia","importacao"] as const) {
          const bytes = await download(tipo,true,r);if (!bytes) throw new Error("Geração cancelada.");
          arquivos.push({nome:nomeInternoZip("Folha",tipo,alias,competencia),bytes});
        } return arquivos; } catch(e) { arquivos.forEach(a=>a.bytes.fill(0));throw e; }
      }, () => version === generation.current)) reset();
    } catch(e) {if(version===generation.current)setErro(e instanceof Error?e.message:"Não foi possível gerar o ZIP.");}
    finally {setGerandoZip(false);}
  };
  const ready=(selecao.multipla ? selecao.lista.length>0 && !empresa.trim() : empresa.trim()) && competencia && data;
  const canExport=resultado && resultado.calculo.diferenca===0 && resultado.calculo.pendentes.length===0;
  return <section className="mx-auto max-w-4xl space-y-6">
    <div><p className="text-xs font-semibold uppercase tracking-widest text-primary">Lançamento</p><h1 className="mt-3 text-3xl font-semibold">Folha de pagamento</h1><p className="mt-2 text-muted-foreground">Informe os dados, depois selecione o PDF da folha.</p></div>
    <div className="grid gap-4 rounded-2xl border bg-card p-6 sm:grid-cols-2">
      <div className="sm:col-span-2 rounded-xl border bg-muted/30 p-4">
        <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
          <input type="checkbox" role="switch" checked={incluirFerias} disabled={loading||gerandoZip} onChange={e=>{const modo=e.target.checked;setIncluirFerias(modo);const arquivo=pdfOriginal.current;if(arquivo)void processar(arquivo,modo);}} />
          Incluir férias na folha
        </label>
        <p className="mt-2 text-sm text-muted-foreground">{incluirFerias ? "Modelo com folha e férias no mesmo arquivo. Confira as contas de férias conforme a empresa; o modelo usa as contas do EXEMPLO." : "Modelo padrão: férias são lançadas separadamente."}</p>
      </div>
      <SeletorEmpresas empresa={empresa} setEmpresa={setEmpresa} selecao={selecao} invalidar={invalidate} inputClass={input} disabled={loading || gerandoZip} />
      <div><label className="text-sm font-medium">Competência<input className={input} type="text" inputMode="numeric" placeholder="MM/AAAA" maxLength={7} value={competenciaDigitada} aria-describedby="competencia-ajuda" aria-invalid={competenciaDigitada.length===7 && !competencia} onChange={e=>{const numeros=e.target.value.replace(/\D/g,"").slice(0,6);const exibicao=numeros.length>2?`${numeros.slice(0,2)}/${numeros.slice(2)}`:numeros;const mes=numeros.slice(0,2),ano=numeros.slice(2);const valido=numeros.length===6 && Number(mes)>=1 && Number(mes)<=12 && Number(ano)>0;const iso=valido?`${ano}-${mes}`:"";invalidate();setCompetenciaDigitada(exibicao);setCompetencia(iso);setData(ultimoDiaDoMes(iso));}} /></label><p id="competencia-ajuda" className={`mt-1 text-xs ${competenciaDigitada.length===7 && !competencia ? "text-destructive" : "text-muted-foreground"}`}>{competenciaDigitada.length===7 && !competencia ? "Informe um mês entre 01 e 12 e um ano válido." : "Digite o mês e o ano, por exemplo: 092026."}</p></div>
      <div><label className="text-sm font-medium">Data dos lançamentos<input className={input} type="date" value={data} onChange={e=>{invalidate();setData(e.target.value);}} /></label><span className="mt-1 block text-xs font-normal text-muted-foreground">Sugerimos o último dia da competência; você pode alterar.</span></div>
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium">PDF da folha<input aria-describedby="pdf-ajuda" className={input} type="file" accept=".pdf,application/pdf" disabled={!ready || loading || gerandoZip} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file && ready) void processar(file);}} /></label>
        <p id="pdf-ajuda" className="mt-2 text-xs text-muted-foreground">{!ready ? "Para anexar, informe a empresa, a competência e uma data válida." : "Selecione o PDF. Após a leitura, você poderá conferir e baixar as planilhas."}</p>
      </div>
      <p className="text-sm text-muted-foreground sm:col-span-2">Os dados ficam temporariamente nesta aba. Após baixar os três arquivos ou o ZIP, a tela é limpa. Os arquivos baixados permanecem no seu computador.</p>
      <button className="text-left text-sm text-muted-foreground underline" type="button" onClick={reset}>Limpar dados</button>
    </div>
    {loading && <p role="status">Lendo a folha...</p>}{erro && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}
    {lote.length>0 && <PainelLote itens={lote} gerando={gerandoZip} baixar={()=>void baixarTodas()} />}
    {resultado && <div className="space-y-4 rounded-2xl border bg-card p-6"><h2 className="text-xl font-semibold">Conferência: {resultado.empresa.codigo} — {resultado.empresa.nome}</h2>
      <p>Líquido do PDF: <strong>{money(resultado.empresa.liquido!)}</strong></p><p>Líquido dos lançamentos: <strong>{money(resultado.calculo.liquidoCalculado)}</strong></p><p>Diferença: <strong>{money(resultado.calculo.diferenca!)}</strong></p>
      <p className={canExport?"text-primary":"text-destructive"}>{canExport?"Valores conferem.":"Não foi possível concluir com segurança. Revise os eventos e as diferenças."}</p>
      {resultado.calculo.pendentes.length>0 && <div><p className="font-semibold">Eventos sem classificação ({resultado.calculo.pendentes.length}):</p><ul className="list-disc pl-5 text-sm">{resultado.calculo.pendentes.map((e,i)=><li key={i}>{e.grupo} · {e.codigo} · CLC {e.clc || "ausente"} · {e.descricao} · {money(e.valor)} · página {e.pagina}</li>)}</ul></div>}
      <details><summary className="cursor-pointer text-sm">Eventos não lançados ({resultado.calculo.ignorados.length})</summary><ul className="list-disc pl-5 text-sm">{resultado.calculo.ignorados.map((e,i)=><li key={i}>{e.descricao} · CLC {e.clc || "ausente"} · {money(e.valor)}</li>)}</ul></details>
      <p className="text-sm text-muted-foreground">Se houver pendências, você pode baixar a conferência para revisá-las. A importação e o ZIP só ficam disponíveis quando a leitura e o líquido estiverem conferidos.</p>
      <div className="flex flex-wrap gap-3"><button className={button} disabled={gerandoZip} onClick={()=>void downloadPdf()}>Baixar PDF da empresa</button><button className={button} disabled={!canExport || gerandoZip} onClick={()=>void download("importacao")}>Baixar importação</button><button className={button} disabled={gerandoZip} onClick={()=>void download("conferencia")}>Baixar conferência</button><button className={button} disabled={!canExport || gerandoZip} onClick={()=>void downloadZip()}>{gerandoZip ? "Gerando ZIP..." : "Baixar todos em ZIP"}</button></div>
    </div>}
  </section>;
}
