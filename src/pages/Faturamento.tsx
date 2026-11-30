import { useEffect, useRef, useState } from "react";
import { converterGrupoFaturamento, type Linha, type ResultadoFaturamento } from "@/lib/faturamento";
import { identificarMapasFaturamento } from "@/lib/normalizadorFaturamento";

const painel = "space-y-4 rounded-2xl border bg-card p-6";
const botao = "rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";

type Mapa = {
  aba: number;
  nome: string;
  notas: number;
  erro: string;
  resultado: ResultadoFaturamento | null;
};

export default function Faturamento() {
  const [mapas, setMapas] = useState<Mapa[]>([]);
  const [ignoradas, setIgnoradas] = useState<string[]>([]);
  const [selecionada, setSelecionada] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState<"leitura" | "download" | null>(null);
  const [erro, setErro] = useState("");
  const [status, setStatus] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const versao = useRef(0);
  const downloads = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const mapa = mapas.find(m => m.aba === selecionada);

  useEffect(() => {
    const links = downloads.current;
    return () => {
      versao.current++;
      for (const [url, timer] of links) {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      links.clear();
    };
  }, []);

  function limparMapas() {
    setMapas([]);
    setIgnoradas([]);
    setSelecionada(null);
    setErro("");
    setStatus("");
  }

  function limpar() {
    versao.current++;
    limparMapas();
    setOcupado(null);
    if (campo.current) campo.current.value = "";
  }

  async function ler(arquivo: File) {
    const atual = ++versao.current;
    limparMapas();
    setOcupado("leitura");
    let bytes: Uint8Array | undefined;
    let abas: Linha[][] = [];
    try {
      const XLSX = await import("xlsx");
      bytes = new Uint8Array(await arquivo.arrayBuffer());
      if (atual !== versao.current) return;
      const livro = XLSX.read(bytes, {
        type: "array", cellDates: false, cellFormula: false, cellHTML: false, cellNF: false, cellText: false,
      });
      const nomes = livro.SheetNames;
      const linhasIniciais = nomes.map(nome => {
        const ref = livro.Sheets[nome]["!ref"];
        return ref ? XLSX.utils.decode_range(ref).s.r : 0;
      });
      abas = nomes.map(nome => XLSX.utils.sheet_to_json<Linha>(
        livro.Sheets[nome], { header: 1, raw: true, blankrows: true },
      ));
      const encontrados = identificarMapasFaturamento(abas, !!livro.Workbook?.WBProps?.date1904, linhasIniciais);
      const reconhecidas = new Set(encontrados.map(m => m.aba));
      setIgnoradas(nomes.filter((_, i) => !reconhecidas.has(i + 1) && abas[i].some(linha =>
        linha.some(valor => valor != null && String(valor).trim()),
      )));
      if (!encontrados.length) {
        setErro("Nenhum mapa de faturamento encontrado. Anexe uma planilha com fornecedor ou convênio, data, NF, impostos e valor líquido.");
        return;
      }

      const opcoes = encontrados.map(({ aba, notas, erro }): Mapa => {
        const nome = nomes[aba - 1];
        if (erro) return { aba, nome, notas: 0, erro, resultado: null };
        try {
          const resultado = converterGrupoFaturamento({
            id: String(aba), rotulo: nome, notas, receitas: [], abasMapa: 1, classificar: false, avisos: [],
          });
          return { aba, nome, notas: notas.length, erro: "", resultado };
        } catch (e) {
          return { aba, nome, notas: notas.length, resultado: null, erro: e instanceof Error ? e.message : "Não foi possível gerar lançamentos." };
        }
      });
      setMapas(opcoes);
      if (opcoes.length === 1) setSelecionada(opcoes[0].aba);
    } catch {
      if (atual === versao.current) setErro("Não foi possível abrir a planilha. Confira se o arquivo está em formato .xlsx, .xls ou .ods.");
    } finally {
      bytes?.fill(0);
      abas.forEach(aba => aba.forEach(linha => linha.fill(null)));
      if (atual === versao.current) setOcupado(null);
    }
  }

  async function baixar() {
    if (!mapa?.resultado || ocupado) return;
    const atual = ++versao.current;
    setOcupado("download");
    setErro("");
    setStatus("");
    let bytes: Uint8Array | undefined;
    try {
      const ExcelJS = (await import("exceljs")).default;
      if (atual !== versao.current) return;

      const wb = new ExcelJS.Workbook();
      const sh = wb.addWorksheet("Planilha1");
      sh.addRow(["DATA", "VALOR", "DEBITO", "CREDITO", "Doc", "HISTORICO"]);
      for (const { data, valor, doc, historico, avisoData } of mapa.resultado.pj) {
        const linha = sh.addRow([data, valor, null, null, doc, historico]);
        if (avisoData) {
          const celula = linha.getCell(1);
          celula.font = { color: { argb: "FFC00000" }, bold: true };
          celula.note = avisoData;
        }
      }
      sh.getColumn(1).numFmt = "dd/mm/yyyy";
      sh.getColumn(2).numFmt = "#,##0.00";
      sh.getColumn(5).numFmt = "@";
      [15, 18, 15, 15, 16, 95].forEach((largura, i) => { sh.getColumn(i + 1).width = largura; });
      bytes = new Uint8Array(await wb.xlsx.writeBuffer() as unknown as ArrayBuffer);
      if (atual !== versao.current) return;

      const url = URL.createObjectURL(new Blob([bytes as BlobPart], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const link = document.createElement("a");
      link.href = url;
      const nomeSeguro = mapa.nome.replace(/[\\/:*?"<>|]/g, " ").trim();
      link.download = `Faturamento - ${nomeSeguro} - Importação.xlsx`;
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        downloads.current.set(url, setTimeout(() => {
          URL.revokeObjectURL(url);
          downloads.current.delete(url);
        }, 1000));
      }
      if (mapas.length === 1) {
        setMapas([]);
        setSelecionada(null);
        if (campo.current) campo.current.value = "";
      }
      setStatus(`Importação baixada. ${mapa.resultado.pj.length} lançamento(s) da aba ${mapa.nome}.`);
    } catch {
      if (atual === versao.current) setErro("Não foi possível gerar a importação. Tente baixar novamente.");
    } finally {
      bytes?.fill(0);
      if (atual === versao.current) setOcupado(null);
    }
  }

  return <section className="space-y-5">
    <div>
      <h1 className="text-3xl font-semibold">Faturamento</h1>
      <p className="mt-2 text-muted-foreground">Anexe o mapa de faturamento para gerar a importação do Alterdata.</p>
    </div>

    <div className={painel}>
      <label className="block text-sm font-medium">
        Planilha de faturamento (.xlsx, .xls ou .ods)
        <input ref={campo} type="file" accept=".xlsx,.xls,.ods" disabled={ocupado !== null}
          className="mt-2 block w-full rounded-lg border border-input bg-background p-3"
          onChange={e => { const arquivo = e.target.files?.[0]; if (arquivo) void ler(arquivo); }} />
      </label>
      <p className="text-sm text-muted-foreground">Use o mapa com convênios ou fornecedores, notas, datas e impostos. Abas de movimento com débito e crédito são ignoradas.</p>
      {(ocupado || mapas.length > 0 || ignoradas.length > 0 || erro || status) &&
        <button type="button" className="text-sm underline" onClick={limpar}>Limpar</button>}
    </div>

    {ocupado === "leitura" && <p role="status">Procurando mapas de faturamento...</p>}
    {ignoradas.length > 0 && <aside className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <strong>Abas ignoradas</strong>
      <p>{ignoradas.join(", ")}</p>
      <p className="mt-1">A importação usa somente o mapa de faturamento. A planilha de movimento fica de fora.</p>
    </aside>}

    {mapas.length > 1 && <fieldset className={painel} disabled={ocupado !== null}>
      <legend className="px-1 font-semibold">Escolha o mapa para baixar</legend>
      {mapas.map(m => <label className="flex gap-2 text-sm" key={m.aba}>
        <input type="radio" name="mapa-faturamento" checked={selecionada === m.aba} onChange={() => {
          setSelecionada(m.aba); setErro(""); setStatus("");
        }} />
        {m.nome}
      </label>)}
    </fieldset>}

    {mapa?.erro && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{mapa.erro}</p>}
    {mapa?.resultado && <div className={painel}>
      <h2 className="text-lg font-semibold">{mapa.nome}</h2>
      <p className="text-sm">{mapa.notas} registro(s) no mapa · {mapa.resultado.pj.length} lançamento(s) para importação.</p>
      {mapa.resultado.datasAtipicas.length > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">
        Confira as datas atípicas destacadas no Excel antes de importar. O arquivo preserva as datas originais.
      </p>}
      {mapa.resultado.divergencias > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">
        {mapa.resultado.divergencias} registro(s) com diferença entre o bruto e os valores do mapa. Confira o original.
      </p>}
      <p className="text-sm text-muted-foreground">Preencha as contas de débito e crédito antes de importar.</p>
      <button type="button" className={botao} disabled={ocupado !== null} onClick={() => void baixar()}>
        {ocupado === "download" ? "Gerando..." : "Baixar importação"}
      </button>
    </div>}

    {erro && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}
    {status && <p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
    <p className="text-xs text-muted-foreground">O processamento é feito no navegador.</p>
  </section>;
}
