export function prepararGradeOcr(pixels: Uint8ClampedArray, largura: number, altura: number) {
  const colunas = new Uint32Array(largura);
  const linhas = new Uint32Array(altura);
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4;
      if (pixels[i] + pixels[i + 1] + pixels[i + 2] < 450) {
        colunas[x]++;
        linhas[y]++;
      }
    }
  }

  function faixas(contagens: Uint32Array, minimo: number) {
    const resultado: { inicio: number; fim: number }[] = [];
    for (let i = 0; i < contagens.length; i++) {
      if (contagens[i] < minimo) continue;
      const ultima = resultado.at(-1);
      if (ultima && i <= ultima.fim + 2) ultima.fim = i;
      else resultado.push({ inicio: i, fim: i });
    }
    return resultado;
  }

  const verticais = faixas(colunas, altura * 0.54);
  const horizontais = faixas(linhas, largura * 0.38);
  if (verticais.length < 3 || horizontais.length < 4) return null;
  const esquerda = verticais[0].inicio;
  const direita = verticais.at(-1)!.fim;
  if (direita - esquerda < largura * 0.35) return null;
  const topo = horizontais[0].inicio;
  const fundo = horizontais.at(-1)!.fim;
  const margem = Math.max(1, Math.round(largura / 1400));

  function apagar(x0: number, x1: number, y0: number, y1: number) {
    for (let y = Math.max(0, y0); y <= Math.min(altura - 1, y1); y++) {
      pixels.fill(255, (y * largura + Math.max(0, x0)) * 4, (y * largura + Math.min(largura, x1 + 1)) * 4);
    }
  }
  for (const {inicio, fim} of horizontais) apagar(esquerda, direita, inicio - margem, fim + margem);

  // Apaga trechos horizontais restantes quando a folha foi digitalizada com leve inclinação.
  const minimoTrecho = Math.round((direita - esquerda) * 0.065);
  for (let y = topo; y <= fundo; y++) {
    let primeiro = -1;
    let ultimo = -1;
    for (let x = esquerda; x <= direita + margem + 2; x++) {
      const i = (y * largura + x) * 4;
      if (x <= direita && pixels[i] + pixels[i + 1] + pixels[i + 2] < 450) {
        if (primeiro < 0) primeiro = x;
        ultimo = x;
      } else if (primeiro >= 0 && x - ultimo > margem + 1) {
        if (ultimo - primeiro >= minimoTrecho) apagar(primeiro, ultimo, y, y);
        primeiro = -1;
      }
    }
  }

  for (const {inicio, fim} of verticais) apagar(inicio - margem, fim + margem, topo, fundo);

  // Remove a textura cinza da impressão para o OCR ler os caracteres escuros.
  for (let i = 0; i < pixels.length; i += 4) {
    const nivel = pixels[i] + pixels[i + 1] + pixels[i + 2] < 345 ? 0 : 255;
    pixels[i] = pixels[i + 1] = pixels[i + 2] = nivel;
  }

  return { limites: verticais.map(f => (f.inicio + f.fim) / 2), topo, fundo };
}
