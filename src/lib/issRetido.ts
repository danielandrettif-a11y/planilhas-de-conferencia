export type NotaIss = { chave: string; data: string; numero: string; fornecedor: string; documento: string; tomador: string; nomeTomador: string; valor: number; iss: number | null; retencao: 'Não' | 'Sim — tomador' | 'Sim — intermediário'; substitui: string };
export type ResultadoXml = { tipo: 'incluida'; nota: NotaIss } | { tipo: 'ignorada' | 'revisar'; motivo: string };

// Restrito ao leiaute NFS-e nacional dos exemplos. Nunca deduz retenção pela existência de vISSQN.
export function lerNotaIss(xml: string, documentoEmpresa?: string, modo: 'tomador' | 'prestador' = 'tomador'): ResultadoXml {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'NFSe' || doc.documentElement.namespaceURI !== 'http://www.sped.fazenda.gov.br/nfse') return {tipo:'revisar', motivo:'XML inválido ou leiaute diferente da NFS-e nacional.'};
  const filho = (el: Element | null, nome: string) => el ? Array.from(el.children).find(e => e.localName === nome) ?? null : null;
  const caminho = (el: Element | null, ...nomes: string[]) => nomes.reduce<Element | null>((e,n) => filho(e,n),el);
  const texto = (el: Element | null, ...nomes: string[]) => caminho(el,...nomes)?.textContent?.trim() ?? '';
  const nf = filho(doc.documentElement,'infNFSe');
  const dps = caminho(nf,'DPS','infDPS');
  if (!nf || !dps) return {tipo:'revisar', motivo:'Dados da NFS-e ou da DPS não encontrados.'};
  const tomador=texto(dps,'toma','CNPJ') || texto(dps,'toma','CPF'), nomeTomador=texto(dps,'toma','xNome');
  const prestadorDoc=texto(nf,'emit','CNPJ') || texto(nf,'emit','CPF');
  const titular=modo === 'tomador' ? tomador : prestadorDoc;
  if (documentoEmpresa !== undefined) {
    const informado = documentoEmpresa.replace(/\D/g, '');
    if (!/^(?:\d{11}|\d{14})$/.test(informado)) return {tipo:'revisar',motivo:'Informe um CNPJ ou CPF completo da empresa.'};
    if (!/^(?:\d{11}|\d{14})$/.test(titular)) return {tipo:'revisar',motivo:`CNPJ/CPF do ${modo} não identificado; nota não incluída.`};
    if (titular !== informado) return {tipo:'ignorada',motivo:`CNPJ/CPF do ${modo} diferente da empresa informada; nota não incluída.`};
  }
  const ret = texto(dps,'valores','trib','tribMun','tpRetISSQN');
  if (ret !== '2' && ret !== '1' && ret !== '3') return {tipo:'revisar',motivo:'Retenção de ISS não identificada.'};
  if (texto(nf,'cStat') !== '100') return {tipo:'revisar',motivo:'Situação de emissão não reconhecida; confira a nota.'};
  const chave=nf.getAttribute('Id') ?? '';
  const numero=texto(nf,'nNFSe'), data=texto(dps,'dhEmi').slice(0,10);
  const fornecedor=modo === 'prestador' ? (nomeTomador || 'Não informado') : texto(nf,'emit','xNome'), documento=modo === 'prestador' ? tomador : prestadorDoc;
  const bruto=texto(dps,'valores','vServPrest','vServ'), imposto=texto(nf,'valores','vISSQN');
  const valor=Number(bruto), iss=(modo === 'prestador' || ret === '2') && imposto !== '' ? Number(imposto) : null;
  const retencao = ret === '2' ? 'Sim — tomador' : ret === '3' ? 'Sim — intermediário' : 'Não';
  const substitui=texto(dps,'subst','chSubstda');
  if (substitui && !/^\d{50}$/.test(substitui)) return {tipo:'revisar',motivo:'Chave da nota substituída inválida; confira a nota.'};
  if (!chave || !numero || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !fornecedor || (modo === 'tomador' && !/^(?:\d{11}|\d{14})$/.test(documento)) || (modo === 'prestador' && documento !== '' && !/^(?:\d{11}|\d{14})$/.test(documento)) || !/^\d{11}$|^\d{14}$/.test(titular) || !bruto || !Number.isFinite(valor) || valor <= 0 || (iss !== null && (!Number.isFinite(iss) || iss < 0)) || (ret === '2' && (!imposto || !Number.isFinite(iss) || iss <= 0))) return {tipo:'revisar',motivo:'Faltam dados essenciais ou valores válidos para a planilha.'};
  return {tipo:'incluida',nota:{chave,data,numero,fornecedor,documento,tomador:titular,nomeTomador:modo === 'prestador' ? texto(nf,'emit','xNome') : nomeTomador,valor,iss,retencao,substitui}};
}

export function removerSubstituidas(notas: NotaIss[]) {
  const ids = new Set(notas.map(n => n.chave.replace(/^NFS/, '')));
  const substituidas = new Set(notas.map(n => n.substitui).filter(id => id && ids.has(id)));
  return { mantidas: notas.filter(n => !substituidas.has(n.chave.replace(/^NFS/, ''))), removidas: notas.filter(n => substituidas.has(n.chave.replace(/^NFS/, ''))) };
}

export function formatarDocumento(s:string) { return s.length===14 ? s.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : s.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4'); }
export async function criarPlanilhaIss(notas: NotaIss[], empresa:string, modo: 'tomador' | 'prestador' = 'tomador') {
  const ExcelJS = await import('exceljs');
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(modo === 'tomador' ? 'Tomador' : 'Prestador');
  wb.calcProperties.fullCalcOnLoad = true;
  ws.addRow([`${modo === 'tomador' ? 'TOMADOR' : 'PRESTADOR'} - ${empresa}`]); ws.mergeCells(modo === 'prestador' ? 'A1:H1' : 'A1:F1');
  ws.addRow(['Data','NF da nota',modo === 'prestador' ? 'Nome do cliente' : 'Nome do fornecedor','CNPJ/CPF','Valor da nota',modo === 'prestador' ? 'Valor do ISS' : 'Valor do ISS retido',...(modo === 'prestador' ? ['Tipo de cliente','ISS retido?'] : [])]);
  for (const n of notas) { const [a,m,d]=n.data.split('-').map(Number); ws.addRow([new Date(a,m-1,d,12),n.numero,n.fornecedor,formatarDocumento(n.documento),n.valor,n.iss,...(modo === 'prestador' ? [n.documento.length === 11 ? 'Pessoa física' : n.documento.length === 14 ? 'Pessoa jurídica' : 'Não identificado',n.retencao] : [])]); }
  const total=ws.addRow(['Total','','','', {formula:`SUM(E3:E${notas.length+2})`,result: notas.reduce((s,n)=>s+n.valor,0)}, {formula:`SUM(F3:F${notas.length+2})`,result:notas.reduce((s,n)=>s+(n.iss ?? 0),0)}]);
  ws.columns=[{width:15},{width:16},{width:45},{width:23},{width:19},{width:19},...(modo === 'prestador' ? [{width:20},{width:24}] : [])];
  ws.getColumn(1).numFmt='dd/mm/yyyy'; ws.getColumn(5).numFmt=ws.getColumn(6).numFmt='#,##0.00';
  [ws.getRow(1),ws.getRow(2),total].forEach(row=>{row.font={bold:true,color:{argb:'FFFFFFFF'}};row.eachCell(cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF155E75'}};cell.alignment={vertical:'middle'};});row.height=23;});
  ws.views=[{state:'frozen',ySplit:2}]; ws.autoFilter={from:'A2',to:`${modo === 'prestador' ? 'H' : 'F'}${notas.length+2}`};
  return wb.xlsx.writeBuffer();
}
