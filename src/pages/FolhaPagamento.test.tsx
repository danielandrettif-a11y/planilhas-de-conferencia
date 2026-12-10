import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import FolhaPagamento from "./FolhaPagamento";

const mocks = vi.hoisted(() => ({ lerFolha: vi.fn(), calcularFolha: vi.fn() }));
vi.mock("@/lib/folha", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/folha")>();
  return { ...original, lerFolha: mocks.lerFolha, calcularFolha: mocks.calcularFolha };
});

describe("limpeza de dados da folha", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it("cancela a leitura e não restaura os dados ao limpar durante o processamento", async () => {
    let finish!: (v: unknown[]) => void;
    mocks.lerFolha.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(<FolhaPagamento />);
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), { target: { value: "0104" } });
    fireEvent.change(screen.getByLabelText("Competência"), { target: { value: "092026" } });
    expect(screen.getByLabelText("Competência")).toHaveValue("09/2026");
    fireEvent.change(screen.getByLabelText("Data dos lançamentos"), { target: { value: "2026-09-30" } });
    fireEvent.change(screen.getByLabelText("PDF da folha"), { target: { files: [new File(["exemplo"], "folha.pdf", {type:"application/pdf"})] } });
    const signal = mocks.lerFolha.mock.calls[0][1] as AbortSignal;
    expect(signal.aborted).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Limpar dados" }));
    expect(signal.aborted).toBe(true);
    finish([{codigo:"0104", nome:"Empresa Exemplo", competencia:"2026-09", liquido:100, eventos:[], errosLeitura:[]}]);
    await waitFor(() => expect(screen.getByLabelText("Empresa (nome ou código)")).toHaveValue(""));
    expect(screen.queryByText(/Empresa Exemplo/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("PDF da folha")).toBeDisabled();
  });
  it("aceita digitação contínua e impede mês inválido", () => {
    render(<FolhaPagamento />);
    const field=screen.getByLabelText("Competência");
    for (const value of ["0", "09", "092", "09/20", "09/202", "09/2026"]) fireEvent.change(field, {target:{value}});
    expect(field).toHaveValue("09/2026");
    expect(screen.getByLabelText("Data dos lançamentos")).toHaveValue("2026-09-30");
    fireEvent.change(field, {target:{value:"132026"}});
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/mês entre 01 e 12/)).toBeInTheDocument();
    expect(screen.getByLabelText("PDF da folha")).toBeDisabled();
  });
  it("mantém o anexo visível e sugere o último dia correto para cada competência", () => {
    render(<FolhaPagamento />);
    expect(screen.getByLabelText("PDF da folha")).toBeDisabled();
    expect(screen.getByText(/Para anexar, informe/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), { target: { value: "EMPRESA TESTE" } });
    fireEvent.change(screen.getByLabelText("Competência"), { target: { value: "092026" } });
    expect(screen.getByLabelText("Data dos lançamentos")).toHaveValue("2026-09-30");
    expect(screen.getByLabelText("PDF da folha")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Competência"), { target: { value: "022024" } });
    expect(screen.getByLabelText("Data dos lançamentos")).toHaveValue("2024-02-29");
    fireEvent.change(screen.getByLabelText("Data dos lançamentos"), { target: { value: "" } });
    expect(screen.getByLabelText("PDF da folha")).toBeDisabled();
  });
  it("exibe os botões dos dois arquivos após ler uma folha que confere", async () => {
    mocks.lerFolha.mockResolvedValue([{codigo:"0104",nome:"Empresa Exemplo",competencia:"2026-09",liquido:10000,eventos:[{codigo:"1"}],errosLeitura:[]}]);
    mocks.calcularFolha.mockReturnValue({lancamentos:[],ignorados:[],pendentes:[],liquidoCalculado:10000,diferenca:0});
    render(<FolhaPagamento />);
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), { target: { value: "0104" } });
    fireEvent.change(screen.getByLabelText("Competência"), { target: { value: "092026" } });
    fireEvent.change(screen.getByLabelText("PDF da folha"), { target: { files: [new File(["exemplo"], "folha.pdf", {type:"application/pdf"})] } });
    expect(await screen.findByText("Valores conferem.")).toBeInTheDocument();
    expect(screen.getByRole("button", {name:"Baixar importação"})).toBeEnabled();
    expect(screen.getByRole("button", {name:"Baixar conferência"})).toBeEnabled();
  });
  it("gera a conferência com cabeçalhos mesclados, bordas e fórmula preservada", async () => {
    const eventos=[{codigo:"1",clc:"1000",descricao:"Salário",grupo:"provento",valor:10000,pagina:1}];
    mocks.lerFolha.mockResolvedValue([{codigo:"0104",nome:"Empresa Exemplo",competencia:"2026-09",liquido:10000,eventos,errosLeitura:[]}]);
    mocks.calcularFolha.mockReturnValue({lancamentos:[{debito:"1981",credito:"1239",descricao:"ORDENADOS",valor:10000,historico:"HISTÓRICO DE TESTE"}],ignorados:[],pendentes:[],liquidoCalculado:10000,diferenca:0});
    const createUrl=vi.fn().mockReturnValue("blob:teste");
    vi.stubGlobal("URL", Object.assign(URL, {createObjectURL:createUrl,revokeObjectURL:vi.fn()}));
    vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
    render(<FolhaPagamento />);
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), { target:{value:"0104"} });
    fireEvent.change(screen.getByLabelText("Competência"), { target:{value:"092026"} });
    fireEvent.change(screen.getByLabelText("PDF da folha"), { target:{files:[new File(["teste"],"folha.pdf")] } });
    await screen.findByText("Valores conferem.");
    fireEvent.click(screen.getByRole("button",{name:"Baixar conferência"}));
    await waitFor(()=>expect(createUrl).toHaveBeenCalled());
    const blob=createUrl.mock.calls[0][0] as Blob;
    const ExcelJS=(await import("exceljs")).default;
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet=workbook.getWorksheet("FOLHA")!;
    expect(sheet.getCell("E1").master.address).toBe("A1");
    expect(sheet.getCell("C2").master.address).toBe("A2");
    expect(sheet.getCell("A2").value).toContain("Empresa Exemplo");
    expect(sheet.getCell("B5").border?.left?.style).toBe("thin");
    expect(sheet.getCell("F5").alignment?.wrapText).toBe(true);
    expect(sheet.getCell("D5").value).toMatchObject({formula:"'planilha folha'!A19",result:100});
    expect(sheet.getCell("B6").value).toBe(6452);
    expect(sheet.getCell("C7").value).toBe(6452);
    expect(sheet.getCell("D6").value).toMatchObject({formula:"'planilha folha'!B19"});
    const JSZip=(await import("jszip")).default;
    const zip=await JSZip.loadAsync(await blob.arrayBuffer());
    expect(await zip.file("xl/workbook.xml")!.async("string")).toContain('fullCalcOnLoad="1"');
    expect(sheet.getCell("D22").value).toBeNull();
    expect(sheet.getCell("D23").value).toBeNull();
    expect(sheet.getCell("B28").value).toBe("Total");
    expect(sheet.getCell("D28").value).toMatchObject({result:100});
    const detalhes=workbook.getWorksheet("planilha folha")!;
    expect(detalhes.getRow(1).height).toBe(90);
    expect(detalhes.getCell("A1").alignment?.wrapText).toBe(true);
    expect(detalhes.getCell("B18").border?.bottom?.style).toBe("thin");
    expect(detalhes.getCell("A19").value).toMatchObject({formula:"SUM(A2:A18)",result:100});
    vi.unstubAllGlobals();
  });
  it("gera a importação com a coluna Doc vazia e sem solicitar documento", async () => {
    const eventos=[{codigo:"1",clc:"1000",descricao:"Salário",grupo:"provento",valor:10000,pagina:1}];
    mocks.lerFolha.mockResolvedValue([{codigo:"0104",nome:"Empresa Exemplo",competencia:"2026-09",liquido:10000,eventos,errosLeitura:[]}]);
    mocks.calcularFolha.mockReturnValue({lancamentos:[{debito:"1981",credito:"1239",descricao:"ORDENADOS",valor:10000,historico:"HISTÓRICO"}],ignorados:[],pendentes:[],liquidoCalculado:10000,diferenca:0});
    const createUrl=vi.fn().mockReturnValue("blob:teste");
    vi.stubGlobal("URL", Object.assign(URL, {createObjectURL:createUrl,revokeObjectURL:vi.fn()}));
    vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
    render(<FolhaPagamento />);
    expect(screen.queryByLabelText(/Documento/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), {target:{value:"0104"}});
    fireEvent.change(screen.getByLabelText("Competência"), {target:{value:"092026"}});
    fireEvent.change(screen.getByLabelText("PDF da folha"), {target:{files:[new File(["teste"],"folha.pdf")]}});
    await screen.findByText("Valores conferem.");
    fireEvent.click(screen.getByRole("button",{name:"Baixar importação"}));
    await waitFor(()=>expect(createUrl).toHaveBeenCalled());
    const ExcelJS=(await import("exceljs")).default;
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(await (createUrl.mock.calls[0][0] as Blob).arrayBuffer());
    const sheet=workbook.getWorksheet("Planilha1")!;
    expect(sheet.getCell("E1").value).toBe("Doc");
    expect(sheet.getCell("E2").value).toBe("");
    vi.unstubAllGlobals();
  });
  it("vincula devolução de INSS e adiantamento às colunas corretas na conferência", async () => {
    const eventos=[
      {codigo:"1",clc:"1000",descricao:"Salário",grupo:"provento",valor:100000,pagina:1},
      {codigo:"429",clc:"1000",descricao:"Devolução de INSS",grupo:"provento",valor:1000,pagina:1},
      {codigo:"250",clc:"1023",descricao:"Desc.Adto Salarial",grupo:"desconto",valor:20000,pagina:1},
    ];
    const company={codigo:"0101",nome:"Empresa Exemplo",competencia:"2026-10",liquido:81000,eventos,errosLeitura:[]};
    const original=await vi.importActual<typeof import("@/lib/folha")>("@/lib/folha");
    mocks.lerFolha.mockResolvedValue([company]);
    mocks.calcularFolha.mockReturnValue(original.calcularFolha(company as Parameters<typeof original.calcularFolha>[0]));
    const createUrl=vi.fn().mockReturnValue("blob:teste");
    vi.stubGlobal("URL", Object.assign(URL, {createObjectURL:createUrl,revokeObjectURL:vi.fn()}));
    vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
    render(<FolhaPagamento />);
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), {target:{value:"0101"}});
    fireEvent.change(screen.getByLabelText("Competência"), {target:{value:"102026"}});
    fireEvent.change(screen.getByLabelText("PDF da folha"), {target:{files:[new File(["teste"],"folha.pdf")]}});
    await screen.findByText("Valores conferem.");
    fireEvent.click(screen.getByRole("button",{name:"Baixar conferência"}));
    await waitFor(()=>expect(createUrl).toHaveBeenCalled());
    const ExcelJS=(await import("exceljs")).default;
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(await (createUrl.mock.calls[0][0] as Blob).arrayBuffer());
    const detalhes=workbook.getWorksheet("planilha folha")!;
    expect(detalhes.getCell("A19").value).toMatchObject({result:1000});
    expect(detalhes.getCell("R19").value).toMatchObject({result:10});
    expect(detalhes.getCell("U19").value).toMatchObject({result:200});
    const sheet=workbook.getWorksheet("FOLHA")!;
    expect(sheet.getCell("D24").value).toMatchObject({formula:"'planilha folha'!R19",result:10});
    expect(sheet.getCell("D25").value).toMatchObject({formula:"'planilha folha'!U19",result:200});
    expect(sheet.getCell("D28").value).toMatchObject({result:810});
    vi.unstubAllGlobals();
  });
  it("alterna os modelos e inclui os lançamentos de férias no arquivo", async () => {
    const eventos=[
      {codigo:"1",clc:"1000",descricao:"Salário",grupo:"provento",valor:100000,pagina:1},
      {codigo:"154",clc:"1000",descricao:"Insalubridade Abono Pec.",grupo:"provento",valor:1000,pagina:1},
      {codigo:"12",clc:"1018",descricao:"Férias",grupo:"provento",valor:10000,pagina:1},
      {codigo:"281",clc:"1034",descricao:"Adiantamento Férias",grupo:"desconto",valor:11000,pagina:1},
    ];
    const company={codigo:"0101",nome:"Empresa Exemplo",competencia:"2026-10",liquido:100000,eventos,errosLeitura:[]};
    const original=await vi.importActual<typeof import("@/lib/folha")>("@/lib/folha");
    mocks.lerFolha.mockResolvedValue([company]);
    mocks.calcularFolha.mockImplementation((e,modo)=>original.calcularFolha(e,modo));
    const createUrl=vi.fn().mockReturnValue("blob:teste");
    vi.stubGlobal("URL", Object.assign(URL, {createObjectURL:createUrl,revokeObjectURL:vi.fn()}));
    vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
    render(<FolhaPagamento />);
    fireEvent.change(screen.getByLabelText("Empresa (nome ou código)"), {target:{value:"0101"}});
    fireEvent.change(screen.getByLabelText("Competência"), {target:{value:"102026"}});
    fireEvent.change(screen.getByLabelText("PDF da folha"), {target:{files:[new File(["teste"],"folha.pdf")]}});
    await screen.findByText("Valores conferem.");
    const chave=screen.getByRole("switch",{name:"Incluir férias na folha"});
    fireEvent.click(chave);
    await waitFor(()=>expect(mocks.calcularFolha).toHaveBeenLastCalledWith(company,true));
    await screen.findByText("Valores conferem.");
    fireEvent.click(screen.getByRole("button",{name:"Baixar importação"}));
    await waitFor(()=>expect(createUrl).toHaveBeenCalled());
    const ExcelJS=(await import("exceljs")).default;
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(await (createUrl.mock.calls[0][0] as Blob).arrayBuffer());
    const sheet=workbook.getWorksheet("Planilha1")!;
    const rows=sheet.getSheetValues() as unknown[][];
    expect(rows.some(r=>r && r[2]===10 && r[3]===1239 && r[4]===1246)).toBe(true);
    expect(rows.some(r=>r && r[2]===100 && r[3]===2016 && r[4]===1246)).toBe(true);
    expect(rows.some(r=>r && r[2]===110 && r[3]===1246 && r[4]===321)).toBe(true);
    vi.unstubAllGlobals();
  });
});
