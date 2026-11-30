import { useEffect, useRef, useState } from "react";
import { nomeArquivo } from "@/lib/arquivos";
import { converterGrupoFaturamento, type Linha, type ResultadoFaturamento } from "@/lib/faturamento";
import { aplicarClassificacao, listarClientes, type ClienteRevisao } from "@/lib/classificacaoFaturamento";
import {
  agruparAbasPorEmpresa, sugerirAbasDaEmpresa, datasForaDaCompetencia, identificadorDaLinha,
  decisaoDataValida, aplicarRevisaoDasDatas, type AbasDaEmpresa, type DecisaoData, type RegistroFaturamento,
} from "@/lib/faturamentoFluxo";
import {
  normalizarFaturamento, EstruturaDesconhecida, formatarData, type GrupoNormalizado, type MapeamentoManual,
} from "@/lib/normalizadorFaturamento";
import MapeamentoFaturamento, { type PreviaMapeamento } from "@/components/MapeamentoFaturamento";
import { lerPerfil, exportarPerfil } from "@/lib/perfisFaturamento";

const botao = "rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50";
const campoTexto = "mt-2 block w-full rounded-lg border border-input bg-background p-3";
const painel = "space-y-4 rounded-2xl border bg-card p-6";
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

type Analise = {
  grupo: GrupoNormalizado;
  nomesAbas: string[];
  abasUsadas: string[];
  datas: RegistroFaturamento[];
};

export default function Faturamento() {
  const [empresa, setEmpresa] = useState("");
  const [mesAno, setMesAno] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [status, setStatus] = useState("");
  const [grupos, setGrupos] = useState<AbasDaEmpresa[]>([]);
  const [grupoId, setGrupoId] = useState("");
  const [previa, setPrevia] = useState<PreviaMapeamento | null>(null);
  const [manuais, setManuais] = useState<MapeamentoManual[]>([]);
  const [analise, setAnalise] = useState<Analise | null>(null);
  const [decisoes, setDecisoes] = useState<Record<string, DecisaoData>>({});
  const [resultado, setResultado] = useState<ResultadoFaturamento | null>(null);
  const [clientes, setClientes] = useState<ClienteRevisao[]>([]);
  const campo = useRef<HTMLInputElement>(null);
  const versao = useRef(0);
  const urls = useRef(new Set<string>());
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const competencia = /^(0[1-9]|1[0-2])\/\d{4}$/.test(mesAno) && Number(mesAno.slice(3)) >= 1900
    ? mesAno.slice(3) + "-" + mesAno.slice(0, 2) : "";
  const podeAnexar = !!empresa.trim() && !!competencia;
  const selecionando = grupos.length > 0;
  const podeEditarEntrada = !ocupado && !previa && !analise && !selecionando;

  useEffect(() => {
    const links = urls.current;
    const prazos = timers.current;
    return () => {
      versao.current++;
      links.forEach(u => URL.revokeObjectURL(u));
      prazos.forEach(t => clearTimeout(t));
    };
  }, []);

  function limparArquivo() {
    versao.current++;
    setArquivo(null);
    setGrupos([]);
    setGrupoId("");
    setPrevia(null);
    setManuais([]);
    setAnalise(null);
    setDecisoes({});
    setResultado(null);
    setClientes([]);
    setOcupado(false);
    if (campo.current) campo.current.value = "";
  }

  function limpar() {
    limparArquivo();
    setEmpresa("");
    setMesAno("");
    setErro("");
    setStatus("");
  }

  function prepararResultado(grupo: GrupoNormalizado) {
    const r = converterGrupoFaturamento(grupo, competencia);
    setResultado(r);
    setClientes(listarClientes(r));
  }

  async function analisar(configuracoes = manuais, escolha = grupoId) {
    if (!arquivo || ocupado || !podeAnexar) return;
    const v = ++versao.current;
    setOcupado(true);
    setErro("");
    setStatus("");
    let entrada: Uint8Array | undefined;
    let abas: Linha[][] = [];
    let nomesAbas: string[] = [];
    let posicoes: { r: number; c: number }[] = [];
    try {
      const XLSX = await import("xlsx");
      entrada = new Uint8Array(await arquivo.arrayBuffer());
      if (v !== versao.current) return;

      const origem = XLSX.read(entrada, { type: "array", cellDates: false, cellFormula: false, cellHTML: false, cellNF: false, cellText: false });
      nomesAbas = origem.SheetNames;
      if (!nomesAbas.length) throw new Error("Envie um arquivo com pelo menos uma aba.");

      const opcoes = agruparAbasPorEmpresa(nomesAbas);
      const selecionada = escolha ? opcoes.find(g => g.id === escolha) : sugerirAbasDaEmpresa(opcoes, empresa);
      if (opcoes.length && !selecionada) {
        setGrupos(opcoes);
        return;
      }

      const indices = selecionada?.indices ?? nomesAbas.map((_, i) => i);
      setGrupos([]);
      setGrupoId(selecionada?.id ?? "");
      posicoes = nomesAbas.map(nome => {
        const ref = origem.Sheets[nome]["!ref"];
        return ref ? XLSX.utils.decode_range(ref).s : { r: 0, c: 0 };
      });
      // Mantém os índices originais das abas, inclusive para perfis já exportados.
      const selecionados = new Set(indices);
      abas = nomesAbas.map((nome, i) => selecionados.has(i)
        ? XLSX.utils.sheet_to_json<Linha>(origem.Sheets[nome], { header: 1, raw: true, blankrows: true }) : []);

      const tratamento = normalizarFaturamento(
        abas, !!origem.Workbook?.WBProps?.date1904, nomesAbas, configuracoes, posicoes.map(p => p.r),
      );
      if (tratamento.grupos.length !== 1) throw new Error("Não foi possível identificar um único conjunto para a empresa.");
      const grupo = tratamento.grupos[0];
      const datas = datasForaDaCompetencia(grupo, competencia);
      if (!datas.length) prepararResultado(grupo);
      setPrevia(null);
      setAnalise({
        grupo, nomesAbas, datas,
        abasUsadas: tratamento.tabelas.filter(t => t.tipo !== "vazia").map(t => nomesAbas[t.aba - 1]),
      });
    } catch (e) {
      if (v !== versao.current) return;
      if (e instanceof EstruturaDesconhecida) {
        const i = e.aba - 1;
        const linhas = abas[i];
        const { r, c } = posicoes[i];
        const inicio = Math.max(0, (e.cabecalho ?? 0) - 2);
        setPrevia({
          aba: e.aba, nome: nomesAbas[i], linhas: linhas.length, primeiraLinha: r, primeiraColuna: c,
          largura: linhas.reduce((max, linha) => Math.max(max, linha.length), 0),
          amostra: linhas.slice(inicio, inicio + 30).map((linha, j) => ({
            linha: j + inicio + r + 1,
            valores: Array.from(linha, x => String(x ?? "").slice(0, 180)),
          })),
          sugestao: e.sugestao,
          colunasPendentes: e.colunasPendentes,
        });
      } else {
        setErro(e instanceof Error && (configuracoes.length > 0 || /^(Aba \d|Envie um arquivo|Nenhum lançamento|Não foi possível identificar)/.test(e.message))
          ? e.message : "Não foi possível processar a planilha. Confira o arquivo e tente novamente.");
      }
    } finally {
      entrada?.fill(0);
      abas.forEach(aba => aba.forEach(linha => linha.fill(null)));
      if (v === versao.current) setOcupado(false);
    }
  }

  function confirmarDatas() {
    if (!analise) return;
    setErro("");
    try {
      prepararResultado(aplicarRevisaoDasDatas(analise.grupo, competencia, decisoes));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Confira as datas e tente novamente.");
    }
  }

  function iniciarDownload(url: string, nome: string) {
    urls.current.add(url);
    const link = document.createElement("a");
    link.href = url;
    link.download = nome;
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
        timers.current.delete(timer);
      }, 1000);
      timers.current.add(timer);
    }
  }

  async function baixar() {
    if (!resultado || ocupado || clientes.some(c => c.tipo === "Revisar")) return;
    const v = ++versao.current;
    setOcupado(true);
    setErro("");
    let bytes: Uint8Array | undefined;
    try {
      const r = clientes.length ? aplicarClassificacao(resultado, clientes) : resultado;
      const ExcelJS = (await import("exceljs")).default;
      if (v !== versao.current) return;
      const wb = new ExcelJS.Workbook();
      const sh = wb.addWorksheet("Planilha1");
      sh.addRow(["DATA", "VALOR", "DEBITO", "CREDITO", "Doc", "HISTORICO"]);
      const vermelho = { color: { argb: "FFC00000" }, bold: true };
      for (const [i, lancamento] of [...r.pf, ...r.pj].entries()) {
        if (i > 0 && i === r.pf.length) sh.addRow([]);
        const { data, valor, debito, credito, doc, historico, avisoData, avisoRevisao, dataOriginal } = lancamento;
        const linha = sh.addRow([data, valor, debito, credito, doc, historico]);
        if (avisoData) {
          linha.getCell(1).font = vermelho;
          linha.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE5E5" } };
          linha.getCell(1).note = avisoData;
        }
        if (dataOriginal !== undefined) linha.getCell(1).note = "Data original: " + formatarData(dataOriginal);
        if (avisoRevisao) {
          linha.getCell(6).font = vermelho;
          linha.getCell(6).note = avisoRevisao;
        }
      }
      const avisos = [];
      if (r.datasAtipicas.length) avisos.push("Confira as datas em vermelho mantidas fora da competência. Origem: " + r.datasAtipicas.join("; ") + ".");
      if (r.adicionaisPrimeira) avisos.push("Confira os históricos em vermelho das abas de receita. Podem corresponder a valores agrupados.");
      if (avisos.length) sh.addRow([]);
      for (const aviso of avisos) {
        const linha = sh.addRow(["", "", "", "", "", "ATENÇÃO: " + aviso + " Exclua esta linha antes de importar."]);
        linha.getCell(6).font = vermelho;
        linha.getCell(6).alignment = { wrapText: true };
        linha.height = 42;
      }
      sh.getColumn(1).numFmt = "dd/mm/yyyy";
      sh.getColumn(2).numFmt = "#,##0.00";
      sh.getColumn(5).numFmt = "@";
      [15, 18, 15, 15, 16, 95].forEach((largura, i) => { sh.getColumn(i + 1).width = largura; });
      bytes = new Uint8Array(await wb.xlsx.writeBuffer() as unknown as ArrayBuffer);
      if (v !== versao.current) return;
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      iniciarDownload(url, nomeArquivo("Faturamento", empresa, competencia, "xlsx", "Importação"));
      setStatus(`Download iniciado. ${r.pf.length} lançamento(s) PF e ${r.pj.length} PJ.`);
      limparArquivo();
    } catch {
      if (v === versao.current) setErro("Não foi possível gerar a planilha. Tente baixar novamente.");
    } finally {
      bytes?.fill(0);
      if (v === versao.current) setOcupado(false);
    }
  }

  const amostra = resultado ? [...resultado.pf, ...resultado.pj].slice(0, 6) : [];

  return <section className="space-y-6">
    <div>
      <p className="text-xs font-semibold uppercase tracking-widest text-primary">Lançamento</p>
      <h1 className="mt-3 text-3xl font-semibold">Faturamento</h1>
      <p className="mt-2 text-muted-foreground">Confira o faturamento e gere a planilha de importação para o Alterdata.</p>
    </div>
    <div className={painel}>
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
        <label className="block text-sm font-medium">Empresa
          <input className={campoTexto} value={empresa} placeholder="Ex.: EXEMPLO" maxLength={110}
            disabled={!podeEditarEntrada} onChange={e => { setEmpresa(e.target.value); setGrupoId(""); }} />
        </label>
        <label className="block text-sm font-medium">Competência (MM/AAAA)
          <input className={campoTexto} value={mesAno} inputMode="numeric" placeholder="09/2026" maxLength={7}
            disabled={!podeEditarEntrada} aria-invalid={mesAno.length === 7 && !competencia} onChange={e => {
              const digitos = e.target.value.replace(/\D/g, "").slice(0, 6);
              setMesAno(digitos.length > 2 ? digitos.slice(0, 2) + "/" + digitos.slice(2) : digitos);
            }} />
        </label>
      </div>
      <label className="block text-sm font-medium">Planilha de faturamento (.xlsx, .xls ou .ods)
        <input ref={campo} type="file" accept=".xlsx,.xls,.ods" disabled={!podeAnexar || !podeEditarEntrada}
          className={campoTexto} onChange={e => {
            setArquivo(e.target.files?.[0] ?? null); setGrupoId(""); setErro(""); setStatus("");
          }} />
      </label>
      {!podeAnexar && <p className="text-sm text-muted-foreground">Informe a empresa e uma competência válida para anexar a planilha.</p>}
      <p className="text-xs text-muted-foreground">Processamento local no navegador. Os arquivos e dados permanecem no seu computador.</p>
      <div className="flex flex-wrap gap-3">
        {!analise && !previa && !selecionando && <button type="button" className={botao} disabled={!arquivo || !podeAnexar || ocupado}
          onClick={() => void analisar()}>{ocupado ? "Analisando..." : "Analisar faturamento"}</button>}
        <button type="button" className="text-sm underline" onClick={limpar}>Limpar / cancelar</button>
      </div>
    </div>

    {selecionando && <fieldset className={painel}>
      <legend className="px-1 font-semibold">Confirmar abas da empresa</legend>
      <p className="text-sm">Qual conjunto corresponde a <strong>{empresa.trim()}</strong>?</p>
      {grupos.map(g => <label key={g.id} className="flex items-center gap-3 rounded-lg border p-3">
        <input type="radio" name="grupo-faturamento" checked={grupoId === g.id} disabled={ocupado} onChange={() => setGrupoId(g.id)} />
        {g.rotulo}
      </label>)}
      <button type="button" className={botao} disabled={!grupoId || ocupado} onClick={() => void analisar()}>
        Processar conjunto selecionado
      </button>
    </fieldset>}

    {previa && <MapeamentoFaturamento key={previa.aba + ":" + previa.colunasPendentes.join(",")} previa={previa} ocupado={ocupado} confirmar={m => {
      const configuracoes = [...manuais.filter(x => x.aba !== m.aba), m];
      setManuais(configuracoes);
      void analisar(configuracoes);
    }} />}

    {analise && <div className={painel}>
      <h2 className="text-xl font-semibold">{empresa.trim()} · {mesAno}</h2>
      <p className="text-sm text-muted-foreground">Abas usadas: {analise.abasUsadas.join(", ")}</p>
      {analise.datas.length > 0 && <div className="space-y-3">
        <h3 className="font-semibold">Datas fora da competência ({analise.datas.length})</h3>
        <div className="max-h-96 divide-y overflow-auto">
          {analise.datas.map(registro => {
            const id = identificadorDaLinha(registro);
            const d = decisoes[id];
            const atualizar = (decisao: DecisaoData) => {
              setDecisoes(atuais => ({ ...atuais, [id]: decisao }));
              setResultado(null);
              setClientes([]);
              setErro("");
            };
            return <div key={id} className="grid gap-3 py-3 sm:grid-cols-2">
              <div className="text-sm">
                <strong>{analise.nomesAbas[registro.origem.aba - 1]}, linha {registro.origem.linha}</strong>
                <p>{formatarData(registro.data)}{registro.doc && " · Doc " + registro.doc}{registro.nome && " · " + registro.nome}</p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-sm">Decisão
                  <select className="block rounded border bg-background p-2" disabled={ocupado} value={d?.acao ?? ""}
                    onChange={e => atualizar({ acao: e.target.value as DecisaoData["acao"] })}>
                    <option value="">Selecionar</option>
                    <option value="corrigir">Corrigir data</option>
                    <option value="manter">Manter data original</option>
                    <option value="excluir">Excluir registro</option>
                  </select>
                </label>
                {d?.acao === "corrigir" && <label className="text-sm">Data corrigida
                  <input className="block rounded border bg-background p-2" type="date" disabled={ocupado}
                    value={d.data ?? ""} aria-invalid={!!d.data && !decisaoDataValida(d, competencia)}
                    onChange={e => atualizar({ acao: "corrigir", data: e.target.value })} />
                </label>}
              </div>
            </div>;
          })}
        </div>
        {!resultado && <button type="button" className={botao}
          disabled={ocupado || analise.datas.some(r => !decisaoDataValida(decisoes[identificadorDaLinha(r)], competencia))}
          onClick={confirmarDatas}>Aplicar revisão das datas</button>}
      </div>}
    </div>}

    {resultado && <div className={painel}>
      <h2 className="text-xl font-semibold">Prévia da importação</h2>
      <p className="text-sm">{resultado.pf.length + resultado.pj.length} lançamentos. Preencha as contas em branco antes de importar.</p>
      {resultado.divergencias > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">
        {resultado.divergencias} nota(s) com diferença na conferência dos valores. Confira o original.
      </p>}
      {resultado.adicionaisPrimeira > 0 && <p className="text-sm text-amber-700 dark:text-amber-300">
        {resultado.adicionaisPrimeira} lançamento(s) de receita sem correspondência individual confirmada. Confira os históricos destacados no Excel.
      </p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b">
            {["Data", "Doc", "Histórico", "Valor"].map(coluna => <th key={coluna} className="p-2">{coluna}</th>)}
          </tr></thead>
          <tbody>{amostra.map((l, i) => <tr className="border-b" key={i}>
            <td className="p-2 whitespace-nowrap">{formatarData(l.data)}</td><td className="p-2">{l.doc || "—"}</td>
            <td className="p-2">{l.historico}</td><td className="p-2 whitespace-nowrap">{moeda.format(l.valor)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {clientes.length > 0 && <div className="space-y-2">
        <h3 className="font-semibold">Classificação de clientes</h3>
        <div className="max-h-80 divide-y overflow-auto">
          {clientes.map((c, i) => <label key={c.nome} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span><strong>{c.nome}</strong><span className="block text-muted-foreground">{c.motivo}</span></span>
            <select aria-label={"Classificação de " + c.nome} disabled={ocupado} value={c.tipo}
              className="rounded-md border bg-background p-2" onChange={e => {
                const tipo = e.target.value as ClienteRevisao["tipo"];
                setClientes(atuais => atuais.map((cliente, j) => j === i ? { ...cliente, tipo } : cliente));
              }}>
              <option value="Revisar">Revisar</option>
              <option value="PF">Pessoa física</option>
              <option value="PJ">Pessoa jurídica</option>
            </select>
          </label>)}
        </div>
      </div>}
      <button type="button" className={botao} disabled={ocupado || clientes.some(c => c.tipo === "Revisar")} onClick={() => void baixar()}>
        {ocupado ? "Gerando..." : "Baixar importação"}
      </button>
    </div>}

    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-medium">Perfil de estrutura</summary>
      <p className="my-2 text-sm text-muted-foreground">Use o perfil com planilhas que tenham o mesmo layout e intervalo de linhas.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm">Carregar perfil JSON
          <input className="mt-1 block" type="file" accept=".json" disabled={!podeEditarEntrada} onChange={async e => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const atual = versao.current;
            try {
              const m = lerPerfil(await f.text());
              if (atual !== versao.current) return;
              setManuais(m);
              setErro("");
              setStatus("Perfil carregado.");
            } catch {
              if (atual === versao.current) setErro("Perfil estrutural inválido.");
            }
          }} />
        </label>
        {manuais.length > 0 && <>
          <button type="button" className={botao} disabled={ocupado} onClick={() => iniciarDownload(
            URL.createObjectURL(new Blob([exportarPerfil(manuais)], { type: "application/json" })), "perfil-faturamento.json",
          )}>Exportar perfil</button>
          {podeEditarEntrada && <button type="button" className="text-sm underline" onClick={() => {
            setManuais([]); setStatus(""); setErro("");
          }}>Remover perfil</button>}
        </>}
      </div>
    </details>
    {erro && <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-destructive">{erro}</p>}
    {status && <p role="status" className="rounded-xl border bg-card p-4 text-sm">{status}</p>}
  </section>;
}
