import { useEffect, useRef, useState } from "react";
import { FileDown, FileSpreadsheet, FileText } from "lucide-react";

type Direcao = "pdf-excel" | "excel-pdf";
const botao = "inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";

export default function ConversorArquivos() {
  const [direcao, setDirecao] = useState<Direcao>("pdf-excel");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [status, setStatus] = useState("");
  const versao = useRef(0);
  const campo = useRef<HTMLInputElement>(null);
  const urls = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const ativos = urls.current;
    return () => {
      versao.current++;
      for (const [url, timer] of ativos) { clearTimeout(timer); URL.revokeObjectURL(url); }
      ativos.clear();
    };
  }, []);

  function limpar() {
    versao.current++;
    setArquivo(null);
    setOcupado(false);
    setErro("");
    setStatus("");
    if (campo.current) campo.current.value = "";
  }

  async function converter() {
    if (!arquivo || ocupado) return;
    const atual = ++versao.current;
    setOcupado(true);
    setErro("");
    setStatus("");
    let entrada: Uint8Array | undefined;
    let saida: Uint8Array | undefined;
    try {
      entrada = new Uint8Array(await arquivo.arrayBuffer());
      if (atual !== versao.current) return;
      const conversor = await import("@/lib/conversorArquivos");
      const paraExcel = direcao === "pdf-excel";
      let mensagem = "";
      if (paraExcel) {
        const resultado = await conversor.pdfParaExcel(entrada, mensagem => { if (atual === versao.current) setStatus(mensagem); });
        saida = resultado.saida;
        if (resultado.paginasSemTexto.length) mensagem = " Páginas em que não foi possível identificar texto: " + resultado.paginasSemTexto.join(", ") + ".";
        if (resultado.linhasParaRevisao) mensagem += ` ${resultado.linhasParaRevisao} linha(s) destacada(s) para revisão. Veja a nota na primeira célula de cada linha.`;
        if (resultado.paginasOcr.length) mensagem += " Texto reconhecido em páginas digitalizadas. Confira os valores e as colunas no Excel.";
      } else {
        const resultado = await conversor.excelParaPdf(entrada);
        saida = resultado.saida;
        if (resultado.substituicoes) mensagem = " Alguns caracteres foram substituídos por não serem compatíveis com a fonte do PDF.";
      }
      if (atual !== versao.current) return;
      const tipo = paraExcel ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf";
      const url = URL.createObjectURL(new Blob([saida as BlobPart], { type: tipo }));
      const link = document.createElement("a");
      link.href = url;
      link.download = arquivo.name.replace(/\.[^.]+$/, "") + (paraExcel ? ".xlsx" : ".pdf");
      document.body.appendChild(link);
      try { link.click(); }
      finally {
        link.remove();
        const timer = setTimeout(() => { URL.revokeObjectURL(url); urls.current.delete(url); }, 1000);
        urls.current.set(url, timer);
      }
      setStatus("Download iniciado." + mensagem);
    } catch (e) {
      if (atual === versao.current) setErro(e instanceof Error ? e.message : "Não foi possível converter o arquivo.");
    } finally {
      if (entrada?.byteLength) entrada.fill(0);
      saida?.fill(0);
      if (atual === versao.current) setOcupado(false);
    }
  }

  return <section className="space-y-6">
    <div>
      <h1 className="text-3xl font-semibold">Conversor PDF e Excel</h1>
      <p className="mt-2 text-muted-foreground">Converta arquivos no seu navegador.</p>
    </div>
    <div className="grid gap-3 sm:grid-cols-2" aria-label="Tipo de conversão">
      {([
        ["pdf-excel", "PDF para Excel", FileSpreadsheet],
        ["excel-pdf", "Excel para PDF", FileText],
      ] as const).map(([valor, rotulo, Icone]) => <button type="button" key={valor}
        aria-pressed={direcao === valor}
        onClick={() => { limpar(); setDirecao(valor); }}
        className={`flex items-center gap-3 rounded-xl border p-4 text-left font-medium transition-colors ${direcao === valor ? "border-primary bg-primary/10 text-primary" : "border-border bg-card hover:border-primary/50"}`}>
        <Icone className="h-5 w-5" aria-hidden="true" />{rotulo}
      </button>)}
    </div>
    <div className="space-y-4 rounded-2xl border bg-card p-6">
      <label className="block text-sm font-medium">
        {direcao === "pdf-excel" ? "Arquivo PDF" : "Planilha Excel"}
        <input ref={campo} type="file" accept={direcao === "pdf-excel" ? ".pdf,application/pdf" : ".xlsx,.xls,.ods"}
          disabled={ocupado} className="mt-2 block w-full rounded-lg border border-input bg-background p-3"
          onChange={e => { setArquivo(e.target.files?.[0] ?? null); setErro(""); setStatus(""); }} />
      </label>
      <p className="text-sm text-muted-foreground">
        {direcao === "pdf-excel"
          ? "Todas as páginas ficam na mesma aba. PDFs digitalizados também são lidos; confira os valores e as colunas no Excel."
          : "Todas as abas com conteúdo entram no PDF como tabelas. Colunas são divididas em páginas e a formatação original pode mudar."}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className={botao} disabled={!arquivo || ocupado} onClick={() => void converter()}>
          <FileDown className="h-4 w-4" aria-hidden="true" />{ocupado ? "Convertendo..." : "Converter e baixar"}
        </button>
        {(arquivo || ocupado || erro || status) && <button type="button" className="text-sm underline" onClick={limpar}>Limpar / cancelar</button>}
      </div>
    </div>
    {erro && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}
    {status && <p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
    <p className="text-xs text-muted-foreground">O arquivo é processado localmente no navegador.</p>
  </section>;
}
