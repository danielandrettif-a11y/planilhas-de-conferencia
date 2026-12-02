import type { PDFPageProxy } from "pdfjs-dist";
import type { Worker } from "tesseract.js";

export type TextoOcr = { texto: string; x: number; y: number; largura: number; altura: number };

export async function iniciarOcr() {
 const {createWorker}=await import("tesseract.js");
 const raiz=new URL(`${import.meta.env.BASE_URL}ocr/`,window.location.origin).href.replace(/\/$/,"");
 const worker:Worker=await createWorker("por",1,{workerPath:`${raiz}/worker.min.js`,corePath:raiz,langPath:raiz,workerBlobURL:false,cacheMethod:"none"});
 return {
  async reconhecer(pagina:PDFPageProxy):Promise<TextoOcr[]> {
   const original=pagina.getViewport({scale:1});
   const escala=Math.min(2,Math.sqrt(16000000/(original.width*original.height)));
   const viewport=pagina.getViewport({scale:escala});
   const canvas=document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   const contexto=canvas.getContext("2d");if(!contexto)throw new Error("Não foi possível preparar a página digitalizada.");
   try{
    await pagina.render({canvas,canvasContext:contexto,viewport}).promise;
    const resultado=await worker.recognize(canvas,{}, {blocks:true});
    return (resultado.data.blocks??[]).flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words.map(w=>({
     texto:w.text.trim(),x:w.bbox.x0/escala,y:w.bbox.y0/escala,largura:(w.bbox.x1-w.bbox.x0)/escala,altura:(w.bbox.y1-w.bbox.y0)/escala,
    })).filter(w=>!!w.texto))));
   }finally{canvas.width=0;canvas.height=0;}
  },
  async encerrar(){await worker.terminate();},
 };
}
