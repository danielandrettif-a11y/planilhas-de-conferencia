import { useEffect, useRef, useState } from "react";
import { SeletorEmpresas, resolverLote, useSelecaoEmpresas, type ItemLote } from "@/components/SelecaoEmpresas";
import { lerProvisoes, type ProvisaoEmpresa } from "@/lib/decimoTerceiroMensal";

export default function DecimoTerceiroMensal() {
  const selecao = useSelecaoEmpresas();
  const [empresa, setEmpresa] = useState("");
  const [resultados, setResultados] = useState<ItemLote<ProvisaoEmpresa>[]>([]);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(false);
  const controle = useRef<AbortController | null>(null);
  useEffect(() => () => controle.current?.abort(), []);
  const invalidar = () => { controle.current?.abort(); controle.current = null; setResultados([]); setErro(""); setLendo(false); };
  const prontas = selecao.multipla ? selecao.lista.length > 0 && !empresa.trim() : !!empresa.trim();
  async function carregar(arquivo: File) {
    invalidar();
    const atual = new AbortController(); controle.current = atual; setLendo(true);
    try {
      const empresas = await lerProvisoes(arquivo, atual.signal);
      if (atual.signal.aborted) return;
      if (!empresas.length) throw new Error("Não foi possível identificar as empresas no relatório. Confira o formato do PDF.");
      setResultados(resolverLote(selecao.multipla ? selecao.lista : [empresa.trim()], empresas, identificada => {
        const encontrada = empresas.find(e => e.codigo === identificada.codigo)!;
        if (encontrada.erro) throw new Error(encontrada.erro);
        if (encontrada.valor === null) throw new Error("Total da provisão mensal não encontrado para esta empresa.");
        return encontrada;
      }));
    } catch (e) {
      if (!atual.signal.aborted) setErro(e instanceof Error ? e.message : "Não foi possível ler o relatório.");
    } finally {
      if (controle.current === atual) { controle.current = null; setLendo(false); }
    }
  }
  return <section className="space-y-6">
    <div><h1 className="text-3xl font-semibold">13º mensal</h1><p className="mt-2 text-muted-foreground">Consulte a provisão mensal das empresas no relatório em PDF.</p></div>
    <div className="space-y-4 rounded-2xl border bg-card p-6">
      <SeletorEmpresas empresa={empresa} setEmpresa={setEmpresa} selecao={selecao} invalidar={invalidar} inputClass="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3" disabled={lendo} />
      <label className="block text-sm font-medium">Relatório de provisão do 13º em PDF
        <input type="file" accept=".pdf,application/pdf" disabled={!prontas || lendo} className="mt-2 block w-full rounded-lg border bg-background p-3" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f && prontas) void carregar(f); }} />
      </label>
      {!prontas && <p className="text-sm text-muted-foreground">Informe as empresas antes de selecionar o PDF.</p>}
      <button type="button" className="text-sm underline" onClick={() => { invalidar(); selecao.limparSelecao(); setEmpresa(""); }}>Limpar dados</button>
    </div>
    {lendo && <p role="status">Lendo o relatório...</p>}
    {erro && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}
    {!!resultados.length && <div className="rounded-2xl border bg-card p-6"><h2 className="text-xl font-semibold">Provisão mensal por empresa</h2>
      <ul className="mt-4 space-y-3">{resultados.map(item => <li key={item.consulta} className="rounded-xl border p-4">
        <p className="font-medium">{item.empresa ? `${item.empresa.codigo} — ${item.empresa.nome}` : item.consulta}</p>
        {item.erro ? <p className="text-sm text-destructive">{item.erro}</p> : <p className="mt-1 text-lg font-semibold">{((item.resultado!.valor ?? 0) / 100).toLocaleString("pt-BR", {style:"currency", currency:"BRL"})}</p>}
      </li>)}</ul>
    </div>}
    <p className="text-xs text-muted-foreground">O PDF é processado no navegador.</p>
  </section>;
}
