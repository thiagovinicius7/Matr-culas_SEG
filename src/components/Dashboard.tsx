import React, { useState } from 'react';
import { useVoltarFecha } from '../navegacao';
import { urlDoPackDocument } from '../packDocs';
import { Student, Guardian, Enrollment, ContraturnoSegment, RegularClass, PackDocument, CoordenacaoSugestao } from '../types';
import { mensagemLembreteCarta, mensagemReuniao } from '../mensagens';
import { REGULAR_CLASSES, getEnrollmentBaseDaCarta, calculateAgeAtCutoff, getRegularClassForAgeDynamic, normalizeClassId, PACK_DOCUMENT_DEFINITIONS, getFaseProcesso, getCartaIntencaoInfo, ANO_CARTA_INTENCAO, getAlunosDoAno, getNovasMatriculasDoAno, getAlunosQuaseDoAno } from '../data';
import type { CartaEstado } from '../data';
import { 
  Users, 
  CheckCircle, 
  Clock, 
  TrendingUp, 
  Calendar, 
  ArrowRight, 
  Search, 
  FileText, 
  Calculator, 
  ClipboardList, 
  X, 
  Sparkles,
  ArrowRightCircle,
  AlertTriangle,
  ChevronDown,
  ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface DashboardProps {
  students: Student[];
  guardians?: Guardian[];
  enrollments: Enrollment[];
  contraturnos: ContraturnoSegment[];
  classPrices?: RegularClass[];
  activeYear?: number;
  availableYears?: number[];
  packDocuments?: PackDocument[];
  coordenacaoSugestoes?: CoordenacaoSugestao[];
  onResolveSugestao?: (id: string) => void;
  onSaveEnrollment?: (updatedEnrollment: Enrollment, logMovement?: boolean) => void | Promise<void>;
  onNavigate: (tab: string) => void;
  onNavigateWithStudent?: (tabId: string, studentId: string) => void;
  onSelectActiveYear?: (year: number) => void;
  onAdvanceSchoolYear?: (fromYear: number, targetYear: number) => Promise<void> | void;
  onResetRematriculas?: (targetYear: number) => Promise<void> | void;
  onImportGeraniumData?: () => void;
  onClearDatabase?: () => void;
}

export default function Dashboard({ 
  students, 
  guardians = [],
  enrollments, 
  contraturnos, 
  classPrices = [],
  activeYear = 2026,
  availableYears = [2026, 2027],
  packDocuments = [],
  coordenacaoSugestoes = [],
  onResolveSugestao,
  onSaveEnrollment,
  onNavigate, 
  onNavigateWithStudent,
  onSelectActiveYear,
  onAdvanceSchoolYear,
  onResetRematriculas,
  onImportGeraniumData, 
  onClearDatabase 
}: DashboardProps) {
  const [receitaVisivel, setReceitaVisivel] = useState(false);
  const [linkCopiado, setLinkCopiado] = useState(false);
  const [selectedClassForModal, setSelectedClassForModal] = useState<{
    id: string;
    nome: string;
    natureza: string;
    idadeRef: number;
    valorMensal: number;
  } | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [selectedFaseForModal, setSelectedFaseForModal] = useState<{ label: string; emoji: string; alunoIds: string[] } | null>(null);
  useVoltarFecha(!!selectedClassForModal, () => setSelectedClassForModal(null));
  useVoltarFecha(!!selectedFaseForModal, () => setSelectedFaseForModal(null));
  const [isProcessingRollover, setIsProcessingRollover] = useState(false);
  const [activeTab, setActiveTab] = useState<'turmas' | 'fases' | 'docs'>('turmas');

  // Helper to accurately resolve effective regular class for any student in activeYear
  const getStudentClassInfo = (student: Student) => {
    const e = enrollments.find(e => e.alunoId === student.id && e.ano === activeYear) || enrollments.find(e => e.alunoId === student.id);
    if (e && e.turmaRegularId) {
      if (e.turmaRegularId === 'sem_regular') {
        return { id: 'sem_regular', nome: 'Somente Contraturno', natureza: 'Isento', valorMensal: 0, idadeRef: 0 };
      }
      const cls = (classPrices.length > 0 ? classPrices : REGULAR_CLASSES).find(
        c => normalizeClassId(c.id) === normalizeClassId(e.turmaRegularId)
      );
      if (cls) return cls;
    }
    const age = calculateAgeAtCutoff(student.nascimento, activeYear);
    return getRegularClassForAgeDynamic(age, classPrices, activeYear);
  };

  // Base do ano ativo: sem formandos, cancelados nem trancados (ver getAlunosDoAno em data.ts)
  const alunosDoAno = getAlunosDoAno(students, enrollments, classPrices, activeYear);
  const idsDoAno = new Set(alunosDoAno.map(s => s.id));
  const novasMatriculas = getNovasMatriculasDoAno(alunosDoAno, enrollments, activeYear);

  const getStudentClassId = (student: Student): string => {
    const info = getStudentClassInfo(student);
    return normalizeClassId(info.id);
  };

  // Aluno com a matrícula do ano ativo CANCELADA não deve contar como vaga
  // ocupada em nenhuma turma, mesmo que o cadastro dele (Student.status)
  // continue "ativo" — cancelar é por matrícula/ano, não apaga o aluno.
  const isEnrollmentCancelledForActiveYear = (student: Student): boolean => {
    const e = enrollments.find(e => e.alunoId === student.id && e.ano === activeYear);
    return e?.statusNegociacao === 'Cancelada';
  };

  const getModalClassStudents = () => {
    if (!selectedClassForModal) return [];
    const targetClassId = normalizeClassId(selectedClassForModal.id);

    return students
      .filter(student => idsDoAno.has(student.id) && !ehQuaseNoAno(student.id))
      .filter(student => getStudentClassId(student) === targetClassId)
      .map(student => {
        const e = enrollments.find(e => e.alunoId === student.id && e.ano === activeYear) || enrollments.find(e => e.alunoId === student.id) || {
          id: `enroll_auto_${student.id}`,
          alunoId: student.id,
          ano: activeYear,
          turmaRegularId: getRegularClassForAgeDynamic(calculateAgeAtCutoff(student.nascimento, activeYear), classPrices, activeYear).id,
          valorRegularOriginal: getRegularClassForAgeDynamic(calculateAgeAtCutoff(student.nascimento, activeYear), classPrices, activeYear).valorMensal,
          descontoMensal: 0,
          valorFinalRegular: getRegularClassForAgeDynamic(calculateAgeAtCutoff(student.nascimento, activeYear), classPrices, activeYear).valorMensal,
          statusNegociacao: 'Pendente',
          anotacoes: `Matrícula Sítio Geranium ${activeYear}`
        };
        const activeContraturno = contraturnos.find(c => c.alunoId === student.id && c.dataFim === null);
        return {
          enrollment: e,
          student,
          contraturno: activeContraturno
        };
      })
      .filter(item => {
        if (!modalSearch.trim()) return true;
        return item.student.nome.toLowerCase().includes(modalSearch.toLowerCase());
      })
      .sort((a, b) => a.student.nome.localeCompare(b.student.nome, 'pt-BR'));
  };

  // Map of student counts per normalized class ID — só conta alunos ATIVOS;
  // quem foi cancelado ou trancado sai da contagem/lista de vagas ocupadas
  // e fica só no histórico como ex-aluno.
  // "Quase perdidos" continuam no total geral, mas não ocupam vaga nas turmas.
  const ehQuaseNoAno = (alunoId: string) => !!enrollments.find(e => e.alunoId === alunoId && e.ano === activeYear)?.quaseMatricula;
  const studentCountByClassId: Record<string, number> = {};
  alunosDoAno.filter(s => !ehQuaseNoAno(s.id)).forEach(student => {
    const classId = getStudentClassId(student);
    studentCountByClassId[classId] = (studentCountByClassId[classId] || 0) + 1;
  });

  // Stats calculations for ACTIVE YEAR
  const activeStudents = alunosDoAno;
  const totalStudentsCount = activeStudents.length;
  const activeStudentsCount = activeStudents.length;
  // Quem tem "Outras pessoas autorizadas a buscar a criança" preenchido no cadastro
  const comAutorizados = activeStudents.filter(s => (s.autorizadosBuscar || '').trim() !== '');
  const semAutorizados = activeStudents.filter(s => (s.autorizadosBuscar || '').trim() === '');

  // Rematrícula Funnel - Filter to active students in activeYear
  const activeStudentIds = new Set(activeStudents.map(s => s.id));
  const validEnrollments = enrollments.filter(e => e.ano === activeYear && activeStudentIds.has(e.alunoId));

  const confirmed = validEnrollments.filter(e => e.statusNegociacao === 'Confirmada').length;
  const negotiating = validEnrollments.filter(e => e.statusNegociacao === 'Em Negociação').length;
  const pending = activeStudentsCount - confirmed - negotiating;

  // Divisão regular × somente contraturno (pela turma do aluno no ano ativo)
  const isSoContraturno = (s: Student) => getStudentClassId(s) === 'sem_regular';
  const totalSoContraturno = activeStudents.filter(isSoContraturno).length;
  const totalRegular = activeStudentsCount - totalSoContraturno;
  const statusDoAno = (alunoId: string) => validEnrollments.find(e => e.alunoId === alunoId)?.statusNegociacao;
  const pendentesAlunos = activeStudents.filter(s => {
    const st = statusDoAno(s.id);
    return st !== 'Confirmada' && st !== 'Em Negociação';
  });
  const pendentesSoContraturno = pendentesAlunos.filter(isSoContraturno).length;

  // "Quase perdido": continua no total geral, mas não ocupa vaga nas turmas
  const alunosQuase = getAlunosQuaseDoAno(students, enrollments, activeYear);
  const alternarQuase = (alunoId: string) => {
    if (!onSaveEnrollment) return;
    const e = enrollments.find(x => x.alunoId === alunoId && x.ano === activeYear);
    if (!e) return;
    const atualizado: Enrollment = { ...e };
    atualizado.quaseMatricula = !e.quaseMatricula;
    onSaveEnrollment(atualizado, false);
  };

  // 2027 Carta de Intenção Metrics (or next year intent)
  // Carta de Intenção: o ano-alvo é FIXO (ANO_CARTA_INTENCAO), não "ano ativo + 1" —
  // os campos da carta são todos *2027, então o rótulo tem que dizer 2027 mesmo
  // quando o ano ativo do Painel estiver em 2027. Conta só alunos ativos, um por
  // aluno, pela mesma regra usada na Lista de Trabalho e na Ficha do Aluno.
  const anoCarta = ANO_CARTA_INTENCAO;
  // Quem respondeu "não vai renovar" tem a matrícula do ano cancelada e por isso sai de `activeStudents`,
  // mas precisa continuar contando aqui (card "Não renovar"), senão a resposta some do painel.
  const idsAtivosDoAno = new Set(activeStudents.map(s => s.id));
  const naoRenovam = students
    .filter(s => s.status === 'ativo' && !idsAtivosDoAno.has(s.id))
    .filter(s => getCartaIntencaoInfo(s.id, enrollments).estado === 'nao_renova');
  // Os "quase perdidos" ficam num subtópico próprio de "Aguardando retorno" no quadro das Cartas
  const idsQuase = new Set(alunosQuase.map(s => s.id));
  const cartaPorAluno = [...activeStudents, ...naoRenovam.filter(s => !idsQuase.has(s.id))].map(s => ({ id: s.id, ...getCartaIntencaoInfo(s.id, enrollments) }));
  const idsCartaTodos = (estados: CartaEstado[]) => cartaPorAluno.filter(c => estados.includes(c.estado)).map(c => c.id);
  const idsCarta = (estados: CartaEstado[]) => idsCartaTodos(estados).filter(id => !idsQuase.has(id));
  const cartaIds = {
    // Famílias com parceria ficam à parte: a Carta só vai depois da conversa pessoal.
    faltaEnviar: idsCarta(['nao_enviada']).filter(id => !activeStudents.find(s => s.id === id)?.parceria),
    emParceria: idsCarta(['nao_enviada']).filter(id => !!activeStudents.find(s => s.id === id)?.parceria),
    enviadas: idsCartaTodos(['aguardando', 'confirmada', 'em_analise', 'nao_renova']),
    quase: alunosQuase.map(s => s.id),
    aguardando: idsCarta(['aguardando']),
    confirmam: idsCarta(['confirmada']),
    emAnalise: idsCarta(['em_analise']),
    naoRenova: idsCarta(['nao_renova']),
  };
  const respondidasCarta = cartaIds.confirmam.length + cartaIds.emAnalise.length + cartaIds.naoRenova.length;

  const confirmedPct = totalStudentsCount > 0 ? Math.min(100, Math.round((confirmed / totalStudentsCount) * 100)) : 0;
  const negotiatingPct = totalStudentsCount > 0 ? Math.round((negotiating / totalStudentsCount) * 100) : 0;
  const pendingPct = totalStudentsCount > 0 ? Math.max(0, 100 - confirmedPct - negotiatingPct) : 0;

  // Matrículas por fase do ciclo (Preparo da Terra → Semeadura → Enraizamento → Florescer → Colheita)
  const faseOrder: { key: Enrollment['faseProcesso']; label: string; emoji: string }[] = [
    { key: 'preparo_terra', label: 'Preparo da Terra', emoji: '🌾' },
    { key: 'semeadura', label: 'Semeadura', emoji: '🌱' },
    { key: 'enraizamento', label: 'Enraizamento', emoji: '🌿' },
    { key: 'florescer', label: 'Florescer', emoji: '🌸' },
    { key: 'colheita', label: 'Colheita', emoji: '🌾' },
  ];
  const faseCounts = faseOrder.map(f => ({
    ...f,
    count: validEnrollments.filter(e => getFaseProcesso(e) === f.key).length,
    alunoIds: validEnrollments.filter(e => getFaseProcesso(e) === f.key).map(e => e.alunoId),
  }));
  const emProcessoCount = validEnrollments.filter(e => getFaseProcesso(e) !== 'colheita').length;
  const colheitaCount = validEnrollments.filter(e => getFaseProcesso(e) === 'colheita').length;

  // Alunos novos que se auto-cadastraram pela Ficha de Dados Gerais pública e
  // ainda estão em Preparo da Terra (aguardando primeiro contato da equipe).
  const novosAutoCadastrados = students.filter(s => {
    if (s.origemCadastro !== 'auto') return false;
    const enrollment = validEnrollments.find(e => e.alunoId === s.id);
    return enrollment && getFaseProcesso(enrollment) === 'preparo_terra';
  });

  // Monthly Revenue Estimate (Regular + Contraturnos)
  const activeContraturnos = contraturnos.filter(c => c.dataFim === null);
  const contraturnoRevenue = activeContraturnos.reduce((sum, c) => sum + c.valorMensal, 0);

  // 1) Regular revenue WITHOUT prompt payment discount
  const regularRevenueGross = validEnrollments
    .filter(e => e.statusNegociacao === 'Confirmada')
    .reduce((sum, e) => {
      const regularClass = (classPrices.length > 0 ? classPrices : REGULAR_CLASSES).find(
        rc => normalizeClassId(rc.id) === normalizeClassId(e.turmaRegularId)
      );
      const lancheVal = (e.adicionarLanche && regularClass?.natureza === 'Fundamental') ? (e.valorLanche || 0) : 0;
      const almocoVal = e.adicionarAlmoco ? (e.valorAlmoco || 0) : 0;
      return sum + e.valorFinalRegular + lancheVal + almocoVal;
    }, 0);

  // Totals combining Regular + Contraturnos
  const totalRevenueWithoutDiscount = regularRevenueGross + contraturnoRevenue;

  // 2) Total revenue WITH prompt payment discount applied (3%)
  const totalRevenueWithDiscount = validEnrollments
    .filter(e => e.statusNegociacao === 'Confirmada')
    .reduce((sum, e) => {
      const regularClass = (classPrices.length > 0 ? classPrices : REGULAR_CLASSES).find(
        rc => normalizeClassId(rc.id) === normalizeClassId(e.turmaRegularId)
      );
      const isOnlyContraturno = e.turmaRegularId === 'sem_regular';
      const lancheVal = (e.adicionarLanche && regularClass?.natureza === 'Fundamental') ? (e.valorLanche || 0) : 0;
      const almocoVal = e.adicionarAlmoco ? (e.valorAlmoco || 0) : 0;
      const activeCont = contraturnos.find(c => c.alunoId === e.alunoId && c.dataFim === null);
      const contraturnoVal = activeCont ? activeCont.valorMensal : 0;

      const regularSubtotal = !isOnlyContraturno ? (e.valorFinalRegular + lancheVal) : 0;
      const contraturnoSubtotal = contraturnoVal;
      const almocoSubtotal = almocoVal;

      const hasRegPont = e.descontoPontualidadeRegular !== undefined 
        ? e.descontoPontualidadeRegular 
        : (e.descontoPontualidade ?? false);
      const hasContPont = e.descontoPontualidadeContraturno !== undefined 
        ? e.descontoPontualidadeContraturno 
        : false;

      const discReg = (hasRegPont && !isOnlyContraturno) ? Number((regularSubtotal * 0.03).toFixed(2)) : 0;
      const discCont = (hasContPont && activeCont) ? Number((contraturnoSubtotal * 0.03).toFixed(2)) : 0;

      const studentNetTotal = (regularSubtotal + contraturnoSubtotal + almocoSubtotal) - (discReg + discCont);
      return sum + studentNetTotal;
    }, 0) + contraturnos.filter(c => c.dataFim === null && !validEnrollments.some(e => e.alunoId === c.alunoId && e.statusNegociacao === 'Confirmada')).reduce((sum, c) => sum + c.valorMensal, 0);

  // Distribution by Class for activeYear
  const effectiveClassList = classPrices.filter(c => (c.ano || 2026) === activeYear);
  const baseClasses = effectiveClassList.length > 0 ? effectiveClassList : REGULAR_CLASSES;

  const classDistribution = baseClasses.map(cls => {
    const normId = normalizeClassId(cls.id);
    return {
      ...cls,
      count: studentCountByClassId[normId] || 0
    };
  });

  const contraturnoOnlyCount = studentCountByClassId['sem_regular'] || 0;

  return (
    <div className="space-y-6" id="dashboard-container">
      {/* Top Banner: Ano Letivo Ativo & Ação de Virada de Ano */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold font-display rounded-md flex items-center gap-1.5 uppercase tracking-wide">
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse"></span>
              Ano Letivo Ativo: {activeYear}
            </span>

          </div>
          <p className="text-xs text-slate-500 font-sans">
            Todos os cálculos, status de rematrícula, progressão de turmas e faturamento refletem o ciclo <strong>{activeYear}</strong>.
          </p>
        </div>

      </div>

      {/* Header compacto (a Busca Rápida agora fica no topo de todas as telas) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-display font-extrabold tracking-tight text-brand-green-dark">
            Painel Principal
          </h2>
          <p className="text-xs text-slate-500 font-sans mt-0.5">
            {activeStudentsCount} alunos em {activeYear}
          </p>
        </div>

      </div>

      {/* O que precisa de você agora — junta num feed só os cadastros novos,
          as sugestões da Coordenação e quem ainda falta enviar a carta */}
      {(novosAutoCadastrados.length > 0 || coordenacaoSugestoes.filter(s => !s.resolvida).length > 0 || cartaIds.faltaEnviar.length > 0 || cartaIds.emParceria.length > 0) && (
        <div className="bg-white border-l-4 border-brand-orange border-y border-r border-slate-200/80 rounded-xl shadow-xs p-5">
          <h3 className="font-display font-bold text-sm text-brand-green-dark mb-1">
            O que precisa de você agora
          </h3>
          <div className="divide-y divide-slate-100">
            {novosAutoCadastrados.length > 0 && (
              <div className="flex items-center gap-3 py-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-brand-orange flex items-center justify-center shrink-0 text-base">🌱</div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800">
                    {novosAutoCadastrados.length} nov{novosAutoCadastrados.length === 1 ? 'a família preencheu' : 'as famílias preencheram'} a Ficha de Dados Gerais
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {novosAutoCadastrados.slice(0, 3).map(s => s.nome).join(', ')}
                    {novosAutoCadastrados.length > 3 ? ` e mais ${novosAutoCadastrados.length - 3}` : ''} — aguardando Preparo da Terra
                  </p>
                </div>
                <button
                  onClick={() => {
                    setSelectedFaseForModal({
                      label: 'Novas famílias — Ficha de Dados Gerais',
                      emoji: '🌱',
                      alunoIds: novosAutoCadastrados.map(s => s.id),
                    });
                  }}
                  className="shrink-0 px-3 py-1.5 bg-brand-orange hover:bg-brand-orange-hover text-white text-[11px] font-bold rounded-md cursor-pointer"
                >
                  Ver {novosAutoCadastrados.length === 1 ? 'aluno' : 'alunos'}
                </button>
              </div>
            )}

            {coordenacaoSugestoes.filter(s => !s.resolvida).map(s => (
              <div key={s.id} className="flex items-center gap-3 py-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-brand-green-light flex items-center justify-center shrink-0 text-base">💬</div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{s.texto}</p>
                  <p className="text-[11px] text-slate-500">Sugestão da Coordenação • {s.criadoEm}</p>
                </div>
                <button
                  onClick={() => onResolveSugestao?.(s.id)}
                  className="shrink-0 px-3 py-1.5 bg-white border border-slate-200 hover:border-emerald-300 hover:text-emerald-700 text-slate-600 text-[11px] font-bold rounded-md cursor-pointer"
                >
                  ✓ Resolvida
                </button>
              </div>
            ))}

            {cartaIds.emParceria.length > 0 && (
              <div className="flex items-center gap-3 py-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-brand-orange flex items-center justify-center shrink-0 text-base">🤝</div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800">
                    {cartaIds.emParceria.length} {cartaIds.emParceria.length === 1 ? 'família' : 'famílias'} com parceria — conversar antes da Carta
                  </p>
                  <p className="text-[11px] text-slate-500">A Carta de Intenção só vai depois da negociação pessoal</p>
                </div>
                <button
                  onClick={() => onNavigate('rematricula')}
                  className="shrink-0 px-3 py-1.5 bg-white border border-slate-200 hover:border-brand-orange hover:text-brand-orange text-slate-600 text-[11px] font-bold rounded-md cursor-pointer"
                >
                  Ver e enviar mensagem
                </button>
              </div>
            )}
            {cartaIds.faltaEnviar.length > 0 && (
              <div className="flex items-center gap-3 py-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-brand-orange flex items-center justify-center shrink-0 text-base">📤</div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800">
                    {cartaIds.faltaEnviar.length} famílias ainda sem a Carta de Intenção {anoCarta}
                  </p>
                  <p className="text-[11px] text-slate-500">De {activeStudentsCount} alunos ativos</p>
                </div>
                <button
                  onClick={() => onNavigate('rematricula')}
                  className="shrink-0 px-3 py-1.5 bg-white border border-slate-200 hover:border-brand-orange hover:text-brand-orange text-slate-600 text-[11px] font-bold rounded-md cursor-pointer"
                >
                  Ir para a lista
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" id="stats-grid font-display">
        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          onClick={() => setSelectedFaseForModal({ label: 'Total de Alunos', emoji: '👥', alunoIds: activeStudents.map(s => s.id) })}
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex items-center gap-4 cursor-pointer hover:border-brand-green-light transition-colors"
        >
          <div className="p-2.5 bg-emerald-50 text-brand-green-light rounded-lg">
            <Users size={20} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Total de Alunos</p>
            <h3 className="text-lg font-bold text-brand-green-dark mt-0.5">{activeStudentsCount}</h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              <span
                onClick={(ev) => { ev.stopPropagation(); setSelectedFaseForModal({ label: `Matrícula regular (${activeYear})`, emoji: '🎒', alunoIds: activeStudents.filter(s => !isSoContraturno(s)).map(s => s.id) }); }}
                className="hover:underline"
              ><strong className="text-slate-700">{totalRegular}</strong> matrícula regular</span>
              {' + '}
              <span
                onClick={(ev) => { ev.stopPropagation(); setSelectedFaseForModal({ label: `Somente contraturno (${activeYear})`, emoji: '🍯', alunoIds: activeStudents.filter(isSoContraturno).map(s => s.id) }); }}
                className="hover:underline"
              ><strong className="text-slate-700">{totalSoContraturno}</strong> só contraturno</span>
            </p>
            {alunosQuase.length > 0 && (
              <p
                onClick={(ev) => { ev.stopPropagation(); setSelectedFaseForModal({ label: `Cartas ${anoCarta} — Quase perdidos`, emoji: '🤏', alunoIds: alunosQuase.map(s => s.id) }); }}
                className="text-[10px] text-amber-700 mt-0.5 hover:underline"
              >inclui {alunosQuase.length} quase perdido{alunosQuase.length === 1 ? '' : 's'} (fora das turmas)</p>
            )}
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          onClick={() => setSelectedFaseForModal({ label: `Novas matrículas ${activeYear}`, emoji: '🌟', alunoIds: novasMatriculas.map(s => s.id) })}
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex items-center gap-4 cursor-pointer hover:border-brand-green-light transition-colors"
        >
          <div className="p-2.5 bg-orange-50 text-brand-orange rounded-lg">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Novas matrículas</p>
            <h3 className="text-lg font-bold text-brand-green-dark mt-0.5">{novasMatriculas.length}</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">não estavam em {activeYear - 1}</p>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05 }}
          onClick={() => setSelectedFaseForModal({
            label: `Confirmadas (${activeYear})`, emoji: '✅',
            alunoIds: validEnrollments.filter(e => e.statusNegociacao === 'Confirmada').map(e => e.alunoId)
          })}
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex items-center gap-4 cursor-pointer hover:border-brand-green-light transition-colors"
        >
          <div className="p-2.5 bg-emerald-100 text-brand-green-dark rounded-lg">
            <CheckCircle size={20} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Confirmadas ({activeYear})</p>
            <h3 className="text-lg font-bold text-brand-green-dark mt-0.5">{confirmed}</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">{confirmedPct}% do corpo discente</p>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          onClick={() => setSelectedFaseForModal({
            label: `Em Negociação (${activeYear})`, emoji: '⏳',
            alunoIds: validEnrollments.filter(e => e.statusNegociacao === 'Em Negociação').map(e => e.alunoId)
          })}
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex items-center gap-4 cursor-pointer hover:border-brand-green-light transition-colors"
        >
          <div className="p-2.5 bg-orange-50 text-brand-orange rounded-lg">
            <Clock size={20} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Em Negociação ({activeYear})</p>
            <h3 className="text-lg font-bold text-brand-green-dark mt-0.5">{negotiating}</h3>
            <p className="text-[10px] text-slate-400 mt-0.5">{negotiatingPct}% em andamento</p>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.12 }}
          onClick={() => setSelectedFaseForModal({
            label: `Pendentes — sem resposta (${activeYear})`, emoji: '🕓',
            alunoIds: pendentesAlunos.map(s => s.id)
          })}
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex items-center gap-4 cursor-pointer hover:border-brand-green-light transition-colors"
        >
          <div className="p-2.5 bg-slate-100 text-slate-500 rounded-lg">
            <Calendar size={20} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Pendentes ({activeYear})</p>
            <h3 className="text-lg font-bold text-brand-green-dark mt-0.5">{pending}</h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              <strong className="text-slate-700">{pending - pendentesSoContraturno}</strong> matrícula regular + <strong className="text-slate-700">{pendentesSoContraturno}</strong> só contraturno
            </p>
            {pendentesAlunos.filter(s => idsQuase.has(s.id)).length > 0 && (
              <p className="text-[10px] text-amber-700 mt-0.5">inclui {pendentesAlunos.filter(s => idsQuase.has(s.id)).length} quase perdido(s)</p>
            )}
            <p className="text-[10px] text-slate-400 mt-0.5">{confirmed} + {negotiating} + {pending} = {totalStudentsCount} alunos</p>
          </div>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.15 }}
          onClick={() => setReceitaVisivel(v => !v)}
          title={receitaVisivel ? 'Clique para esconder' : 'Clique para mostrar os valores'}
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex flex-col justify-between cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-orange-100 text-brand-clay rounded-lg shrink-0">
              <TrendingUp size={18} />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Receita Mensal ({activeYear})</p>
              <p className="text-[10px] text-slate-400 font-sans">Regular + Contraturnos • {receitaVisivel ? 'clique p/ esconder' : 'clique p/ ver'}</p>
            </div>
          </div>

          <div className={`space-y-1.5 mt-2 pt-2 border-t border-slate-100 font-sans text-xs transition-[filter] select-none ${receitaVisivel ? '' : 'blur-sm'}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-slate-500 text-[10px] font-medium">Sem desc. pontualidade:</span>
              <span className="font-bold text-slate-800 font-mono text-xs">
                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalRevenueWithoutDiscount)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 bg-emerald-50/70 p-1.5 rounded border border-emerald-100">
              <span className="text-emerald-800 text-[10px] font-bold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block"></span>
                Com desc. pontualidade (3%):
              </span>
              <span className="font-extrabold text-brand-green-dark font-mono text-xs">
                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totalRevenueWithDiscount)}
              </span>
            </div>
          </div>
        </motion.div>
        <motion.div 
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.18 }}
          onClick={() => setSelectedFaseForModal({ label: `Sem autorizados a buscar (${activeYear})`, emoji: '🚸', alunoIds: semAutorizados.map(s => s.id) })}
          title="Clique para ver quem ainda não informou"
          className="bg-white p-4 rounded-lg border border-slate-150 shadow-xs flex items-center gap-4 cursor-pointer hover:border-brand-green-light transition-colors"
        >
          <div className="p-2.5 bg-sky-50 text-sky-700 rounded-lg">
            <ShieldCheck size={20} />
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Autorizados a buscar</p>
            <h3 className="text-lg font-bold text-brand-green-dark mt-0.5">
              {comAutorizados.length} <span className="text-xs font-semibold text-slate-400">de {activeStudentsCount}</span>
            </h3>
            <p className="text-[10px] text-slate-500 mt-0.5">
              <span
                onClick={(ev) => { ev.stopPropagation(); setSelectedFaseForModal({ label: `Com autorizados a buscar (${activeYear})`, emoji: '🛡️', alunoIds: comAutorizados.map(s => s.id) }); }}
                className="hover:underline"
              ><strong className="text-slate-700">{comAutorizados.length}</strong> informados</span>
              {' · '}
              <span className="hover:underline"><strong className="text-amber-700">{semAutorizados.length}</strong> sem informação</span>
            </p>
          </div>
        </motion.div>
      </div>

      {/* Abas: Turmas | Matrícula & Fases | Documentos */}
      <div>
        <div className="border-b border-slate-200 flex gap-6">
          <button
            onClick={() => setActiveTab('turmas')}
            className={`pb-2.5 text-[13px] font-bold cursor-pointer border-b-2 transition-colors ${
              activeTab === 'turmas' ? 'text-brand-green-dark border-brand-orange' : 'text-slate-400 border-transparent hover:text-slate-600'
            }`}
          >
            Turmas
          </button>
          <button
            onClick={() => setActiveTab('fases')}
            className={`pb-2.5 text-[13px] font-bold cursor-pointer border-b-2 transition-colors ${
              activeTab === 'fases' ? 'text-brand-green-dark border-brand-orange' : 'text-slate-400 border-transparent hover:text-slate-600'
            }`}
          >
            Matrícula &amp; Fases
          </button>
          <button
            onClick={() => setActiveTab('docs')}
            className={`pb-2.5 text-[13px] font-bold cursor-pointer border-b-2 transition-colors ${
              activeTab === 'docs' ? 'text-brand-green-dark border-brand-orange' : 'text-slate-400 border-transparent hover:text-slate-600'
            }`}
          >
            Documentos
          </button>
        </div>

        {/* ABA: TURMAS — Colmeias de Aprendizado */}
        {activeTab === 'turmas' && (
          <div className="bg-white p-5 rounded-b-lg rounded-tr-lg border border-slate-200 border-t-0 shadow-xs space-y-4 mt-[-1px]">
            <div>
              <h3 className="text-base font-bold text-slate-800 mb-1">
                Colmeias de Aprendizado ({activeYear})
              </h3>
              <p className="text-xs text-slate-500">
                Distribuição de alunos nas turmas baseadas nas espécies de abelhas nativas e idade de corte (31/03/{activeYear}).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" id="classes-grid">
              {classDistribution.map((cls) => {
                const isBenjoi = cls.id === 'benjoi' || cls.nome === 'Benjoi';
                return (
                  <div 
                    key={cls.id} 
                    onClick={() => setSelectedClassForModal(cls)}
                    className={`p-3 rounded-lg border transition-all flex items-center justify-between cursor-pointer group ${
                      isBenjoi 
                        ? 'border-brand-orange bg-amber-50/70 shadow-xs ring-1 ring-brand-orange/20 hover:bg-amber-100/70 hover:shadow-sm' 
                        : 'border-slate-150 bg-slate-50 hover:bg-white hover:border-brand-green-light hover:shadow-xs'
                    }`}
                    title={`Clique para ver os alunos da turma ${cls.nome}`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${cls.natureza === 'Infantil' ? 'bg-brand-orange' : 'bg-brand-green-light'}`}></span>
                        <span className="font-bold text-xs text-slate-800 flex items-center gap-1.5 font-display group-hover:text-brand-green-dark">
                          {cls.nome}
                          {isBenjoi && (
                            <span className="px-1.5 py-0.5 bg-brand-orange text-white text-[8px] font-bold uppercase rounded tracking-wider animate-pulse leading-none">
                              Benjoi
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                        {cls.idadeRef} anos • {cls.natureza}
                      </div>
                      <div className={`text-[10px] mt-0.5 font-bold ${isBenjoi ? 'text-brand-clay' : 'text-brand-green-light'}`}>
                        {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cls.valorMensal)}/mês
                      </div>
                    </div>
                    
                    <div className="flex flex-col items-end font-display">
                      <span className={`text-xs font-bold w-8 h-8 rounded-full flex items-center justify-center shadow-xs border transition-transform group-hover:scale-105 ${
                        isBenjoi ? 'bg-white border-brand-orange text-brand-orange' : 'bg-white border-slate-200 text-slate-700'
                      }`}>
                        {cls.count}
                      </span>
                      <span className="text-[9px] uppercase tracking-wider text-slate-400 mt-1 font-semibold group-hover:text-brand-orange">ver lista</span>
                    </div>
                  </div>
                );
              })}

              {contraturnoOnlyCount > 0 && (
                <div 
                  onClick={() => setSelectedClassForModal({ id: 'sem_regular', nome: 'Somente Contraturno', natureza: 'Isento', idadeRef: 0, valorMensal: 0 })}
                  className="p-3 rounded-lg border border-amber-200 bg-amber-50/70 shadow-xs flex items-center justify-between cursor-pointer hover:bg-amber-100/80 hover:border-amber-300 transition-all group"
                  title="Clique para ver os alunos somente no contraturno"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                      <span className="font-bold text-xs text-amber-950 font-display">
                        Somente Contraturno
                      </span>
                    </div>
                    <div className="text-[10px] text-amber-800 font-mono mt-0.5">
                      Sem Ensino Regular • Isento
                    </div>
                    <div className="text-[10px] mt-0.5 font-bold text-amber-900">
                      R$ 0,00/mês (Regular)
                    </div>
                  </div>
                  
                  <div className="flex flex-col items-end font-display">
                    <span className="text-xs font-bold w-8 h-8 rounded-full flex items-center justify-center shadow-xs border bg-white border-amber-300 text-amber-900 transition-transform group-hover:scale-105">
                      {contraturnoOnlyCount}
                    </span>
                    <span className="text-[9px] uppercase tracking-wider text-amber-800 mt-1 font-semibold group-hover:text-amber-950">ver lista</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ABA: MATRÍCULA & FASES — funil de fases + Cartas de Intenção + Lista de Trabalho */}
        {activeTab === 'fases' && (
          <div className="bg-white p-5 rounded-b-lg rounded-tr-lg border border-slate-200 border-t-0 shadow-xs space-y-5 mt-[-1px]">
            <div>
              <h3 className="font-display font-bold text-sm uppercase tracking-wider text-brand-green-dark">
                Matrículas por Fase • {activeYear}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 mb-3">
                {emProcessoCount} em processo • {colheitaCount} já colhidas neste ciclo
              </p>
              <div className="flex items-stretch justify-between gap-1 sm:gap-2">
                {faseCounts.map((f, idx) => (
                  <React.Fragment key={f.key}>
                    <button
                      onClick={() => {
                        if (f.alunoIds.length === 1 && onNavigateWithStudent) {
                          onNavigateWithStudent('students', f.alunoIds[0]);
                        } else if (f.alunoIds.length > 1) {
                          setSelectedFaseForModal({ label: f.label, emoji: f.emoji, alunoIds: f.alunoIds });
                        }
                      }}
                      disabled={f.alunoIds.length === 0}
                      className="flex-1 flex flex-col items-center gap-1.5 group cursor-pointer disabled:cursor-default"
                      title={`Ver alunos em ${f.label}`}
                    >
                      <div
                        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-sm font-bold font-mono border-2 transition-all ${
                          f.key === 'colheita'
                            ? 'bg-emerald-50 border-emerald-200 text-brand-green-dark'
                            : f.count > 0
                              ? 'bg-amber-50 border-brand-orange text-brand-clay group-hover:bg-amber-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        {f.count}
                      </div>
                      <span className="text-[9px] sm:text-[10px] font-semibold text-slate-600 text-center leading-tight">
                        {f.emoji} {f.label}
                      </span>
                    </button>
                    {idx < faseCounts.length - 1 && (
                      <div className="w-3 sm:w-6 h-px bg-slate-200 self-center mt-[-14px]" />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-150 space-y-3">
              {/* Intenção Carta Badge */}
              <div className="p-3 bg-amber-50/80 border border-amber-200/80 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-amber-900 text-xs font-bold font-display uppercase tracking-wider">
                  <span className="flex items-center gap-1.5">
                    <FileText size={14} className="text-amber-600" />
                    Cartas de Intenção {anoCarta}
                  </span>
                  <span className="bg-amber-200/80 text-amber-900 text-[10px] px-2 py-0.5 rounded-full font-mono">
                    {respondidasCarta} / {cartaPorAluno.length} Responderam
                  </span>
                </div>

                {/* Envio: quem falta mandar, quem já recebeu e quem ainda não respondeu */}
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
                  {([
                    { label: 'Falta enviar', emoji: '📤', ids: cartaIds.faltaEnviar, cor: 'text-slate-700' },
                    { label: 'Enviadas', emoji: '✉️', ids: cartaIds.enviadas, cor: 'text-sky-700' },
                  ] as const).map(box => (
                    <button
                      key={box.label}
                      type="button"
                      onClick={() => setSelectedFaseForModal({ label: `Cartas ${anoCarta} — ${box.label}`, emoji: box.emoji, alunoIds: box.ids })}
                      className="bg-white p-1.5 rounded border border-amber-200/60 shadow-2xs cursor-pointer hover:border-brand-orange transition-colors"
                      title={`Ver os alunos — ${box.label}`}
                    >
                      <span className="block text-[9px] text-slate-500 uppercase font-bold leading-tight">{box.label}</span>
                      <span className={`${box.cor} font-extrabold font-mono text-xs`}>{box.ids.length}</span>
                    </button>
                  ))}
                  {/* Aguardando retorno + subtópico "quase perdidos" (fora das turmas; dá para retomar) */}
                  <div className="bg-white rounded border border-amber-200/60 shadow-2xs overflow-hidden flex flex-col">
                    <button
                      type="button"
                      onClick={() => setSelectedFaseForModal({ label: `Cartas ${anoCarta} — Aguardando retorno`, emoji: '⏳', alunoIds: cartaIds.aguardando })}
                      className="p-1.5 cursor-pointer hover:bg-amber-50/60 transition-colors flex-1"
                      title="Ver os alunos — Aguardando retorno"
                    >
                      <span className="block text-[9px] text-slate-500 uppercase font-bold leading-tight">Aguardando retorno</span>
                      <span className="text-amber-800 font-extrabold font-mono text-xs">{cartaIds.aguardando.length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFaseForModal({ label: `Cartas ${anoCarta} — Quase perdidos`, emoji: '🤏', alunoIds: cartaIds.quase })}
                      className="px-1.5 py-1 border-t border-amber-100 bg-amber-50/70 hover:bg-amber-100 cursor-pointer text-[9px] font-bold text-amber-800 leading-tight"
                      title="Alunos marcados como quase perdidos — contam no total, mas não ocupam vaga nas turmas. Clique para ver e retomar."
                    >
                      🤏 Quase perdidos: <span className="font-mono">{cartaIds.quase.length}</span>
                    </button>
                  </div>
                </div>

                {/* Respostas da família */}
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
                  {([
                    { label: 'Confirmam', emoji: '✅', ids: cartaIds.confirmam, cor: 'text-emerald-700' },
                    { label: 'Em Análise', emoji: '🤔', ids: cartaIds.emAnalise, cor: 'text-amber-800' },
                    { label: 'Não Renovar', emoji: '👋', ids: cartaIds.naoRenova, cor: 'text-rose-700' },
                  ] as const).map(box => (
                    <button
                      key={box.label}
                      type="button"
                      onClick={() => setSelectedFaseForModal({ label: `Cartas ${anoCarta} — ${box.label}`, emoji: box.emoji, alunoIds: box.ids })}
                      className="bg-white p-1.5 rounded border border-amber-200/60 shadow-2xs cursor-pointer hover:border-brand-orange transition-colors"
                      title={`Ver os alunos — ${box.label}`}
                    >
                      <span className="block text-[9px] text-slate-500 uppercase font-bold">{box.label}</span>
                      <span className={`${box.cor} font-extrabold font-mono text-xs`}>{box.ids.length}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button 
                onClick={() => onNavigate('rematricula')}
                className="w-full py-2.5 px-4 bg-gradient-to-r from-brand-cream to-amber-50 hover:from-brand-sand hover:to-amber-100 text-brand-green-dark border border-amber-200 text-xs font-bold rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer font-display shadow-2xs"
              >
                <ClipboardList size={15} className="text-brand-orange" />
                <span>Abrir Lista de Trabalho • Rematrículas</span>
                <ArrowRight size={14} className="text-brand-orange ml-auto" />
              </button>
            </div>
          </div>
        )}

        {/* ABA: DOCUMENTOS — Documentos do Pack de Matrícula */}
        {activeTab === 'docs' && (
          <div className="bg-white p-5 rounded-b-lg rounded-tr-lg border border-slate-200 border-t-0 shadow-xs space-y-4 mt-[-1px]">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm uppercase tracking-wider text-brand-green-dark">
                Documentos do Pack de Matrícula
              </h3>
              <button
                onClick={() => onNavigate('pricing')}
                className="text-[11px] font-bold text-brand-orange hover:text-brand-clay flex items-center gap-1 cursor-pointer"
              >
                Gerenciar <ArrowRight size={12} />
              </button>
            </div>

            {(['semeadura', 'enraizamento', 'florescer'] as const).map(fase => {
              const faseLabels: Record<typeof fase, { titulo: string; color: string }> = {
                semeadura: { titulo: '🌱 Semeadura', color: 'text-brand-green-light' },
                enraizamento: { titulo: '🌿 Enraizamento', color: 'text-brand-orange' },
                florescer: { titulo: '🌸 Florescer', color: 'text-brand-clay' },
              };
              const docsGrupo = PACK_DOCUMENT_DEFINITIONS.filter(d => d.fase === fase);
              return (
                <div key={fase}>
                  <p className={`text-[10px] font-bold uppercase tracking-wide mb-1.5 ${faseLabels[fase].color}`}>
                    {faseLabels[fase].titulo}
                  </p>
                  <div className="border border-slate-150 rounded-lg divide-y divide-slate-100 bg-slate-50/40">
                    {docsGrupo.map(def => {
                      const doc = packDocuments.find(d => d.id === def.id);
                      const isFichaDadosGerais = def.id === 'ficha_dados_gerais';
                      const linkFormularioPublico = 'https://thiagovinicius7.github.io/Matr-culas_SEG/?novaFicha=1';
                      return (
                        <div key={def.id} className="flex items-center justify-between px-3 py-2 gap-2">
                          <span className="text-xs text-slate-700 flex items-center gap-2 min-w-0">
                            <FileText size={13} className="text-slate-400 shrink-0" />
                            <span className="truncate">{def.nome}</span>
                            {!doc && !isFichaDadosGerais && (
                              <span className="text-[9px] font-bold text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded uppercase shrink-0">
                                não enviado
                              </span>
                            )}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            {isFichaDadosGerais && (
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(linkFormularioPublico);
                                  setLinkCopiado(true);
                                  setTimeout(() => setLinkCopiado(false), 2000);
                                }}
                                title="Copiar link do formulário para a família preencher"
                                className="text-[10px] font-bold text-brand-orange hover:text-brand-clay bg-amber-50 border border-amber-200 px-2 py-1 rounded-md cursor-pointer flex items-center gap-1"
                              >
                                {linkCopiado ? '✓ Copiado!' : '🔗 Link do formulário'}
                              </button>
                            )}
                            {doc ? (
                              <a
                                href={urlDoPackDocument(doc)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Baixar (atualizado em ${new Date(doc.atualizadoEm + 'T00:00:00').toLocaleDateString('pt-BR')})`}
                                className="text-brand-green-dark hover:text-emerald-900 cursor-pointer p-1"
                              >
                                <ArrowRightCircle size={15} className="rotate-90" />
                              </a>
                            ) : (
                              <button
                                onClick={() => onNavigate('pricing')}
                                title="Enviar documento em Configurações"
                                className="text-slate-300 hover:text-brand-orange cursor-pointer p-1"
                              >
                                <ArrowRightCircle size={15} className="rotate-90 opacity-40" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal for Class Student List */}
      <AnimatePresence>
        {selectedClassForModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-slate-200"
            >
              {/* Header */}
              <div className="p-4 sm:p-5 bg-brand-green-dark text-white flex items-center justify-between border-b border-emerald-900/40">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-brand-orange text-white rounded-lg flex items-center justify-center shadow-xs font-bold text-sm">
                    <Users size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-base sm:text-lg text-white">
                        Turma {selectedClassForModal.nome} ({activeYear})
                      </h3>
                      <span className="px-2 py-0.5 bg-brand-orange text-white text-[10px] font-extrabold uppercase rounded-full">
                        {studentCountByClassId[normalizeClassId(selectedClassForModal.id)] || 0} Alunos
                      </span>
                    </div>
                    <p className="text-xs text-emerald-200 mt-0.5">
                      {selectedClassForModal.id === 'sem_regular' 
                        ? 'Estudantes matriculados exclusivamente no Contraturno'
                        : `${selectedClassForModal.idadeRef} anos • ${selectedClassForModal.natureza} • ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(selectedClassForModal.valorMensal)}/mês`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => { setSelectedClassForModal(null); setModalSearch(''); }}
                  className="p-1.5 text-emerald-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                  title="Fechar"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Search inside modal */}
              <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                <Search size={14} className="text-slate-400 ml-1 shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar aluno nesta turma..."
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  className="w-full text-xs bg-transparent border-none focus:outline-none text-slate-700 placeholder-slate-400 font-sans"
                />
                {modalSearch && (
                  <button onClick={() => setModalSearch('')} className="text-xs text-slate-400 hover:text-slate-600 px-1 font-bold cursor-pointer">
                    Limpar
                  </button>
                )}
              </div>

              {/* Student List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/50">
                {getModalClassStudents().length === 0 ? (
                  <div className="p-8 text-center text-slate-500 space-y-2">
                    <Users size={32} className="mx-auto text-slate-300" />
                    <p className="text-xs font-semibold">Nenhum aluno encontrado nesta turma para o ano {activeYear}.</p>
                  </div>
                ) : (
                  getModalClassStudents().map(({ student, enrollment, contraturno }, idx) => {
                    const age = calculateAgeAtCutoff(student.nascimento, activeYear);
                    const isConfirmed = enrollment?.statusNegociacao === 'Confirmada';
                    return (
                      <div 
                        key={student.id} 
                        className={`p-3.5 rounded-lg border transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                          isConfirmed ? 'bg-white border-slate-200/80' : 'bg-amber-50/60 border-amber-200'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-slate-400 font-mono">{idx + 1}.</span>
                            <h4 className="text-xs font-bold text-slate-900 font-display">{student.nome}</h4>
                            <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${
                              isConfirmed 
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                                : 'bg-amber-100 text-amber-900 border border-amber-300'
                            }`}>
                              {enrollment?.statusNegociacao || 'Pendente'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                            <span>Idade: <strong className="text-slate-700 font-semibold">{age} anos</strong></span>
                            {contraturno && (
                              <span className="text-amber-800 font-medium bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/60 text-[10px]">
                                Contraturno: {contraturno.natureza} ({contraturno.periodo} • {contraturno.diasSemana.join(', ')})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                          <button
                            onClick={() => {
                              setSelectedClassForModal(null);
                              setModalSearch('');
                              if (onNavigateWithStudent) {
                                onNavigateWithStudent('students', student.id);
                              }
                            }}
                            className="px-2.5 py-1.5 bg-brand-cream hover:bg-brand-sand text-brand-green-dark border border-brand-sand text-[10px] font-bold rounded transition-colors flex items-center gap-1 cursor-pointer"
                            title="Ver Ficha do Aluno"
                          >
                            <FileText size={12} />
                            Ficha
                          </button>
                          <button
                            onClick={() => {
                              setSelectedClassForModal(null);
                              setModalSearch('');
                              if (onNavigateWithStudent) {
                                onNavigateWithStudent('rematricula', student.id);
                              }
                            }}
                            className="px-2.5 py-1.5 bg-brand-orange hover:bg-brand-orange-hover text-white text-[10px] font-bold rounded transition-colors flex items-center gap-1 cursor-pointer"
                            title="Ver Acordo de Rematrícula"
                          >
                            <Calculator size={12} />
                            Acordo
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="p-3 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500 font-sans">
                <span>Total no filtro: <strong className="font-semibold text-slate-800">{getModalClassStudents().length} aluno(s)</strong></span>
                <button
                  onClick={() => { setSelectedClassForModal(null); setModalSearch(''); }}
                  className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-md transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: ALUNOS DE UMA FASE DO CICLO DE MATRÍCULA */}
      <AnimatePresence>
        {selectedFaseForModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setSelectedFaseForModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] overflow-hidden flex flex-col"
            >
              <div className="p-4 border-b border-slate-150 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display font-bold text-sm text-brand-green-dark">
                    {selectedFaseForModal.emoji} {selectedFaseForModal.label}
                  </h3>
                  <p className="text-[11px] text-slate-500">{selectedFaseForModal.alunoIds.length} aluno(s)</p>
                </div>
                <button
                  onClick={() => setSelectedFaseForModal(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="overflow-y-auto divide-y divide-slate-100">
                {[...selectedFaseForModal.alunoIds]
                  .sort((a, b) => (students.find(x => x.id === a)?.nome || '').localeCompare(students.find(x => x.id === b)?.nome || '', 'pt-BR'))
                  .map(id => {
                  const st = students.find(s => s.id === id);
                  if (!st) return null;
                  const lembrete = selectedFaseForModal.label.includes('Aguardando retorno');
                  const emAnalise = selectedFaseForModal.label.includes('Em Análise');
                  const gd = guardians.find(g => g.alunoId === id && g.financeiro) || guardians.find(g => g.alunoId === id);
                  const tel = (gd?.telefone || gd?.contato || '').replace(/\D/g, '');
                  const abrirWhats = () => {
                    if (tel.length < 8) return;
                    const numero = tel.startsWith('55') && tel.length > 11 ? tel : `55${tel}`;
                    let msg: string;
                    if (lembrete) {
                      const link = `${window.location.origin}${window.location.pathname}?alunoId=${id}`;
                      msg = mensagemLembreteCarta(gd?.nome, st.nome, ANO_CARTA_INTENCAO, link);
                    } else {
                      const base = getEnrollmentBaseDaCarta(id, enrollments);
                      msg = mensagemReuniao(gd?.nome, st.nome, base?.reuniaoData2027, base?.reuniaoHora2027);
                    }
                    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(msg)}`, '_blank');
                  };
                  return (
                    <div key={id} className="flex items-center hover:bg-slate-50 transition-colors">
                      <button
                        onClick={() => {
                          setSelectedFaseForModal(null);
                          onNavigateWithStudent?.('students', id);
                        }}
                        className="flex-1 text-left px-4 py-3 flex items-center justify-between cursor-pointer"
                      >
                        <span className="text-sm font-semibold text-slate-800">{st.nome}</span>
                        <span className="text-slate-300">›</span>
                      </button>
                      {onSaveEnrollment && enrollments.some(x => x.alunoId === id && x.ano === activeYear) && (() => {
                        const ehQuase = !!enrollments.find(x => x.alunoId === id && x.ano === activeYear)?.quaseMatricula;
                        if (selectedFaseForModal.label.includes('Quase perdidos')) {
                          return ehQuase ? (
                            <button
                              onClick={() => {
                                alternarQuase(id);
                                setSelectedFaseForModal(m => m ? { ...m, alunoIds: m.alunoIds.filter(x => x !== id) } : m);
                              }}
                              title="A família resolveu voltar: o aluno volta a ocupar vaga na turma"
                              className="mr-2 shrink-0 text-[11px] font-bold px-2 py-1 rounded border bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700 cursor-pointer"
                            >
                              ↩ Retomar
                            </button>
                          ) : null;
                        }
                        return (
                          <button
                            onClick={() => alternarQuase(id)}
                            title={ehQuase ? 'Tirar de quase perdido e voltar a ocupar vaga na turma' : 'Marcar como quase perdido: continua no total, mas sai da turma (libera a vaga)'}
                            className={`mr-2 shrink-0 text-[11px] font-bold px-2 py-1 rounded border cursor-pointer ${ehQuase ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-white text-slate-500 border-slate-200 hover:border-amber-300 hover:text-amber-700'}`}
                          >
                            {ehQuase ? '🤏 Quase perdido ✓' : '🤏 Quase perdido'}
                          </button>
                        );
                      })()}
                      {(lembrete || emAnalise) && (
                        <button
                          onClick={abrirWhats}
                          disabled={tel.length < 8}
                          title={tel.length < 8 ? 'Sem telefone cadastrado' : (lembrete ? 'Lembrar a família de responder a Carta' : 'Chamar no WhatsApp para combinar a reunião')}
                          className="mr-3 shrink-0 text-[11px] font-bold px-2 py-1 rounded border bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                        >
                          {lembrete ? '🔔 Lembrar' : '💬 WhatsApp'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
