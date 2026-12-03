import React, { useState, useEffect, useRef } from 'react';
import { Student, Guardian, Enrollment, ContraturnoSegment, RegularClass, ContraturnoPrice } from '../types';
import { calculateAgeAtCutoff, getRegularClassForAgeDynamic, getContraturnoPriceDynamic, REGULAR_CLASSES, getNextYearClass, normalizeClassId, valorComPontualidade, DIA_VENCIMENTO_PADRAO, getNovidades2027, SOMENTE_CONTRATURNO_CLASS } from '../data';
import { auth } from '../firebase';
import { FileText, Save, Printer, Share2, MessageCircle, Calendar, Clock, DollarSign, UserCheck, AlertCircle, CheckCircle, HelpCircle, XCircle, Edit3, ArrowRight, ShieldCheck, Sparkles, Check, ChevronDown, Link2, ExternalLink, Utensils } from 'lucide-react';

interface CartaIntencaoFormProps {
  student: Student;
  guardian?: Guardian;
  enrollment?: Enrollment;
  activeContraturno?: ContraturnoSegment;
  classPrices: RegularClass[];
  contraturnoPrices: ContraturnoPrice[];
  onSave: (updatedEnrollment: Enrollment, logMovement?: boolean, manterAberto?: boolean) => void | Promise<void>;
  onClose?: () => void;
  onOpenParentPortal?: (studentId: string) => void;
}

const WEEKDAYS: Array<{ id: 'Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex'; label: string; full: string }> = [
  { id: 'Seg', label: 'Seg', full: 'Segunda-feira' },
  { id: 'Ter', label: 'Ter', full: 'Terça-feira' },
  { id: 'Qua', label: 'Qua', full: 'Quarta-feira' },
  { id: 'Qui', label: 'Qui', full: 'Quinta-feira' },
  { id: 'Sex', label: 'Sex', full: 'Sexta-feira' },
];

const EXIT_TIMES = ['15:30', '17:30'] as const;

export default function CartaIntencaoForm({
  student,
  guardian,
  enrollment,
  activeContraturno,
  classPrices,
  contraturnoPrices,
  onSave,
  onClose,
  onOpenParentPortal
}: CartaIntencaoFormProps) {
  // Age in 2026 vs 2027
  const age2026 = calculateAgeAtCutoff(student.nascimento, 2026);
  const age2027 = calculateAgeAtCutoff(student.nascimento, 2027);

  // Sem nenhuma matrícula anterior registrada, é um aluno novo — a carta
  // então é de "Intenção de Matrícula", não de "Rematrícula".
  const isNewStudent = !enrollment || enrollment.ano >= 2027;
  const cartaTitulo = isNewStudent ? 'Carta de Matrícula' : 'Carta de Intenção de Rematrícula';

  // Turma atual (2026) real do aluno — usa a matrícula de verdade dele
  // (enrollment.turmaRegularId), NÃO recalcula pela idade. Recalcular pela
  // idade aqui era o mesmo bug de sempre: mostrava uma turma "ideal por
  // idade" diferente da turma em que o aluno está matriculado de fato,
  // sempre que o aniversário dele não bate com o corte padrão. Só cai pra
  // idade se não tiver matrícula 2026 registrada (aluno realmente novo).
  const class2026FromEnrollment = enrollment && enrollment.turmaRegularId && enrollment.turmaRegularId !== 'sem_regular'
    ? (classPrices.find(c => (c.ano || 2026) === 2026 && normalizeClassId(c.id) === normalizeClassId(enrollment.turmaRegularId))
      || classPrices.find(c => normalizeClassId(c.id) === normalizeClassId(enrollment.turmaRegularId))
      || REGULAR_CLASSES.find(rc => normalizeClassId(rc.id) === normalizeClassId(enrollment.turmaRegularId)))
    : undefined;
  const class2026 = class2026FromEnrollment || getRegularClassForAgeDynamic(age2026, classPrices, 2026);
  // Prioriza avançar 1 série a partir da turma atual (2026) do aluno — só
  // cai pra cálculo puro por idade se ele for realmente novo (sem matrícula
  // anterior) ou a série seguinte não existir na tabela de 2027.
  // null = já estava na última turma (Benjoí) e conclui o Fundamental em
  // 2026 — não tem Carta de Intenção pra 2027. Usa class2026 como valor de
  // reserva só pra não quebrar os cálculos abaixo; a tela real mostra um
  // aviso de conclusão em vez do formulário nesse caso (ver o return mais
  // adiante), então esse valor de reserva nunca chega a aparecer pro usuário.
  const suggestedClass2027Raw = getNextYearClass(student, enrollment, classPrices, 2027);
  const alunoConcluiFundamental = suggestedClass2027Raw === null;
  const suggestedClass2027 = suggestedClass2027Raw || class2026;

  // 2026 Current Financial State
  const currentRegularVal = enrollment?.valorFinalRegular || class2026.valorMensal;
  const currentContVal = activeContraturno?.valorMensal || 0;
  const currentLancheVal = (enrollment?.adicionarLanche && class2026.natureza === 'Fundamental') ? (enrollment.valorLanche || 0) : 0;
  const currentAlmocoVal = enrollment?.adicionarAlmoco ? (enrollment.valorAlmoco || 0) : 0;
  const currentTotal = currentRegularVal + currentContVal + currentLancheVal + currentAlmocoVal;

  // Nome da turma 2026 que aparece na Carta. Por padrão é o da turma
  // cadastrada; a equipe pode trocar só o texto (ex.: criança cadastrada
  // como Mirim 1 que de fato está no Melaço, pagando o valor da Mirim).
  const [turmaNomeCarta2026, setTurmaNomeCarta2026] = useState<string>(() => enrollment?.turmaNomeCarta2026 || '');
  const [editandoNomeTurma2026, setEditandoNomeTurma2026] = useState(false);
  const nomeTurma2026 = turmaNomeCarta2026.trim() || class2026.nome;

  const [turmaPropostaId2027, setTurmaPropostaId2027] = useState<string>(() => {
    return enrollment?.turmaPropostaId2027 || suggestedClass2027.id;
  });

  // Selected Class details for 2027 from pricing table. "sem_regular" nunca
  // deve cair no suggestedClass2027 de fallback (que pode ser uma turma
  // regular de verdade, se a equipe estiver TROCANDO de regular pra Somente
  // Contraturno) — tem que resolver sempre pro valor zerado certo.
  const selectedClass2027Details = turmaPropostaId2027 === 'sem_regular'
    ? SOMENTE_CONTRATURNO_CLASS
    : (classPrices.find(c => c.id === turmaPropostaId2027 && (c.ano || 2026) === 2027)
      || classPrices.find(c => c.id === turmaPropostaId2027)
      || suggestedClass2027);

  const valorTabelaRegular2027 = selectedClass2027Details.valorMensal;

  // Discount / Negotiation state for 2027 — pode ser em R$ (valor fixo) ou % (percentual sobre a tabela)
  const [tipoDescontoRegular2027, setTipoDescontoRegular2027] = useState<'reais' | 'porcentagem'>('reais');
  const [descontoRegular2027, setDescontoRegular2027] = useState<number>(() => {
    if (enrollment?.valorProposto2027 !== undefined) {
      return Math.max(0, valorTabelaRegular2027 - enrollment.valorProposto2027);
    }
    return enrollment?.descontoMensal || 0;
  });

  // State for 2027 Custom Final Proposed Price
  const [valorProposto2027, setValorProposto2027] = useState<number>(() => {
    if (enrollment?.valorProposto2027 !== undefined) return enrollment.valorProposto2027;
    const disc = enrollment?.descontoMensal || 0;
    return Math.max(0, valorTabelaRegular2027 - disc);
  });

  const [contraturnoDesejado, setContraturnoDesejado] = useState<boolean>(() => {
    if (enrollment?.contraturnoDesejado2027 !== undefined) return enrollment.contraturnoDesejado2027;
    return !!activeContraturno || (enrollment?.diasContraturno2027 && enrollment.diasContraturno2027.length > 0);
  });

  const [diasContraturno, setDiasContraturno] = useState<Array<'Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex'>>(() => {
    if (enrollment?.diasContraturno2027 && enrollment.diasContraturno2027.length > 0) {
      return enrollment.diasContraturno2027;
    }
    if (activeContraturno?.diasSemana) {
      return activeContraturno.diasSemana;
    }
    return ['Seg', 'Ter', 'Qua']; // Default 3 days
  });

  const [horarioSaida, setHorarioSaida] = useState<'15:30' | '17:30'>(() => {
    if (enrollment?.horarioSaida2027 === '15:30' || enrollment?.horarioSaida2027 === '17:30') {
      return enrollment.horarioSaida2027;
    }
    if (enrollment?.periodoContraturno2027 === 'Parcial' || activeContraturno?.periodo === 'Parcial') {
      return '15:30';
    }
    return '17:30';
  });

  const periodoContraturno: 'Parcial' | 'Completo' = horarioSaida === '17:30' ? 'Completo' : 'Parcial';

  // Calculate 2027 Contraturno Tabela Price dynamically
  const frequencia = contraturnoDesejado ? diasContraturno.length : 0;
  const valorContraturnoTabela2027 = contraturnoDesejado ? getContraturnoPriceDynamic(frequencia, periodoContraturno, contraturnoPrices, 2027) : 0;

  // Desconto / Negociação do Contraturno para 2027 — mesmo esquema R$/% do
  // regular (desconto ↔ valor final sincronizados), independente dele.
  const [tipoDescontoContraturno2027, setTipoDescontoContraturno2027] = useState<'reais' | 'porcentagem'>('reais');
  const [descontoContraturno2027, setDescontoContraturno2027] = useState<number>(() => {
    if (enrollment?.valorContraturnoProposto2027 !== undefined) {
      return Math.max(0, valorContraturnoTabela2027 - enrollment.valorContraturnoProposto2027);
    }
    return 0;
  });
  const [valorContraturnoProposto2027, setValorContraturnoProposto2027] = useState<number>(() => {
    if (enrollment?.valorContraturnoProposto2027 !== undefined) return enrollment.valorContraturnoProposto2027;
    return valorContraturnoTabela2027;
  });

  // Quando a tabela do contraturno muda (trocou dias/horário/ligou-desligou),
  // mantém o PERCENTUAL de desconto que estava valendo e recalcula o valor.
  const tabelaAnteriorContraturno = useRef<number>(valorContraturnoTabela2027);
  const valorAtualContraturno = useRef<number>(valorContraturnoProposto2027);
  valorAtualContraturno.current = valorContraturnoProposto2027;
  useEffect(() => {
    const anterior = tabelaAnteriorContraturno.current;
    tabelaAnteriorContraturno.current = valorContraturnoTabela2027;
    if (anterior === valorContraturnoTabela2027) return;
    const pct = anterior > 0
      ? Math.min(1, Math.max(0, (anterior - valorAtualContraturno.current) / anterior))
      : 0;
    const novoValor = Math.round(valorContraturnoTabela2027 * (1 - pct) * 100) / 100;
    const novoDescontoReais = Math.max(0, valorContraturnoTabela2027 - novoValor);
    setValorContraturnoProposto2027(novoValor);
    setDescontoContraturno2027(
      tipoDescontoContraturno2027 === 'porcentagem'
        ? Number((pct * 100).toFixed(2))
        : Number(novoDescontoReais.toFixed(2))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valorContraturnoTabela2027]);

  const [adicionarLanche, setAdicionarLanche] = useState<boolean>(() => {
    if (enrollment?.adicionarLanche2027 !== undefined) return enrollment.adicionarLanche2027;
    return enrollment?.adicionarLanche || false;
  });

  const [valorLanche2027, setValorLanche2027] = useState<number>(() => {
    if (enrollment?.valorLanche2027 !== undefined) return enrollment.valorLanche2027;
    if (enrollment?.valorLanche !== undefined) return enrollment.valorLanche;
    return 250;
  });

  const [adicionarAlmoco, setAdicionarAlmoco] = useState<boolean>(() => {
    if (enrollment?.adicionarAlmoco2027 !== undefined) return enrollment.adicionarAlmoco2027;
    return enrollment?.adicionarAlmoco || false;
  });

  const [valorAlmoco2027, setValorAlmoco2027] = useState<number>(() => {
    if (enrollment?.valorAlmoco2027 !== undefined) return enrollment.valorAlmoco2027;
    if (enrollment?.valorAlmoco !== undefined) return enrollment.valorAlmoco;
    return 500;
  });

  const [diaVencimento, setDiaVencimento] = useState<'01' | '05' | '10' | '15' | '20'>(() => {
    return enrollment?.diaVencimento2027 || '05';
  });

  // Desconto por Pontualidade — 3% fixo, só sobre a mensalidade REGULAR
  // (nunca contraturno). É a equipe quem decide oferecer ou não; se não
  // marcar aqui, a família nunca vê nem pode escolher essa opção.
  const [descontoPontualidadeAtivo, setDescontoPontualidadeAtivo] = useState<boolean>(() => {
    return enrollment?.descontoPontualidadeAtivo2027 || false;
  });

  const [statusIntencao, setStatusIntencao] = useState<'Pendente' | 'Confirmada' | 'Em Análise' | 'Não Renovará'>(() => {
    return enrollment?.statusIntencao2027 || 'Pendente';
  });

  const [observacoesFamilia, setObservacoesFamilia] = useState<string>(() => {
    return enrollment?.observacoesFamilia2027 || '';
  });

  const [isCopied, setIsCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState(false);

  // Controle de envio: guarda quando a equipe copiou o link / enviou no WhatsApp,
  // pra saber (no Painel, na Lista de Trabalho e na Ficha) quem já recebeu a carta.
  const [cartaEnviadaEm, setCartaEnviadaEm] = useState<string | undefined>(enrollment?.cartaEnviadaEm2027);

  const formatarEnvio = (iso?: string) =>
    iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';

  const parentUrl = `${window.location.origin}${window.location.pathname}?alunoId=${student.id}`;

  const handleCopyLink = () => {
    marcarEnvioESalvar();
    navigator.clipboard.writeText(parentUrl);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2500);
  };

  // Toggle Weekday
  const toggleWeekday = (day: 'Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex') => {
    setDiasContraturno(prev => {
      if (prev.includes(day)) {
        return prev.filter(d => d !== day);
      } else {
        return [...prev, day];
      }
    });
  };

  // Lanche (Ensino Regular) and Almoco (Alimentação na escola apenas para quem NÃO faz Contraturno)
  const lanchePrice2027 = adicionarLanche ? valorLanche2027 : 0;
  const almocoPrice2027 = (!contraturnoDesejado && adicionarAlmoco) ? valorAlmoco2027 : 0;

  // Total 2027 Estimated
  const total2027 = Number(valorProposto2027 || 0) + Number(valorContraturnoProposto2027 || 0) + lanchePrice2027 + almocoPrice2027;

  // Salva a carta. novoEnvio: undefined = mantém o controle de envio como está;
  // string = registra novo envio; null = desmarca o envio.
  const salvar = (novoEnvio?: string | null, logMovimento: boolean = true, manterAberto: boolean = false): Promise<void> => {
    if (!enrollment) return Promise.resolve();
    const enviadaEm = novoEnvio === undefined ? cartaEnviadaEm : (novoEnvio || undefined);

    // Sync negotiation status
    let mappedStatus: Enrollment['statusNegociacao'] = enrollment.statusNegociacao;
    if (statusIntencao === 'Confirmada') mappedStatus = 'Confirmada';
    else if (statusIntencao === 'Em Análise') mappedStatus = 'Em Negociação';
    else if (statusIntencao === 'Não Renovará') mappedStatus = 'Cancelada';

    const updated: Enrollment = {
      ...enrollment,
      // As regras de segurança do Firestore EXIGEM que esses 4 campos estejam
      // sempre presentes e com o tipo certo. Se algum vier undefined (comum em
      // matrícula antiga/importada, que pode não ter todos preenchidos), o
      // Firestore ignora silenciosamente esse campo undefined na gravação — e
      // a gravação inteira é REJEITADA sem nenhum aviso claro no app, porque
      // deixa de ter esse campo. Garantir um valor aqui evita essa rejeição.
      id: enrollment.id,
      alunoId: enrollment.alunoId,
      ano: enrollment.ano,
      turmaRegularId: enrollment.turmaRegularId || 'sem_regular',
      valorRegularOriginal: Number(enrollment.valorRegularOriginal ?? enrollment.valorFinalRegular ?? 0),
      descontoMensal: Number(enrollment.descontoMensal ?? 0),
      valorFinalRegular: Number(enrollment.valorFinalRegular ?? enrollment.valorRegularOriginal ?? 0),
      statusNegociacao: mappedStatus,
      valorProposto2027: Number(valorProposto2027),
      valorContraturnoProposto2027: contraturnoDesejado ? Number(valorContraturnoProposto2027) : undefined,
      turmaPropostaId2027,
      turmaNomeCarta2026: turmaNomeCarta2026.trim() && turmaNomeCarta2026.trim() !== class2026.nome ? turmaNomeCarta2026.trim() : '',
      // Aluno novo: a matrícula de 2027 é a própria matrícula dele, então trocar a turma na Carta
      // (ex.: criança adiantada na escola anterior) troca a turma da matrícula e do contrato.
      ...(isNewStudent && enrollment.ano === 2027 && turmaPropostaId2027 !== 'sem_regular'
        && normalizeClassId(turmaPropostaId2027) !== normalizeClassId(enrollment.turmaRegularId)
        ? {
            turmaRegularId: turmaPropostaId2027,
            valorRegularOriginal: valorTabelaRegular2027,
            descontoMensal: Math.max(0, valorTabelaRegular2027 - Number(valorProposto2027)),
            valorFinalRegular: Number(valorProposto2027),
            turmaDefinidaManualmente: true,
          }
        : {}),
      contraturnoDesejado2027: contraturnoDesejado,
      diasContraturno2027: contraturnoDesejado ? diasContraturno : [],
      horarioSaida2027: horarioSaida,
      periodoContraturno2027: periodoContraturno,
      adicionarLanche2027: adicionarLanche,
      valorLanche2027: valorLanche2027,
      adicionarAlmoco2027: contraturnoDesejado ? false : adicionarAlmoco,
      valorAlmoco2027: valorAlmoco2027,
      diaVencimento2027: diaVencimento,
      descontoPontualidadeAtivo2027: descontoPontualidadeAtivo,
      statusIntencao2027: statusIntencao,
      cartaEnviadaEm2027: enviadaEm,
      observacoesFamilia2027: observacoesFamilia,
      dataIntencao2027: new Date().toISOString().split('T')[0]
    };

    const gravacao = onSave(updated, logMovimento, manterAberto);
    // Espera o resultado DE VERDADE do banco — nunca declara "falhou" só
    // porque está demorando (numa internet mais lenta, salvar pode legitimamente
    // levar mais tempo, e a gravação pode terminar dando certo mesmo assim).
    // O indicador "salvo" só acende quando o banco confirma de verdade, e o
    // de erro só quando o banco realmente responde com um erro.
    const promessa = Promise.resolve(gravacao);
    setSaveError(false);
    promessa.then(() => {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    }).catch(() => {
      setSaveError(true);
      setTimeout(() => setSaveError(false), 6000);
    });
    return promessa;
  };

  // Botão "Salvar Intenção no Sistema": salva sem mexer no controle de envio
  const handleSaveForm = () => { void salvar().catch(() => {}); };

  // Testar a visão dos pais: a tela deles lê do BANCO, então salva antes de abrir
  // e ESPERA o banco confirmar a gravação (antes abria após um tempo fixo e, se a
  // gravação demorasse mais, os pais viam o valor antigo/cheio). Mantém a carta
  // aberta pra dar pra ajustar e testar de novo, e não gera lançamento financeiro.
  const abrirVisaoDosPais = async () => {
    if (onOpenParentPortal) {
      await salvar(undefined, false, true).catch(() => {});
      onOpenParentPortal(student.id);
      return;
    }
    // Abre a aba na hora (evita bloqueio de pop-up) e só carrega a página dos
    // pais depois que o banco confirmar a gravação.
    const aba = window.open('', '_blank');
    const escreverNaAba = (html: string) => {
      try {
        aba?.document.open();
        aba?.document.write(`<p style="font-family:sans-serif;padding:24px;color:#334155;line-height:1.5">${html}</p>`);
        aba?.document.close();
      } catch { /* ignora */ }
    };
    escreverNaAba('Salvando a carta e abrindo a visão dos pais…');
    // Loga JÁ, no instante do clique — não só depois de 20s — pra confirmar
    // que o código rodou e a gravação começou. O console.error abaixo aparece
    // SEMPRE na aba de onde você clicou (a da Ficha do Aluno/Lista de
    // Trabalho) — NUNCA nesta aba nova que só tem esse texto na tela, porque
    // essa aba não roda nenhum código.
    // eslint-disable-next-line no-console
    console.log('[Carta de Intenção] Iniciando gravação no Firestore para', student.nome, '— aguardando resposta...');
    let jaResolveu = false;
    const avisoTravado = setTimeout(() => {
      if (jaResolveu) return;
      // eslint-disable-next-line no-console
      console.error('[Carta de Intenção] Gravação no Firestore não respondeu em 20s (nem sucesso, nem erro).');
      escreverNaAba('<strong>A gravação não respondeu em 20 segundos</strong> — nem confirmou, nem deu erro.<br/><br/><strong>Feche esta aba</strong> e volte pra aba de onde você clicou (a da Ficha do Aluno). Abra o Console do navegador lá (tecla F12 → aba "Console") — é lá, NÃO nesta aba em branco, que aparece a mensagem técnica. Procure uma linha em vermelho começando com "Firestore Error" ou "[Carta de Intenção]" e me envie o que aparecer.');
    }, 20000);
    try {
      await salvar(undefined, false, true);
      jaResolveu = true;
      clearTimeout(avisoTravado);
      // eslint-disable-next-line no-console
      console.log('[Carta de Intenção] Gravação confirmada pelo Firestore — abrindo visão dos pais.');
      if (aba && !aba.closed) aba.location.href = parentUrl;
      else window.open(parentUrl, '_blank');
    } catch (erro) {
      jaResolveu = true;
      clearTimeout(avisoTravado);
      // eslint-disable-next-line no-console
      console.error('[Carta de Intenção] Erro ao gravar no Firestore:', erro);
      escreverNaAba('<strong>Não foi possível gravar a carta no banco de dados.</strong><br/><br/><strong>Feche esta aba</strong> e volte pra aba de onde você clicou (a da Ficha do Aluno). Abra o Console do navegador lá (tecla F12 → aba "Console") — é lá, NÃO nesta aba em branco, que aparece a mensagem técnica. Procure uma linha em vermelho começando com "Firestore Error" ou "[Carta de Intenção]" e me envie o que aparecer. Depois tente de novo pelo botão da carta.');
    }
  };

  // Copiar link / enviar no WhatsApp: salva e registra o envio na hora
  const marcarEnvioESalvar = () => {
    const agora = new Date().toISOString();
    setCartaEnviadaEm(agora);
    salvar(agora).catch(() => {});
  };

  // Marcar/desmarcar à mão (ex.: cartas que já tinham sido mandadas antes
  // desse controle existir). Não gera lançamento no histórico financeiro.
  const alternarEnvioManual = () => {
    if (cartaEnviadaEm) {
      setCartaEnviadaEm(undefined);
      salvar(null, false).catch(() => {});
    } else {
      const agora = new Date().toISOString();
      setCartaEnviadaEm(agora);
      salvar(agora, false).catch(() => {});
    }
  };

  // WhatsApp Message Generator
  const generateWhatsAppMessage = () => {
    const novidades = getNovidades2027(selectedClass2027Details);
    const novidadesTexto = novidades.length > 0
      ? `*Novidades para 2027:*\n${novidades.map(n => `• ${n}`).join('\n')}\n\n`
      : '';
    return (
      `*Sítio-Escola Geranium*\n` +
      `*${cartaTitulo} — Ano Letivo 2027*\n\n` +
      `Olá, família de *${student.nome}*!\n\n` +
      `Já estamos organizando o ano letivo de 2027 com muito carinho. Convidamos vocês a acessarem o link abaixo para conferir a proposta do próximo ano e ${isNewStudent ? 'confirmar a matrícula' : 'confirmar a intenção de rematrícula'}:\n\n` +
      `${parentUrl}\n\n` +
      `No link vocês poderão conferir a turma prevista, selecionar opções de Contraturno e registrar a decisão da família.\n\n` +
      novidadesTexto +
      `Ficamos à disposição para qualquer dúvida!\n` +
      `Atenciosamente,\n` +
      `*Sítio-Escola Geranium*`
    );
  };

  const handleCopyWhatsApp = () => {
    marcarEnvioESalvar();
    const msg = generateWhatsAppMessage();
    navigator.clipboard.writeText(msg);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
    const telefone = guardian?.telefone || guardian?.contato;
    if (telefone) {
      const cleanPhone = telefone.replace(/\D/g, '');
      if (cleanPhone) {
        window.open(`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(msg)}`, '_blank');
      }
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (alunoConcluiFundamental) {
    return (
      <div className="bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden font-sans p-8 text-center space-y-3">
        <div className="text-4xl">🎓</div>
        <h3 className="font-display font-bold text-lg text-brand-green-dark">
          {student.nome} conclui o Ensino Fundamental em 2026
        </h3>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Como já está na última turma (Benjoí), não existe próxima série em 2027 — não há Carta de Intenção para gerar para este aluno.
        </p>
        {onClose && (
          <button
            onClick={onClose}
            className="mt-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg cursor-pointer"
          >
            Fechar
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl shadow-lg border border-slate-200 overflow-hidden font-sans print:shadow-none print:border-none">
      {/* Printable Header - Only visible when printing */}
      <div className="hidden print:block p-6 border-b border-slate-300">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-800">SÍTIO GERANIUM - CARTA DE INTENÇÃO DE REMATRÍCULA 2027</h1>
            <p className="text-xs text-slate-600">Sítio-escola | Educação Infantil e Ensino Fundamental</p>
          </div>
          <p className="text-xs text-slate-500 font-mono">Emissão: {new Date().toLocaleDateString('pt-BR')}</p>
        </div>
      </div>

      {/* Screen Top Bar - Sticky Header */}
      <div className="bg-brand-green-dark text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 print:hidden sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 bg-brand-orange text-white rounded-lg shadow-xs shrink-0">
            <FileText size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold font-display tracking-tight leading-snug truncate">
              {cartaTitulo} 2027
            </h2>
            <p className="text-[11px] text-emerald-200 truncate">
              {student.nome} • Nascimento: {new Date(student.nascimento + 'T00:00:00').toLocaleDateString('pt-BR')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-bold shadow-xs"
              title="Fechar Carta de Intenção"
            >
              <XCircle size={16} />
              <span>Fechar</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Student & Guardian Info Banner */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Aluno(a)</p>
            <p className="text-base font-bold text-brand-green-dark">{student.nome}</p>
            <p className="text-xs text-slate-600">
              Turma Atual (2026): <span className="font-semibold text-slate-800">{nomeTurma2026}</span> ({age2026} anos)
              {!editandoNomeTurma2026 && (
                <button
                  type="button"
                  onClick={() => setEditandoNomeTurma2026(true)}
                  className="ml-2 text-[11px] font-bold text-brand-orange hover:underline cursor-pointer print:hidden"
                  title="Muda só o nome que aparece na Carta; o valor continua o da turma cadastrada"
                >
                  trocar nome
                </button>
              )}
            </p>
            {editandoNomeTurma2026 && (
              <div className="flex flex-wrap items-center gap-2 pt-1 print:hidden">
                <input
                  type="text"
                  value={turmaNomeCarta2026}
                  onChange={(e) => setTurmaNomeCarta2026(e.target.value)}
                  placeholder={class2026.nome}
                  className="text-xs border border-slate-300 rounded px-2 py-1 w-40"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setEditandoNomeTurma2026(false)}
                  className="text-[11px] font-bold px-2 py-1 rounded bg-brand-green-dark text-white cursor-pointer"
                >
                  OK
                </button>
                <span className="text-[10px] text-slate-500">
                  Cadastro: {class2026.nome}. Vazio = usa o cadastro. Salve a Carta para gravar.
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1 sm:text-right border-t sm:border-t-0 sm:border-l border-slate-200 pt-2 sm:pt-0 sm:pl-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Responsável Financeiro</p>
            <p className="text-sm font-semibold text-slate-800">{guardian?.nome || 'Não cadastrado'}</p>
            <p className="text-xs text-slate-600">Contato: {guardian?.telefone || guardian?.contato || 'Sem telefone'}</p>
          </div>
        </div>

        {/* 2-Column Comparison Layout: 2026 Current vs 2027 Proposed */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* COLUMN 1: Current Year 2026 */}
          <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-emerald-200 pb-3">
              <div className="flex items-center gap-2">
                <Calendar size={18} className="text-brand-green-dark" />
                <h3 className="font-bold text-sm text-brand-green-dark font-display uppercase tracking-wider">
                  Condição Atual (Ano 2026)
                </h3>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                2026
              </span>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="flex justify-between items-center py-1.5 border-b border-emerald-100">
                <span className="text-slate-600">Turma e Idade:</span>
                <span className="font-semibold text-slate-800">{nomeTurma2026} ({age2026} anos)</span>
              </div>

              <div className="flex justify-between items-center py-1.5 border-b border-emerald-100">
                <span className="text-slate-600">Mensalidade Regular 2026:</span>
                <span className="font-bold text-slate-800">
                  R$ {currentRegularVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center py-1.5 border-b border-emerald-100">
                <span className="text-slate-600">Contraturno Atual (2026):</span>
                <span className="font-medium text-slate-800">
                  {activeContraturno 
                    ? `${activeContraturno.diasSemana.length}x/sem (${activeContraturno.periodo}) - R$ ${currentContVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                    : 'Não contratado'
                  }
                </span>
              </div>

              {(currentLancheVal > 0 || currentAlmocoVal > 0) && (
                <div className="flex justify-between items-center py-1.5 border-b border-emerald-100">
                  <span className="text-slate-600">Alimentação Adicional:</span>
                  <span className="font-medium text-slate-800">
                    R$ {(currentLancheVal + currentAlmocoVal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}

              <div className="pt-2 flex justify-between items-center text-sm font-bold text-brand-green-dark bg-white/80 p-3 rounded-lg border border-emerald-200">
                <span>Total Atual Mensal:</span>
                <span className="text-base font-extrabold text-brand-green-dark">
                  R$ {currentTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* COLUMN 2: Proposta para 2027 (Fully Editable) */}
          <div className="bg-amber-50/40 border-2 border-brand-orange/30 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-amber-200/80 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles size={18} className="text-brand-orange" />
                <h3 className="font-bold text-sm text-slate-900 font-display uppercase tracking-wider">
                  Proposta Ano Letivo 2027
                </h3>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-brand-orange text-white">
                EDITÁVEL 2027
              </span>
            </div>

            <div className="space-y-4 text-xs">
              {/* Turma Prevista 2027 */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Turma Prevista para 2027 (Corte Etário em 31/03/2027):
                </label>
                <div className="relative">
                  <select
                    value={turmaPropostaId2027}
                    onChange={(e) => {
                      const newId = e.target.value;
                      setTurmaPropostaId2027(newId);
                      const selected = newId === 'sem_regular'
                        ? SOMENTE_CONTRATURNO_CLASS
                        : (classPrices.find(c => c.id === newId && (c.ano || 2026) === 2027)
                          || classPrices.find(c => c.id === newId)
                          || suggestedClass2027);
                      if (selected) {
                        const discReais = tipoDescontoRegular2027 === 'porcentagem'
                          ? (selected.valorMensal * descontoRegular2027 / 100)
                          : descontoRegular2027;
                        setValorProposto2027(Math.max(0, selected.valorMensal - discReais));
                      }
                    }}
                    className="w-full bg-white border border-slate-300 rounded-md py-2 px-3 text-slate-800 font-medium focus:ring-2 focus:ring-brand-orange focus:border-brand-orange outline-none"
                  >
                    <option value="sem_regular">Somente Contraturno (sem Ensino Regular)</option>
                    {classPrices.filter(c => (c.ano || 2026) === 2027).map(c => (
                      <option key={c.id} value={c.id}>
                        {c.nome} ({c.natureza}) - Tabela 2027: R$ {c.valorMensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Novidades 2027 — varia por turma (Fundamental x Mandaçaia x Mirim).
                    Vai junto no WhatsApp e é mostrado pra família na própria carta. */}
                <div className="mt-2 p-2.5 bg-sky-50 border border-sky-200 rounded-lg text-[11px] text-sky-900">
                  <p className="font-bold mb-1">📌 Novidades 2027 para {selectedClass2027Details.nome}:</p>
                  <ul className="space-y-0.5 list-disc list-inside">
                    {getNovidades2027(selectedClass2027Details).map((n, i) => <li key={i}>{n}</li>)}
                  </ul>
                </div>
              </div>

              {/* Valor Regular 2027 & Personalização de Negociação */}
              <div className="bg-white p-3.5 rounded-lg border border-amber-200 space-y-3 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Edit3 size={14} className="text-brand-orange" />
                    Ensino Regular 2027 — Tabela x Desconto Concedido:
                  </span>
                  <span className="text-xs font-extrabold text-brand-green-dark bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Tabela 2027: R$ {valorTabelaRegular2027.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold text-slate-600">
                        Desconto:
                      </label>
                      <div className="flex bg-slate-100 rounded p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (tipoDescontoRegular2027 === 'reais') return;
                            const discReais = valorTabelaRegular2027 * descontoRegular2027 / 100;
                            setDescontoRegular2027(Number(discReais.toFixed(2)));
                            setTipoDescontoRegular2027('reais');
                          }}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${tipoDescontoRegular2027 === 'reais' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500'}`}
                        >
                          R$
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (tipoDescontoRegular2027 === 'porcentagem') return;
                            const pct = valorTabelaRegular2027 > 0 ? (descontoRegular2027 / valorTabelaRegular2027) * 100 : 0;
                            setDescontoRegular2027(Number(pct.toFixed(2)));
                            setTipoDescontoRegular2027('porcentagem');
                          }}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${tipoDescontoRegular2027 === 'porcentagem' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500'}`}
                        >
                          %
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-slate-400 font-semibold text-xs">{tipoDescontoRegular2027 === 'reais' ? 'R$' : '%'}</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max={tipoDescontoRegular2027 === 'porcentagem' ? 100 : undefined}
                        value={descontoRegular2027}
                        onChange={(e) => {
                          const inputVal = Number(e.target.value);
                          setDescontoRegular2027(inputVal);
                          const discReais = tipoDescontoRegular2027 === 'porcentagem'
                            ? (valorTabelaRegular2027 * inputVal / 100)
                            : inputVal;
                          setValorProposto2027(Math.max(0, valorTabelaRegular2027 - discReais));
                        }}
                        className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-bold text-slate-800 focus:ring-2 focus:ring-brand-orange outline-none"
                        placeholder="0,00"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-800 mb-1">
                      Valor Final Proposto para o Aluno (R$):
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2 text-slate-400 font-semibold text-xs">R$</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={valorProposto2027}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setValorProposto2027(val);
                          const discReais = Math.max(0, valorTabelaRegular2027 - val);
                          setDescontoRegular2027(
                            tipoDescontoRegular2027 === 'porcentagem'
                              ? (valorTabelaRegular2027 > 0 ? Number(((discReais / valorTabelaRegular2027) * 100).toFixed(2)) : 0)
                              : discReais
                          );
                        }}
                        className="w-full pl-8 pr-2 py-1.5 bg-amber-50/50 border border-brand-orange/40 rounded text-xs font-extrabold text-brand-orange focus:ring-2 focus:ring-brand-orange outline-none"
                        placeholder="Digite o valor mensal final"
                      />
                    </div>
                  </div>
                </div>

                <p className="text-[10px] text-slate-500 italic">
                  * Os valores base de tabela de 2027 vêm da tela de Configuração de Mensalidades. Aqui você ajusta o desconto específico deste aluno antes de disponibilizar aos pais.
                </p>

                {/* Dia de Vencimento Padrão / Sugerido */}
                <div className="pt-3 border-t border-slate-100">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Dia de Vencimento Padrão / Sugerido:
                  </label>
                  <div className="flex gap-1">
                    {(['01', '05', '10', '15', '20'] as const).map(dia => (
                      <button
                        key={dia}
                        type="button"
                        onClick={() => setDiaVencimento(dia)}
                        className={`flex-1 py-1 text-xs font-bold rounded border cursor-pointer transition-colors ${
                          diaVencimento === dia
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {dia}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Dia {DIA_VENCIMENTO_PADRAO} é o vencimento padrão da escola — manter essa data ajuda nos compromissos financeiros da escola.
                  </p>
                </div>

                {/* Desconto por Pontualidade — 3% fixo, só regular, só a equipe decide */}
                <div className="pt-3 border-t border-slate-100">
                  <label className="flex items-center justify-between cursor-pointer select-none">
                    <span className="flex items-center gap-2 font-bold text-slate-800 text-xs">
                      <Sparkles size={14} className="text-emerald-600" />
                      Conceder Desconto por Pontualidade (3% na Regular)
                    </span>
                    <input
                      type="checkbox"
                      checked={descontoPontualidadeAtivo}
                      onChange={(e) => setDescontoPontualidadeAtivo(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                    />
                  </label>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Essa opção é só da equipe — se você não marcar aqui, a família não vê nem pode escolher isso na carta dela.
                    {descontoPontualidadeAtivo && ` Com 3% de desconto: R$ ${valorComPontualidade(valorProposto2027, valorTabelaRegular2027).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mês na regular, para pagamento até 5 dias antes do vencimento (dia ${diaVencimento}).`}
                  </p>
                </div>

                {/* Option for Lanche in Ensino Regular — só para o Ensino Fundamental
                    (Jataí, Uruçu, Iraí, Abelha Branca, Benjoí). No Infantil o lanche
                    já é obrigatório e está incluso na mensalidade. */}
                {selectedClass2027Details?.natureza === 'Fundamental' && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={adicionarLanche}
                      onChange={(e) => setAdicionarLanche(e.target.checked)}
                      className="w-4 h-4 text-brand-orange rounded border-slate-300 focus:ring-brand-orange cursor-pointer"
                    />
                    <span className="font-bold text-slate-700 text-xs">Incluir Lanche Escolar no Regular</span>
                  </label>
                  {adicionarLanche && (
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400">R$</span>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={valorLanche2027}
                        onChange={(e) => setValorLanche2027(Number(e.target.value))}
                        className="w-20 px-2 py-0.5 border border-slate-300 rounded text-xs font-bold text-slate-800 text-right focus:ring-1 focus:ring-brand-orange outline-none"
                      />
                      <span className="text-[10px] text-slate-500">/mês</span>
                    </div>
                  )}
                </div>
                )}
              </div>

              {/* Contraturno 2027 Selection */}
              <div className="bg-white p-3 rounded-lg border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={contraturnoDesejado}
                      onChange={(e) => setContraturnoDesejado(e.target.checked)}
                      className="w-4 h-4 text-brand-orange rounded border-slate-300 focus:ring-brand-orange cursor-pointer"
                    />
                    <span className="font-bold text-slate-800 text-xs">Optar por Contraturno em 2027</span>
                  </label>
                  {contraturnoDesejado && (
                    <span className="text-[11px] font-bold text-brand-orange">
                      R$ {valorContraturnoProposto2027.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês
                    </span>
                  )}
                </div>

                {contraturnoDesejado && (
                  <div className="space-y-3 pt-2 border-t border-slate-100">
                    {/* Days of week selector */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                        Dias da Semana Desejados ({diasContraturno.length} dia{diasContraturno.length !== 1 ? 's' : ''}):
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAYS.map(day => {
                          const isSelected = diasContraturno.includes(day.id);
                          return (
                            <button
                              key={day.id}
                              type="button"
                              onClick={() => toggleWeekday(day.id)}
                              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                                isSelected
                                  ? 'bg-brand-orange text-white shadow-xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                              }`}
                            >
                              {isSelected && <Check size={12} className="stroke-[3]" />}
                              {day.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Exit Time Selection */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Horário de Saída (Contraturno):
                      </label>
                      <select
                        value={horarioSaida}
                        onChange={(e) => setHorarioSaida(e.target.value as any)}
                        className="w-full bg-white border border-slate-300 rounded-md py-1.5 px-2.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-brand-orange outline-none"
                      >
                        {EXIT_TIMES.map(t => (
                          <option key={t} value={t}>Saída até {t}</option>
                        ))}
                      </select>
                    </div>

                    {/* Desconto do Contraturno */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-[11px] font-bold text-slate-600">
                            Desconto do Contraturno:
                          </label>
                          <div className="flex bg-slate-100 rounded p-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (tipoDescontoContraturno2027 === 'reais') return;
                                const discReais = valorContraturnoTabela2027 * descontoContraturno2027 / 100;
                                setDescontoContraturno2027(Number(discReais.toFixed(2)));
                                setTipoDescontoContraturno2027('reais');
                              }}
                              className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${tipoDescontoContraturno2027 === 'reais' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500'}`}
                            >
                              R$
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (tipoDescontoContraturno2027 === 'porcentagem') return;
                                const pct = valorContraturnoTabela2027 > 0 ? (descontoContraturno2027 / valorContraturnoTabela2027) * 100 : 0;
                                setDescontoContraturno2027(Number(pct.toFixed(2)));
                                setTipoDescontoContraturno2027('porcentagem');
                              }}
                              className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer ${tipoDescontoContraturno2027 === 'porcentagem' ? 'bg-white text-slate-800 shadow-xs' : 'text-slate-500'}`}
                            >
                              %
                            </button>
                          </div>
                        </div>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-slate-400 font-semibold text-xs">{tipoDescontoContraturno2027 === 'reais' ? 'R$' : '%'}</span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            max={tipoDescontoContraturno2027 === 'porcentagem' ? 100 : undefined}
                            value={descontoContraturno2027}
                            onChange={(e) => {
                              const inputVal = Number(e.target.value);
                              setDescontoContraturno2027(inputVal);
                              const discReais = tipoDescontoContraturno2027 === 'porcentagem'
                                ? (valorContraturnoTabela2027 * inputVal / 100)
                                : inputVal;
                              setValorContraturnoProposto2027(Math.max(0, valorContraturnoTabela2027 - discReais));
                            }}
                            className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded text-xs font-bold text-slate-800 focus:ring-2 focus:ring-brand-orange outline-none"
                            placeholder="0,00"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-800 mb-1">
                          Valor Final do Contraturno (R$):
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-2 text-slate-400 font-semibold text-xs">R$</span>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={valorContraturnoProposto2027}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setValorContraturnoProposto2027(val);
                              const discReais = Math.max(0, valorContraturnoTabela2027 - val);
                              setDescontoContraturno2027(
                                tipoDescontoContraturno2027 === 'porcentagem'
                                  ? (valorContraturnoTabela2027 > 0 ? Number(((discReais / valorContraturnoTabela2027) * 100).toFixed(2)) : 0)
                                  : discReais
                              );
                            }}
                            className="w-full pl-8 pr-2 py-1.5 bg-amber-50/50 border border-brand-orange/40 rounded text-xs font-extrabold text-brand-orange focus:ring-2 focus:ring-brand-orange outline-none"
                            placeholder="Digite o valor mensal final"
                          />
                        </div>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Tabela do contraturno 2027 (sem desconto): R$ {valorContraturnoTabela2027.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês
                    </p>
                  </div>
                )}
              </div>

              {/* Total 2027 Summary Box */}
              <div className="bg-brand-green-dark text-white p-4 rounded-xl space-y-1 shadow-sm">
                <div className="flex justify-between items-end">
                  <span className="text-sm font-bold font-display uppercase tracking-wider text-emerald-100">
                    Mensalidade Proposta 2027:
                  </span>
                  <span className="text-xl font-extrabold text-brand-orange font-display">
                    R$ {total2027.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} /mês
                  </span>
                </div>
              </div>

            </div>
          </div>
        </div>

        {/* SECTION: Status da Resposta dos Pais / Atendimento */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="font-bold text-sm text-slate-800 font-display uppercase tracking-wider flex items-center gap-2">
            <UserCheck size={18} className="text-brand-green-dark" />
            Resposta da Família / Status da {isNewStudent ? 'Matrícula' : 'Intenção de Rematrícula'} 2027
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setStatusIntencao('Confirmada')}
              className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                statusIntencao === 'Confirmada'
                  ? 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-500 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs">{isNewStudent ? 'Sim, Matricular' : 'Sim, Rematricular'}</span>
                <CheckCircle size={16} className={statusIntencao === 'Confirmada' ? 'text-white' : 'text-emerald-500'} />
              </div>
              <span className="text-[10px] opacity-80">{isNewStudent ? 'Família confirma a matrícula 2027' : 'Família confirma interesse na rematrícula 2027'}</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusIntencao('Em Análise')}
              className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                statusIntencao === 'Em Análise'
                  ? 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-400 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-amber-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs">Em Análise / Contato</span>
                <HelpCircle size={16} className={statusIntencao === 'Em Análise' ? 'text-white' : 'text-amber-500'} />
              </div>
              <span className="text-[10px] opacity-80">Solicitou conversa ou revisão de valor</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusIntencao('Não Renovará')}
              className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                statusIntencao === 'Não Renovará'
                  ? 'bg-rose-600 text-white border-rose-700 ring-2 ring-rose-500 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs">Não Pretende Renovar</span>
                <XCircle size={16} className={statusIntencao === 'Não Renovará' ? 'text-white' : 'text-rose-500'} />
              </div>
              <span className="text-[10px] opacity-80">Não continuará no próximo ano letivo</span>
            </button>

            <button
              type="button"
              onClick={() => setStatusIntencao('Pendente')}
              className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex flex-col gap-1 ${
                statusIntencao === 'Pendente'
                  ? 'bg-slate-700 text-white border-slate-800 ring-2 ring-slate-500 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs">Aguardando Retorno</span>
                <Clock size={16} className={statusIntencao === 'Pendente' ? 'text-white' : 'text-slate-400'} />
              </div>
              <span className="text-[10px] opacity-80">Sem resposta da família ainda</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Observações e Comentários da Família / Atendimento:
            </label>
            <textarea
              rows={2}
              value={observacoesFamilia}
              onChange={(e) => setObservacoesFamilia(e.target.value)}
              placeholder="Ex: Família solicitou manutenção do desconto do irmão; prefere horário de saída às 17:30."
              className="w-full p-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:ring-2 focus:ring-brand-orange outline-none"
            />
          </div>
        </div>

        {/* CONTROLE DE ENVIO DA CARTA */}
        <div className={`print:hidden flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border ${cartaEnviadaEm ? 'bg-emerald-50 border-emerald-200' : 'bg-slate-50 border-slate-200'}`}>
          <div className="text-xs font-bold text-slate-800">
            {cartaEnviadaEm ? `✅ Carta enviada em ${formatarEnvio(cartaEnviadaEm)}` : '⚪ Carta ainda não enviada'}
            <span className="block text-[10px] font-normal text-slate-500">
              Marca sozinho ao copiar o link ou enviar no WhatsApp.
            </span>
          </div>
          <button
            type="button"
            onClick={alternarEnvioManual}
            className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline decoration-dotted cursor-pointer"
          >
            {cartaEnviadaEm ? 'Desmarcar' : 'Marcar como enviada'}
          </button>
        </div>

        {/* ACTION BUTTONS FOOTER */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Copiar link direto para o responsável preencher a carta no celular"
            >
              <Link2 size={16} className="text-amber-700" />
              {linkCopied ? 'Link Copiado!' : 'Copiar Link para os Pais'}
            </button>

            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-2 cursor-pointer shadow-xs"
              title="Copiar mensagem formatada com link e abrir WhatsApp"
            >
              <MessageCircle size={16} />
              {isCopied ? 'Copiado & Abrindo WhatsApp!' : 'Enviar no WhatsApp'}
            </button>

            <button
              type="button"
              onClick={abrirVisaoDosPais}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Abrir a visão pública dos pais para testar a experiência no navegador"
            >
              <ExternalLink size={16} className="text-slate-600" />
              Testar Visão dos Pais
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Printer size={16} />
              Imprimir Carta (PDF)
            </button>
          </div>

          <div className="flex items-center gap-2">
            {saveSuccess && (
              <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                <CheckCircle size={16} /> Salvo no sistema!
              </span>
            )}
            {saveError && (
              <span className="text-xs font-bold text-rose-600 flex items-center gap-1">
                <XCircle size={16} /> Não foi gravado no banco — tente de novo
              </span>
            )}
            <button
              type="button"
              onClick={handleSaveForm}
              className="px-6 py-2.5 bg-brand-orange hover:bg-brand-orange-hover text-white text-sm font-bold font-display uppercase tracking-wider rounded-lg shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <Save size={18} />
              Salvar Intenção no Sistema
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
