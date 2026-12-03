import type { PDFPageProxy } from "pdfjs-dist";
import { prepararGradeOcr } from "./gradeOcr";

export type TextoOcr = { texto: string; x: number; y: number; largura: number; altura: number };
export type GradeOcr = { limites: number[]; topo: number; fundo: number };

export async function iniciarOcr() {
  const { createWorker, PSM } = await import("tesseract.js");
  const raiz = new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.origin).href.replace(/\/$/, "");
  const worker = await createWorker("por", 1, {
    workerPath: `${raiz}/worker.min.js`, corePath: raiz, langPath: raiz,
    workerBlobURL: false, cacheMethod: "none",
  });

  return {
    async reconhecer(pagina: PDFPageProxy): Promise<{ itens: TextoOcr[]; grade?: GradeOcr }> {
      const original = pagina.getViewport({ scale: 1 });
      const escala = Math.min(4, Math.sqrt(16_000_000 / (original.width * original.height)));
      const viewport = pagina.getViewport({ scale: escala });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const contexto = canvas.getContext("2d", { willReadFrequently: true });
      if (!contexto) throw new Error("Não foi possível preparar a página digitalizada.");

      try {
        await pagina.render({ canvas, canvasContext: contexto, viewport }).promise;
        const imagem = contexto.getImageData(0, 0, canvas.width, canvas.height);
        const grade = prepararGradeOcr(imagem.data, canvas.width, canvas.height);
        if (grade) contexto.putImageData(imagem, 0, 0);
        await worker.setParameters({ tessedit_pageseg_mode: grade ? PSM.SINGLE_BLOCK : PSM.AUTO });
        const resultado = await worker.recognize(canvas, {}, { blocks: true });
        const itens = (resultado.data.blocks ?? []).flatMap(bloco => bloco.paragraphs.flatMap(paragrafo =>
          paragrafo.lines.flatMap(linha => linha.words.map(({ text, bbox }) => ({
            texto: text.trim(), x: bbox.x0 / escala, y: (bbox.y0 + bbox.y1) / (2 * escala),
            largura: (bbox.x1 - bbox.x0) / escala, altura: (bbox.y1 - bbox.y0) / escala,
          })).filter(item => item.texto))));
        return { itens, grade: grade ? {
          limites: grade.limites.map(x => x / escala), topo: grade.topo / escala, fundo: grade.fundo / escala,
        } : undefined };
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    },
    async encerrar() { await worker.terminate(); },
  };
}
