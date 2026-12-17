export async function acoplarPdfs(arquivos: File[], progresso?: (atual: number, total: number) => void): Promise<Uint8Array> {
  if (arquivos.length < 2) throw new Error("Selecione pelo menos dois arquivos PDF.");
  const { PDFDocument } = await import("pdf-lib");
  const resultado = await PDFDocument.create();
  for (let i = 0; i < arquivos.length; i++) {
    progresso?.(i + 1, arquivos.length);
    const arquivo = arquivos[i];
    try {
      const documento = await PDFDocument.load(await arquivo.arrayBuffer());
      const paginas = await resultado.copyPages(documento, documento.getPageIndices());
      paginas.forEach(pagina => resultado.addPage(pagina));
    } catch {
      throw new Error(`Não foi possível abrir “${arquivo.name}”. Verifique se é um PDF válido e se não está protegido por senha.`);
    }
  }
  return resultado.save();
}
