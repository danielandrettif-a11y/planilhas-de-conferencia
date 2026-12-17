import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FilePlus2, Trash2 } from "lucide-react";
import { acoplarPdfs } from "@/lib/acopladorPdf";

type Item = { id: number; arquivo: File };
const botao = "rounded-lg border border-input px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-40";

export default function AcopladorPdf() {
  const [arquivos, setArquivos] = useState<Item[]>([]);
  const [nome, setNome] = useState("PDF unido");
  const [ocupado, setOcupado] = useState(false);
  const [progresso, setProgresso] = useState("");
  const [erro, setErro] = useState("");
  const proximoId = useRef(0);

  const adicionar = (selecionados: FileList | null) => {
    if (!selecionados) return;
    const lista = Array.from(selecionados);
    const validos = lista.filter(arquivo => /\.pdf$/i.test(arquivo.name) || arquivo.type === "application/pdf");
    setArquivos(atual => [...atual, ...validos.map(arquivo => ({ id: proximoId.current++, arquivo }))]);
    setErro(validos.length !== lista.length ? "Alguns arquivos não são PDFs e não foram adicionados." : "");
  };

  const mover = (indice: number, direcao: number) => {
    setArquivos(atual => {
      const destino = indice + direcao;
      if (destino < 0 || destino >= atual.length) return atual;
      const copia = [...atual];
      [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
      return copia;
    });
  };

  const gerar = async () => {
    if (ocupado || arquivos.length < 2) return;
    setOcupado(true); setErro("");
    try {
      const bytes = await acoplarPdfs(arquivos.map(item => item.arquivo), (atual, total) => setProgresso(`Processando arquivo ${atual} de ${total}...`));
      const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const nomeSeguro = nome.trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/\.pdf$/i, "").trim() || "PDF unido";
      link.href = url; link.download = `${nomeSeguro}.pdf`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
    } finally {
      setOcupado(false); setProgresso("");
    }
  };

  return <section className="space-y-6">
    <div><p className="text-xs font-semibold uppercase tracking-widest text-primary">Ferramentas</p><h1 className="mt-3 text-3xl font-semibold">Acoplador de PDF</h1><p className="mt-2 text-muted-foreground">Junte vários arquivos em um único PDF, na ordem que escolher.</p></div>
    <div className="space-y-5 rounded-2xl border bg-card p-6">
      <div>
        <label htmlFor="acoplador-arquivos" className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"><FilePlus2 className="h-4 w-4" aria-hidden="true" /> Adicionar PDFs</label>
        <input id="acoplador-arquivos" className="sr-only" type="file" accept=".pdf,application/pdf" multiple disabled={ocupado} onChange={e => { adicionar(e.target.files); e.target.value = ""; }} />
        <p className="mt-3 text-sm text-muted-foreground">Você pode selecionar vários arquivos e adicionar mais depois. Use as setas para definir a ordem.</p>
      </div>
      {arquivos.length > 0 && <><p className="text-sm font-medium">{arquivos.length} arquivo(s) selecionado(s)</p><ol className="space-y-2">{arquivos.map((item, indice) => <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
        <span className="min-w-0 flex-1 break-all text-sm"><strong className="mr-2">{indice + 1}.</strong>{item.arquivo.name}</span>
        <button type="button" className={botao} disabled={ocupado || indice === 0} onClick={() => mover(indice, -1)} aria-label={`Mover ${item.arquivo.name} para cima`}><ArrowUp className="h-4 w-4" /></button>
        <button type="button" className={botao} disabled={ocupado || indice === arquivos.length - 1} onClick={() => mover(indice, 1)} aria-label={`Mover ${item.arquivo.name} para baixo`}><ArrowDown className="h-4 w-4" /></button>
        <button type="button" className={botao} disabled={ocupado} onClick={() => setArquivos(atual => atual.filter(a => a.id !== item.id))} aria-label={`Remover ${item.arquivo.name}`}><Trash2 className="h-4 w-4" /></button>
      </li>)}</ol></>}
      <label className="block text-sm font-medium">Nome do arquivo final<input className="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3" value={nome} disabled={ocupado} maxLength={120} onChange={e => setNome(e.target.value)} /></label>
      <p className="text-xs text-muted-foreground">Os arquivos são processados no seu navegador, sem envio para servidores.</p>
      {erro && <p role="alert" className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{erro}</p>}
      {progresso && <p role="status" className="text-sm">{progresso}</p>}
      <div className="flex flex-wrap gap-3"><button type="button" disabled={ocupado || arquivos.length < 2} onClick={() => void gerar()} className="rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50">{ocupado ? "Gerando..." : "Juntar e baixar PDF"}</button><button type="button" className={botao} disabled={ocupado || arquivos.length === 0} onClick={() => { setArquivos([]); setErro(""); }}>Limpar lista</button></div>
    </div>
  </section>;
}
