import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import IssRetido from './IssRetido';
import { formatarDocumento } from '@/lib/issRetido';

function arquivo(nome:string, tomador:string, chave:string) {
  const conteudo=`<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="${chave}"><nNFSe>8</nNFSe><cStat>100</cStat><emit><CNPJ>11111111111111</CNPJ><xNome>Fornecedor Teste</xNome></emit><valores><vISSQN>50.00</vISSQN></valores><DPS><infDPS><dhEmi>2025-01-10T13:24:50-03:00</dhEmi><toma><CNPJ>${tomador}</CNPJ><xNome>Tomador Teste</xNome></toma><valores><vServPrest><vServ>1000.00</vServ></vServPrest><trib><tribMun><tpRetISSQN>2</tpRetISSQN></tribMun></trib></valores></infDPS></DPS></infNFSe></NFSe>`;
  const file=new File([conteudo],nome,{type:'application/xml'}); Object.defineProperty(file,'text',{value:async()=>conteudo});return file;
}
describe('ISS por empresa',()=>{
 it('exclui outra empresa e invalida os resultados ao trocar o documento',async()=>{
  render(<IssRetido/>);
  const campo=screen.getByLabelText('CNPJ ou CPF da empresa (tomador)');
  const files=screen.getByLabelText('XMLs das notas');
  expect(files).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Empresa'),{target:{value:'Empresa Teste'}});
  fireEvent.change(campo,{target:{value:formatarDocumento('22222222222222')}});
  fireEvent.change(files,{target:{files:[arquivo('correto.xml','22222222222222','NFS1'),arquivo('errado.xml','33333333333333','NFS2')]}});
  await waitFor(()=>expect(screen.getByText(/2 arquivo\(s\) lido\(s\); 1 nota\(s\) incluída\(s\); 1 não incluído\(s\)/)).toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent('errado.xml: CNPJ/CPF do tomador diferente');
  expect(screen.getByRole('button',{name:'Baixar planilha Excel'})).toBeEnabled();
  fireEvent.change(campo,{target:{value:'33333333333333'}});
  expect(screen.queryByRole('button',{name:'Baixar planilha Excel'})).not.toBeInTheDocument();
 });
});
