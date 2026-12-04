import {Blob as NodeBlob,File as NodeFile} from "node:buffer";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {it,expect,vi} from "vitest";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import SimplificadorExtrato from "./SimplificadorExtrato";

const pdfMock=vi.hoisted(()=>({convert:vi.fn()}));
vi.mock("@/lib/conversorArquivos",()=>({pdfParaExcel:pdfMock.convert}));

it("filtra termos e gera importação com os dados e contas adequados",async()=>{
 const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([
  ["Data","Histórico","Documento","Valor","Saldo"],
  ["01/10/2026","Tarifa bancária","123",-10,1000],
  ["02/10/2026","PIX recebido","456",150,1150],
  ["02/10/2026","Cielo Vendas Débito","457",150,1300],
  ["03/10/2026","PIX enviado","789",-20,1130],
 ]),"Extrato");
 const f=new NodeFile([XLSX.write(w,{type:"buffer",bookType:"xlsx"})],"extrato.xlsx");
 const createObjectURL=vi.fn((_blob:NodeBlob)=>"blob:extrato");
 vi.stubGlobal("URL",{createObjectURL,revokeObjectURL:vi.fn()});vi.stubGlobal("Blob",NodeBlob);
 try{
  render(<SimplificadorExtrato/>);fireEvent.change(screen.getByLabelText(/palavras ou expressões/i),{target:{value:"tarifa, cielo, pix"}});
  fireEvent.change(screen.getByLabelText(/extrato bancário em pdf ou excel/i),{target:{files:[f]}});
  expect(await screen.findByText(/4 lançamento\(s\) encontrado/)).toHaveTextContent("2 saída(s) e 2 entrada(s)");
  fireEvent.change(screen.getByLabelText(/competência/i),{target:{value:"10/2026"}});
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Gerar planilha de importação"}));
  expect(await screen.findByRole("status")).toHaveTextContent("4 lançamentos");
  expect(screen.getByRole("link",{name:"Baixar planilha"})).toHaveAttribute("href","blob:extrato");
  expect(screen.getByRole("link",{name:"Baixar planilha"})).toHaveAttribute("download","Lancamentos filtrados - Importacao.xlsx");
  const out=new ExcelJS.Workbook();const b=Buffer.from(await createObjectURL.mock.calls[0][0].arrayBuffer());await out.xlsx.load(b as unknown as Parameters<typeof out.xlsx.load>[0]);
  expect(out.worksheets.map(s=>s.name)).toEqual(["Importacao"]);
  const imp=out.getWorksheet("Importacao")!;
  expect(imp.rowCount).toBe(5);expect(imp.getRow(1).values).toEqual([, "DATA","VALOR","DEBITO","CREDITO","Doc","HISTORICO"]);
  expect([imp.getCell("B2").value,imp.getCell("C2").value,imp.getCell("D2").value]).toEqual([10,2646,null]);
  expect([imp.getCell("B3").value,imp.getCell("C3").value,imp.getCell("D3").value,imp.getCell("F3").value]).toEqual([150,null,null,"PIX recebido"]);
  expect([imp.getCell("B4").value,imp.getCell("C4").value,imp.getCell("D4").value]).toEqual([150,null,232]);
  expect(imp.getCell("F4").value).toContain("10/2026");
  expect(XLSX.read(b,{type:"buffer"}).Sheets.Importacao.B5.c[0].t).toBe("Saída no extrato bancário.");
  fireEvent.change(screen.getByLabelText(/palavras ou expressões/i),{target:{value:"tarifa"}});
  expect(screen.queryByRole("link",{name:"Baixar planilha"})).not.toBeInTheDocument();
 }finally{cleanup();vi.unstubAllGlobals();}
});

it("recebe PDF e informa quando páginas não puderam ser lidas",async()=>{
 const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([["Data","Histórico","Valor"],["01/10/2026","PIX recebido",100]]),"Planilha1");
 pdfMock.convert.mockResolvedValue({saida:new Uint8Array(XLSX.write(w,{type:"buffer",bookType:"xlsx"})),paginasSemTexto:[2]});
 try{
  render(<SimplificadorExtrato/>);
  const f=new NodeFile(["pdf-ficticio"],"extrato.pdf");
  fireEvent.change(screen.getByLabelText(/extrato bancário em pdf ou excel/i),{target:{files:[f]}});
  fireEvent.change(screen.getByLabelText(/palavras ou expressões/i),{target:{value:"pIx"}});
  expect(await screen.findByText(/1 lançamento\(s\) encontrado/)).toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Gerar planilha de importação"})).toBeEnabled();
  expect(screen.getByRole("status")).toHaveTextContent("páginas 2");
  expect(pdfMock.convert).toHaveBeenCalled();
 }finally{cleanup();}
});

it("libera o download das tarifas depois que o leitor de PDF transfere o buffer ao worker",async()=>{
 const w=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([["Data","Histórico","Valor"],...Array.from({length:20},()=>["01/10/2026","Tarifa bancária",-10])]),"Planilha1");
 pdfMock.convert.mockImplementation(async (bytes:Uint8Array)=>{
  structuredClone(bytes,{transfer:[bytes.buffer as ArrayBuffer]});
  return {saida:new Uint8Array(XLSX.write(w,{type:"buffer",bookType:"xlsx"})),paginasSemTexto:[]};
 });
 vi.stubGlobal("URL",{createObjectURL:vi.fn(()=>"blob:tarifas"),revokeObjectURL:vi.fn()});vi.stubGlobal("Blob",NodeBlob);
 try{
  render(<SimplificadorExtrato/>);
  fireEvent.change(screen.getByLabelText(/palavras ou expressões/i),{target:{value:"tarifa"}});
  fireEvent.change(screen.getByLabelText(/extrato bancário em pdf ou excel/i),{target:{files:[new NodeFile(["pdf-ficticio"],"extrato.pdf")]}});
  expect(await screen.findByText(/20 lançamento\(s\) encontrado/)).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  const gerar=screen.getByRole("button",{name:"Gerar planilha de importação"});
  expect(gerar).toBeEnabled();
  fireEvent.click(gerar);
  expect(await screen.findByRole("link",{name:"Baixar planilha"})).toHaveAttribute("href","blob:tarifas");
  expect(screen.getByRole("status")).toHaveTextContent("20 lançamentos");
 }finally{cleanup();vi.unstubAllGlobals();}
});

it("mostra a etapa enquanto o PDF está sendo processado",async()=>{
 let concluir!:(v:{saida:Uint8Array;paginasSemTexto:number[]})=>void;
 pdfMock.convert.mockImplementation(()=>new Promise(resolve=>{concluir=resolve;}));
 try{
  render(<SimplificadorExtrato/>);
  fireEvent.change(screen.getByLabelText(/extrato bancário em pdf ou excel/i),{target:{files:[new NodeFile(["pdf-ficticio"],"extrato.pdf")]}});
  expect(await screen.findByRole("progressbar",{name:"Processamento em andamento"})).toBeInTheDocument();
  expect(await screen.findByText("Lendo as páginas do PDF...")).toBeInTheDocument();
  const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([["Data","Histórico","Valor"],["01/10/2026","Tarifa",-10]]),"Extrato");
  concluir({saida:new Uint8Array(XLSX.write(w,{type:"buffer",bookType:"xlsx"})),paginasSemTexto:[]});
  expect(await screen.findByText(/Digite uma palavra para filtrar/)).toBeInTheDocument();
  expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
 }finally{cleanup();}
});
