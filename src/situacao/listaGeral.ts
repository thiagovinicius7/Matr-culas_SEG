/**
 * Planilha geral da matrícula 2027: uma linha por criança com nascimento, turma 2027,
 * responsável financeiro, parcelas de novembro e janeiro, mensalidades de fevereiro a
 * dezembro separadas (regular, contraturno, lanche) e se o contrato está assinado.
 *
 * Usa o mesmo cálculo da página "Situação da matrícula" (montarCriancas).
 */
import type { ContratoDoc } from '../types';
import { ContratoContexto, responsavelFinanceiro } from '../contratos/montarDados';
import { montarCriancas } from './situacao';
import { folha, ESTILOS_XLSX, type Cel } from './listaNovembro';

const r2 = (v: number) => Math.round(v * 100) / 100;
const dataBR = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '');

const ROT_CONTRATO = {
  assinado: 'Assinado',
  aguardando: 'Não assinado (aguardando assinatura)',
  preparando: 'Não assinado (em preparação)',
} as const;

export interface LinhaGeral {
  ordem: number;
  turma: string;
  nome: string;
  nascimento: string;
  responsavel: string;
  telefone: string;
  contrato: string;
  assinado: boolean;
  janeiroTotal: number;
  desconto: number;
  percentual: number;
  novembro: number;
  janeiro: number;
  regular: number;
  regularPontualidade: number | null;
  contraturno: number;
  lancheSituacao: string;
  lanche: number;
  totalMensal: number;
}

export function montarListaGeral(ctxs: ContratoContexto[], docs: ContratoDoc[]): LinhaGeral[] {
  const out: LinhaGeral[] = [];
  for (const [alunoId, { entrada, crianca }] of montarCriancas(ctxs, docs)) {
    const { carta, ctx } = entrada;
    const resp = responsavelFinanceiro(ctx.guardians, alunoId);
    const regular = carta.somenteContraturno ? 0 : r2(carta.mensalidade);
    const contraturno = carta.contraturno ? r2(carta.contraturno.valor) : 0;
    let lancheSituacao = '—';
    let lanche = 0;
    if (!carta.somenteContraturno) {
      if (carta.natureza === 'Fundamental') {
        if (carta.lancheAdiciona) { lancheSituacao = 'Sim (cobrado à parte)'; lanche = r2(carta.lancheValor); }
        else lancheSituacao = 'Não';
      } else if (carta.natureza === 'Infantil') {
        lancheSituacao = 'Incluso no Infantil';
      }
    }
    out.push({
      ordem: carta.somenteContraturno ? 999 : carta.turma.idadeRef,
      turma: crianca.turma,
      nome: crianca.nome,
      nascimento: dataBR(ctx.student.nascimento),
      responsavel: resp?.nome || '—',
      telefone: resp?.telefone || '',
      contrato: ROT_CONTRATO[crianca.andamento],
      assinado: crianca.andamento === 'assinado',
      janeiroTotal: crianca.mensalidade,
      desconto: crianca.desconto,
      percentual: crianca.percentual ?? 50,
      novembro: crianca.novembro,
      janeiro: crianca.janeiro,
      regular,
      regularPontualidade: !carta.somenteContraturno && carta.pontualidadeAtiva ? r2(carta.mensalidadePontualidade) : null,
      contraturno,
      lancheSituacao,
      lanche,
      totalMensal: r2(regular + contraturno + lanche),
    });
  }
  return out.sort((a, b) => a.ordem - b.ordem || a.turma.localeCompare(b.turma, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function baixarExcelGeral(ctxs: ContratoContexto[], docs: ContratoDoc[]) {
  const { default: PizZip } = await import('pizzip');
  const todas = montarListaGeral(ctxs, docs);

  const cab = [
    'Nº', 'Turma 2027', 'Criança', 'Nascimento', 'Responsável financeiro', 'Telefone', 'Contrato',
    'Mensalidade jan. (cheia)', '% desconto jan.', 'Desconto jan.', 'Parcela novembro', 'Parcela janeiro',
    'Regular (fev–dez)', 'Regular c/ pontualidade', 'Contraturno (fev–dez)', 'Lanche na mensalidade?', 'Lanche (fev–dez)', 'Total mensal (fev–dez)',
  ];
  const est = [0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 2, 2, 2, 2, 2, 0, 2, 2];
  const L: { cels: Cel[]; estilo?: number[] | number }[] = [
    { cels: [`Matrícula 2027 · lista geral · Sítio-Escola Geranium · emitida em ${new Date().toLocaleDateString('pt-BR')}`], estilo: 5 },
    { cels: cab, estilo: 1 },
  ];
  todas.forEach((l, i) => L.push({
    cels: [
      i + 1, l.turma, l.nome, l.nascimento, l.responsavel, l.telefone, l.contrato,
      l.janeiroTotal, l.percentual, l.desconto, l.novembro, l.janeiro,
      l.regular || '', l.regularPontualidade ?? '', l.contraturno || '', l.lancheSituacao, l.lanche || '', l.totalMensal,
    ],
    estilo: est,
  }));
  const ini = 3, fim = 2 + todas.length;
  if (todas.length) {
    const soma = (c: string) => ({ f: `SUM(${c}${ini}:${c}${fim})` });
    L.push({
      cels: ['', '', `Total (${todas.length} crianças · ${todas.filter(l => l.assinado).length} com contrato assinado)`, '', '', '', '',
        soma('H'), '', soma('J'), soma('K'), soma('L'), soma('M'), '', soma('O'), '', soma('Q'), soma('R')],
      estilo: [3, 3, 3, 3, 3, 3, 3, 4, 3, 4, 4, 4, 4, 3, 4, 3, 4, 4],
    });
  }
  L.push({ cels: [] });
  L.push({ cels: ['', '', 'Janeiro = regular + contraturno + lanche, sem desconto de pontualidade. Desconto padrão de 50%; o restante vai metade em novembro e metade em janeiro (centavo ímpar em janeiro).'] });
  L.push({ cels: ['', '', 'Lanche: no Infantil já está incluso na mensalidade; no Fundamental é opcional e cobrado à parte (aditivo de alimentação).'] });
  const aba = folha(L, [5, 20, 34, 12, 32, 16, 34, 15, 10, 14, 14, 14, 15, 15, 15, 22, 14, 16], { congelarLinha: 2, filtro: `A2:R${Math.max(fim, 2)}` });

  const zip = new PizZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Matrícula 2027" sheetId="1" r:id="rId1"/></sheets>${todas.length ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Matrícula 2027'!$A$2:$R$${fim}</definedName></definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  zip.file('xl/styles.xml', ESTILOS_XLSX);
  zip.file('xl/worksheets/sheet1.xml', aba);
  const bytes: Uint8Array = zip.generate({ type: 'uint8array', compression: 'DEFLATE' });

  if (typeof document === 'undefined') return { total: todas.length, assinados: todas.filter(l => l.assinado).length, bytes };
  const d = new Date();
  const nome = `Matricula_2027_lista_geral_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.xlsx`;
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { total: todas.length, assinados: todas.filter(l => l.assinado).length, bytes };
}
