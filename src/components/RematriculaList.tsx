import React, { useState, useEffect } from 'react';
import { useVoltarFecha } from '../navegacao';
import { percentualDescontoJaneiro, camposDescontoJaneiro } from '../situacao/situacao';
import { Student, Guardian, Enrollment, ContraturnoSegment, RegularClass, ContraturnoPrice } from '../types';
import { REGULAR_CLASSES, getContraturnoPriceDynamic, normalizeClassId, getCartaIntencaoInfo, getEnrollmentBaseDaCarta, ANO_CARTA_INTENCAO, getNextYearClass, calculateAgeAtCutoff, getFaseProcesso } from '../data';
import { CheckCircle, Clock, AlertCircle, Phone, Search, Save, MessageSquare, Copy, Edit2, Check, X, FileText, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import CartaIntencaoForm from './CartaIntencaoForm';
import { mensagemParceria, mensagemReuniao, mensagemLembreteCarta } from '../mensagens';

interface RematriculaListProps {
  students: Student[];
  guardians: Guardian[];
  enrollments: Enrollment[];
  contraturnos: ContraturnoSegment[];
  classPrices: RegularClass[];
  contraturnoPrices: ContraturnoPrice[];
  preselectedStudentId?: string;
  onNavigateBack?: () => void;
  onUpdateEnrollmentStatus: (alunoId: string, status: Enrollment['statusNegociacao']) => void;
  onUpdateEnrollmentNotes: (alunoId: string, notes: string) => void;
  onUpdateEnrollmentDiscounts: (alunoId: string, discountRegular: number, discountContraturno: number) => void;
  onSaveEnrollment?: (updatedEnrollment: Enrollment, logMovement?: boolean) => void | Promise<void>;
  onUpdateStudent?: (student: Student) => void | Promise<void>;
}

export default function RematriculaList({
  students,
  guardians,
  enrollments,
  contraturnos,
  classPrices,
  contraturnoPrices,
  preselectedStudentId,
  onNavigateBack,
  onUpdateEnrollmentStatus,
  onUpdateEnrollmentNotes,
  onUpdateEnrollmentDiscounts,
  onSaveEnrollment,
  onUpdateStudent
}: RematriculaListProps) {
  const [filterStatus, setFilterStatus] = useState<'Todas' | 'Pendente' | 'Em Negociação' | 'Confirmada'>('Todas');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedYear, setSelectedYear] = useState<number>(2026);

  // Filtros novos: turma que o aluno vai estar no ano seguinte, faixa de
  // idade, se já enviou a carta e o que a família respondeu.
  const [filterTurmaProposta, setFilterTurmaProposta] = useState<string>('Todas');
  const [filterIdadeMin, setFilterIdadeMin] = useState<string>('');
  const [filterIdadeMax, setFilterIdadeMax] = useState<string>('');
  const [filterEnvio, setFilterEnvio] = useState<'Todas' | 'Enviada' | 'Não enviada'>('Todas');
  const [filterResposta, setFilterResposta] = useState<'Todas' | 'Confirmada' | 'Em Análise' | 'Não Renovará' | 'Aguardando'>('Todas');
  const [agruparPorTurma, setAgruparPorTurma] = useState(true);
  const [filterParceria, setFilterParceria] = useState<'Todas' | 'Só parceria' | 'Sem parceria'>('Todas');
  const [parceriaMsgStudentId, setParceriaMsgStudentId] = useState<string | null>(null);
  const [parceriaMsgTexto, setParceriaMsgTexto] = useState('');

  const [editingDiscountId, setEditingDiscountId] = useState<string | null>(null);
  const [tempDiscountRegular, setTempDiscountRegular] = useState<number>(0);
  const [tempDiscountContraturno, setTempDiscountContraturno] = useState<number>(0);

  useEffect(() => {
    if (preselectedStudentId) {
      const student = students.find(s => s.id === preselectedStudentId);
      if (student) {
        setSearchQuery(student.nome);
      }
    }
  }, [preselectedStudentId, students]);
  const [editingNotesStudentId, setEditingNotesStudentId] = useState<string | null>(null);
  const [tempNotesValue, setTempNotesValue] = useState('');
  const [activeCartaStudentId, setActiveCartaStudentId] = useState<string | null>(null);
  useVoltarFecha(!!activeCartaStudentId, () => setActiveCartaStudentId(null));
  useVoltarFecha(!!parceriaMsgStudentId, () => setParceriaMsgStudentId(null));

  // Available enrollment years
  const availableYears = Array.from(new Set([2026, ...enrollments.map(e => e.ano)])).sort((a, b) => a - b);

  // Filter enrollments by selected year
  // Alunos inativos ou cancelados saem da rematrícula (contagens, lista e Cartas não enviadas).
  // Os dados deles continuam guardados; só não aparecem aqui. Trancado continua visível, com etiqueta.
  const alunosForaDaRematricula = new Set(
    students.filter(s => s.status === 'inativo' || s.status === 'cancelado').map(s => s.id)
  );
  const yearEnrollments = enrollments.filter(e => e.ano === selectedYear && !alunosForaDaRematricula.has(e.alunoId));
  // Na busca por nome, inativos e cancelados aparecem (para poder consultar); fora dela, não.
  const buscando = searchQuery.trim().length > 0;
  const enrollmentsDaLista = buscando ? enrollments.filter(e => e.ano === selectedYear) : yearEnrollments;

  // Counter summary
  const total = yearEnrollments.length;
  const confirmed = yearEnrollments.filter(e => e.statusNegociacao === 'Confirmada').length;
  const negotiating = yearEnrollments.filter(e => e.statusNegociacao === 'Em Negociação').length;
  const pending = yearEnrollments.filter(e => e.statusNegociacao === 'Pendente').length;

  // Process list with student and guardian joins
  const rematriculaData = enrollmentsDaLista.map(e => {
    const student = students.find(s => s.id === e.alunoId);
    const financialGuardian = guardians.find(g => g.alunoId === e.alunoId && g.financeiro);
    const regularClass = classPrices.find(rc => normalizeClassId(rc.id) === normalizeClassId(e.turmaRegularId)) || REGULAR_CLASSES.find(rc => normalizeClassId(rc.id) === normalizeClassId(e.turmaRegularId));
    
    // Check if they have an active contraturno
    const activeCont = contraturnos.find(c => c.alunoId === e.alunoId && c.dataFim === null);
    const lanchePrice = (e.adicionarLanche && regularClass?.natureza === 'Fundamental') ? (e.valorLanche || 0) : 0;
    const almocoPrice = e.adicionarAlmoco ? (e.valorAlmoco || 0) : 0;
    const totalNegotiatedMonthly = e.valorFinalRegular + (activeCont ? activeCont.valorMensal : 0) + lanchePrice + almocoPrice;

    const isOnlyCont = e.turmaRegularId === 'sem_regular';
    const regSubtotal = !isOnlyCont ? (e.valorFinalRegular + lanchePrice) : 0;
    const contSubtotal = activeCont ? activeCont.valorMensal : 0;

    const hasRegPont = e.descontoPontualidadeRegular !== undefined 
      ? e.descontoPontualidadeRegular 
      : (e.descontoPontualidade ?? false);
    const hasContPont = e.descontoPontualidadeContraturno !== undefined 
      ? e.descontoPontualidadeContraturno 
      : false;

    const discRegPont = (hasRegPont && !isOnlyCont) ? Number((regSubtotal * 0.03).toFixed(2)) : 0;
    const discContPont = (hasContPont && activeCont) ? Number((contSubtotal * 0.03).toFixed(2)) : 0;
    const totalPontDiscount = discRegPont + discContPont;

    // Turma que o aluno vai estar no ano seguinte (o que já foi proposto na
    // carta, ou — se ainda não tem proposta — a próxima série a partir de
    // onde ele já está, mesma conta usada na Carta de Intenção). `null` de
    // getNextYearClass quer dizer "conclui o Fundamental" (já estava em
    // Benjoí) — diferente de "ainda não tem turma definida".
    const semTurmaPorConclusao = !e.turmaPropostaId2027 && student
      ? getNextYearClass(student, e, classPrices, ANO_CARTA_INTENCAO) === null
      : false;
    const turmaPropostaObj = e.turmaPropostaId2027
      ? (classPrices.find(c => c.id === e.turmaPropostaId2027) || REGULAR_CLASSES.find(rc => normalizeClassId(rc.id) === normalizeClassId(e.turmaPropostaId2027!)))
      : (student ? getNextYearClass(student, e, classPrices, ANO_CARTA_INTENCAO) || undefined : undefined);
    const idadeProxAno = student ? calculateAgeAtCutoff(student.nascimento, ANO_CARTA_INTENCAO) : 0;
    const cartaInfo = student ? getCartaIntencaoInfo(student.id, enrollments) : undefined;

    // Aluno novo = entrou na escola NESTE ano letivo (pelo dataEntrada real
    // do cadastro, não pela profundidade do histórico de matrículas — isso
    // continua certo mesmo se o sistema só tiver registros a partir de um
    // certo ano) — e a matrícula ainda não chegou na Colheita (em andamento).
    const anoEntrada = student?.dataEntrada ? Number(student.dataEntrada.slice(0, 4)) : undefined;
    const isAlunoNovo = anoEntrada === e.ano && getFaseProcesso(e) !== 'colheita';

    return {
      enrollment: e,
      student,
      guardian: financialGuardian,
      regularClass,
      activeContraturno: activeCont,
      totalNegotiatedMonthly,
      hasRegPont,
      hasContPont,
      discRegPont,
      discContPont,
      totalPontDiscount,
      turmaPropostaObj,
      semTurmaPorConclusao,
      idadeProxAno,
      cartaInfo,
      isAlunoNovo
    };
  });

  // Apply filters
  const filteredData = rematriculaData.filter(item => {
    if (!item.student) return false;
    
    const matchesSearch = 
      item.student.nome.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (item.guardian?.nome || '').toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = filterStatus === 'Todas' || item.enrollment.statusNegociacao === filterStatus;

    const matchesTurmaProposta = filterTurmaProposta === 'Todas' || item.turmaPropostaObj?.id === filterTurmaProposta;

    const idadeMin = filterIdadeMin === '' ? -Infinity : Number(filterIdadeMin);
    const idadeMax = filterIdadeMax === '' ? Infinity : Number(filterIdadeMax);
    const matchesIdade = item.idadeProxAno >= idadeMin && item.idadeProxAno <= idadeMax;

    const jaEnviou = item.cartaInfo && item.cartaInfo.estado !== 'nao_enviada';
    const matchesEnvio = filterEnvio === 'Todas'
      || (filterEnvio === 'Enviada' && jaEnviou)
      || (filterEnvio === 'Não enviada' && !jaEnviou);

    const respostaMap: Record<string, string> = {
      confirmada: 'Confirmada', em_analise: 'Em Análise', nao_renova: 'Não Renovará', aguardando: 'Aguardando', nao_enviada: 'Aguardando'
    };
    const respostaAluno = item.cartaInfo ? respostaMap[item.cartaInfo.estado] : 'Aguardando';
    const matchesResposta = filterResposta === 'Todas' || respostaAluno === filterResposta;
    
    const matchesParceria = filterParceria === 'Todas'
      || (filterParceria === 'Só parceria' && !!item.student.parceria)
      || (filterParceria === 'Sem parceria' && !item.student.parceria);

    return matchesSearch && matchesParceria && matchesStatus && matchesTurmaProposta && matchesIdade && matchesEnvio && matchesResposta;
  });

  // Turmas propostas em uso nesta lista — pra montar o filtro e os grupos,
  // ordenadas por idade de referência (mesma ordem das séries)
  const turmasPropostasEmUso = Array.from(
    new Map(
      rematriculaData
        .filter(item => item.turmaPropostaObj)
        .map(item => [item.turmaPropostaObj!.id, item.turmaPropostaObj!])
    ).values()
  ).sort((a, b) => a.idadeRef - b.idadeRef);

  // Agrupa os resultados filtrados por turma proposta (quando ativado).
  // "Formandos" (concluem o Fundamental, sem próxima turma) ficam num grupo
  // próprio, separado de "turma futura não definida" (dado genuinamente em
  // falta) — são situações bem diferentes pra equipe.
  const gruposPorTurma: { turma: RegularClass | undefined; label?: string; itens: typeof filteredData }[] = agruparPorTurma
    ? turmasPropostasEmUso
        .map(turma => ({ turma, itens: filteredData.filter(item => item.turmaPropostaObj?.id === turma.id) }))
        .filter(g => g.itens.length > 0)
        .concat([{ turma: undefined, label: `🎓 Concluem o Fundamental em ${ANO_CARTA_INTENCAO - 1}`, itens: filteredData.filter(item => !item.turmaPropostaObj && item.semTurmaPorConclusao) }].filter(g => g.itens.length > 0))
        .concat([{ turma: undefined, itens: filteredData.filter(item => !item.turmaPropostaObj && !item.semTurmaPorConclusao) }].filter(g => g.itens.length > 0))
    : [{ turma: undefined, itens: filteredData }];

  const handleStartEditingNotes = (alunoId: string, currentNotes: string) => {
    setEditingNotesStudentId(alunoId);
    setTempNotesValue(currentNotes);
  };

  const handleSaveNotes = (alunoId: string) => {
    onUpdateEnrollmentNotes(alunoId, tempNotesValue);
    setEditingNotesStudentId(null);
  };

  const [copiedContact, setCopiedContact] = useState<string | null>(null);

  const salvarReuniao = (alunoId: string, campo: 'reuniaoData2027' | 'reuniaoHora2027', valor: string) => {
    if (!onSaveEnrollment) return;
    const base = getEnrollmentBaseDaCarta(alunoId, enrollments);
    if (!base) return;
    const atualizado: Enrollment = { ...base };
    if (valor) (atualizado as any)[campo] = valor; else delete (atualizado as any)[campo];
    onSaveEnrollment(atualizado, false);
  };

  const alternarDescontoJaneiro = (alunoId: string) => {
    if (!onSaveEnrollment) return;
    const base = getEnrollmentBaseDaCarta(alunoId, enrollments);
    if (!base) return;
    const tem = percentualDescontoJaneiro(base) > 0;
    onSaveEnrollment({ ...base, ...camposDescontoJaneiro(tem ? 0 : 50) }, false);
  };

  const abrirWhatsAppReuniao = (st: Student, g: Guardian | undefined) => {
    const base = getEnrollmentBaseDaCarta(st.id, enrollments);
    const tel = (g?.telefone || g?.contato || '').replace(/\D/g, '');
    if (tel.length < 8) return;
    const numero = tel.startsWith('55') && tel.length > 11 ? tel : `55${tel}`;
    const msg = mensagemReuniao(g?.nome, st.nome, base?.reuniaoData2027, base?.reuniaoHora2027);
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const abrirWhatsAppLembrete = (st: Student, g: Guardian | undefined) => {
    const tel = (g?.telefone || g?.contato || '').replace(/\D/g, '');
    if (tel.length < 8) return;
    const numero = tel.startsWith('55') && tel.length > 11 ? tel : `55${tel}`;
    const link = `${window.location.origin}${window.location.pathname}?alunoId=${st.id}`;
    const msg = mensagemLembreteCarta(g?.nome, st.nome, ANO_CARTA_INTENCAO, link);
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const hojeISO = () => new Date().toISOString().slice(0, 10);

  const toggleParceria = (st: Student) => {
    if (!onUpdateStudent) return;
    const nova = !st.parceria;
    const atualizado: Student = { ...st, parceria: nova };
    if (!nova) delete atualizado.parceriaMensagemEm;
    onUpdateStudent(atualizado);
  };

  const abrirMensagemParceria = (st: Student, g?: Guardian) => {
    setParceriaMsgStudentId(st.id);
    setParceriaMsgTexto(mensagemParceria(g?.nome));
  };

  const marcarMensagemEnviada = (st: Student) => {
    if (onUpdateStudent) onUpdateStudent({ ...st, parceria: true, parceriaMensagemEm: hojeISO() });
  };

  const handleCopyContact = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedContact(text);
    setTimeout(() => setCopiedContact(null), 2500);
  };

  return (
    <div className="space-y-4" id="rematricula-workspace">
      {/* Header and Counters */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 shadow-2xs mr-1"
                title="Voltar para o Painel Principal"
              >
                <ArrowLeft size={14} />
                <span>Voltar ao Painel</span>
              </button>
            )}
            <h2 className="text-base font-bold text-slate-800 uppercase tracking-wider font-display">
              Lista de Trabalho de Rematrícula
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Gerencie o contato com pais, acompanhe acordos comerciais, salve observações e controle o status da rematrícula.
          </p>
        </div>
      </div>

      {/* Funnel indicators */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" id="rematricula-counters">
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg shadow-xs">
          <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Total Geral</span>
          <span className="text-xl font-bold text-slate-800">{total}</span>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg shadow-xs">
          <span className="text-[9px] font-bold text-emerald-700 uppercase tracking-wider block">Confirmadas</span>
          <span className="text-xl font-bold text-emerald-800">{confirmed}</span>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg shadow-xs">
          <span className="text-[9px] font-bold text-orange-600 uppercase tracking-wider block">Em Negociação</span>
          <span className="text-xl font-bold text-orange-700">{negotiating}</span>
        </div>
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg shadow-xs">
          <span className="text-[9px] font-bold text-rose-600 uppercase tracking-wider block">Pendentes</span>
          <span className="text-xl font-bold text-rose-700">{pending}</span>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3 rounded-lg border border-slate-200 shadow-xs">
        {/* Filter buttons */}
        <div className="flex gap-1 flex-wrap">
          {(['Todas', 'Confirmada', 'Em Negociação', 'Pendente'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                filterStatus === status
                  ? 'bg-orange-500 border-orange-500 text-white shadow-xs'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {status === 'Todas' ? 'Todas' : status}
            </button>
          ))}
        </div>

        {/* Right tools: Year Selector & Search */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Ano:</span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="text-xs px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 font-bold focus:outline-none cursor-pointer"
            >
              {availableYears.map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>

          <div className="relative min-w-[240px]">
            <Search size={13} className="absolute left-3 top-2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por aluno ou pai/mãe..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full text-xs pl-8 pr-3 py-1.5 rounded-md border border-slate-200 focus:border-slate-500 focus:outline-none bg-slate-50"
            />
          </div>
        </div>
      </div>

      {/* Filtros da Carta de Intenção — turma no ano seguinte, idade, envio e resposta */}
      <div className="flex flex-wrap items-end gap-3 bg-white p-3 rounded-lg border border-slate-200 shadow-xs text-xs">
        <div className="space-y-1">
          <label className="block text-[10px] font-bold text-slate-500 uppercase">Turma em {ANO_CARTA_INTENCAO}</label>
          <select
            value={filterTurmaProposta}
            onChange={(e) => setFilterTurmaProposta(e.target.value)}
            className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 font-semibold focus:outline-none cursor-pointer"
          >
            <option value="Todas">Todas as turmas</option>
            {turmasPropostasEmUso.map(t => (
              <option key={t.id} value={t.id}>{t.nome}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[10px] font-bold text-slate-500 uppercase">Idade em {ANO_CARTA_INTENCAO}</label>
          <div className="flex items-center gap-1">
            <input
              type="number" min="0" placeholder="Min"
              value={filterIdadeMin}
              onChange={(e) => setFilterIdadeMin(e.target.value)}
              className="w-16 px-2 py-1.5 rounded-md border border-slate-200 bg-slate-50 focus:outline-none"
            />
            <span className="text-slate-400">–</span>
            <input
              type="number" min="0" placeholder="Máx"
              value={filterIdadeMax}
              onChange={(e) => setFilterIdadeMax(e.target.value)}
              className="w-16 px-2 py-1.5 rounded-md border border-slate-200 bg-slate-50 focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="block text-[10px] font-bold text-slate-500 uppercase">Parceria</label>
          <select
            value={filterParceria}
            onChange={(e) => setFilterParceria(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 font-semibold focus:outline-none cursor-pointer"
          >
            <option value="Todas">Todas</option>
            <option value="Só parceria">🤝 Só parceria</option>
            <option value="Sem parceria">Sem parceria</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[10px] font-bold text-slate-500 uppercase">Carta enviada?</label>
          <select
            value={filterEnvio}
            onChange={(e) => setFilterEnvio(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 font-semibold focus:outline-none cursor-pointer"
          >
            <option value="Todas">Todas</option>
            <option value="Enviada">Já enviei</option>
            <option value="Não enviada">Ainda não enviei</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[10px] font-bold text-slate-500 uppercase">Resposta da família</label>
          <select
            value={filterResposta}
            onChange={(e) => setFilterResposta(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 font-semibold focus:outline-none cursor-pointer"
          >
            <option value="Todas">Todas</option>
            <option value="Confirmada">Confirmaram</option>
            <option value="Em Análise">Em análise</option>
            <option value="Não Renovará">Não renovam</option>
            <option value="Aguardando">Aguardando resposta</option>
          </select>
        </div>

        <label className="flex items-center gap-1.5 cursor-pointer select-none pb-1.5 ml-auto">
          <input
            type="checkbox"
            checked={agruparPorTurma}
            onChange={(e) => setAgruparPorTurma(e.target.checked)}
            className="w-3.5 h-3.5 cursor-pointer"
          />
          <span className="text-[11px] font-bold text-slate-600">Agrupar por turma de {ANO_CARTA_INTENCAO}</span>
        </label>
      </div>

      {/* Worklist Table */}
      <div className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden" id="rematricula-table-container">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-3">Estudante & Turma</th>
                <th className="p-3">Responsável Financeiro</th>
                <th className="p-3">Preço Base vs. Negociado</th>
                <th className="p-3">Anotações</th>
                <th className="p-3 text-center">Status & Ações Rápidas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-150 text-xs text-slate-700">
              {gruposPorTurma.map((grupo) => (
                <React.Fragment key={grupo.label || grupo.turma?.id || 'sem-turma'}>
                  {agruparPorTurma && (
                    <tr className="bg-brand-green-dark/5">
                      <td colSpan={5} className="px-3 py-1.5 text-[11px] font-extrabold text-brand-green-dark uppercase tracking-wide">
                        {grupo.turma ? `${grupo.turma.nome} (${grupo.turma.natureza})` : (grupo.label || 'Turma futura não definida')}
                        <span className="ml-2 font-mono font-bold text-slate-400">{grupo.itens.length} aluno(s)</span>
                      </td>
                    </tr>
                  )}
              {grupo.itens.map(({ enrollment, student, guardian, regularClass, activeContraturno, totalNegotiatedMonthly, hasRegPont, hasContPont, discRegPont, discContPont, totalPontDiscount, cartaInfo, isAlunoNovo }) => {
                if (!student) return null;
                const isEditingThisNotes = editingNotesStudentId === student.id;
                const cartaJaEnviada = cartaInfo && cartaInfo.estado !== 'nao_enviada';

                return (
                  <tr key={enrollment.id} className="hover:bg-slate-50/50 transition-colors">
                    {/* Student Column */}
                    <td className="p-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {cartaJaEnviada && (
                            <span className="text-emerald-600 shrink-0" title="Carta de Intenção já enviada">✔️</span>
                          )}
                          <span className="font-bold text-slate-800 text-xs">{student.nome}</span>
                          {isAlunoNovo && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-sky-100 text-sky-800 border border-sky-300 uppercase">
                              Novo(a)
                            </span>
                          )}
                          {student.parceria && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-violet-100 text-violet-800 border border-violet-300 uppercase" title="Família com parceria/troca de serviços: conversar pessoalmente antes da Carta">
                              🤝 Parceria
                            </span>
                          )}
                          {student.status === 'trancado' && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 uppercase">
                              Trancado
                            </span>
                          )}
                          {student.status === 'cancelado' && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-900 border border-rose-300 uppercase">
                              Cancelado
                            </span>
                          )}
                        </div>
                        <div className="flex gap-1.5 items-center">
                          <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold border ${
                            enrollment.turmaRegularId === 'sem_regular'
                              ? 'bg-amber-100 text-amber-900 border-amber-200'
                              : 'bg-slate-100 text-slate-800 border-slate-200'
                          }`}>
                            {enrollment.turmaRegularId === 'sem_regular' ? 'Somente Contraturno' : (regularClass?.nome || 'Nenhuma')}
                          </span>
                          {activeContraturno && (
                            <span className="text-[9px] bg-orange-50 text-orange-800 border border-orange-200 px-1.5 py-0.2 rounded font-semibold">
                              + Contraturno ({activeContraturno.natureza})
                            </span>
                          )}
                          {(hasRegPont || hasContPont) && (
                            <span className="text-[9px] bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.2 rounded font-semibold">
                              3% Pontualidade ({hasRegPont && hasContPont ? 'Geral' : (hasRegPont ? 'Regular' : 'Contraturno')})
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Financial Guardian Column */}
                    <td className="p-3">
                      {guardian ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1">
                            <span className="font-bold text-slate-850">{guardian.nome}</span>
                            <span className="text-[10px] text-slate-500 font-semibold">({guardian.parentesco})</span>
                          </div>
                          <div className="flex items-center gap-1 text-slate-500 font-mono text-[10px]">
                            <Phone size={11} className="text-slate-400" />
                            <span>{guardian.telefone || guardian.contato}</span>
                            <button
                              onClick={() => handleCopyContact(guardian.telefone || guardian.contato || '')}
                              className="p-0.5 hover:bg-slate-150 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                              title="Copiar contato"
                            >
                              <Copy size={10} />
                            </button>
                          </div>
                          {cartaInfo?.estado === 'aguardando' && (
                            <button
                              onClick={() => abrirWhatsAppLembrete(student, guardian)}
                              className="mt-1 text-[10px] font-bold px-1.5 py-1 rounded border bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200 cursor-pointer"
                              title="Abre o WhatsApp com um lembrete e o link da Carta"
                            >
                              🔔 Lembrar de responder
                            </button>
                          )}
                          {cartaInfo?.estado === 'em_analise' && (() => {
                            const baseCarta = getEnrollmentBaseDaCarta(student.id, enrollments);
                            return (
                              <div className="mt-1 p-2 rounded-md bg-amber-50 border border-amber-300 space-y-1.5">
                                <div className="text-[10px] font-extrabold text-amber-900 uppercase">⏳ Em análise — pediu conversa</div>
                                {baseCarta?.observacoesFamilia2027 && (
                                  <div className="text-[10px] text-slate-700 italic">“{baseCarta.observacoesFamilia2027}”</div>
                                )}
                                <div className="flex items-center gap-1 flex-wrap">
                                  <input
                                    type="date"
                                    value={baseCarta?.reuniaoData2027 || ''}
                                    onChange={(e) => salvarReuniao(student.id, 'reuniaoData2027', e.target.value)}
                                    className="px-1.5 py-1 rounded border border-amber-300 bg-white text-[10px]"
                                    title="Dia da reunião"
                                  />
                                  <input
                                    type="time"
                                    value={baseCarta?.reuniaoHora2027 || ''}
                                    onChange={(e) => salvarReuniao(student.id, 'reuniaoHora2027', e.target.value)}
                                    className="px-1.5 py-1 rounded border border-amber-300 bg-white text-[10px]"
                                    title="Horário da reunião"
                                  />
                                  <button
                                    onClick={() => abrirWhatsAppReuniao(student, guardian)}
                                    className="text-[10px] font-bold px-1.5 py-1 rounded border bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700 cursor-pointer"
                                  >
                                    💬 Chamar no WhatsApp
                                  </button>
                                </div>
                                {baseCarta?.reuniaoData2027 && (
                                  <div className="text-[10px] font-bold text-amber-900">
                                    📅 Reunião: {baseCarta.reuniaoData2027.split('-').reverse().join('/')}{baseCarta.reuniaoHora2027 ? ` às ${baseCarta.reuniaoHora2027}` : ''}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          {onUpdateStudent && (
                            <div className="flex items-center gap-1 flex-wrap pt-0.5">
                              <button
                                onClick={() => toggleParceria(student)}
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border cursor-pointer ${student.parceria ? 'bg-violet-600 text-white border-violet-700' : 'bg-white text-violet-700 border-violet-300 hover:bg-violet-50'}`}
                              >
                                {student.parceria ? '🤝 Parceria ✓' : '🤝 Marcar parceria'}
                              </button>
                              {student.parceria && (
                                <button
                                  onClick={() => abrirMensagemParceria(student, guardian)}
                                  className="text-[10px] font-bold px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 cursor-pointer"
                                >
                                  💬 Mensagem WhatsApp
                                </button>
                              )}
                              {student.parceria && student.parceriaMensagemEm && (
                                <span className="text-[9px] text-slate-500 font-semibold">enviada em {student.parceriaMensagemEm.split('-').reverse().slice(0, 2).join('/')}</span>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">Não cadastrado</span>
                      )}
                    </td>

                    {/* Price Comparison Column */}
                    <td className="p-3">
                      {editingDiscountId === enrollment.id ? (
                        <div className="space-y-2 p-2 bg-slate-50 border border-slate-200 rounded-md max-w-[200px]" id={`discount-editor-${enrollment.id}`}>
                          <div className="space-y-1">
                            <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Desc. Regular (R$)</label>
                            <input
                              type="number"
                              min="0"
                              max={enrollment.valorRegularOriginal}
                              value={tempDiscountRegular}
                              onChange={(e) => setTempDiscountRegular(Number(e.target.value))}
                              className="w-full text-xs font-mono px-2 py-0.5 border border-slate-200 rounded bg-white"
                            />
                          </div>

                          {activeContraturno && (
                            <div className="space-y-1">
                              <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block">Desc. Contraturno (R$)</label>
                              <input
                                type="number"
                                min="0"
                                value={tempDiscountContraturno}
                                onChange={(e) => setTempDiscountContraturno(Number(e.target.value))}
                                className="w-full text-xs font-mono px-2 py-0.5 border border-slate-200 rounded bg-white"
                              />
                            </div>
                          )}

                          <div className="flex justify-end gap-1.5 pt-1">
                            <button
                              onClick={() => setEditingDiscountId(null)}
                              className="p-1 text-slate-400 hover:text-slate-600 rounded bg-white border border-slate-200 cursor-pointer"
                              title="Cancelar"
                            >
                              <X size={10} />
                            </button>
                            <button
                              onClick={() => {
                                onUpdateEnrollmentDiscounts(student.id, tempDiscountRegular, tempDiscountContraturno);
                                setEditingDiscountId(null);
                              }}
                              className="p-1 bg-emerald-500 text-white rounded hover:bg-emerald-600 cursor-pointer"
                              title="Salvar"
                            >
                              <Check size={10} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-0.5 group">
                          <div className="flex justify-between max-w-[150px] text-[10px] text-slate-400">
                            <span>Base Regular:</span>
                            <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(enrollment.valorRegularOriginal)}</span>
                          </div>
                          {enrollment.descontoMensal > 0 && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-rose-500">
                              <span>Desc. Regular:</span>
                              <span>-{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(enrollment.descontoMensal)}</span>
                            </div>
                          )}
                          {activeContraturno && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-slate-400">
                              <span>Base Contraturno:</span>
                              <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                                getContraturnoPriceDynamic(activeContraturno.diasSemana.length, activeContraturno.periodo, contraturnoPrices)
                              )}</span>
                            </div>
                          )}
                          {activeContraturno && (enrollment.descontoContraturno || 0) > 0 && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-rose-500">
                              <span>Desc. Contraturno:</span>
                              <span>-{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(enrollment.descontoContraturno || 0)}</span>
                            </div>
                          )}
                          {enrollment.adicionarLanche && regularClass?.natureza === 'Fundamental' && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-orange-600 font-medium">
                              <span>Adicional Lanche:</span>
                              <span>{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(enrollment.valorLanche || 0)}</span>
                            </div>
                          )}
                          {enrollment.adicionarAlmoco && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-amber-700 font-medium">
                              <span>Adicional Almoço:</span>
                              <span>+{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(enrollment.valorAlmoco || 0)}</span>
                            </div>
                          )}
                          {discRegPont > 0 && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-blue-500 font-medium">
                              <span>Pontual. Regular (3%):</span>
                              <span>-{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(discRegPont)}</span>
                            </div>
                          )}
                          {discContPont > 0 && (
                            <div className="flex justify-between max-w-[150px] text-[10px] text-blue-500 font-medium">
                              <span>Pontual. Contraturno (3%):</span>
                              <span>-{new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(discContPont)}</span>
                            </div>
                          )}
                          <div className="flex justify-between items-center max-w-[150px] font-bold text-slate-900 text-xs">
                            <span>{totalPontDiscount > 0 ? 'Líquido Pontual:' : 'Total Mensal:'}</span>
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-slate-900">
                                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
                                  totalNegotiatedMonthly - totalPontDiscount
                                )}
                              </span>
                              <button
                                onClick={() => {
                                  setEditingDiscountId(enrollment.id);
                                  setTempDiscountRegular(enrollment.descontoMensal);
                                  setTempDiscountContraturno(enrollment.descontoContraturno || 0);
                                }}
                                className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-700 transition-all cursor-pointer"
                                title="Editar descontos"
                              >
                                <Edit2 size={10} />
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Annotations Column */}
                    <td className="p-3 max-w-[250px]">
                      {isEditingThisNotes ? (
                        <div className="flex gap-1.5 items-center">
                          <textarea
                            value={tempNotesValue}
                            onChange={(e) => setTempNotesValue(e.target.value)}
                            className="w-full border border-slate-200 rounded-md p-1.5 text-xs focus:border-slate-500 focus:outline-none bg-white"
                            rows={2}
                          />
                          <button
                            onClick={() => handleSaveNotes(student.id)}
                            className="p-1.5 bg-orange-500 text-white rounded-md hover:bg-orange-600 transition-colors cursor-pointer"
                            title="Salvar anotação"
                          >
                            <Save size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="group flex items-start gap-1.5">
                          <p className="text-slate-600 line-clamp-2 text-xs">
                            {enrollment.anotacoes || <span className="text-slate-400 italic">Nenhuma anotação registrada.</span>}
                          </p>
                          <button
                            onClick={() => handleStartEditingNotes(student.id, enrollment.anotacoes)}
                            className="p-0.5 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
                            title="Editar anotação"
                          >
                            <Edit2 size={12} />
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Action & Status Column */}
                    <td className="p-3">
                      <div className="flex flex-col items-center gap-1.5">
                        {/* Status badge */}
                        <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide ${
                          enrollment.statusNegociacao === 'Confirmada' ? 'bg-emerald-100 text-emerald-800' :
                          enrollment.statusNegociacao === 'Em Negociação' ? 'bg-orange-100 text-orange-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {enrollment.statusNegociacao}
                        </span>

                        {/* Quick toggle bar */}
                        <div className="flex border border-slate-200 rounded-md overflow-hidden shrink-0">
                          {(['Pendente', 'Em Negociação', 'Confirmada'] as const).map(st => {
                            const active = enrollment.statusNegociacao === st;
                            return (
                              <button
                                key={st}
                                onClick={() => onUpdateEnrollmentStatus(student.id, st)}
                                className={`px-2 py-1 text-[9px] font-bold transition-colors cursor-pointer ${
                                  active 
                                    ? st === 'Confirmada' ? 'bg-emerald-600 text-white' : st === 'Em Negociação' ? 'bg-orange-500 text-white' : 'bg-rose-500 text-white'
                                    : 'bg-white hover:bg-slate-50 text-slate-500'
                                }`}
                                title={`Mudar para ${st}`}
                              >
                                {st === 'Em Negociação' ? 'Negociando' : st === 'Confirmada' ? 'Confirmar' : 'Pendente'}
                              </button>
                            );
                          })}
                        </div>

                        {/* "Quase": não é perda, mas sai da turma e dos totais do ano */}
                        {onSaveEnrollment && enrollment.statusNegociacao !== 'Cancelada' && (
                          <button type="button"
                            onClick={() => onSaveEnrollment({ ...enrollment, quaseMatricula: !enrollment.quaseMatricula }, false)}
                            title={enrollment.quaseMatricula ? 'Tirar de quase perdido e voltar a ocupar vaga na turma' : 'Marcar como quase perdido: continua no total, mas sai da turma (libera a vaga)'}
                            className={`px-2.5 py-1 text-[10px] font-bold rounded-md border cursor-pointer ${enrollment.quaseMatricula ? 'bg-amber-100 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-500 hover:border-amber-300 hover:text-amber-700'}`}>
                            {enrollment.quaseMatricula ? '🤏 Quase perdido ✓ (fora das turmas)' : '🤏 Marcar quase perdido'}
                          </button>
                        )}

                        {/* Desconto de 50% na mensalidade de janeiro (página das famílias) */}
                        {(() => {
                          const baseD = getEnrollmentBaseDaCarta(student.id, enrollments);
                          if (!baseD) return null;
                          const pct = percentualDescontoJaneiro(baseD);
                          const tem = pct > 0;
                          return (
                            <button type="button" onClick={() => alternarDescontoJaneiro(student.id)}
                              title="Desconto na mensalidade de janeiro. Clique para alternar entre 50% e sem desconto. Outro percentual: aba Contratos, na ficha do aluno."
                              className={`mt-1 px-2.5 py-1 text-[10px] font-bold rounded-md border cursor-pointer ${tem ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-rose-50 border-rose-300 text-rose-800'}`}>
                              {tem ? `✓ Desconto ${String(pct).replace('.', ',')}% jan` : '✗ Sem desconto jan'}
                            </button>
                          );
                        })()}

                        {/* Carta de Intenção 2027 Button */}
                        <button
                          type="button"
                          onClick={() => setActiveCartaStudentId(student.id)}
                          className="mt-1 px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold rounded-md flex items-center gap-1 transition-all cursor-pointer shadow-2xs"
                          title="Abrir e Preencher Carta de Intenção de Rematrícula 2027"
                        >
                          <FileText size={12} />
                          Carta de Intenção {ANO_CARTA_INTENCAO}
                        </button>
                        {(() => {
                          // Mesmo estado usado no Painel e na Ficha do Aluno
                          const carta = cartaInfo!;
                          const dataEnvio = carta.enviadaEm
                            ? new Date(carta.enviadaEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
                            : '';
                          const chip: Record<string, { txt: string; cls: string }> = {
                            nao_enviada: { txt: 'não enviada', cls: 'bg-slate-100 text-slate-500' },
                            aguardando: { txt: `enviada ${dataEnvio} · aguardando`, cls: 'bg-sky-50 text-sky-700' },
                            confirmada: { txt: 'família confirmou', cls: 'bg-emerald-50 text-emerald-700' },
                            em_analise: { txt: 'em análise', cls: 'bg-amber-50 text-amber-700' },
                            nao_renova: { txt: 'não renova', cls: 'bg-rose-50 text-rose-700' },
                          };
                          const c = chip[carta.estado];
                          return (
                            <span className={`mt-1 inline-block text-[9px] font-bold px-2 py-0.5 rounded-full ${c.cls}`}>
                              {c.txt}
                            </span>
                          );
                        })()}
                      </div>
                    </td>
                  </tr>
                );
              })}
                </React.Fragment>
              ))}
              {filteredData.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-slate-400 font-semibold">
                    Nenhuma rematrícula corresponde aos filtros de busca aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {copiedContact && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2.5 border border-slate-700"
          >
            <Check size={14} className="text-emerald-400" />
            <span>Contato <strong>{copiedContact}</strong> copiado com sucesso!</span>
          </motion.div>
        )}

        {parceriaMsgStudentId && (() => {
          const st = students.find(s => s.id === parceriaMsgStudentId);
          if (!st) return null;
          const gd = guardians.find(g => g.alunoId === st.id && g.financeiro);
          const tel = (gd?.telefone || gd?.contato || '').replace(/\D/g, '');
          const numero = tel.startsWith('55') && tel.length > 11 ? tel : `55${tel}`;
          return (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-3"
            >
              <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-slate-800 text-sm">🤝 Mensagem de parceria</h3>
                    <p className="text-[11px] text-slate-500">{st.nome} — {gd?.nome || 'sem responsável financeiro'}{gd ? ` · ${gd.telefone || gd.contato || 'sem telefone'}` : ''}</p>
                  </div>
                  <button onClick={() => setParceriaMsgStudentId(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"><X size={16} /></button>
                </div>
                <textarea
                  value={parceriaMsgTexto}
                  onChange={(e) => setParceriaMsgTexto(e.target.value)}
                  rows={12}
                  className="w-full text-xs p-2 rounded-md border border-slate-200 bg-slate-50 focus:outline-none"
                />
                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={() => { navigator.clipboard.writeText(parceriaMsgTexto); marcarMensagemEnviada(st); setCopiedContact('mensagem'); setTimeout(() => setCopiedContact(null), 2000); }}
                    className="px-3 py-1.5 rounded-md border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >Copiar</button>
                  <button
                    disabled={tel.length < 8}
                    onClick={() => { marcarMensagemEnviada(st); window.open(`https://wa.me/${numero}?text=${encodeURIComponent(parceriaMsgTexto)}`, '_blank'); }}
                    className="px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
                  >Abrir no WhatsApp</button>
                </div>
                <p className="text-[10px] text-slate-500">Ao copiar ou abrir o WhatsApp, o sistema registra a data do envio. A Carta de Intenção só vai depois da conversa.</p>
              </div>
            </motion.div>
          );
        })()}

        {activeCartaStudentId && (() => {
          const st = students.find(s => s.id === activeCartaStudentId);
          if (!st) return null;
          const gd = guardians.find(g => g.alunoId === st.id && g.financeiro);
          // Mesma matrícula-base que a Ficha do Aluno e a página dos pais usam
          const en = getEnrollmentBaseDaCarta(st.id, enrollments);
          const ct = contraturnos.find(c => c.alunoId === st.id && c.dataFim === null);

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-start justify-center p-2 sm:p-4 overflow-y-auto"
            >
              <div className="w-full max-w-4xl my-2 sm:my-6 relative">
                {st.parceria && (
                  <div className="mb-2 p-2.5 rounded-lg bg-violet-100 border border-violet-300 text-violet-900 text-xs font-bold">
                    🤝 Família com parceria/troca de serviços — negocie pessoalmente antes de enviar o link da Carta.
                  </div>
                )}
                <CartaIntencaoForm
                  student={st}
                  guardian={gd}
                  enrollment={en}
                  activeContraturno={ct}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  onSave={(updatedEn, logMov) => (onSaveEnrollment ? onSaveEnrollment(updatedEn, logMov) : undefined)}
                  onClose={() => setActiveCartaStudentId(null)}
                />
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
