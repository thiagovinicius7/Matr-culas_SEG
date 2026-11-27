/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { TAMANHO_MAX_PACK_DOC } from './packDocs';
import { bytesParaBase64 } from './contratos/gerarDocx';
import { Student, Guardian, Enrollment, ContraturnoSegment, FinancialMovement, RegularClass, ContraturnoPrice, NegotiationHistoryEntry, ContraturnoDailyException, PackDocument, CoordenacaoSugestao, FichaSaude, FichaAnamnese } from './types';
import { 
  calculateAgeAtCutoff,
  getRegularClassForAge,
  getRegularClassForAgeDynamic,
  REGULAR_CLASSES,
  normalizeClassId,
  getNextYearClass,
  ANO_CARTA_INTENCAO,
  getEnrollmentBaseDaCarta,
  getFaseProcesso,
  getAlunosDoAno
} from './data';
import {
  seedDatabaseIfEmpty,
  getDocumentById,
  getCollectionData,
  saveDocument,
  deleteDocument,
  clearAllDatabaseCollections,
  deletePackDocumentFile,
  watchAuthState,
  signOutUser,
  createTeamMemberAccount,
  signInAsPublicVisitor
} from './firebase';
import { carregarColecao, carregarDoAluno, limparCacheLocal } from './syncCache';
import type { User as AuthUser } from 'firebase/auth';
import {
  IMPORTED_STUDENTS,
  getImportedGuardians,
  getImportedEnrollments,
  getImportedContraturnos
} from './importedStudents';
import Dashboard from './components/Dashboard';
import BuscaRapida from './components/BuscaRapida';
import StudentProfile from './components/StudentProfile';
import NegotiationCalc from './components/NegotiationCalc';
import RematriculaList from './components/RematriculaList';
import ContraturnoSchedule from './components/ContraturnoSchedule';
import PricingSettings from './components/PricingSettings';
import LoginScreen from './components/LoginScreen';
import ContratosTab from './components/ContratosTab';
import ImportarTab from './components/ImportarTab';
import VivenciasTab from './components/VivenciasTab';
import UniformesTab from './components/UniformesTab';
import ParentCartaPortal from './components/ParentCartaPortal';
import FichaDadosGeraisForm from './components/FichaDadosGeraisForm';
import FichaSaudeForm from './components/FichaSaudeForm';
import FichaAnamneseForm from './components/FichaAnamneseForm';
import { ToastContainer, ToastMessage } from './components/Toast';
import { LayoutDashboard, Users, Calculator, ClipboardList, CalendarDays, Sprout, Menu, X, Settings, LogOut, Download, Upload, Database, ShieldCheck, Loader2, FileText, Leaf, Shirt } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { empurrarHistorico, trocarHistorico, useVoltarFecha } from './navegacao';

// Data/hora em que esta versão foi publicada (vem do vite.config.ts). O typeof evita
// erro se, por algum motivo, o valor não tiver sido injetado no build.
const VERSAO_PUBLICADA = typeof __BUILD_TIME__ !== 'undefined'
  ? new Date(__BUILD_TIME__).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  : 'não identificada';

export default function App() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  useVoltarFecha(isMobileMenuOpen, () => setIsMobileMenuOpen(false));
  const [loading, setLoading] = useState<boolean>(true);

  // Toast Notifications State
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = (title: string, description?: string, type: ToastMessage['type'] = 'info', duration?: number) => {
    const newToast: ToastMessage = {
      id: `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      title,
      description,
      type,
      duration
    };
    setToasts(prev => [...prev, newToast]);
  };

  const handleDismissToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Autenticação real (Firebase Auth) — cada pessoa da equipe tem sua própria
  // conta (e-mail + senha), criada manualmente no Firebase Console. Não existe
  // mais uma "senha única do sistema".
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  // isLoggedIn = tem QUALQUER sessão (inclusive anônima, usada só nos links
  // públicos da família). isStaffLoggedIn = sessão de verdade da equipe
  // (e-mail+senha) — é esse que deve proteger o sistema completo. Sem essa
  // distinção, uma sessão anônima salva no navegador (comum: a família abre
  // um link, o Firebase guarda essa sessão) fazia cair direto no painel
  // inteiro se, por qualquer motivo, a pessoa chegasse numa URL sem um dos
  // parâmetros públicos reconhecidos (link digitado errado, aluno não
  // encontrado, etc.) — dado sensível exposto sem querer.
  const isLoggedIn = !!currentUser;
  const isStaffLoggedIn = !!currentUser && !currentUser.isAnonymous;

  // Detecta cedo se a página foi aberta via link público da Carta de Intenção
  // (?alunoId=... ou ?carta=...), para saber se precisa de login anônimo.
  const urlParams = new URLSearchParams(window.location.search);
  const publicStudentId = urlParams.get('alunoId') || urlParams.get('carta');
  const isPublicFichaForm = urlParams.get('novaFicha') === '1' || urlParams.has('novoAluno');
  const isCoordenacaoView = urlParams.get('coordenacao') === '1';
  const fichaSaudeStudentId = urlParams.get('fichaSaude');
  const dadosGeraisStudentId = urlParams.get('dadosGerais');
  const anamneseStudentId = urlParams.get('anamnese');

  useEffect(() => {
    const unsubscribe = watchAuthState((user) => {
      setCurrentUser(user);
      setIsCheckingAuth(false);
    });
    return unsubscribe;
  }, []);

  // Quem abre o link público (pais, sem conta própria) precisa de uma sessão
  // autenticada — mesmo que anônima — para que as regras do Firestore
  // (que exigem login) liberem a leitura dos dados da Carta de Intenção.
  useEffect(() => {
    if (isCheckingAuth) return;
    if (!currentUser && (publicStudentId || isPublicFichaForm || isCoordenacaoView || fichaSaudeStudentId || dadosGeraisStudentId || anamneseStudentId)) {
      signInAsPublicVisitor().catch(() => {
        showToast('Erro ao abrir a página', 'Não foi possível carregar os dados. Tente atualizar a página.', 'error');
      });
    }
  }, [isCheckingAuth, currentUser, publicStudentId, isPublicFichaForm, isCoordenacaoView, fichaSaudeStudentId, dadosGeraisStudentId, anamneseStudentId]);

  // Core App States loaded from Firebase
  const [students, setStudents] = useState<Student[]>([]);
  const [guardians, setGuardians] = useState<Guardian[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [contraturnos, setContraturnos] = useState<ContraturnoSegment[]>([]);
  const [movements, setMovements] = useState<FinancialMovement[]>([]);
  const [negotiationHistory, setNegotiationHistory] = useState<NegotiationHistoryEntry[]>([]);
  const [dailyExceptions, setDailyExceptions] = useState<ContraturnoDailyException[]>([]);
  const [packDocuments, setPackDocuments] = useState<PackDocument[]>([]);
  const [settings, setSettings] = useState<{ id: string; value: string }[]>([]);
  const [coordenacaoSugestoes, setCoordenacaoSugestoes] = useState<CoordenacaoSugestao[]>([]);
  const [fichasSaude, setFichasSaude] = useState<FichaSaude[]>([]);
  const [fichasAnamnese, setFichasAnamnese] = useState<FichaAnamnese[]>([]);
  const [erroCargaNucleo, setErroCargaNucleo] = useState(false);
  const [coordenacaoDesbloqueada, setCoordenacaoDesbloqueada] = useState(false);
  const [coordenacaoSenhaInput, setCoordenacaoSenhaInput] = useState('');
  const [coordenacaoErro, setCoordenacaoErro] = useState('');
  // Cópia local da escala, só para a tela da Coordenação. Começa igual aos
  // dados reais, mas as edições feitas aqui (arrastar, marcar falta, trocar
  // Melaço/Marmelada) ficam só nessa cópia — nunca são gravadas no Firestore.
  // Já os dados vindos do sistema principal (aluno novo, cadastro alterado)
  // continuam chegando normalmente, porque a cópia é atualizada sempre que
  // os dados reais mudam, contanto que ela ainda não tenha feito nenhuma
  // edição local nessa sessão (para não perder o que ela já ajustou).
  const [coordenacaoContraturnos, setCoordenacaoContraturnos] = useState<ContraturnoSegment[]>([]);
  const [coordenacaoDailyExceptions, setCoordenacaoDailyExceptions] = useState<ContraturnoDailyException[]>([]);
  const [coordenacaoTemEdicaoLocal, setCoordenacaoTemEdicaoLocal] = useState(false);
  const [coordenacaoSugestaoTexto, setCoordenacaoSugestaoTexto] = useState('');
  const [coordenacaoSugestaoEnviada, setCoordenacaoSugestaoEnviada] = useState(false);

  // Enquanto ela ainda não editou nada nessa sessão, a cópia local segue os
  // dados reais automaticamente (assim um aluno novo cadastrado no sistema
  // principal aparece na tela dela). Assim que ela faz a primeira edição,
  // paramos de sobrescrever — senão perderíamos o que ela já ajustou.
  useEffect(() => {
    if (!isCoordenacaoView || coordenacaoTemEdicaoLocal) return;
    setCoordenacaoContraturnos(contraturnos);
    setCoordenacaoDailyExceptions(dailyExceptions);
  }, [isCoordenacaoView, coordenacaoTemEdicaoLocal, contraturnos, dailyExceptions]);
  
  // Custom Pricing States
  const [classPrices, setClassPrices] = useState<RegularClass[]>([]);
  const [contraturnoPrices, setContraturnoPrices] = useState<ContraturnoPrice[]>([]);

  // Active School Year (e.g. 2026, 2027)
  const [activeYear, setActiveYear] = useState<number>(2027);

  // Selected student ID shared across components
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [filtroListaAluno, setFiltroListaAluno] = useState<string>('');

  // Sync state with Firebase on mount — só depois que a autenticação estiver
  // pronta (usuário da equipe logado, ou visitante público com login anônimo).
  // Buscar antes disso faria as leituras serem recusadas pelas regras do
  // Firestore, que agora exigem `request.auth != null`.
  useEffect(() => {
    if (isCheckingAuth) return;
    if (!currentUser) return;

    async function initFirebase() {
      try {
        setLoading(true);
        // Links das famílias: só os dados daquela criança (antes cada abertura relia o banco
        // inteiro, ~1.000 leituras). Equipe e Coordenação: cópia local + só o que mudou.
        const alunoDoLink = publicStudentId || fichaSaudeStudentId || dadosGeraisStudentId || anamneseStudentId;
        const vazio = async <T,>(): Promise<T[]> => [];
        let results: PromiseSettledResult<any[]>[];
        if (alunoDoLink) {
          const aluno = await getDocumentById<Student>('students', alunoDoLink).catch(() => null);
          results = await Promise.allSettled([
            Promise.resolve(aluno ? [aluno] : []),
            carregarDoAluno<Guardian>('guardians', alunoDoLink),
            carregarDoAluno<Enrollment>('enrollments', alunoDoLink),
            carregarDoAluno<ContraturnoSegment>('contraturnos', alunoDoLink),
            vazio<FinancialMovement>(),
            getCollectionData<RegularClass>('classPrices'),
            getCollectionData<ContraturnoPrice>('contraturnoPrices'),
            getCollectionData<{ id: string; value: string }>('settings'),
            vazio<NegotiationHistoryEntry>(),
            vazio<ContraturnoDailyException>(),
            vazio<PackDocument>(),
            vazio<CoordenacaoSugestao>(),
            carregarDoAluno<FichaSaude>('fichasSaude', alunoDoLink),
            carregarDoAluno<FichaAnamnese>('fichasAnamnese', alunoDoLink),
          ]);
        } else if (isPublicFichaForm) {
          // Ficha de família nova: só precisa das turmas e preços
          results = await Promise.allSettled([
            vazio<Student>(), vazio<Guardian>(), vazio<Enrollment>(), vazio<ContraturnoSegment>(), vazio<FinancialMovement>(),
            getCollectionData<RegularClass>('classPrices'),
            getCollectionData<ContraturnoPrice>('contraturnoPrices'),
            getCollectionData<{ id: string; value: string }>('settings'),
            vazio<NegotiationHistoryEntry>(), vazio<ContraturnoDailyException>(), vazio<PackDocument>(),
            vazio<CoordenacaoSugestao>(), vazio<FichaSaude>(), vazio<FichaAnamnese>(),
          ]);
        } else {
          // Seed if first time (checagem barata, 2 leituras)
          await seedDatabaseIfEmpty();

          // Cada coleção é buscada de forma independente (Promise.allSettled) — se uma
          // falhar, as demais continuam carregando normalmente.
          results = await Promise.allSettled([
            carregarColecao<Student>('students'),
            carregarColecao<Guardian>('guardians'),
            carregarColecao<Enrollment>('enrollments'),
            carregarColecao<ContraturnoSegment>('contraturnos'),
            carregarColecao<FinancialMovement>('movements'),
            carregarColecao<RegularClass>('classPrices'),
            carregarColecao<ContraturnoPrice>('contraturnoPrices'),
            carregarColecao<{ id: string; value: string }>('settings'),
            carregarColecao<NegotiationHistoryEntry>('negotiationHistory'),
            carregarColecao<ContraturnoDailyException>('contraturnoDailyExceptions'),
            carregarColecao<PackDocument>('packDocuments'),
            carregarColecao<CoordenacaoSugestao>('coordenacaoSugestoes'),
            carregarColecao<FichaSaude>('fichasSaude'),
            carregarColecao<FichaAnamnese>('fichasAnamnese'),
          ]);
        }

        const collectionNames = [
          'students', 'guardians', 'enrollments', 'contraturnos', 'movements',
          'classPrices', 'contraturnoPrices', 'settings', 'negotiationHistory',
          'contraturnoDailyExceptions', 'packDocuments', 'coordenacaoSugestoes', 'fichasSaude', 'fichasAnamnese'
        ];
        results.forEach((r, i) => {
          if (r.status === 'rejected') {
            console.error(`Falha ao carregar a coleção "${collectionNames[i]}":`, r.reason);
          }
        });

        const [
          loadedStudentsResult,
          loadedGuardiansResult,
          loadedEnrollmentsResult,
          loadedContraturnosResult,
          loadedMovementsResult,
          loadedClassPricesResult,
          loadedContraturnoPricesResult,
          loadedSettingsResult,
          loadedNegotiationHistoryResult,
          loadedDailyExceptionsResult,
          loadedPackDocumentsResult,
          loadedSugestoesResult,
          loadedFichasSaudeResult,
          loadedFichasAnamneseResult
        ] = results;

        const loadedStudents = loadedStudentsResult.status === 'fulfilled' ? loadedStudentsResult.value : [];
        const loadedGuardians = loadedGuardiansResult.status === 'fulfilled' ? loadedGuardiansResult.value : [];
        const loadedEnrollments = loadedEnrollmentsResult.status === 'fulfilled' ? loadedEnrollmentsResult.value : [];
        const loadedContraturnos = loadedContraturnosResult.status === 'fulfilled' ? loadedContraturnosResult.value : [];
        const loadedMovements = loadedMovementsResult.status === 'fulfilled' ? loadedMovementsResult.value : [];
        const loadedClassPrices = loadedClassPricesResult.status === 'fulfilled' ? loadedClassPricesResult.value : [];
        const loadedContraturnoPrices = loadedContraturnoPricesResult.status === 'fulfilled' ? loadedContraturnoPricesResult.value : [];
        const loadedSettings = loadedSettingsResult.status === 'fulfilled' ? loadedSettingsResult.value : [];
        const loadedNegotiationHistory = loadedNegotiationHistoryResult.status === 'fulfilled' ? loadedNegotiationHistoryResult.value : [];
        const loadedDailyExceptions = loadedDailyExceptionsResult.status === 'fulfilled' ? loadedDailyExceptionsResult.value : [];
        const loadedPackDocuments = loadedPackDocumentsResult.status === 'fulfilled' ? loadedPackDocumentsResult.value : [];
        const loadedSugestoes = loadedSugestoesResult.status === 'fulfilled' ? loadedSugestoesResult.value : [];
        const loadedFichasSaude = loadedFichasSaudeResult.status === 'fulfilled' ? loadedFichasSaudeResult.value : [];
        const loadedFichasAnamnese = loadedFichasAnamneseResult.status === 'fulfilled' ? loadedFichasAnamneseResult.value : [];

        const algumaFalhou = results.some(r => r.status === 'rejected');
        if (algumaFalhou) {
          showToast(
            'Parte dos dados não carregou',
            'Algumas informações (provavelmente novas) não puderam ser lidas — confira as regras de segurança do Firestore. O restante do sistema carregou normalmente.',
            'error',
            8000
          );
        }
        
        // Ensure student status defaults to 'ativo' if missing, preserving 'trancado', 'cancelado', etc.
        const sanitizedStudents = (loadedStudents || []).map(st => ({
          ...st,
          status: st.status || 'ativo'
        }));
        const sortedStudents = [...sanitizedStudents].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

        // IMPORTANTE (19/11/2026): aqui existia um trecho que, para todo aluno sem matrícula
        // carregada, GRAVAVA uma matrícula 2026 vazia. Quando a leitura das matrículas falhou
        // (cota do Firestore estourada), ele gravou matrículas falsas para os 101 alunos.
        // Removido: o carregamento nunca grava nada no banco.
        const finalEnrollments: Enrollment[] = [...loadedEnrollments];

        // Se alunos, responsáveis ou matrículas não carregaram, não mostra o sistema:
        // trabalhar com a lista incompleta poderia gravar dados errados por cima dos certos.
        const nucleoFalhou = [loadedStudentsResult, loadedGuardiansResult, loadedEnrollmentsResult]
          .some(r => r.status === 'rejected');
        if (nucleoFalhou) {
          setErroCargaNucleo(true);
          return;
        }
        setErroCargaNucleo(false);

        setStudents(sortedStudents);
        setGuardians(loadedGuardians);
        setEnrollments(finalEnrollments);
        setContraturnos(loadedContraturnos);
        setMovements(loadedMovements);
        setNegotiationHistory(loadedNegotiationHistory || []);
        setDailyExceptions(loadedDailyExceptions || []);
        setPackDocuments(loadedPackDocuments || []);
        setCoordenacaoSugestoes(loadedSugestoes || []);
        setFichasSaude(loadedFichasSaude || []);
        setFichasAnamnese(loadedFichasAnamnese || []);
        setSettings(loadedSettings || []);

        // Sanitize loaded Class Prices to ensure all have an 'ano' field
        const sanitizedClassPrices = (loadedClassPrices || []).map(cp => {
          if (!cp.ano) {
            const match = cp.id.match(/^(\d{4})_(.+)$/);
            return {
              ...cp,
              ano: match ? parseInt(match[1]) : 2026,
              id: cp.id
            };
          }
          return cp;
        });

        // Process and seed custom Class Prices
        let finalClassPrices = sanitizedClassPrices;
        const needsClassPricingSeed = finalClassPrices.length === 0 || finalClassPrices.some(cp => cp.id === 'mirim_1' && cp.valorMensal === 1600) || !finalClassPrices.some(cp => cp.ano === 2026);
        if (needsClassPricingSeed) {
          // If we had old unprefixed entries, let's remove them to avoid duplication
          const oldUnprefixed = finalClassPrices.filter(cp => !cp.id.startsWith('2026_'));
          await Promise.all(oldUnprefixed.map(cp => deleteDocument('classPrices', cp.id)));

          finalClassPrices = [...REGULAR_CLASSES].map(c => ({ ...c, id: `2026_${c.id}`, ano: 2026 }));
          await Promise.all(finalClassPrices.map(cp => saveDocument('classPrices', cp)));
        }
        setClassPrices(finalClassPrices);

        // Sanitize loaded Contraturno Prices
        const sanitizedContraturnoPrices = (loadedContraturnoPrices || []).map(ctp => {
          if (!ctp.ano) {
            const match = ctp.id.match(/^(\d{4})_(.+)$/);
            return {
              ...ctp,
              ano: match ? parseInt(match[1]) : 2026,
              id: ctp.id
            };
          }
          return ctp;
        });

        // Process and seed custom Contraturno Prices
        let finalContraturnoPrices = sanitizedContraturnoPrices;
        const needsContraturnoPricingSeed = finalContraturnoPrices.length === 0 || finalContraturnoPrices.some(ctp => ctp.id === 'freq_1' && ctp.valorCompleto === 500) || !finalContraturnoPrices.some(ctp => ctp.ano === 2026);
        if (needsContraturnoPricingSeed) {
          const oldUnprefixed = finalContraturnoPrices.filter(ctp => !ctp.id.startsWith('2026_'));
          await Promise.all(oldUnprefixed.map(ctp => deleteDocument('contraturnoPrices', ctp.id)));

          finalContraturnoPrices = [
            { id: '2026_avulso', frequencia: 0, valorParcial: 100, valorCompleto: 120, valorSomenteContraturnoParcial: 120, valorSomenteContraturnoCompleto: 150, ano: 2026 },
            { id: '2026_freq_1', frequencia: 1, valorParcial: 220, valorCompleto: 260, valorSomenteContraturnoParcial: 300, valorSomenteContraturnoCompleto: 350, ano: 2026 },
            { id: '2026_freq_2', frequencia: 2, valorParcial: 460, valorCompleto: 520, valorSomenteContraturnoParcial: 480, valorSomenteContraturnoCompleto: 560, ano: 2026 },
            { id: '2026_freq_3', frequencia: 3, valorParcial: 630, valorCompleto: 690, valorSomenteContraturnoParcial: 680, valorSomenteContraturnoCompleto: 790, ano: 2026 },
            { id: '2026_freq_4', frequencia: 4, valorParcial: 775, valorCompleto: 862.5, valorSomenteContraturnoParcial: 870, valorSomenteContraturnoCompleto: 1010, ano: 2026 },
            { id: '2026_freq_5', frequencia: 5, valorParcial: 920, valorCompleto: 1035, valorSomenteContraturnoParcial: 1050, valorSomenteContraturnoCompleto: 1230, ano: 2026 }
          ];
          await Promise.all(finalContraturnoPrices.map(ctp => saveDocument('contraturnoPrices', ctp)));
        }
        setContraturnoPrices(finalContraturnoPrices);

        if (sortedStudents.length > 0) {
          setSelectedStudentId(sortedStudents[0].id);
        }
      } catch (error) {
        console.error('Error loading data from Firebase:', error);
      } finally {
        setLoading(false);
      }
    }
    
    initFirebase();
  }, [isCheckingAuth, currentUser]);

  // Correção pontual pedida pela escola (29/10/2026): estes alunos são SÓ contraturno em 2027
  // e não podem aparecer nas turmas regulares. Roda só enquanto a matrícula 2027 ainda estiver
  // numa turma regular — depois de corrigida, não faz mais nada (a equipe pode mudar na Ficha).
  useEffect(() => {
    if (loading || !currentUser) return;
    const SO_CONTRATURNO_2027 = ['maria fernanda lisboa da silva ribeiro'];
    const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const alvos = students.filter(st => SO_CONTRATURNO_2027.includes(semAcento(st.nome)));
    const corrigidas: Enrollment[] = [];
    alvos.forEach(st => {
      const e = enrollments.find(x => x.alunoId === st.id && x.ano === 2027);
      if (e && e.turmaRegularId !== 'sem_regular') {
        corrigidas.push({ ...e, turmaRegularId: 'sem_regular', valorRegularOriginal: 0, descontoMensal: 0, valorFinalRegular: 0, anotacoes: `${e.anotacoes || ''} Somente contraturno em 2027.`.trim() });
      }
    });
    if (corrigidas.length === 0) return;
    setEnrollments(prev => prev.map(e => corrigidas.find(c => c.id === e.id) || e));
    corrigidas.forEach(c => { saveDocument('enrollments', c).catch(err => console.error('Correção só contraturno:', err)); });
  }, [loading, currentUser, students, enrollments]);

  // Botão "voltar" do navegador/celular: volta para a aba anterior em vez de sair do sistema
  const abaAtualRef = useRef(activeTab);
  abaAtualRef.current = activeTab;
  const abaVeioDoVoltar = useRef(false);
  useEffect(() => {
    if (abaVeioDoVoltar.current) { abaVeioDoVoltar.current = false; return; }
    const st = window.history.state;
    if (st?.aba === activeTab) return;
    if (!st?.aba) trocarHistorico({ aba: activeTab, janela: null });
    else empurrarHistorico({ aba: activeTab, janela: null });
  }, [activeTab]);
  useEffect(() => {
    const aoVoltar = (e: PopStateEvent) => {
      const aba = e.state?.aba;
      if (aba && aba !== abaAtualRef.current) { abaVeioDoVoltar.current = true; setActiveTab(aba); setIsMobileMenuOpen(false); }
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, []);

  // Saiu da Lista de Trabalho: na próxima vez ela abre completa, sem aluno pré-filtrado
  useEffect(() => { if (activeTab !== 'rematricula') setFiltroListaAluno(''); }, [activeTab]);

  // Handle direct navigation to a tab for a specific student
  const handleNavigateWithStudent = (tabId: string, studentId: string) => {
    setSelectedStudentId(studentId);
    // A Lista de Trabalho só abre filtrada num aluno quando você veio de um clique nele.
    setFiltroListaAluno(tabId === 'rematricula' ? studentId : '');
    setActiveTab(tabId);
  };

  // Handler: Clear all data (removes mock students)
  const handleClearDatabase = async () => {
    try {
      setLoading(true);
      await clearAllDatabaseCollections();
      await limparCacheLocal();
      setStudents([]);
      setGuardians([]);
      setEnrollments([]);
      setContraturnos([]);
      setMovements([]);
      setSelectedStudentId('');
    } catch (error) {
      console.error('Error clearing database:', error);
    } finally {
      setLoading(false);
    }
  };

  // Handler: Import full Sítio-Escola Geranium Student Report Data
  const handleImportGeraniumData = async () => {
    const confirmado = window.confirm(
      'Deseja importar a lista de alunos do Sítio-Escola Geranium? ' +
      'O sistema irá comparar com os cadastros atuais, atualizando os registros existentes e ' +
      'adicionando os novos de forma inteligente sem duplicar ou apagar as negociações em andamento.'
    );
    if (!confirmado) return;

    try {
      setLoading(true);

      const importedGuardiansList = getImportedGuardians();
      const importedEnrollmentsList = getImportedEnrollments();
      const importedContraturnosList = getImportedContraturnos();

      const updatedStudents: Student[] = [...students];
      const updatedGuardians: Guardian[] = [...guardians];
      const updatedEnrollments: Enrollment[] = [...enrollments];
      const updatedContraturnos: ContraturnoSegment[] = [...contraturnos];

      const studentsToSave: Student[] = [];
      const guardiansToSave: Guardian[] = [];
      const enrollmentsToSave: Enrollment[] = [];
      const contraturnosToSave: ContraturnoSegment[] = [];

      for (const importedStudent of IMPORTED_STUDENTS) {
        // Match existing student by exact ID or exact name (case-insensitive)
        const matchByName = updatedStudents.find(s => s.nome.trim().toLowerCase() === importedStudent.nome.trim().toLowerCase());
        const matchById = updatedStudents.find(s => s.id === importedStudent.id);
        const existingStudent = matchById || matchByName;

        let finalStudentId = importedStudent.id;
        let mergedStudent: Student;

        if (existingStudent) {
          finalStudentId = existingStudent.id;
          mergedStudent = {
            ...existingStudent,
            ...importedStudent,
            id: finalStudentId,
            status: existingStudent.status || importedStudent.status || 'ativo'
          };
          const idx = updatedStudents.findIndex(s => s.id === finalStudentId);
          if (idx !== -1) {
            updatedStudents[idx] = mergedStudent;
          } else {
            updatedStudents.push(mergedStudent);
          }
        } else {
          mergedStudent = { ...importedStudent, status: 'ativo' };
          updatedStudents.push(mergedStudent);
        }
        studentsToSave.push(mergedStudent);

        // Merge Guardians
        const guardiansForThisStudent = importedGuardiansList.filter(g => g.alunoId === importedStudent.id);
        for (const importedGuardian of guardiansForThisStudent) {
          const existingGuardian = updatedGuardians.find(exG => 
            exG.id === importedGuardian.id || 
            (exG.alunoId === finalStudentId && exG.nome.trim().toLowerCase() === importedGuardian.nome.trim().toLowerCase())
          );

          let mergedGuardian: Guardian;
          if (existingGuardian) {
            mergedGuardian = {
              ...existingGuardian,
              ...importedGuardian,
              id: existingGuardian.id,
              alunoId: finalStudentId
            };
            const idx = updatedGuardians.findIndex(g => g.id === existingGuardian.id);
            if (idx !== -1) {
              updatedGuardians[idx] = mergedGuardian;
            } else {
              updatedGuardians.push(mergedGuardian);
            }
          } else {
            mergedGuardian = {
              ...importedGuardian,
              alunoId: finalStudentId
            };
            updatedGuardians.push(mergedGuardian);
          }
          guardiansToSave.push(mergedGuardian);
        }

        // Merge Enrollment for 2026
        const importedEnrollment = importedEnrollmentsList.find(e => e.alunoId === importedStudent.id && e.ano === 2026);
        if (importedEnrollment) {
          const existingEnrollment = updatedEnrollments.find(exE => exE.alunoId === finalStudentId && exE.ano === 2026);
          let mergedEnrollment: Enrollment;

          if (existingEnrollment) {
            mergedEnrollment = {
              ...importedEnrollment,
              ...existingEnrollment, // preserve active negotiation states, discounts, and annotations
              id: existingEnrollment.id,
              alunoId: finalStudentId
            };
            const idx = updatedEnrollments.findIndex(e => e.id === existingEnrollment.id);
            if (idx !== -1) {
              updatedEnrollments[idx] = mergedEnrollment;
            } else {
              updatedEnrollments.push(mergedEnrollment);
            }
          } else {
            mergedEnrollment = {
              ...importedEnrollment,
              alunoId: finalStudentId
            };
            updatedEnrollments.push(mergedEnrollment);
          }
          enrollmentsToSave.push(mergedEnrollment);
        }

        // Merge Contraturno
        const importedContraturno = importedContraturnosList.find(c => c.alunoId === importedStudent.id);
        if (importedContraturno) {
          const existingContraturno = updatedContraturnos.find(exC => exC.alunoId === finalStudentId && exC.dataFim === null);
          let mergedContraturno: ContraturnoSegment;

          if (existingContraturno) {
            mergedContraturno = {
              ...importedContraturno,
              ...existingContraturno, // preserve active contraturno segments, schedules and custom values
              id: existingContraturno.id,
              alunoId: finalStudentId
            };
            const idx = updatedContraturnos.findIndex(c => c.id === existingContraturno.id);
            if (idx !== -1) {
              updatedContraturnos[idx] = mergedContraturno;
            } else {
              updatedContraturnos.push(mergedContraturno);
            }
          } else {
            mergedContraturno = {
              ...importedContraturno,
              alunoId: finalStudentId
            };
            updatedContraturnos.push(mergedContraturno);
          }
          contraturnosToSave.push(mergedContraturno);
        }
      }

      // Save to Firestore in parallel
      await Promise.all([
        ...studentsToSave.map(s => saveDocument('students', s)),
        ...guardiansToSave.map(g => saveDocument('guardians', g)),
        ...enrollmentsToSave.map(e => saveDocument('enrollments', e)),
        ...contraturnosToSave.map(c => saveDocument('contraturnos', c))
      ]);

      showToast(
        'Sincronização Concluída com Sucesso!',
        `${studentsToSave.length} alunos processados. As informações foram salvas no Firebase e os acordos financeiros em andamento foram preservados.`,
        'success',
        6000
      );

      const sortedStudents = [...updatedStudents].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      setStudents(sortedStudents);
      setGuardians(updatedGuardians);
      setEnrollments(updatedEnrollments);
      setContraturnos(updatedContraturnos);

      if (sortedStudents.length > 0) {
        // If the selected student is not in the list anymore (deleted), select the first one
        if (!sortedStudents.some(s => s.id === selectedStudentId)) {
          setSelectedStudentId(sortedStudents[0].id);
        }
      }

    } catch (error) {
      console.error('Error merging Geranium data:', error);
      showToast('Falha na Importação', 'Ocorreu um erro ao importar os dados. Tente novamente.', 'error', 6000);
    } finally {
      setLoading(false);
    }
  };

  // Handler: Add new student with guardians
  const handleAddStudent = (
    newStudent: Student, 
    guardiansList: Omit<Guardian, 'id' | 'alunoId'>[],
    somenteContraturno?: boolean
  ) => {
    // 1. Add student
    setStudents(prev => [...prev, newStudent].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    saveDocument('students', newStudent);

    // 2. Generate and add Guardians
    const newGuardians: Guardian[] = guardiansList.map((g, idx) => ({
      ...g,
      id: `g_${Date.now()}_${idx}`,
      alunoId: newStudent.id
    }));
    setGuardians(prev => [...prev, ...newGuardians]);
    newGuardians.forEach(g => saveDocument('guardians', g));

    // 3. Auto-calculate regular class based on birthdate
    const age = calculateAgeAtCutoff(newStudent.nascimento, 2026);
    const regularClass = getRegularClassForAge(age);
    const isOnlyContraturno = Boolean(somenteContraturno);

    // 4. Create initial Enrollment for 2026 (Pendente by default)
    const newEnrollment: Enrollment = {
      id: `enroll_${Date.now()}`,
      alunoId: newStudent.id,
      ano: 2026,
      turmaRegularId: isOnlyContraturno ? 'sem_regular' : regularClass.id,
      valorRegularOriginal: isOnlyContraturno ? 0 : regularClass.valorMensal,
      descontoMensal: 0,
      valorFinalRegular: isOnlyContraturno ? 0 : regularClass.valorMensal,
      statusNegociacao: 'Pendente',
      faseProcesso: 'preparo_terra',
      anotacoes: isOnlyContraturno
        ? 'Matrícula cadastrada exclusivamente no Contraturno (sem ensino regular).'
        : 'Matrícula criada automaticamente no cadastro do aluno.'
    };
    setEnrollments(prev => [...prev, newEnrollment]);
    saveDocument('enrollments', newEnrollment);

    // 5. Log initial financial movement
    const initialMovement: FinancialMovement = {
      id: `mov_${Date.now()}`,
      alunoId: newStudent.id,
      data: new Date().toISOString().split('T')[0],
      tipo: 'Matrícula',
      descricao: isOnlyContraturno
        ? 'Início do processo de matrícula - Exclusivamente Contraturno (Isento do Ensino Regular).'
        : `Início do processo de rematrícula para 2026 na turma determinada ${regularClass.nome} (Base: R$ ${regularClass.valorMensal}/mês).`,
      valorAnterior: 0,
      valorNovo: isOnlyContraturno ? 0 : regularClass.valorMensal
    };
    setMovements(prev => [...prev, initialMovement]);
    saveDocument('movements', initialMovement);
    showToast('Novo Aluno Cadastrado', `O aluno ${newStudent.nome} foi salvo no Firebase.`, 'success');
  };

  // Handler: aluno novo cadastrado pela própria família, via link público
  // da Ficha de Dados Gerais (FichaDadosGeraisForm). Mesma lógica do cadastro
  // manual, mas respeitando o ano letivo escolhido pela família e sinalizando
  // que a origem foi o auto-cadastro (para o aviso no Dashboard).
  const handleAddStudentFromPublicForm = async (
    newStudentData: Omit<Student, 'id'>,
    guardiansList: Omit<Guardian, 'id' | 'alunoId'>[],
    enrollmentAno: number
  ) => {
    const newStudent: Student = { ...newStudentData, id: `student_${Date.now()}` };
    setStudents(prev => [...prev, newStudent].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    await saveDocument('students', newStudent);

    const newGuardians: Guardian[] = guardiansList.map((g, idx) => ({
      ...g,
      id: `g_${Date.now()}_${idx}`,
      alunoId: newStudent.id
    }));
    setGuardians(prev => [...prev, ...newGuardians]);
    await Promise.all(newGuardians.map(g => saveDocument('guardians', g)));

    const age = calculateAgeAtCutoff(newStudent.nascimento, enrollmentAno);
    const regularClass = getRegularClassForAgeDynamic(age, classPrices, enrollmentAno);

    const newEnrollment: Enrollment = {
      id: `enroll_${Date.now()}`,
      alunoId: newStudent.id,
      ano: enrollmentAno,
      turmaRegularId: regularClass.id,
      valorRegularOriginal: regularClass.valorMensal,
      descontoMensal: 0,
      valorFinalRegular: regularClass.valorMensal,
      statusNegociacao: 'Pendente',
      faseProcesso: 'preparo_terra',
      anotacoes: `Cadastro feito pela própria família via Ficha de Dados Gerais (link público), para o ano letivo ${enrollmentAno}.`
    };
    setEnrollments(prev => [...prev, newEnrollment]);
    await saveDocument('enrollments', newEnrollment);

    const initialMovement: FinancialMovement = {
      id: `mov_${Date.now()}`,
      alunoId: newStudent.id,
      data: new Date().toISOString().split('T')[0],
      tipo: 'Matrícula',
      descricao: `Pré-cadastro recebido da família via Ficha de Dados Gerais, para ${enrollmentAno} na turma sugerida ${regularClass.nome}.`,
      valorAnterior: 0,
      valorNovo: regularClass.valorMensal
    };
    setMovements(prev => [...prev, initialMovement]);
    await saveDocument('movements', initialMovement);
  };

  // Handler: Edit basic student details
  const handleUpdateStudent = async (updatedStudent: Student) => {
    setStudents(prev => prev.map(s => s.id === updatedStudent.id ? updatedStudent : s).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
    await saveDocument('students', updatedStudent);

    // If student status changed to 'cancelado', sync enrollment statusNegociacao to 'Cancelada'
    if (updatedStudent.status === 'cancelado') {
      setEnrollments(prev => prev.map(e => {
        if (e.alunoId === updatedStudent.id) {
          const updatedE = { ...e, statusNegociacao: 'Cancelada' as const };
          saveDocument('enrollments', updatedE);
          return updatedE;
        }
        return e;
      }));
    } else if (updatedStudent.status === 'ativo') {
      // If student was reactivated, restore enrollment status from 'Cancelada' to 'Pendente'
      setEnrollments(prev => prev.map(e => {
        if (e.alunoId === updatedStudent.id && e.statusNegociacao === 'Cancelada') {
          const updatedE = { ...e, statusNegociacao: 'Pendente' as const };
          saveDocument('enrollments', updatedE);
          return updatedE;
        }
        return e;
      }));
    }

    showToast('Cadastro Atualizado', `As alterações de ${updatedStudent.nome} foram salvas.`, 'success');

    // If birthday changed, recalculate regular class and adjust enrollment base price
    const oldStudent = students.find(s => s.id === updatedStudent.id);
    if (oldStudent && oldStudent.nascimento !== updatedStudent.nascimento) {
      const age = calculateAgeAtCutoff(updatedStudent.nascimento, 2026);
      const regularClass = getRegularClassForAge(age);

      setEnrollments(prev => prev.map(e => {
        if (e.alunoId === updatedStudent.id && e.ano === 2026 && e.turmaRegularId !== 'sem_regular') {
          const valorFinal = Math.max(0, regularClass.valorMensal - e.descontoMensal);
          const updatedEnroll = {
            ...e,
            turmaRegularId: regularClass.id,
            valorRegularOriginal: regularClass.valorMensal,
            valorFinalRegular: valorFinal
          };
          saveDocument('enrollments', updatedEnroll);
          return updatedEnroll;
        }
        return e;
      }));

      // Log recalculation movement
      const movement: FinancialMovement = {
        id: `mov_${Date.now()}`,
        alunoId: updatedStudent.id,
        data: new Date().toISOString().split('T')[0],
        tipo: 'Reajuste_Geral',
        descricao: `Turma regular reajustada automaticamente para ${regularClass.nome} devido à alteração de data de nascimento.`,
        valorAnterior: 0, // Simplified since it is a background correction
        valorNovo: regularClass.valorMensal
      };
      setMovements(prev => [...prev, movement]);
      saveDocument('movements', movement);
    }
  };

  // Handler: Delete student and all associated records
  const handleDeleteStudent = (studentId: string) => {
    setStudents(prev => prev.filter(s => s.id !== studentId));
    deleteDocument('students', studentId);

    guardians.filter(g => g.alunoId === studentId).forEach(g => deleteDocument('guardians', g.id));
    setGuardians(prev => prev.filter(g => g.alunoId !== studentId));

    enrollments.filter(e => e.alunoId === studentId).forEach(e => deleteDocument('enrollments', e.id));
    setEnrollments(prev => prev.filter(e => e.alunoId !== studentId));

    contraturnos.filter(c => c.alunoId === studentId).forEach(c => deleteDocument('contraturnos', c.id));
    setContraturnos(prev => prev.filter(c => c.alunoId !== studentId));

    movements.filter(m => m.alunoId === studentId).forEach(m => deleteDocument('movements', m.id));
    setMovements(prev => prev.filter(m => m.alunoId !== studentId));
    showToast('Aluno Excluído', 'O aluno e seus registros associados foram removidos.', 'warning');
  };

  // Handler: Add a guardian to an existing student
  const handleAddGuardian = (newGuardian: Omit<Guardian, 'id'>) => {
    const guardianWithId: Guardian = {
      ...newGuardian,
      id: `g_${Date.now()}`
    };

    saveDocument('guardians', guardianWithId);

    // If new guardian is financial, make sure others are set to false
    if (newGuardian.financeiro) {
      setGuardians(prev => prev.map(g => {
        if (g.alunoId === newGuardian.alunoId) {
          const updated = { ...g, financeiro: false };
          saveDocument('guardians', updated);
          return updated;
        }
        return g;
      }).concat(guardianWithId));
    } else {
      setGuardians(prev => [...prev, guardianWithId]);
    }
    showToast('Responsável Adicionado', 'O novo responsável financeiro foi salvo no Firebase.', 'success');
  };

  // Handler: Delete a single guardian
  const handleDeleteGuardian = (guardianId: string) => {
    setGuardians(prev => prev.filter(g => g.id !== guardianId));
    deleteDocument('guardians', guardianId);
    showToast('Responsável Removido', 'O registro do responsável foi excluído.', 'info');
  };

  // Handler: Complete agreement (calculator save)
  const handleConfirmNegotiation = (
    alunoId: string,
    enrollmentData: Omit<Enrollment, 'id' | 'alunoId'>,
    contraturnoData: Omit<ContraturnoSegment, 'id' | 'alunoId'> | null
  ) => {
    const today = new Date().toISOString().split('T')[0];

    // Find current total monthly rates to compute before/after difference in statement log
    const targetYear = enrollmentData.ano || 2026;
    const currentEnrollment = enrollments.find(e => e.alunoId === alunoId && e.ano === targetYear);
    const activeCont = contraturnos.find(c => c.alunoId === alunoId && c.dataFim === null);
    const prevRegularClass = currentEnrollment ? (classPrices.find(rc => normalizeClassId(rc.id) === normalizeClassId(currentEnrollment.turmaRegularId)) || REGULAR_CLASSES.find(rc => normalizeClassId(rc.id) === normalizeClassId(currentEnrollment.turmaRegularId))) : null;
    const prevLanche = (currentEnrollment?.adicionarLanche && prevRegularClass?.natureza === 'Fundamental') ? (currentEnrollment.valorLanche || 0) : 0;
    const prevAlmoco = currentEnrollment?.adicionarAlmoco ? (currentEnrollment.valorAlmoco || 0) : 0;
    const previousTotal = (currentEnrollment?.valorFinalRegular || 0) + (activeCont?.valorMensal || 0) + prevLanche + prevAlmoco;

    // 1. Update/Insert Enrollment
    let updatedEnrollment: Enrollment;
    if (currentEnrollment) {
      updatedEnrollment = {
        ...currentEnrollment,
        ...enrollmentData
      };
      setEnrollments(prev => prev.map(e => e.id === currentEnrollment.id ? updatedEnrollment : e));
    } else {
      updatedEnrollment = {
        ...enrollmentData,
        id: `enroll_${alunoId}_${targetYear}`,
        alunoId: alunoId
      };
      setEnrollments(prev => [...prev, updatedEnrollment]);
    }
    saveDocument('enrollments', updatedEnrollment);

    // 1b. Histórico de propostas de negociação — nada é apagado, a entrada
    // vigente (se houver) é fechada e uma nova é aberta com os novos valores.
    const vigente = negotiationHistory.find(h => h.enrollmentId === updatedEnrollment.id && h.vigenteAte === null);
    const valoresIguais = vigente
      && vigente.valorFinalRegular === updatedEnrollment.valorFinalRegular
      && vigente.descontoMensal === updatedEnrollment.descontoMensal
      && (vigente.motivoDesconto || '') === (updatedEnrollment.motivoDesconto || '');

    if (!valoresIguais) {
      if (vigente) {
        const vigenteFechada: NegotiationHistoryEntry = { ...vigente, vigenteAte: today };
        setNegotiationHistory(prev => prev.map(h => h.id === vigente.id ? vigenteFechada : h));
        saveDocument('negotiationHistory', vigenteFechada);
      }
      const novaEntrada: NegotiationHistoryEntry = {
        id: `neghist_${updatedEnrollment.id}_${Date.now()}`,
        enrollmentId: updatedEnrollment.id,
        valorFinalRegular: updatedEnrollment.valorFinalRegular,
        descontoMensal: updatedEnrollment.descontoMensal,
        motivoDesconto: updatedEnrollment.motivoDesconto || '',
        vigenteDesde: today,
        vigenteAte: null,
        anotacoes: updatedEnrollment.anotacoes || '',
      };
      setNegotiationHistory(prev => [...prev, novaEntrada]);
      saveDocument('negotiationHistory', novaEntrada);
    }

    // 2. Manage Contraturno historical blocks
    let contraturnoDescriptionAddon = '';
    
    if (contraturnoData) {
      // If there is an existing active contraturno, let's compare. If details changed, close old and open new!
      if (activeCont) {
        const isSame = 
          activeCont.natureza === contraturnoData.natureza &&
          activeCont.periodo === contraturnoData.periodo &&
          JSON.stringify(activeCont.diasSemana) === JSON.stringify(contraturnoData.diasSemana);

        if (!isSame) {
          // Close old block
          const closedCont = { ...activeCont, dataFim: today };
          setContraturnos(prev => prev.map(c => c.id === activeCont.id ? closedCont : c));
          saveDocument('contraturnos', closedCont);

          // Open new block
          const newContBlock: ContraturnoSegment = {
            ...contraturnoData,
            id: `seg_${Date.now()}`,
            alunoId: alunoId
          };
          setContraturnos(prev => [...prev, newContBlock]);
          saveDocument('contraturnos', newContBlock);
          contraturnoDescriptionAddon = ` Alteração de contraturno para ${contraturnoData.natureza} (${contraturnoData.periodo}, ${contraturnoData.diasSemana.length}x/semana).`;
        }
      } else {
        // Open completely new contraturno block
        const newContBlock: ContraturnoSegment = {
          ...contraturnoData,
          id: `seg_${Date.now()}`,
          alunoId: alunoId
        };
        setContraturnos(prev => [...prev, newContBlock]);
        saveDocument('contraturnos', newContBlock);
        contraturnoDescriptionAddon = ` Ativação de contraturno ${contraturnoData.natureza} (${contraturnoData.periodo}, ${contraturnoData.diasSemana.length}x/semana).`;
      }
    } else {
      // No contraturno selected. If they had an active one, close it.
      if (activeCont) {
        const closedCont = { ...activeCont, dataFim: today };
        setContraturnos(prev => prev.map(c => c.id === activeCont.id ? closedCont : c));
        saveDocument('contraturnos', closedCont);
        contraturnoDescriptionAddon = ` Cancelamento/desativação do contraturno ativo anterior.`;
      }
    }

    // 3. Log Financial Statement Movement
    const currentRegularClass = classPrices.find(rc => normalizeClassId(rc.id) === normalizeClassId(enrollmentData.turmaRegularId)) || REGULAR_CLASSES.find(rc => normalizeClassId(rc.id) === normalizeClassId(enrollmentData.turmaRegularId));
    const newLanche = (enrollmentData.adicionarLanche && currentRegularClass?.natureza === 'Fundamental') ? (enrollmentData.valorLanche || 0) : 0;
    const newAlmoco = enrollmentData.adicionarAlmoco ? (enrollmentData.valorAlmoco || 0) : 0;
    const newTotal = enrollmentData.valorFinalRegular + (contraturnoData ? contraturnoData.valorMensal : 0) + newLanche + newAlmoco;
    
    let moveType: FinancialMovement['tipo'] = 'Desconto_Alterado';
    if (contraturnoDescriptionAddon.includes('Ativação') || contraturnoDescriptionAddon.includes('Alteração')) {
      moveType = 'Contraturno_Ativação';
    } else if (contraturnoDescriptionAddon.includes('Cancelamento')) {
      moveType = 'Contraturno_Cancelamento';
    }

    const movement: FinancialMovement = {
      id: `mov_${Date.now()}`,
      alunoId: alunoId,
      data: today,
      tipo: moveType,
      descricao: `Acordo financeiro atualizado: Mensalidade regular de R$ ${enrollmentData.valorFinalRegular} (Base: R$ ${enrollmentData.valorRegularOriginal} com desconto de R$ ${enrollmentData.descontoMensal}).${contraturnoDescriptionAddon}`,
      valorAnterior: previousTotal,
      valorNovo: newTotal
    };

    setMovements(prev => [...prev, movement]);
    saveDocument('movements', movement);

    const targetStudent = students.find(s => s.id === alunoId);
    const studentName = targetStudent ? targetStudent.nome : 'o aluno';
    showToast(
      'Acordo Salvo com Sucesso!',
      `O acordo comercial e a rematrícula de ${studentName} para ${enrollmentData.ano} foram salvos no Firebase.`,
      'success',
      5000
    );
  };

  // Handler: Fast change status in Worklist
  const handleUpdateEnrollmentStatus = (alunoId: string, status: Enrollment['statusNegociacao']) => {
    setEnrollments(prev => prev.map(e => {
      if (e.alunoId === alunoId && e.ano === 2026) {
        const updatedEnroll = { ...e, statusNegociacao: status };
        saveDocument('enrollments', updatedEnroll);
        return updatedEnroll;
      }
      return e;
    }));

    // Log status change statement
    const currentEnroll = enrollments.find(e => e.alunoId === alunoId && e.ano === 2026);
    const student = students.find(s => s.id === alunoId);
    if (currentEnroll && student) {
      const activeCont = contraturnos.find(c => c.alunoId === alunoId && c.dataFim === null);
      const regularClass = classPrices.find(rc => normalizeClassId(rc.id) === normalizeClassId(currentEnroll.turmaRegularId)) || REGULAR_CLASSES.find(rc => normalizeClassId(rc.id) === normalizeClassId(currentEnroll.turmaRegularId));
      const lancheVal = (currentEnroll.adicionarLanche && regularClass?.natureza === 'Fundamental') ? (currentEnroll.valorLanche || 0) : 0;
      const totalRate = currentEnroll.valorFinalRegular + (activeCont ? activeCont.valorMensal : 0) + lancheVal;

      const movement: FinancialMovement = {
        id: `mov_${Date.now()}`,
        alunoId: alunoId,
        data: new Date().toISOString().split('T')[0],
        tipo: 'Matrícula',
        descricao: `Status de negociação atualizado para "${status}". Acordo total de R$ ${totalRate}/mês.`,
        valorAnterior: totalRate,
        valorNovo: totalRate
      };
      setMovements(prev => [...prev, movement]);
      saveDocument('movements', movement);
    }
    const stName = students.find(s => s.id === alunoId)?.nome || 'o aluno';
    showToast('Status Atualizado', `A situação de ${stName} foi alterada para "${status}".`, 'success');
  };

  // Handler: Fast update notes in Worklist
  const handleUpdateEnrollmentNotes = (alunoId: string, notes: string) => {
    setEnrollments(prev => prev.map(e => {
      if (e.alunoId === alunoId && e.ano === 2026) {
        const updatedEnroll = { ...e, anotacoes: notes };
        saveDocument('enrollments', updatedEnroll);
        return updatedEnroll;
      }
      return e;
    }));
    showToast('Anotações Salvas', 'Observação registrada com sucesso.', 'info');
  };

  // Handler: Update Discounts from Worklist directly
  const handleUpdateEnrollmentDiscounts = (
    alunoId: string, 
    discountRegular: number, 
    discountContraturno: number,
    tipoDescontoRegular?: 'reais' | 'porcentagem',
    valorDescontoRegularInput?: number,
    tipoDescontoContraturno?: 'reais' | 'porcentagem',
    valorDescontoContraturnoInput?: number
  ) => {
    setEnrollments(prev => prev.map(e => {
      if (e.alunoId === alunoId && e.ano === 2026) {
        const finalRegular = Math.max(0, e.valorRegularOriginal - discountRegular);
        const updatedEnroll = { 
          ...e, 
          descontoMensal: discountRegular, 
          valorFinalRegular: finalRegular,
          descontoContraturno: discountContraturno,
          tipoDescontoRegular: tipoDescontoRegular || e.tipoDescontoRegular || 'reais',
          valorDescontoRegularInput: valorDescontoRegularInput !== undefined ? valorDescontoRegularInput : e.valorDescontoRegularInput,
          tipoDescontoContraturno: tipoDescontoContraturno || e.tipoDescontoContraturno || 'reais',
          valorDescontoContraturnoInput: valorDescontoContraturnoInput !== undefined ? valorDescontoContraturnoInput : e.valorDescontoContraturnoInput
        };
        saveDocument('enrollments', updatedEnroll);
        return updatedEnroll;
      }
      return e;
    }));

    // Update active contraturno segment valorMensal if present
    setContraturnos(prev => prev.map(c => {
      if (c.alunoId === alunoId && c.dataFim === null) {
        // Match frequency and period to recalculate base
        const match = contraturnoPrices.find(cp => cp.frequencia === c.diasSemana.length);
        const basePrice = match ? (c.periodo === 'Parcial' ? match.valorParcial : match.valorCompleto) : c.valorMensal;
        const finalContraturnoPrice = Math.max(0, basePrice - discountContraturno);
        const updatedCont = { ...c, valorMensal: finalContraturnoPrice };
        saveDocument('contraturnos', updatedCont);
        return updatedCont;
      }
      return c;
    }));

    // Log financial movement
    const student = students.find(s => s.id === alunoId);
    if (student) {
      const descRegularStr = tipoDescontoRegular === 'porcentagem' ? `${valorDescontoRegularInput}%` : `R$ ${discountRegular}`;
      const descContraStr = tipoDescontoContraturno === 'porcentagem' ? `${valorDescontoContraturnoInput}%` : `R$ ${discountContraturno}`;
      const movement: FinancialMovement = {
        id: `mov_disc_${Date.now()}`,
        alunoId: student.id,
        data: new Date().toISOString().split('T')[0],
        tipo: 'Desconto_Alterado',
        descricao: `Descontos ajustados na lista de trabalho: Regular de ${descRegularStr}/mês e Contraturno de ${descContraStr}/mês.`,
        valorAnterior: 0,
        valorNovo: 0
      };
      setMovements(prev => [...prev, movement]);
      saveDocument('movements', movement);
    }
    const stName = student ? student.nome : 'o aluno';
    showToast('Descontos Salvos', `Novos valores negociados para ${stName} foram salvos com sucesso.`, 'success');
  };

  // Handler: Change Contraturno group/natureza ('Melaço' vs 'Marmelada')
  const handleUpdateContraturnoNatureza = (alunoId: string, segmentId: string, newNatureza: 'Melaço' | 'Marmelada') => {
    setContraturnos(prev => prev.map(c => {
      if (c.id === segmentId || (c.alunoId === alunoId && c.dataFim === null)) {
        const updated = { ...c, natureza: newNatureza };
        saveDocument('contraturnos', updated);
        return updated;
      }
      return c;
    }));

    const student = students.find(s => s.id === alunoId);
    if (student) {
      showToast('Turma do Contraturno Alterada', `A turma do contraturno de ${student.nome} foi alterada para ${newNatureza}.`, 'success');
    }
  };

  // Handler: Change Contraturno days of week
  const handleUpdateContraturnoDays = (alunoId: string, segmentId: string, newDays: ('Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex')[]) => {
    setContraturnos(prev => prev.map(c => {
      if (c.id === segmentId || (c.alunoId === alunoId && c.dataFim === null)) {
        const isParcial = c.periodo === 'Parcial';
        const numDays = newDays.length;
        let price = c.valorMensal;
        if (numDays === 1) price = isParcial ? 350 : 550;
        else if (numDays === 2) price = isParcial ? 550 : 900;
        else if (numDays === 3) price = isParcial ? 750 : 1250;
        else if (numDays === 4) price = isParcial ? 950 : 1550;
        else if (numDays === 5) price = isParcial ? 1150 : 1850;

        const updated = { ...c, diasSemana: newDays, valorMensal: price };
        saveDocument('contraturnos', updated);
        return updated;
      }
      return c;
    }));

    const student = students.find(s => s.id === alunoId);
    if (student) {
      showToast('Dias do Contraturno Atualizados', `Os dias de frequência do contraturno de ${student.nome} foram atualizados.`, 'success');
    }
  };

  // Handlers: exceções pontuais da Escala do Contraturno (mover, faltou, avulso).
  // Nunca alteram o ContraturnoSegment fixo do aluno — valem só para a data
  // específica indicada, para a exibição/impressão da escala daquele dia.
  const handleAddDailyException = (exception: Omit<ContraturnoDailyException, 'id'>) => {
    const newException: ContraturnoDailyException = {
      ...exception,
      id: `dailyexc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    };
    setDailyExceptions(prev => [...prev, newException]);
    saveDocument('contraturnoDailyExceptions', newException);
  };

  const handleRemoveDailyException = (id: string) => {
    setDailyExceptions(prev => prev.filter(e => e.id !== id));
    deleteDocument('contraturnoDailyExceptions', id);
  };

  // Handlers: Documentos do Pack de Matrícula (upload/substituição via Firebase Storage)
  const handleUploadPackDocument = async (
    docId: string,
    nome: string,
    fase: PackDocument['fase'],
    file: File
  ) => {
    try {
      if (file.size > TAMANHO_MAX_PACK_DOC) {
        showToast('Arquivo grande demais', `${file.name} tem ${Math.round(file.size / 1024)} KB; o limite é ${Math.round(TAMANHO_MAX_PACK_DOC / 1024)} KB. Reduza o PDF (por exemplo, comprimindo as imagens) e envie de novo.`, 'error', 9000);
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const newDoc: PackDocument = {
        id: docId,
        nome,
        fase,
        url: '',
        storagePath: '',
        base64: bytesParaBase64(bytes),
        mime: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream'),
        tamanho: bytes.length,
        atualizadoEm: new Date().toISOString().split('T')[0],
      };
      setPackDocuments(prev => [...prev.filter(d => d.id !== docId), newDoc]);
      await saveDocument('packDocuments', newDoc);
      showToast('Documento enviado', `${nome} foi enviado com sucesso.`, 'success');
    } catch (error) {
      console.error(error);
      showToast('Erro ao enviar', `Não foi possível enviar ${nome}. Tente novamente.`, 'error');
    }
  };

  const handleRemovePackDocument = async (docId: string) => {
    const existing = packDocuments.find(d => d.id === docId);
    if (!existing) return;
    if (existing.storagePath) { try { await deletePackDocumentFile(existing.storagePath); } catch { /* arquivo antigo já não existe */ } }
    setPackDocuments(prev => prev.filter(d => d.id !== docId));
    deleteDocument('packDocuments', docId);
  };

  // Handlers: Sugestões de alteração enviadas pela tela da Coordenação
  const handleEnviarSugestaoCoordenacao = async (texto: string) => {
    const nova: CoordenacaoSugestao = {
      id: `sugestao_${Date.now()}`,
      texto,
      criadoEm: new Date().toLocaleString('pt-BR'),
      resolvida: false,
    };
    setCoordenacaoSugestoes(prev => [...prev, nova]);
    await saveDocument('coordenacaoSugestoes', nova);
  };

  const handleMarcarSugestaoResolvida = (id: string) => {
    const existente = coordenacaoSugestoes.find(s => s.id === id);
    if (!existente) return;
    const atualizada: CoordenacaoSugestao = { ...existente, resolvida: true };
    setCoordenacaoSugestoes(prev => prev.map(s => s.id === id ? atualizada : s));
    saveDocument('coordenacaoSugestoes', atualizada);
  };

  // Handler: salvar/atualizar a Ficha de Saúde de um aluno (uma por aluno,
  // id = alunoId, então enviar de novo simplesmente atualiza a existente)
  const handleSaveFichaSaude = async (ficha: Omit<FichaSaude, 'id'>) => {
    const completa: FichaSaude = { ...ficha, id: ficha.alunoId };
    setFichasSaude(prev => [...prev.filter(f => f.alunoId !== ficha.alunoId), completa]);
    await saveDocument('fichasSaude', completa);
  };

  const handleSaveFichaAnamnese = async (ficha: Omit<FichaAnamnese, 'id'>) => {
    const completa: FichaAnamnese = { ...ficha, id: ficha.alunoId };
    setFichasAnamnese(prev => [...prev.filter(f => f.alunoId !== ficha.alunoId), completa]);
    await saveDocument('fichasAnamnese', completa);
  };

  // Handler: família atualiza a Ficha de Dados Gerais de um aluno JÁ EXISTENTE
  // (endereço mudou, novo responsável, etc.) — substitui os responsáveis
  // antigos pelos enviados agora, e atualiza só os campos de dados gerais
  // do Student (não mexe em status, dataEntrada, observacoes internas etc.)
  const handleUpdateStudentDadosGerais = async (
    studentId: string,
    updatedFields: Partial<Omit<Student, 'id'>>,
    guardiansList: Omit<Guardian, 'id' | 'alunoId'>[]
  ) => {
    const existing = students.find(s => s.id === studentId);
    if (!existing) return;
    const updatedStudent: Student = { ...existing, ...updatedFields };
    setStudents(prev => prev.map(s => s.id === studentId ? updatedStudent : s));
    await saveDocument('students', updatedStudent);

    const oldGuardians = guardians.filter(g => g.alunoId === studentId);
    const newGuardians: Guardian[] = guardiansList.map((g, idx) => ({
      ...g,
      id: `g_${Date.now()}_${idx}`,
      alunoId: studentId
    }));
    setGuardians(prev => [...prev.filter(g => g.alunoId !== studentId), ...newGuardians]);
    await Promise.all([
      ...oldGuardians.map(g => deleteDocument('guardians', g.id)),
      ...newGuardians.map(g => saveDocument('guardians', g))
    ]);
  };

  // Handler: Change regular class manually (exceptional case)
  const handleUpdateEnrollmentClass = (alunoId: string, turmaRegularId: string, enrollmentId?: string) => {
    // Troca a turma da matrícula ESCOLHIDA (2026, 2027...). Antes estava fixo em 2026, então
    // aluno novo (só com matrícula 2027) nunca tinha a turma trocada.
    const alvo = enrollments.find(e => e.id === enrollmentId)
      || enrollments.find(e => e.alunoId === alunoId && e.ano === activeYear)
      || enrollments.find(e => e.alunoId === alunoId && e.ano === 2026);
    if (!alvo) {
      showToast('Turma não alterada', 'Não achei a matrícula deste aluno.', 'error');
      return;
    }
    const ehSoContraturno = turmaRegularId === 'sem_regular';
    const match = ehSoContraturno ? undefined : (
      classPrices.find(c => (c.ano || 2026) === alvo.ano && normalizeClassId(c.id) === normalizeClassId(turmaRegularId))
      || classPrices.find(c => normalizeClassId(c.id) === normalizeClassId(turmaRegularId))
      || REGULAR_CLASSES.find(c => normalizeClassId(c.id) === normalizeClassId(turmaRegularId)));
    const novoId = ehSoContraturno ? 'sem_regular' : (match?.id || turmaRegularId);
    const basePrice = match ? match.valorMensal : 0;
    const turmaAntiga = classPrices.find(c => c.id === alvo.turmaRegularId)
      || classPrices.find(c => normalizeClassId(c.id) === normalizeClassId(alvo.turmaRegularId));

    let finalDiscount = alvo.descontoMensal;
    if (alvo.tipoDescontoRegular === 'porcentagem' && alvo.valorDescontoRegularInput !== undefined) {
      finalDiscount = Number((basePrice * (alvo.valorDescontoRegularInput / 100)).toFixed(2));
    } else {
      finalDiscount = Math.min(alvo.descontoMensal, basePrice);
    }
    const updatedEnroll: Enrollment = {
      ...alvo,
      turmaRegularId: novoId,
      valorRegularOriginal: basePrice,
      descontoMensal: finalDiscount,
      valorFinalRegular: Math.max(0, basePrice - finalDiscount),
      turmaDefinidaManualmente: true,
    };
    // Aluno novo (a matrícula de 2027 é a base da Carta): a Carta e o contrato acompanham a turma nova.
    if (alvo.ano >= ANO_CARTA_INTENCAO && !ehSoContraturno) {
      if (alvo.turmaPropostaId2027 && alvo.turmaPropostaId2027 !== 'sem_regular') updatedEnroll.turmaPropostaId2027 = novoId;
      if (alvo.valorProposto2027 !== undefined && turmaAntiga && Math.abs(alvo.valorProposto2027 - turmaAntiga.valorMensal) < 0.005) {
        updatedEnroll.valorProposto2027 = basePrice; // estava sem desconto: segue a tabela da turma nova
      }
    }
    setEnrollments(prev => prev.map(e => e.id === alvo.id ? updatedEnroll : e));
    saveDocument('enrollments', updatedEnroll);

    // Log financial movement
    const student = students.find(s => s.id === alunoId);
    if (student) {
      const movement: FinancialMovement = {
        id: `mov_class_${Date.now()}`,
        alunoId: student.id,
        data: new Date().toISOString().split('T')[0],
        tipo: 'Desconto_Alterado',
        descricao: `Alteração excepcional de turma regular (${alvo.ano}) para: ${ehSoContraturno ? 'Somente Contraturno' : (match?.nome || 'Desconhecida')} (Mensalidade base ajustada para R$ ${basePrice}).`,
        valorAnterior: 0,
        valorNovo: 0
      };
      setMovements(prev => [...prev, movement]);
      saveDocument('movements', movement);
    }
    showToast('Turma Alterada', `${ehSoContraturno ? 'Somente Contraturno' : (match?.nome || '')} em ${alvo.ano}, salvo no Firebase. Se o aluno já está na página das famílias, clique de novo em "Página das famílias" (aba Contratos).`, 'success', 8000);
  };

  // Handler: Update an existing guardian in place
  const handleUpdateGuardian = (updatedGuardian: Guardian) => {
    setGuardians(prev => prev.map(g => {
      if (g.id === updatedGuardian.id) {
        saveDocument('guardians', updatedGuardian);
        return updatedGuardian;
      }
      return g;
    }));

    // If set as financeiro, deactivate other guardians' financeiro status for the same student
    if (updatedGuardian.financeiro) {
      setGuardians(prev => prev.map(g => {
        if (g.alunoId === updatedGuardian.alunoId && g.id !== updatedGuardian.id && g.financeiro) {
          const disabledFin = { ...g, financeiro: false };
          saveDocument('guardians', disabledFin);
          return disabledFin;
        }
        return g;
      }));
    }
    showToast('Responsável Salvo', 'Dados do responsável financeiro atualizados no Firebase.', 'success');
  };

  // Handler: Save or update full enrollment record (e.g. Carta de Intenção 2027 data)
  const handleSaveEnrollment = (updatedEnrollment: Enrollment, logMovement: boolean = false): Promise<void> => {
    setEnrollments(prev => {
      const exists = prev.some(e => e.id === updatedEnrollment.id);
      if (exists) {
        return prev.map(e => e.id === updatedEnrollment.id ? updatedEnrollment : e);
      }
      return [...prev, updatedEnrollment];
    });

    // A gravação no banco leva um instante (e pode falhar: internet, limite de uso
    // do Firestore etc.). Guardamos a promessa pra quem chamou poder ESPERAR a
    // confirmação (ex.: abrir a visão dos pais só depois de gravado) e avisamos
    // "salvo" apenas quando o banco realmente confirmou — antes o aviso vinha na
    // hora, mesmo se a gravação falhasse sem ninguém saber.
    const gravacao = saveDocument('enrollments', updatedEnrollment);
    gravacao
      .then(() => showToast('Intenção Salva!', 'A Carta de Intenção de Rematrícula 2027 foi gravada no banco de dados.', 'success'))
      .catch((erro) => {
        // eslint-disable-next-line no-console
        console.error('[handleSaveEnrollment] Erro ao gravar no Firestore:', erro);
        showToast(
          'NÃO foi gravado no banco',
          'Abra o Console do navegador (F12) e procure a mensagem "Firestore Error" pra ver a causa exata.',
          'error',
          10000
        );
      });

    // Assim que a Carta de Intenção de Rematrícula é respondida (qualquer
    // resposta — Confirmada, Em Análise ou Não Renovará), cria automaticamente
    // a pré-matrícula do próximo ano, entrando em "Preparo da Terra". Isso dá
    // uma ideia real de vagas prováveis sem precisar esperar "Virar Ano
    // Letivo". Se a família responder de novo depois (mudou de ideia) e a
    // pré-matrícula ainda estiver em Preparo da Terra (equipe não mexeu
    // nela ainda), atualiza; se a equipe já avançou a fase, não mexe mais —
    // respeita o trabalho manual já feito.
    // Ano-alvo FIXO da carta (os campos são todos *2027) — e só a partir de um
    // registro de ano anterior, pra nunca gerar uma "pré-matrícula 2028" torta.
    const nextYear = ANO_CARTA_INTENCAO;
    const respostaCarta = updatedEnrollment.statusIntencao2027;
    if (respostaCarta && respostaCarta !== 'Pendente' && updatedEnrollment.ano < nextYear) {
      const turmaId = updatedEnrollment.turmaPropostaId2027;
      const turmaDetails = turmaId
        ? (classPrices.find(c => c.id === turmaId && (c.ano || 2026) === nextYear) || classPrices.find(c => c.id === turmaId))
        : undefined;
      const valorTabela = turmaDetails?.valorMensal ?? (updatedEnrollment.valorProposto2027 ?? 0);
      const valorFinal = updatedEnrollment.valorProposto2027 !== undefined ? updatedEnrollment.valorProposto2027 : valorTabela;
      const statusNegociacaoMap: Record<string, Enrollment['statusNegociacao']> = {
        'Confirmada': 'Confirmada',
        'Em Análise': 'Em Negociação',
        'Não Renovará': 'Cancelada',
      };

      const existingPreMatricula = enrollments.find(e => e.alunoId === updatedEnrollment.alunoId && e.ano === nextYear);

      if (!existingPreMatricula) {
        const preMatricula: Enrollment = {
          id: `enroll_${updatedEnrollment.alunoId}_${nextYear}`,
          alunoId: updatedEnrollment.alunoId,
          ano: nextYear,
          turmaRegularId: turmaId || updatedEnrollment.turmaRegularId,
          valorRegularOriginal: valorTabela,
          descontoMensal: Math.max(0, valorTabela - valorFinal),
          valorFinalRegular: valorFinal,
          statusNegociacao: statusNegociacaoMap[respostaCarta] || 'Pendente',
          faseProcesso: 'preparo_terra',
          anotacoes: `Pré-matrícula criada automaticamente a partir da resposta da Carta de Intenção de Rematrícula (${respostaCarta}).`
        };
        setEnrollments(prev => [...prev, preMatricula]);
        saveDocument('enrollments', preMatricula);
      } else if (getFaseProcesso(existingPreMatricula) === 'preparo_terra') {
        const preMatriculaAtualizada: Enrollment = {
          ...existingPreMatricula,
          turmaRegularId: turmaId || existingPreMatricula.turmaRegularId,
          valorRegularOriginal: valorTabela,
          descontoMensal: Math.max(0, valorTabela - valorFinal),
          valorFinalRegular: valorFinal,
          statusNegociacao: statusNegociacaoMap[respostaCarta] || existingPreMatricula.statusNegociacao,
        };
        setEnrollments(prev => prev.map(e => e.id === existingPreMatricula.id ? preMatriculaAtualizada : e));
        saveDocument('enrollments', preMatriculaAtualizada);
      }
    }

    if (logMovement) {
      const student = students.find(s => s.id === updatedEnrollment.alunoId);
      const movement: FinancialMovement = {
        id: `mov_carta_${Date.now()}`,
        alunoId: updatedEnrollment.alunoId,
        data: new Date().toISOString().split('T')[0],
        tipo: 'Desconto_Alterado',
        descricao: `Carta de Intenção 2027 salva para ${student?.nome || 'aluno'}. Valor Proposto: R$ ${updatedEnrollment.valorProposto2027 || 0}/mês.`,
        valorAnterior: updatedEnrollment.valorFinalRegular,
        valorNovo: updatedEnrollment.valorProposto2027 || 0
      };
      setMovements(prev => [...prev, movement]);
      saveDocument('movements', movement);
    }

    return gravacao;
  };

  // Handler: Save global pricing configurations
  const handleSavePrices = async (updatedClasses: RegularClass[], updatedContraturno: ContraturnoPrice[], year: number) => {
    // 1. Filter out existing items for this year from our state
    const otherYearsClasses = classPrices.filter(c => (c.ano || 2026) !== year);
    const otherYearsContraturno = contraturnoPrices.filter(cp => (cp.ano || 2026) !== year);

    // Ensure all new/updated items have the correct year and prefixed id
    const processedClasses = updatedClasses.map(c => {
      const prefix = `${year}_`;
      const finalId = c.id.startsWith(prefix) ? c.id : `${prefix}${c.id}`;
      return { ...c, id: finalId, ano: year };
    });

    const processedContraturno = updatedContraturno.map(cp => {
      const prefix = `${year}_`;
      const finalId = cp.id.startsWith(prefix) ? cp.id : `${prefix}${cp.id}`;
      return { ...cp, id: finalId, ano: year };
    });

    // Detect deleted classes for this specific year
    const existingIdsForYear = classPrices.filter(c => (c.ano || 2026) === year).map(c => c.id);
    const updatedIdsForYear = processedClasses.map(c => c.id);
    const deletedClassIds = existingIdsForYear.filter(id => !updatedIdsForYear.includes(id));

    // Detect deleted contraturno frequencies for this specific year
    const existingContraturnoIdsForYear = contraturnoPrices.filter(cp => (cp.ano || 2026) === year).map(cp => cp.id);
    const updatedContraturnoIdsForYear = processedContraturno.map(cp => cp.id);
    const deletedContraturnoIds = existingContraturnoIdsForYear.filter(id => !updatedContraturnoIdsForYear.includes(id));

    const newClassPrices = [...otherYearsClasses, ...processedClasses];
    const newContraturnoPrices = [...otherYearsContraturno, ...processedContraturno];

    setClassPrices(newClassPrices);
    setContraturnoPrices(newContraturnoPrices);

    await Promise.all([
      ...processedClasses.map(c => saveDocument('classPrices', c)),
      ...processedContraturno.map(cp => saveDocument('contraturnoPrices', cp)),
      ...deletedClassIds.map(id => deleteDocument('classPrices', id)),
      ...deletedContraturnoIds.map(id => deleteDocument('contraturnoPrices', id))
    ]);

    // Create a financial movement log
    const movement: FinancialMovement = {
      id: `mov_pricing_${Date.now()}`,
      alunoId: 'system',
      data: new Date().toISOString().split('T')[0],
      tipo: 'Reajuste_Geral',
      descricao: `Valores de referência de mensalidade e contraturno reajustados para o ano ${year} no painel de configurações.`,
      valorAnterior: 0,
      valorNovo: 0
    };
    setMovements(prev => [...prev, movement]);
    saveDocument('movements', movement);
    showToast('Tabela de Preços Salva', `Configurações de mensalidades para o ano ${year} foram salvas.`, 'success');
  };

  // Troca o ano ativo (Configurações). A virada roda UMA vez, quando o ano de destino ainda não tem matrículas.
  const handleChangeActiveYear = async (yr: number) => {
    if (yr > activeYear && !enrollments.some(e => e.ano === yr)) {
      await handleAdvanceSchoolYear(activeYear, yr);
    }
    setActiveYear(yr);
  };

  // Handler: Advance school year / Rollover to new academic year
  const handleAdvanceSchoolYear = async (fromYear: number, targetYear: number) => {
    try {
      setLoading(true);
      const newEnrollmentsToSave: Enrollment[] = [];
      const newMovementsToSave: FinancialMovement[] = [];
      const updatedEnrollments = [...enrollments];
      const today = new Date().toISOString().split('T')[0];
      // Alunos que já estavam na última turma (Benjoí) e concluem o
      // Fundamental neste ano-alvo — não recebem matrícula nova.
      const alunosFormandos: Student[] = [];

      // Filter active students
      const activeStudentsList = students.filter(s => s.status === 'ativo');

      for (const st of activeStudentsList) {
        // Check if student already has an enrollment for targetYear
        const existingTargetEnrollment = updatedEnrollments.find(e => e.alunoId === st.id && e.ano === targetYear);
        if (existingTargetEnrollment) {
          continue;
        }

        // Get previous year enrollment
        const prevEnrollment = updatedEnrollments.find(e => e.alunoId === st.id && e.ano === fromYear);

        // Matrícula do ano anterior foi Cancelada (família não renovou) —
        // não cria matrícula nova automática. Cancelar é por matrícula/ano,
        // não apaga o Student (status continua "ativo"), então sem esse
        // check o aluno voltava a aparecer sozinho no ano seguinte mesmo
        // tendo sido cancelado explicitamente pela equipe.
        if (prevEnrollment?.statusNegociacao === 'Cancelada') {
          continue;
        }

        // Calcular a próxima turma usando a função central getNextYearClass
        // (data.ts) — prioriza avançar 1 série a partir da turma atual do
        // aluno, só cai pra idade pura se ele for novo ou a série seguinte
        // não existir. A mesma função é usada na Carta de Intenção, pra não
        // ter duas contas diferentes divergindo entre si.
        const nextClass = getNextYearClass(st, prevEnrollment, classPrices, targetYear);

        // null = aluno já estava na última turma (Benjoí) e conclui o
        // Fundamental neste ano-alvo — não tem próxima série. Sem isso, o
        // sistema recriava a matrícula do aluno em Benjoí de novo todo ano,
        // "repetindo" quem já devia ter saído da escola.
        if (nextClass === null) {
          alunosFormandos.push(st);
          continue;
        }

        const isOnlyContraturno = prevEnrollment?.turmaRegularId === 'sem_regular';
        const baseRegularPrice = isOnlyContraturno ? 0 : nextClass.valorMensal;
        
        // Migrate discount from proposal or previous year
        let regularDiscount = 0;
        let finalRegularPrice = baseRegularPrice;

        if (!isOnlyContraturno) {
          if (prevEnrollment?.valorProposto2027 && targetYear === 2027) {
            finalRegularPrice = prevEnrollment.valorProposto2027;
            regularDiscount = Math.max(0, baseRegularPrice - finalRegularPrice);
          } else if (prevEnrollment?.tipoDescontoRegular === 'porcentagem' && prevEnrollment.valorDescontoRegularInput) {
            regularDiscount = Number((baseRegularPrice * (prevEnrollment.valorDescontoRegularInput / 100)).toFixed(2));
            finalRegularPrice = Math.max(0, baseRegularPrice - regularDiscount);
          } else if (prevEnrollment?.descontoMensal) {
            regularDiscount = Math.min(prevEnrollment.descontoMensal, baseRegularPrice);
            finalRegularPrice = Math.max(0, baseRegularPrice - regularDiscount);
          }
        }

        const newEnrollment: Enrollment = {
          id: `enroll_${st.id}_${targetYear}`,
          alunoId: st.id,
          ano: targetYear,
          turmaRegularId: isOnlyContraturno ? 'sem_regular' : (prevEnrollment?.turmaPropostaId2027 && targetYear === 2027 ? prevEnrollment.turmaPropostaId2027 : nextClass.id),
          valorRegularOriginal: baseRegularPrice,
          descontoMensal: regularDiscount,
          valorFinalRegular: finalRegularPrice,
          statusNegociacao: 'Pendente',
          faseProcesso: 'preparo_terra',
          anotacoes: `Transição automática para o ano letivo ${targetYear}. Turma: ${isOnlyContraturno ? 'Somente Contraturno' : nextClass.nome}.`,
          tipoDescontoRegular: prevEnrollment?.tipoDescontoRegular || 'reais',
          valorDescontoRegularInput: prevEnrollment?.valorDescontoRegularInput,
          tipoDescontoContraturno: prevEnrollment?.tipoDescontoContraturno || 'reais',
          valorDescontoContraturnoInput: prevEnrollment?.valorDescontoContraturnoInput,
          descontoContraturno: prevEnrollment?.descontoContraturno || 0,
          adicionarLanche: prevEnrollment?.adicionarLanche2027 !== undefined ? prevEnrollment.adicionarLanche2027 : (prevEnrollment?.adicionarLanche || false),
          valorLanche: prevEnrollment?.valorLanche2027 || prevEnrollment?.valorLanche || 250,
          adicionarAlmoco: prevEnrollment?.adicionarAlmoco2027 !== undefined ? prevEnrollment.adicionarAlmoco2027 : (prevEnrollment?.adicionarAlmoco || false),
          valorAlmoco: prevEnrollment?.valorAlmoco2027 || prevEnrollment?.valorAlmoco || 500,
          diaVencimento: (prevEnrollment?.diaVencimento2027 || prevEnrollment?.diaVencimento || '05') as any,
          descontoPontualidadeRegular: prevEnrollment?.descontoPontualidadeRegular ?? true,
          descontoPontualidadeContraturno: prevEnrollment?.descontoPontualidadeContraturno ?? false,
          descontoPontualidade: true
        };

        newEnrollmentsToSave.push(newEnrollment);
        updatedEnrollments.push(newEnrollment);

        // Movement statement for rollover
        const mov: FinancialMovement = {
          id: `mov_rollover_${st.id}_${targetYear}_${Date.now()}`,
          alunoId: st.id,
          data: today,
          tipo: 'Transição_Ano_Letivo',
          descricao: `Ciclo letivo avançado de ${fromYear} para ${targetYear}. Rematrícula inicializada na turma ${nextClass.nome} com status Pendente.`,
          valorAnterior: prevEnrollment?.valorFinalRegular || 0,
          valorNovo: finalRegularPrice
        };
        newMovementsToSave.push(mov);
      }

      // Save in Firebase
      // Matrículas primeiro: são o que importa. O extrato (movimento) é só histórico —
      // se ele for recusado (ex.: regras do Firestore desatualizadas), a virada não pode falhar por isso.
      await Promise.all(newEnrollmentsToSave.map(e => saveDocument('enrollments', e)));
      const resultadoMov = await Promise.allSettled(newMovementsToSave.map(m => saveDocument('movements', m)));
      const movGravados = newMovementsToSave.filter((_, i) => resultadoMov[i].status === 'fulfilled');
      if (movGravados.length < newMovementsToSave.length) {
        console.error('Movimentos da virada recusados:', resultadoMov.filter(r => r.status === 'rejected'));
        showToast('Matrículas criadas, extrato não', 'As matrículas foram criadas, mas o histórico (extrato) foi recusado pelo banco. Publique o firestore.rules atualizado no Console do Firebase.', 'info', 12000);
      }

      setEnrollments(updatedEnrollments);
      setMovements(prev => [...prev, ...movGravados]);
      setActiveYear(targetYear);

      // Trocar de ano chama essa função toda vez (pra garantir que todo
      // aluno novo tenha matrícula no ano certo), mas na maioria das vezes
      // não há nada novo pra fazer — já rodou antes. Só avisa quando algo
      // de fato mudou (matrícula nova ou formando identificado); senão a
      // troca de ano fica silenciosa, sem repetir a mesma notificação.
      if (newEnrollmentsToSave.length > 0 || alunosFormandos.length > 0) {
        showToast(
          `Virada para o Ano Letivo ${targetYear} Concluída!`,
          `${newEnrollmentsToSave.length} alunos avançaram de turma e suas rematrículas foram iniciadas como Pendentes no ciclo ${targetYear}.` +
            (alunosFormandos.length > 0
              ? ` ${alunosFormandos.length} aluno(s) concluíram o Fundamental (${alunosFormandos.map(s => s.nome).join(', ')}) e não receberam matrícula em ${targetYear}.`
              : ''),
          'success',
          10000
        );
      }
    } catch (error) {
      console.error('Error during school year rollover:', error);
      const detalhe = error instanceof Error ? error.message.slice(0, 160) : '';
      showToast('Erro na Virada de Ano', `Ocorreu um problema ao processar a virada de ano letivo.${detalhe ? ' Detalhe: ' + detalhe : ''}`, 'error', 12000);
    } finally {
      setLoading(false);
    }
  };

  // Handler: Zerar dados de rematrícula de teste — apaga as matrículas de
  // um ano futuro (ex: 2027) criadas nos testes, e limpa os campos de
  // intenção (statusIntencao2027, turmaPropostaId2027 etc.) que ficaram
  // gravados nas matrículas do ano base. Usado pra recomeçar do zero antes
  // de trabalhar "pra valer" com a rematrícula real.
  const handleResetRematriculas = async (targetYear: number) => {
    try {
      setLoading(true);

      const toDelete = enrollments.filter(e => e.ano === targetYear);
      await Promise.all(toDelete.map(e => deleteDocument('enrollments', e.id)));

      const camposParaLimpar: (keyof Enrollment)[] = [
        'valorProposto2027', 'turmaPropostaId2027', 'contraturnoDesejado2027',
        'diasContraturno2027', 'horarioSaida2027', 'periodoContraturno2027',
        'adicionarLanche2027', 'valorLanche2027', 'adicionarAlmoco2027', 'valorAlmoco2027',
        'valorContraturnoProposto2027', 'diaVencimento2027', 'descontoPontualidadeAtivo2027', 'cartaEnviadaEm2027',
        'statusIntencao2027', 'observacoesFamilia2027', 'dataIntencao2027', 'reuniaoData2027', 'reuniaoHora2027'
      ];
      const baseYearEnrollments = enrollments.filter(e => e.ano === targetYear - 1);
      const cleanedBaseYear = baseYearEnrollments.map(e => {
        const clean: Enrollment = { ...e };
        camposParaLimpar.forEach(campo => { delete (clean as any)[campo]; });
        return clean;
      });
      await Promise.all(cleanedBaseYear.map(e => saveDocument('enrollments', e)));

      setEnrollments(prev => {
        const withoutTargetYear = prev.filter(e => e.ano !== targetYear);
        return withoutTargetYear.map(e => cleanedBaseYear.find(c => c.id === e.id) || e);
      });

      if (activeYear >= targetYear) setActiveYear(targetYear - 1);

      showToast('Rematrículas zeradas', `Matrículas de ${targetYear} apagadas e respostas de intenção limpas. Pronto pra começar de verdade.`, 'success', 6000);
    } catch (error) {
      console.error('Error resetting rematriculas:', error);
      showToast('Erro ao zerar', 'Ocorreu um problema ao zerar os dados de rematrícula.', 'error');
    } finally {
      setLoading(false);
    }
  };


  // Handler: Logout / Lock session
  const handleLogout = async () => {
    await signOutUser();
  };

  // Logout automático por inatividade (só sessão de equipe de verdade —
  // nunca a sessão anônima dos links públicos da família, que não deve
  // expirar enquanto alguém está preenchendo com calma). Protege contra
  // acesso indevido se o computador/celular ficar destravado e sem uso.
  const INATIVIDADE_LIMITE_MS = 15 * 60 * 1000; // 15 minutos
  const INATIVIDADE_AVISO_MS = 60 * 1000; // avisa 1 min antes de deslogar
  useEffect(() => {
    if (!isStaffLoggedIn) return;

    let timerAviso: ReturnType<typeof setTimeout>;
    let timerLogout: ReturnType<typeof setTimeout>;

    const resetar = () => {
      clearTimeout(timerAviso);
      clearTimeout(timerLogout);
      timerAviso = setTimeout(() => {
        showToast(
          'Sessão prestes a expirar',
          'Sem uso há 14 minutos — você será desconectado em 1 minuto por segurança. Toque na tela para continuar.',
          'info',
          INATIVIDADE_AVISO_MS
        );
      }, INATIVIDADE_LIMITE_MS - INATIVIDADE_AVISO_MS);
      timerLogout = setTimeout(() => {
        handleLogout();
      }, INATIVIDADE_LIMITE_MS);
    };

    const eventos: (keyof WindowEventMap)[] = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    eventos.forEach(ev => window.addEventListener(ev, resetar, { passive: true }));
    resetar();

    return () => {
      clearTimeout(timerAviso);
      clearTimeout(timerLogout);
      eventos.forEach(ev => window.removeEventListener(ev, resetar));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStaffLoggedIn]);

  // Handler: criar acesso de um novo membro da equipe, direto pelo app
  const handleCreateTeamMember = async (email: string, password: string) => {
    try {
      await createTeamMemberAccount(email, password);
      showToast('Acesso criado', `A conta de ${email} foi criada. A pessoa já pode entrar com essa senha.`, 'success');
    } catch (error: any) {
      const code = error?.code || '';
      let msg = 'Não foi possível criar o acesso. Tente novamente.';
      if (code === 'auth/email-already-in-use') msg = 'Já existe uma conta com esse e-mail.';
      if (code === 'auth/weak-password') msg = 'A senha precisa ter pelo menos 6 caracteres.';
      if (code === 'auth/invalid-email') msg = 'E-mail inválido.';
      showToast('Erro ao criar acesso', msg, 'error');
      throw error;
    }
  };

  const availableYears = Array.from(
    new Set([
      2026,
      ...enrollments.map(e => e.ano),
      ...classPrices.map(cp => cp.ano || 2026)
    ])
  ).sort((a, b) => a - b);

  // Alunos do ano ativo: sem formandos, cancelados nem trancados
  const alunosDoAnoAtivo = getAlunosDoAno(students, enrollments, classPrices, activeYear);
  const totalStudentsCount = alunosDoAnoAtivo.length;
  const validStudentIds = new Set(alunosDoAnoAtivo.map(s => s.id));
  const validActiveYearEnrollments = enrollments.filter(e => e.ano === activeYear && validStudentIds.has(e.alunoId));
  const confirmedEnrollmentsCount = validActiveYearEnrollments.filter(e => e.statusNegociacao === 'Confirmada').length;
  const pendingEnrollmentsCount = validActiveYearEnrollments.filter(e => e.statusNegociacao === 'Pendente' || e.statusNegociacao === 'Em Negociação').length;
  const confirmedPercent = totalStudentsCount > 0 ? Math.min(100, Math.round((confirmedEnrollmentsCount / totalStudentsCount) * 100)) : 0;

  // Estatísticas específicas da tela de Contraturno (blocos vigentes = dataFim null)
  const activeContraturnosForHeader = contraturnos.filter(c => c.dataFim === null && validStudentIds.has(c.alunoId));
  const totalContraturnoCount = activeContraturnosForHeader.length;
  const totalMelacoCount = activeContraturnosForHeader.filter(c => c.natureza === 'Melaço').length;
  const totalMarmeladaCount = activeContraturnosForHeader.filter(c => c.natureza === 'Marmelada').length;

  // Só mostra a tela "Carregando do Firebase" quando existe alguém logado
  // (equipe) ou é um link público que está fazendo login anônimo automático.
  // Sem isso, um navegador que NUNCA logou nesse domínio (ex.: projeto
  // Firebase novo) ficava preso aqui pra sempre — a busca de dados só roda
  // depois de ter usuário logado, mas a tela de loading não deixava chegar
  // na Tela de Login pra fazer login em primeiro lugar.
  const aguardandoLoginAutomaticoPublico = !!(
    publicStudentId || isPublicFichaForm || isCoordenacaoView ||
    fichaSaudeStudentId || dadosGeraisStudentId || anamneseStudentId
  );
  if (loading && (currentUser || aguardandoLoginAutomaticoPublico)) {
    return (
      <div className="h-screen w-screen bg-brand-cream flex flex-col items-center justify-center font-sans text-slate-800" id="app-loading-viewport">
        <div className="flex flex-col items-center gap-4 text-center p-8 bg-white rounded-2xl border border-slate-100 shadow-xl max-w-sm">
          <div className="p-3 bg-brand-orange text-white rounded-full flex items-center justify-center animate-bounce shadow-md">
            <Sprout size={32} className="stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-brand-green-dark">Sítio-Escola Geranium</h1>
            <p className="text-xs text-slate-500 mt-1 uppercase tracking-wider font-bold">Carregando do Firebase...</p>
          </div>
          <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2 relative">
            <div className="h-full bg-brand-orange rounded-full animate-pulse" style={{ width: '100%' }}></div>
          </div>
          <p className="text-[10px] text-slate-400 italic">"Conectando à base de dados na nuvem..."</p>
        </div>
      </div>
    );
  }

  const handleExportBackup = (prefixo = 'backup_geranium') => {
    const backupData = {
      app: 'Gestor Sítio-Escola Geranium',
      version: '2026.1',
      exportedAt: new Date().toISOString(),
      totalStudents: students.length,
      students,
      guardians,
      enrollments,
      contraturnos,
      movements,
      classPrices,
    };

    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(backupData, null, 2)
    )}`;
    const dateStr = new Date().toISOString().slice(0, 10);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', jsonString);
    downloadAnchor.setAttribute('download', `${prefixo}_${dateStr}_${new Date().toTimeString().slice(0, 5).replace(':', 'h')}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showToast('Backup Exportado', 'O arquivo JSON com a cópia de segurança foi baixado com sucesso.', 'info');
  };

  const handleImportBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      if (!data.students || !Array.isArray(data.students) || !data.enrollments || !Array.isArray(data.enrollments)) {
        showToast('Arquivo Inválido', 'O arquivo de backup é incompatível ou está corrompido.', 'error', 5000);
        return;
      }

      const dateInfo = data.exportedAt ? new Date(data.exportedAt).toLocaleString('pt-BR') : 'sem data';
      const countInfo = `${data.students.length} alunos e ${data.enrollments.length} matrículas`;

      const digitado = prompt(
        `ATENÇÃO: restaurar o backup do dia ${dateInfo} (${countInfo}) SUBSTITUI registros inteiros no banco ` +
        `(Carta de Intenção, dados dos responsáveis, status dos alunos) pelos que estão no arquivo.\n\n` +
        `Se o arquivo for antigo, você PERDE o que foi feito depois dele. Uma cópia do banco atual será baixada antes.\n\n` +
        `Para continuar, digite RESTAURAR:`
      );
      if ((digitado ?? '').trim().toUpperCase() !== 'RESTAURAR') {
        showToast('Restauração cancelada', 'Nada foi alterado.', 'info');
        event.target.value = '';
        return;
      }
      // cópia de segurança do estado atual, antes de gravar qualquer coisa
      handleExportBackup('backup_antes_de_restaurar');
      await limparCacheLocal(); // na próxima abertura relê tudo do banco

      setLoading(true);

      // Grava documento por documento e junta os resultados: um registro recusado pelo banco
      // não derruba o resto, e o aviso final diz exatamente qual foi recusado e por quê.
      const falhas: string[] = [];
      let gravados = 0;
      const gravar = async (colecao: string, lista: any[] | undefined) => {
        if (!Array.isArray(lista)) return [] as any[];
        const ok: any[] = [];
        const res = await Promise.allSettled(lista.map(d => saveDocument(colecao, d)));
        res.forEach((r, i) => {
          if (r.status === 'fulfilled') { ok.push(lista[i]); gravados++; }
          else {
            const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
            falhas.push(`${colecao}/${lista[i]?.id ?? '?'}: ${msg.slice(0, 120)}`);
          }
        });
        return ok;
      };
      // Mescla pelo id (não substitui a lista inteira na tela): um arquivo parcial não esvazia nada.
      const mescla = <T extends { id: string }>(prev: T[], novos: T[]) => {
        if (novos.length === 0) return prev;
        const m = new Map(novos.map(n => [n.id, n]));
        const base = prev.map(p => m.get(p.id) ?? p);
        const ids = new Set(prev.map(p => p.id));
        return [...base, ...novos.filter(n => !ids.has(n.id))];
      };

      const st = await gravar('students', data.students);
      if (st.length) setStudents(prev => mescla(prev, st).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
      const gu = await gravar('guardians', data.guardians);
      if (gu.length) setGuardians(prev => mescla(prev, gu));
      const en = await gravar('enrollments', data.enrollments);
      if (en.length) setEnrollments(prev => mescla(prev, en));
      const ct = await gravar('contraturnos', data.contraturnos);
      if (ct.length) setContraturnos(prev => mescla(prev, ct));
      const mv = await gravar('movements', data.movements);
      if (mv.length) setMovements(prev => mescla(prev, mv));
      const cp = await gravar('classPrices', data.classPrices);
      if (cp.length) setClassPrices(prev => mescla(prev, cp));

      setLoading(false);
      if (falhas.length === 0) {
        showToast('Backup Restaurado', `${gravados} registro(s) gravados no Firebase com sucesso.`, 'success', 6000);
      } else {
        console.error('Registros recusados na restauração:', falhas);
        showToast(`Restauração parcial: ${falhas.length} recusado(s)`, `${gravados} gravados. Primeiro recusado: ${falhas[0]}`, 'error', 20000);
      }
    } catch (err) {
      console.error('Erro ao restaurar backup:', err);
      setLoading(false);
      const detalhe = err instanceof Error ? err.message.slice(0, 160) : '';
      showToast('Erro ao Restaurar Backup', `Verifique se o arquivo importado é um JSON válido e estruturado.${detalhe ? ' Detalhe: ' + detalhe : ''}`, 'error', 15000);
    }
    event.target.value = '';
  };

  if (isCoordenacaoView) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-bold text-slate-700 font-display">Carregando...</p>
          </div>
        </div>
      );
    }

    const senhaConfigurada = settings.find(s => s.id === 'coordenacaoSenha')?.value || '789654';

    if (!coordenacaoDesbloqueada) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (coordenacaoSenhaInput === senhaConfigurada) {
                setCoordenacaoErro('');
                setCoordenacaoDesbloqueada(true);
              } else {
                setCoordenacaoErro('Senha incorreta.');
              }
            }}
            className="w-full max-w-xs bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-4 text-center"
          >
            <div className="w-12 h-12 bg-brand-green-dark rounded-xl flex items-center justify-center mx-auto">
              <CalendarDays size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold font-display text-brand-green-dark">Coordenação</h1>
              <p className="text-xs text-slate-500">Escala do Contraturno</p>
            </div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={coordenacaoSenhaInput}
              onChange={(e) => { setCoordenacaoSenhaInput(e.target.value); setCoordenacaoErro(''); }}
              placeholder="Senha"
              className="w-full text-center text-sm px-3 py-2.5 rounded-lg border border-slate-200 focus:border-brand-green-light focus:outline-none tracking-widest"
            />
            {coordenacaoErro && <p className="text-xs font-bold text-rose-600">{coordenacaoErro}</p>}
            <button
              type="submit"
              className="w-full py-2.5 bg-brand-orange hover:bg-brand-orange-hover text-white text-xs font-bold uppercase tracking-wider rounded-lg cursor-pointer"
            >
              Entrar
            </button>
          </form>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-brand-cream font-sans">
        <header className="bg-brand-green-dark text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays size={18} />
            <span className="text-sm font-bold font-display">Coordenação — Escala do Contraturno</span>
          </div>
          <button
            onClick={() => {
              setCoordenacaoDesbloqueada(false);
              setCoordenacaoSenhaInput('');
              setCoordenacaoTemEdicaoLocal(false);
              setCoordenacaoContraturnos(contraturnos);
              setCoordenacaoDailyExceptions(dailyExceptions);
            }}
            className="text-[11px] font-bold text-emerald-200 hover:text-white cursor-pointer"
          >
            Bloquear
          </button>
        </header>
        <main className="p-4 md:p-6">
          <ContraturnoSchedule
            students={students}
            contraturnos={coordenacaoContraturnos}
            enrollments={enrollments}
            classPrices={classPrices}
            activeYear={activeYear}
            dailyExceptions={coordenacaoDailyExceptions}
            onAddDailyException={(exception) => {
              setCoordenacaoTemEdicaoLocal(true);
              const nova: ContraturnoDailyException = {
                ...exception,
                id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              };
              setCoordenacaoDailyExceptions(prev => [...prev, nova]);
            }}
            onRemoveDailyException={(id) => {
              setCoordenacaoTemEdicaoLocal(true);
              setCoordenacaoDailyExceptions(prev => prev.filter(e => e.id !== id));
            }}
            onUpdateContraturnoNatureza={(alunoId, segmentId, newNatureza) => {
              setCoordenacaoTemEdicaoLocal(true);
              setCoordenacaoContraturnos(prev => prev.map(c => c.id === segmentId ? { ...c, natureza: newNatureza } : c));
            }}
            onUpdateContraturnoDays={(alunoId, segmentId, newDays) => {
              setCoordenacaoTemEdicaoLocal(true);
              setCoordenacaoContraturnos(prev => prev.map(c => c.id === segmentId ? { ...c, diasSemana: newDays } : c));
            }}
          />
          {coordenacaoTemEdicaoLocal && (
            <div className="max-w-2xl mx-auto mt-4 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 flex items-center justify-between gap-3">
              <p className="text-xs text-amber-800">
                Você fez ajustes pontuais nesta tela — eles <strong>não são gravados</strong> no sistema principal, valem só aqui até você recarregar a página.
              </p>
              <button
                onClick={() => {
                  setCoordenacaoTemEdicaoLocal(false);
                  setCoordenacaoContraturnos(contraturnos);
                  setCoordenacaoDailyExceptions(dailyExceptions);
                }}
                className="shrink-0 text-[11px] font-bold text-amber-900 underline cursor-pointer"
              >
                Desfazer tudo
              </button>
            </div>
          )}

          {/* Enviar sugestão de alteração para o sistema principal */}
          <div className="max-w-2xl mx-auto mt-4 bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <h4 className="text-xs font-bold text-slate-700">💬 Enviar sugestão para a coordenação/equipe</h4>
            <p className="text-[11px] text-slate-500">
              Quer que uma mudança dessas vire permanente, ou tem algum outro recado? Escreva aqui — a equipe vê essa mensagem assim que abrir o sistema.
            </p>
            <textarea
              rows={2}
              value={coordenacaoSugestaoTexto}
              onChange={(e) => { setCoordenacaoSugestaoTexto(e.target.value); setCoordenacaoSugestaoEnviada(false); }}
              placeholder=""
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 focus:border-brand-green-light focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              {coordenacaoSugestaoEnviada ? (
                <span className="text-[11px] font-bold text-emerald-700">✓ Sugestão enviada!</span>
              ) : <span />}
              <button
                onClick={async () => {
                  if (!coordenacaoSugestaoTexto.trim()) return;
                  await handleEnviarSugestaoCoordenacao(coordenacaoSugestaoTexto.trim());
                  setCoordenacaoSugestaoTexto('');
                  setCoordenacaoSugestaoEnviada(true);
                }}
                disabled={!coordenacaoSugestaoTexto.trim()}
                className="px-3 py-1.5 bg-brand-green-dark hover:bg-emerald-900 text-white text-xs font-bold rounded-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Enviar sugestão
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (erroCargaNucleo) {
    return (
      <div className="min-h-screen bg-brand-cream flex items-center justify-center p-6 font-sans">
        <div className="max-w-sm text-center space-y-3 bg-white border border-rose-200 rounded-xl p-6 shadow-sm">
          <p className="text-3xl">⚠️</p>
          <h2 className="font-display font-bold text-brand-green-dark">Não foi possível carregar os dados</h2>
          <p className="text-sm text-slate-600">
            O banco não respondeu agora. Para não gravar nada por cima de dados certos, o sistema não abre com a lista incompleta.
            Tente de novo em alguns minutos.
          </p>
          <button onClick={() => window.location.reload()}
            className="px-4 py-2 bg-brand-orange hover:bg-brand-orange-hover text-white text-sm font-bold rounded-lg cursor-pointer">
            Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  if (fichaSaudeStudentId) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-bold text-slate-700 font-display">Carregando Ficha de Saúde...</p>
          </div>
        </div>
      );
    }
    const alunoFichaSaude = students.find(s => s.id === fichaSaudeStudentId);
    if (!alunoFichaSaude) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans text-center">
          <p className="text-sm font-bold text-slate-600">Link inválido ou aluno não encontrado. Confira o link com a secretaria.</p>
        </div>
      );
    }
    const fichaExistente = fichasSaude.find(f => f.alunoId === fichaSaudeStudentId);
    return (
      <FichaSaudeForm
        student={alunoFichaSaude}
        existingFicha={fichaExistente}
        onSubmit={handleSaveFichaSaude}
      />
    );
  }

  if (dadosGeraisStudentId) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-bold text-slate-700 font-display">Carregando...</p>
          </div>
        </div>
      );
    }
    const alunoDadosGerais = students.find(s => s.id === dadosGeraisStudentId);
    if (!alunoDadosGerais) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans text-center">
          <p className="text-sm font-bold text-slate-600">Link inválido ou aluno não encontrado. Confira o link com a secretaria.</p>
        </div>
      );
    }
    return (
      <FichaDadosGeraisForm
        classPrices={classPrices}
        activeYear={activeYear}
        existingStudent={alunoDadosGerais}
        existingGuardians={guardians.filter(g => g.alunoId === dadosGeraisStudentId)}
        onUpdate={handleUpdateStudentDadosGerais}
      />
    );
  }

  if (anamneseStudentId) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-bold text-slate-700 font-display">Carregando Ficha de Anamnese...</p>
          </div>
        </div>
      );
    }
    const alunoAnamnese = students.find(s => s.id === anamneseStudentId);
    if (!alunoAnamnese) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans text-center">
          <p className="text-sm font-bold text-slate-600">Link inválido ou aluno não encontrado. Confira o link com a secretaria.</p>
        </div>
      );
    }
    const idadeParaNatureza = calculateAgeAtCutoff(alunoAnamnese.nascimento, activeYear);
    const naturezaAluno = getRegularClassForAgeDynamic(idadeParaNatureza, classPrices, activeYear).natureza;
    const fichaAnamneseExistente = fichasAnamnese.find(f => f.alunoId === anamneseStudentId);
    return (
      <FichaAnamneseForm
        student={alunoAnamnese}
        natureza={naturezaAluno}
        existingFicha={fichaAnamneseExistente}
        onSubmit={handleSaveFichaAnamnese}
      />
    );
  }

  if (isPublicFichaForm) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-bold text-slate-700 font-display">Carregando formulário...</p>
          </div>
        </div>
      );
    }
    return (
      <FichaDadosGeraisForm
        classPrices={classPrices}
        activeYear={activeYear}
        onSubmit={handleAddStudentFromPublicForm}
      />
    );
  }

  if (publicStudentId) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 border-4 border-brand-orange border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-sm font-bold text-slate-700 font-display">Carregando Carta de Intenção 2027...</p>
          </div>
        </div>
      );
    }

    const parentStudent = students.find(s => s.id === publicStudentId);
    if (parentStudent) {
      const parentGuardian = guardians.find(g => g.alunoId === parentStudent.id && g.financeiro) || guardians.find(g => g.alunoId === parentStudent.id);
      // A Carta de Intenção deve operar sobre a matrícula do ANO ATIVO —
      // depois de "Virar Ano Letivo", isso já é o registro de 2027 (criado
      // em Preparo da Terra), não mais o de 2026.
      // A Carta de Intenção 2027 é sempre baseada no ano 2026, independente
      // do "ano ativo" global do sistema — ver mesma correção em
      // StudentProfile.tsx (enrollmentBaseParaCarta).
      const parentEnrollment = getEnrollmentBaseDaCarta(parentStudent.id, enrollments);
      const parentContraturno = contraturnos.find(c => c.alunoId === parentStudent.id && c.dataFim === null);

      return (
        <ParentCartaPortal
          student={parentStudent}
          guardian={parentGuardian}
          enrollment={parentEnrollment}
          activeContraturno={parentContraturno}
          classPrices={classPrices}
          contraturnoPrices={contraturnoPrices}
          onSaveResponse={(updatedEnrollment) => handleSaveEnrollment(updatedEnrollment, true)}
        />
      );
    }
  }

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen w-screen bg-brand-cream flex items-center justify-center">
        <Loader2 className="animate-spin text-brand-green-dark" size={28} />
      </div>
    );
  }

  if (!isStaffLoggedIn) {
    return (
      <LoginScreen 
        onLoginSuccess={() => { /* onAuthStateChanged já atualiza currentUser automaticamente */ }} 
      />
    );
  }

  return (
    <div className="h-screen bg-brand-cream font-sans text-slate-800 flex overflow-hidden" id="app-viewport">
      {/* Sidebar Navigation - Desktop */}
      <aside className="w-56 h-full bg-brand-green-dark flex flex-col shrink-0 hidden md:flex border-r border-emerald-900/40" id="app-sidebar">
        <div className="p-4 flex items-center gap-3 border-b border-emerald-900/30">
          <div className="bg-white p-1.5 rounded-lg shrink-0 shadow-xs flex items-center justify-center">
            <img 
              src="https://sitioescolageranium.com.br/imagens/logo-sitio-escola-geranium.png" 
              alt="Sítio Geranium" 
              className="h-8 w-auto object-contain" 
              referrerPolicy="no-referrer"
            />
          </div>
          <div>
            <h1 className="text-white font-display font-bold text-sm tracking-tight leading-none">Sítio Geranium</h1>
            <p className="text-[9px] text-brand-orange mt-1 uppercase tracking-wider font-bold">Sítio-escola</p>
          </div>
        </div>

        {/* Sidebar Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" id="sidebar-nav">
          {[
            { id: 'dashboard', label: 'Painel Principal', icon: LayoutDashboard },
            { id: 'students', label: 'Fichas de Alunos', icon: Users },
            { id: 'contratos', label: 'Contratos', icon: FileText },
            { id: 'vivencias', label: 'Vivências', icon: Leaf },
            { id: 'uniformes', label: 'Uniformes', icon: Shirt },
            { id: 'escala', label: 'Contraturno', icon: CalendarDays },
            { id: 'importar', label: 'Importar', icon: Upload },
            { id: 'pricing', label: 'Configurações', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  isActive 
                    ? 'bg-brand-green-light/30 text-white shadow-xs border-l-2 border-brand-orange' 
                    : 'text-emerald-100 hover:text-white hover:bg-brand-green-light/20'
                }`}
              >
                <Icon size={15} className={isActive ? 'text-brand-orange' : 'text-emerald-300'} />
                <span>{tab.label}</span>
              </button>
            );
          })}

          <div className="pt-2 border-t border-emerald-900/30 mt-2">
            <button
              onClick={() => handleExportBackup()}
              className="w-full flex items-center gap-3 px-3 py-2 text-xs font-semibold rounded-md text-emerald-200 hover:text-white hover:bg-emerald-900/40 transition-all border border-emerald-800/50 cursor-pointer"
              title="Baixar cópia de segurança em arquivo JSON"
            >
              <Download size={14} className="text-brand-orange shrink-0" />
              <span>Baixar Backup JSON</span>
            </button>
            <p className="mt-2 px-1 text-[9px] text-emerald-300/60" title="Data e hora em que esta versão do sistema foi publicada">
              Versão publicada: {VERSAO_PUBLICADA}
            </p>
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-emerald-900/30 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-brand-orange flex items-center justify-center text-white font-bold text-xs uppercase shadow-xs">
              SG
            </div>
            <div>
              <div className="text-xs text-white font-semibold">Admin Escolar</div>
              <div className="text-[10px] text-emerald-300">Sítio-escola</div>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="p-1.5 text-emerald-300 hover:text-white hover:bg-brand-green-light/20 rounded-md transition-colors cursor-pointer"
            title="Bloquear Acesso"
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile Header / Navigation */}
        <header className="bg-brand-green-dark text-white px-4 py-2.5 flex items-center justify-between md:hidden shrink-0" id="mobile-header">
          <div className="flex items-center gap-2.5">
            <div className="bg-white p-1 rounded-lg shrink-0 flex items-center justify-center">
              <img 
                src="https://sitioescolageranium.com.br/imagens/logo-sitio-escola-geranium.png" 
                alt="Sítio Geranium" 
                className="h-7 w-auto object-contain" 
                referrerPolicy="no-referrer"
              />
            </div>
            <h1 className="font-display font-bold text-sm tracking-tight">Sítio Geranium</h1>
          </div>
          <button 
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-1.5 hover:bg-brand-green-light/20 rounded-lg transition-colors text-emerald-100 hover:text-white"
          >
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </header>

        {/* Mobile Navigation Drawer */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="md:hidden bg-brand-green-dark border-b border-emerald-900/30 px-4 py-2 flex flex-col gap-1 shrink-0"
            >
              {[
                { id: 'dashboard', label: 'Painel Principal', icon: LayoutDashboard },
                { id: 'students', label: 'Fichas de Alunos', icon: Users },
                { id: 'contratos', label: 'Contratos', icon: FileText },
                { id: 'vivencias', label: 'Vivências', icon: Leaf },
            { id: 'uniformes', label: 'Uniformes', icon: Shirt },
                { id: 'escala', label: 'Contraturno', icon: CalendarDays },
                { id: 'importar', label: 'Importar', icon: Upload },
                { id: 'pricing', label: 'Configurações', icon: Settings },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-3 px-3 py-2 text-xs font-semibold rounded-md transition-all ${
                      isActive 
                        ? 'bg-brand-green-light/30 text-white' 
                        : 'text-emerald-100 hover:bg-brand-green-light/20'
                    }`}
                  >
                    <Icon size={14} className={isActive ? 'text-brand-orange' : 'text-emerald-300'} />
                    {tab.label}
                  </button>
                );
              })}
              <button
                onClick={() => {
                  handleExportBackup();
                  setIsMobileMenuOpen(false);
                }}
                className="flex items-center gap-3 px-3 py-2 text-xs font-semibold rounded-md transition-all text-emerald-200 hover:bg-emerald-900/40 border-t border-emerald-900/20 mt-1"
              >
                <Download size={14} className="text-brand-orange" />
                Baixar Backup JSON
              </button>
              <p className="px-3 py-1 text-[9px] text-emerald-300/60">
                Versão publicada: {VERSAO_PUBLICADA}
              </p>
              <button
                onClick={() => {
                  handleLogout();
                  setIsMobileMenuOpen(false);
                }}
                className="flex items-center gap-3 px-3 py-2 text-xs font-semibold rounded-md transition-all text-rose-300 hover:bg-rose-950/40"
              >
                <LogOut size={14} className="text-rose-400" />
                Sair do Sistema (Bloquear)
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Global Statistics / Top Header inside Main Content */}
        <header className="bg-white border-b border-[#FAF9F5] py-2 md:py-3 px-4 md:px-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 shrink-0" id="main-header">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 font-display">
            {activeTab === 'escala' ? (
              <>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Total no Contraturno</p>
                  <p className="text-lg font-extrabold text-brand-green-dark leading-tight">{totalContraturnoCount}</p>
                </div>
                <div className="sm:border-l sm:pl-8 border-slate-200">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Melaço</p>
                  <p className="text-lg font-extrabold text-brand-orange leading-tight">{totalMelacoCount}</p>
                </div>
                <div className="sm:border-l sm:pl-8 border-slate-200">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Marmelada</p>
                  <p className="text-lg font-extrabold text-brand-green-light leading-tight">{totalMarmeladaCount}</p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Total Alunos</p>
                  <p className="text-lg font-extrabold text-brand-green-dark leading-tight">{totalStudentsCount}</p>
                </div>
                <div className="sm:border-l sm:pl-8 border-slate-200">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Matriculados {activeYear}</p>
                  <p className="text-lg font-extrabold text-brand-green-dark leading-tight">
                    {confirmedEnrollmentsCount} <span className="text-xs text-brand-green-light font-normal ml-1">({confirmedPercent}%)</span>
                  </p>
                </div>
                <div className="sm:border-l sm:pl-8 border-slate-200">
                  <p className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">Pendente / Negociação</p>
                  <p className="text-lg font-extrabold text-brand-orange leading-tight">{pendingEnrollmentsCount}</p>
                </div>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full lg:w-auto lg:flex-1 lg:justify-end">
            <div className="w-full sm:w-72 lg:w-64 xl:w-80 shrink-0">
            <BuscaRapida
              students={students}
              guardians={guardians}
              enrollments={enrollments}
              classPrices={classPrices}
              activeYear={activeYear}
              onNavigateWithStudent={handleNavigateWithStudent}
            />
            </div>
            <button 
              onClick={() => handleExportBackup()}
              className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold rounded shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 font-display"
              title="Baixar cópia de segurança completa do banco de dados em formato JSON"
            >
              <Download size={14} />
              Baixar Backup
            </button>

            <label className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 font-display border border-slate-300">
              <Upload size={14} className="text-slate-500" />
              Restaurar
              <input 
                type="file" 
                accept=".json" 
                onChange={handleImportBackup} 
                className="hidden" 
              />
            </label>

            <button 
              onClick={() => setActiveTab('students')}
              className="px-4 py-1.5 bg-brand-orange hover:bg-brand-orange-hover text-white text-xs font-bold rounded shadow-xs transition-colors cursor-pointer uppercase tracking-wider font-display ml-1"
            >
              NOVO ALUNO
            </button>
          </div>
        </header>

        {/* Main Content Scroll Container */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 bg-brand-cream" id="main-stage">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="w-full"
            >
              {activeTab === 'dashboard' && (
                <Dashboard 
                  students={students} 
                  guardians={guardians}
                  enrollments={enrollments} 
                  contraturnos={contraturnos} 
                  activeYear={activeYear}
                  availableYears={availableYears}
                  onSelectActiveYear={setActiveYear}
                  onAdvanceSchoolYear={handleAdvanceSchoolYear}
                  onResetRematriculas={handleResetRematriculas}
                  classPrices={classPrices}
                  packDocuments={packDocuments}
                  coordenacaoSugestoes={coordenacaoSugestoes}
                  onResolveSugestao={handleMarcarSugestaoResolvida}
                  onSaveEnrollment={handleSaveEnrollment}
                  onNavigate={setActiveTab} 
                  onNavigateWithStudent={handleNavigateWithStudent}
                  onImportGeraniumData={handleImportGeraniumData}
                  onClearDatabase={handleClearDatabase}
                />
              )}
              {activeTab === 'students' && (
                <StudentProfile 
                  students={students} 
                  guardians={guardians} 
                  enrollments={enrollments} 
                  contraturnos={contraturnos} 
                  movements={movements}
                  negotiationHistory={negotiationHistory}
                  fichasSaude={fichasSaude}
                  fichasAnamnese={fichasAnamnese}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  activeYear={activeYear}
                  selectedStudentId={selectedStudentId}
                  onSelectStudent={setSelectedStudentId}
                  onNavigateWithStudent={handleNavigateWithStudent}
                  onAddStudent={handleAddStudent}
                  onUpdateStudent={handleUpdateStudent}
                  onDeleteStudent={handleDeleteStudent}
                  onAddGuardian={handleAddGuardian}
                  onDeleteGuardian={handleDeleteGuardian}
                  onUpdateGuardian={handleUpdateGuardian}
                  onUpdateEnrollmentClass={handleUpdateEnrollmentClass}
                  onUpdateContraturnoNatureza={handleUpdateContraturnoNatureza}
                  onUpdateContraturnoDays={handleUpdateContraturnoDays}
                  onSaveEnrollment={handleSaveEnrollment}
                  onConfirmNegotiation={handleConfirmNegotiation}
                />
              )}
              {activeTab === 'negotiation' && (
                <NegotiationCalc 
                  students={students} 
                  guardians={guardians} 
                  enrollments={enrollments} 
                  contraturnos={contraturnos}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  selectedStudentId={selectedStudentId}
                  activeYear={activeYear}
                  negotiationHistory={negotiationHistory}
                  onSelectStudent={setSelectedStudentId}
                  onConfirmNegotiation={handleConfirmNegotiation}
                />
              )}
              {activeTab === 'rematricula' && (
                <RematriculaList 
                  students={students} 
                  guardians={guardians} 
                  enrollments={enrollments} 
                  contraturnos={contraturnos}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  preselectedStudentId={filtroListaAluno}
                  onNavigateBack={() => setActiveTab('dashboard')}
                  onUpdateEnrollmentStatus={handleUpdateEnrollmentStatus}
                  onUpdateEnrollmentNotes={handleUpdateEnrollmentNotes}
                  onUpdateEnrollmentDiscounts={handleUpdateEnrollmentDiscounts}
                  onSaveEnrollment={handleSaveEnrollment}
                  onUpdateStudent={handleUpdateStudent}
                />
              )}
              {activeTab === 'contratos' && (
                <ContratosTab
                  students={students}
                  guardians={guardians}
                  enrollments={enrollments}
                  contraturnos={contraturnos}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  onSaveEnrollment={handleSaveEnrollment}
                  showToast={showToast}
                />
              )}
              {activeTab === 'vivencias' && (
                <VivenciasTab showToast={showToast} />
              )}
              {activeTab === 'uniformes' && (
                <UniformesTab
                  students={students}
                  guardians={guardians}
                  enrollments={enrollments}
                  contraturnos={contraturnos}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  showToast={showToast}
                />
              )}
              {activeTab === 'importar' && (
                <ImportarTab
                  students={students}
                  guardians={guardians}
                  enrollments={enrollments}
                  showToast={showToast}
                  onExportBackup={handleExportBackup}
                  onApplied={({ guardiansAtualizados, guardiansCriados, studentsCriados }) => {
                    if (studentsCriados.length) setStudents(prev => [...prev, ...studentsCriados].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
                    setGuardians(prev => {
                      const novos = new Map(guardiansAtualizados.map(g => [g.id, g]));
                      return [...prev.map(g => novos.get(g.id) ?? g), ...guardiansCriados];
                    });
                  }}
                />
              )}
              {activeTab === 'escala' && (
                <ContraturnoSchedule 
                  students={students} 
                  contraturnos={contraturnos} 
                  enrollments={enrollments}
                  classPrices={classPrices}
                  activeYear={activeYear}
                  dailyExceptions={dailyExceptions}
                  onAddDailyException={handleAddDailyException}
                  onRemoveDailyException={handleRemoveDailyException}
                  onUpdateContraturnoNatureza={handleUpdateContraturnoNatureza}
                  onUpdateContraturnoDays={handleUpdateContraturnoDays}
                />
              )}
              {activeTab === 'pricing' && (
                <PricingSettings 
                  activeYear={activeYear}
                  availableYears={availableYears}
                  onChangeActiveYear={handleChangeActiveYear}
                  classPrices={classPrices}
                  contraturnoPrices={contraturnoPrices}
                  onSavePrices={handleSavePrices}
                  currentUserEmail={currentUser?.email || undefined}
                  onCreateTeamMember={handleCreateTeamMember}
                  packDocuments={packDocuments}
                  onUploadPackDocument={handleUploadPackDocument}
                  onRemovePackDocument={handleRemovePackDocument}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Bottom Activity Bar / Footer */}
        <footer className="h-9 bg-brand-green-dark border-t border-emerald-900/20 flex items-center justify-between px-6 text-[10px] text-emerald-200/80 print:hidden shrink-0">
          <div className="flex items-center">
            <span className="w-2 h-2 rounded-full bg-emerald-400 mr-2 animate-pulse"></span>
            Sítio-escola Conectado
          </div>
          <div>Cerrado • Brasília, DF</div>
          <div className="italic font-serif text-brand-sand hidden sm:block">"Pedagogia do Encontro, Sustentabilidade e Amor ao Ritmo da Infância"</div>
        </footer>

        {/* Global System Toast Notifications */}
        <ToastContainer toasts={toasts} onDismiss={handleDismissToast} />
      </div>
    </div>
  );
}
