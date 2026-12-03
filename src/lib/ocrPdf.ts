import type { PDFPageProxy } from "pdfjs-dist";
import { prepararGradeOcr } from "./gradeOcr";
import { conferirGradeOcr, localizarLinhasGrade } from "./conferenciaOcr";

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
    async reconhecer(pagina: PDFPageProxy): Promise<{ itens: TextoOcr[]; grade?: GradeOcr; linhasConferidas?: Awaited<ReturnType<typeof conferirGradeOcr>> }> {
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
        if (!grade) return { itens };
        const gradePdf = {
          limites: grade.limites.map(x => x / escala), topo: grade.topo / escala, fundo: grade.fundo / escala,
        };
        const linhas = localizarLinhasGrade(itens, gradePdf);
        const recorte = document.createElement("canvas");
        const pincel = recorte.getContext("2d");
        if (!pincel) return { itens, grade: gradePdf };
        try {
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
          const linhasConferidas = await conferirGradeOcr(linhas, async (linha, coluna) => {
            const x = Math.ceil(grade.limites[coluna]) + 3;
            const largura = Math.floor(grade.limites[coluna + 1]) - x - 3;
            const centro = linha.y * escala;
            const meiaAltura = Math.max(6, linha.altura * escala * 0.65);
            const y = Math.max(grade.topo, Math.floor(centro - meiaAltura));
            const altura = Math.min(grade.fundo - y, Math.ceil(centro + meiaAltura) - y);
            if (largura < 1 || altura < 1) return "";
            recorte.width = largura * 2 + 24;
            recorte.height = altura * 2 + 24;
            pincel.fillStyle = "white";
            pincel.fillRect(0, 0, recorte.width, recorte.height);
            pincel.drawImage(canvas, x, y, largura, altura, 12, 12, largura * 2, altura * 2);
            const leitura = await worker.recognize(recorte);
            return leitura.data.text.trim().replace(/^[|\[\]]+|[|\[\]]+$/g, "").trim();
          });
          return { itens, grade: gradePdf, linhasConferidas };
        } finally {
          recorte.width = 0;
          recorte.height = 0;
        }
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    },
    async encerrar() { await worker.terminate(); },
  };
}
