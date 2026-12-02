import {Blob as NodeBlob,File as NodeFile} from "node:buffer";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {it,expect,vi} from "vitest";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import SimplificadorExtrato from "./SimplificadorExtrato";

const pdfMock=vi.hoisted(()=>({convert:vi.fn()}));
vi.mock("@/lib/conversorArquivos",()=>({pdfParaExcel:pdfMock.convert}));

it("gera somente importação com as classificações conferidas e conta bancária vazia",async()=>{
 const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([
  ["Data","Histórico","Documento","Valor","Saldo"],
  ["01/10/2026","Tarifa bancária","123",-10,1000],
  ["02/10/2026","PIX recebido","456",150,1150],
  ["03/10/2026","PIX enviado","789",-20,1130],
 ]),"Extrato");
 const f=new NodeFile([XLSX.write(w,{type:"buffer",bookType:"xlsx"})],"extrato.xlsx");
 const createObjectURL=vi.fn((_blob:NodeBlob)=>"blob:extrato");
 const click=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
 vi.stubGlobal("URL",{createObjectURL,revokeObjectURL:vi.fn()});vi.stubGlobal("Blob",NodeBlob);
 try{
  render(<SimplificadorExtrato/>);fireEvent.change(screen.getByLabelText(/competência/i),{target:{value:"10/2026"}});
  fireEvent.change(screen.getByLabelText(/extrato bancário em pdf ou excel/i),{target:{files:[f]}});
  expect(await screen.findByText(/3 movimentos/)).toHaveTextContent("1 tarifas");
  expect(screen.queryByText("PIX enviado")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Mostrar todos os movimentos"}));
  expect(screen.getByText("PIX enviado")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Gerar planilha de importação"}));
  expect(await screen.findByRole("status")).toHaveTextContent("2 lançamentos");
  const out=new ExcelJS.Workbook();const b=Buffer.from(await createObjectURL.mock.calls[0][0].arrayBuffer());await out.xlsx.load(b as unknown as Parameters<typeof out.xlsx.load>[0]);
  expect(out.worksheets.map(s=>s.name)).toEqual(["Importacao"]);
  const imp=out.getWorksheet("Importacao")!;
  expect(imp.rowCount).toBe(3);expect(imp.getRow(1).values).toEqual([, "DATA","VALOR","DEBITO","CREDITO","Doc","HISTORICO"]);
  expect([imp.getCell("B2").value,imp.getCell("C2").value,imp.getCell("D2").value]).toEqual([10,2646,null]);
  expect([imp.getCell("B3").value,imp.getCell("C3").value,imp.getCell("D3").value]).toEqual([150,null,232]);
  expect(imp.getCell("F3").value).toContain("10/2026");
 }finally{cleanup();click.mockRestore();vi.unstubAllGlobals();}
});

it("recebe PDF e informa quando páginas não puderam ser lidas",async()=>{
 const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([["Data","Histórico","Valor"],["01/10/2026","PIX recebido",100]]),"Planilha1");
 pdfMock.convert.mockResolvedValue({saida:new Uint8Array(XLSX.write(w,{type:"buffer",bookType:"xlsx"})),paginasSemTexto:[2]});
 try{
  render(<SimplificadorExtrato/>);
  const f=new NodeFile(["pdf-ficticio"],"extrato.pdf");
  fireEvent.change(screen.getByLabelText(/extrato bancário em pdf ou excel/i),{target:{files:[f]}});
  expect(await screen.findByText(/1 movimentos/)).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("páginas 2");
  expect(pdfMock.convert).toHaveBeenCalled();
 }finally{cleanup();}
});
