export type StudentStatus = 'ativo' | 'trancado' | 'cancelado' | 'inativo';

export interface Student {
  id: string;
  nome: string;
  nascimento: string; // YYYY-MM-DD
  dataEntrada: string; // YYYY-MM-DD
  observacoes: string;
  status: StudentStatus;
  cpf?: string;
  comoConheceuEscola?: string;
  autorizadosBuscar?: string; // nomes de pessoas extras autorizadas a buscar a criança
  irmaosIds?: string[]; // IDs de outros Students que são irmãos matriculados na escola
  origemCadastro?: 'auto' | 'staff'; // 'auto' = criado pela própria família via Ficha de Dados Gerais pública
  /** Família com parceria/troca de serviços: negociar pessoalmente ANTES de enviar a Carta de Intenção. */
  parceria?: boolean;
  /** Data (AAAA-MM-DD) em que a mensagem de convite para a conversa foi aberta no WhatsApp. */
  parceriaMensagemEm?: string;
}

export type EstadoCivil = 'Solteiro(a)' | 'Casado(a)' | 'Divorciado(a)' | 'Viúvo(a)' | 'União estável' | 'Outro';

export interface Guardian {
  id: string;
  alunoId: string;
  nome: string;
  parentesco: string; // e.g. Mãe, Pai, Tio, Avó, "Outro: <especificação>"
  /** @deprecated use `telefone` instead. Kept optional only for backward-compat during migration. */
  contato?: string;
  telefone: string; // substitui o antigo campo "contato"
  email?: string;
  cpf?: string;
  rg?: string;
  endereco?: string;
  dataNascimento?: string; // YYYY-MM-DD
  estadoCivil?: EstadoCivil;
  /** Exigidos nos contratos (qualificação do CONTRATANTE). Ex.: "brasileira". */
  nacionalidade?: string;
  profissao?: string;
  financeiro: boolean; // Marks who is responsible for payments — só um Guardian por aluno deve ser true
}

export interface RegularClass {
  id: string;
  nome: string;
  natureza: 'Infantil' | 'Fundamental';
  idadeRef: number;
  valorMensal: number;
  ano?: number;
}

export type ContraturnoNature = 'Melaço' | 'Marmelada';
export type ContraturnoPeriod = 'Parcial' | 'Completo';

export interface ContraturnoSegment {
  id: string;
  alunoId: string;
  dataInicio: string; // YYYY-MM-DD
  dataFim: string | null; // null means active/ongoing
  natureza: ContraturnoNature; // 'Melaço' (up to 4 years old) or 'Marmelada' (5+ years old)
  diasSemana: ('Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex')[];
  periodo: ContraturnoPeriod;
  valorMensal: number;
}

/**
 * Fase do ciclo de matrícula do ano (novo aluno OU rematrícula seguem a mesma esteira).
 * 🌾 preparo_terra (negociação) → 🌱 semeadura (dados) → 🌿 enraizamento (contrato assinado)
 * → 🌸 florescer (boas-vindas enviadas) → 🌾 colheita (concluída)
 */
export type FaseProcessoMatricula =
  | 'preparo_terra'
  | 'semeadura'
  | 'enraizamento'
  | 'florescer'
  | 'colheita';

/**
 * Uma entrada do histórico de propostas de negociação de um Enrollment.
 * Nada é apagado quando a proposta muda — a entrada vigente é fechada
 * (vigenteAte preenchido) e uma nova é criada.
 */
export interface NegotiationHistoryEntry {
  id: string;
  enrollmentId: string;
  valorFinalRegular: number;
  descontoMensal: number;
  motivoDesconto: string; // ex: "Irmão na escola", "Filho de funcionária", texto livre
  vigenteDesde: string; // YYYY-MM-DD
  vigenteAte: string | null; // null = ainda vigente
  anotacoes: string;
}

export interface Enrollment {
  id: string;
  alunoId: string;
  ano: number;
  turmaRegularId: string; // locked by birthday cut-off
  valorRegularOriginal: number;
  descontoMensal: number; // monthly discount value in R$
  valorFinalRegular: number; // valorRegularOriginal - descontoMensal
  statusNegociacao: 'Pendente' | 'Em Negociação' | 'Confirmada' | 'Cancelada';
  faseProcesso: FaseProcessoMatricula;
  motivoDesconto?: string; // motivo do desconto atual, texto livre (ex: "Irmão na escola")
  anotacoes: string;
  descontoContraturno?: number;
  tipoDescontoRegular?: 'reais' | 'porcentagem';
  valorDescontoRegularInput?: number;
  tipoDescontoContraturno?: 'reais' | 'porcentagem';
  valorDescontoContraturnoInput?: number;
  adicionarLanche?: boolean;
  valorLanche?: number;
  adicionarAlmoco?: boolean;
  valorAlmoco?: number;
  diaVencimento?: '01' | '05' | '10' | '15' | '20';
  descontoPontualidade?: boolean; // legacy or backward compatibility alias
  descontoPontualidadeRegular?: boolean;
  descontoPontualidadeContraturno?: boolean;

  // Novos campos para Carta de Intenção e Rematrícula 2027
  valorProposto2027?: number; // Valor personalizado editável para a regular de 2027
  turmaPropostaId2027?: string; // Turma prevista 2027
  turmaNomeCarta2026?: string; // Nome da turma atual (2026) mostrado na Carta, se diferente do cadastro (ex.: "Melaço"). Só texto: valor e próxima turma continuam os da turma cadastrada
  turmaDefinidaManualmente?: boolean; // Turma trocada pela equipe (ex.: aluno adiantado), não pela data de nascimento
  contraturnoDesejado2027?: boolean;
  diasContraturno2027?: ('Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex')[];
  horarioSaida2027?: '15:30' | '17:30';
  periodoContraturno2027?: 'Parcial' | 'Completo';
  valorContraturnoProposto2027?: number; // Valor personalizado editável para o contraturno de 2027 (com desconto já aplicado)
  adicionarLanche2027?: boolean;
  valorLanche2027?: number;
  adicionarAlmoco2027?: boolean;
  valorAlmoco2027?: number;
  diaVencimento2027?: '01' | '05' | '10' | '15' | '20';
  descontoPontualidadeAtivo2027?: boolean; // 3% fixo sobre a regular, só se a escola oferecer — família nunca escolhe
  quaseMatricula?: boolean; // "Quase": família ainda não fechou, mas não é perda. Fica fora das turmas e dos totais do ano
  descontoJaneiro2027?: boolean; // 50% na mensalidade de janeiro (aceite em outubro). Ausente = tem; false = não tem
  descontoJaneiroPct2027?: number; // % do desconto de janeiro escolhido pela equipe (0–100). Ausente = 50%
  parcelaNov2027Paga?: boolean; // 1ª parcela da mensalidade de janeiro (paga em novembro) recebida pelo financeiro
  parcelaNov2027PagaEm?: string; // YYYY-MM-DD — data do pagamento
  parcelaNov2027Obs?: string; // observação do financeiro (ex.: pagou só metade)
  statusIntencao2027?: 'Pendente' | 'Confirmada' | 'Em Análise' | 'Não Renovará';
  cartaEnviadaEm2027?: string; // ISO — quando a equipe copiou/enviou o link da carta pra família (controle de "enviada / aguardando retorno")
  observacoesFamilia2027?: string;
  reuniaoData2027?: string; // YYYY-MM-DD — reunião combinada com família que marcou "Em análise"
  reuniaoHora2027?: string; // HH:MM
  dataIntencao2027?: string;
}

export interface FinancialMovement {
  id: string;
  alunoId: string;
  data: string; // YYYY-MM-DD
  tipo: 'Matrícula' | 'Contraturno_Ativação' | 'Contraturno_Cancelamento' | 'Desconto_Alterado' | 'Reajuste_Geral' | 'Transição_Ano_Letivo';
  descricao: string;
  valorAnterior: number; // Previous total monthly sum
  valorNovo: number; // New total monthly sum
}

export interface ContraturnoPrice {
  id: string;
  frequencia: number; // 0 is avulso, 1-5 is weekly frequency
  valorParcial: number;
  valorCompleto: number;
  valorSomenteContraturnoParcial?: number;
  valorSomenteContraturnoCompleto?: number;
  ano?: number;
}

/**
 * Exceção pontual da Escala do Contraturno (uso operacional do dia a dia).
 * NUNCA altera o ContraturnoSegment fixo do aluno — vale só para a data
 * específica indicada, para fins de exibição/impressão da escala do dia.
 */
export interface ContraturnoDailyException {
  id: string;
  data: string; // YYYY-MM-DD — dia específico a que a exceção se aplica
  tipo: 'mover' | 'faltou' | 'avulso_diaria';
  alunoId?: string; // presente quando tipo é 'mover' ou 'faltou' (aluno já cadastrado)
  diaOrigemSemana?: 'Seg' | 'Ter' | 'Qua' | 'Qui' | 'Sex'; // usado em 'mover', de onde veio
  nomeAvulso?: string; // usado em 'avulso_diaria' quando a criança não tem cadastro (ex: diária externa)
  observacao?: string;
}

/**
 * Um documento real do Pack de Matrícula (contrato, ficha, etc.), com o
 * arquivo já enviado e disponível para download pela equipe. O `id` é uma
 * chave fixa e estável (ex: 'ficha_dados_gerais') usada para localizar o
 * documento certo em cada fase, independente do nome do arquivo enviado.
 */
export interface PackDocument {
  id: string;
  nome: string;
  fase: 'semeadura' | 'enraizamento' | 'florescer';
  url: string; // arquivos antigos (Storage); os novos ficam em base64 no próprio banco
  storagePath: string; // caminho no Firebase Storage ('' quando o arquivo está em base64)
  base64?: string;
  mime?: string;
  tamanho?: number;
  atualizadoEm: string; // YYYY-MM-DD
}

/**
 * Sugestão de alteração enviada pela tela da Coordenação (que não grava
 * direto no sistema). A equipe vê essas sugestões ao entrar no app e decide
 * se aplica a mudança de verdade.
 */
export interface CoordenacaoSugestao {
  id: string;
  texto: string;
  criadoEm: string; // YYYY-MM-DD HH:mm
  resolvida: boolean;
}

/**
 * Ficha de Saúde do aluno — uma por aluno (não por ano letivo), preenchida
 * pela família via link público. Espelha fielmente o documento oficial
 * "Ficha de Saúde do Aluno" (Word), seção por seção.
 */
export interface FichaSaude {
  id: string; // = alunoId
  alunoId: string;
  // 1. Identificação
  nomeCompleto?: string;
  nomePlanoSaude?: string;
  numeroInscricaoPlano?: string;
  // 2. Histórico de Saúde
  doencasContagiosas?: string[]; // Catapora, Caxumba, Coqueluche, Escarlatina, Rubéola, Sarampo
  doencasContagiosasOutras?: string;
  doencasCronicas?: string[]; // Asma, Hipertensão, Hemofilia, Bronquite, Reumatismo, Doença Celíaca
  doencasCronicasOutras?: string;
  temEpilepsia?: boolean;
  epilepsiaEmTratamento?: boolean;
  temDiabetes?: boolean;
  diabetesEmTratamento?: boolean;
  diabetesDependenteInsulina?: boolean;
  temDoencaCongenita?: boolean;
  doencaCongenitaQual?: string;
  tipoSanguineo?: string;
  alergiasTipos?: string[]; // Picadas de insetos, Corantes, Medicação, Outros
  alergiaCorantesQual?: string;
  alergiaMedicacaoQual?: string;
  alergiaOutrosQual?: string;
  alergicoMedicamento?: boolean;
  alergicoMedicamentoQuais?: string;
  medicacaoAtual?: boolean;
  medicacaoAtualQual?: string;
  // 3. Acompanhamento Terapêutico
  acompanhamentos?: Partial<Record<'Psicologia' | 'Fonoaudiologia' | 'Terapia Ocupacional' | 'Fisioterapia' | 'Psicopedagogia' | 'Outros', { qual?: string; nome?: string; telefone?: string }>>;
  // 4. Necessidades Educativas Especiais e Desenvolvimento
  temNecessidadeEducativa?: boolean;
  necessidadesEducativasTipos?: string[]; // Deficiência auditiva, Falha no processamento auditivo, Mental (Cognitiva), Física, Visual, Fala, Surdo
  necessidadesEducativasOutras?: string;
  temSindrome?: boolean;
  sindromeQual?: string;
  condicoes?: string[]; // Dislexia, TDAH, TEA
  condicoesOutras?: string;
  lateralidade?: 'Destro' | 'Canhoto';
  gestacaoSemanas?: string;
  tipoParto?: 'Normal' | 'Cesárea';
  idadeSentou?: string;
  idadeEngatinhou?: string;
  idadeAndou?: string;
  idadeFalou?: string;
  idade1aDenticao?: string;
  // 5. Alimentação
  temRestricaoAlimentar?: boolean;
  restricaoAlimentarQual?: string;
  // 6. Emergência
  contatoEmergencia1Nome?: string;
  contatoEmergencia1RG?: string;
  contatoEmergencia1Telefone?: string;
  contatoEmergencia1Parentesco?: string;
  contatoEmergencia2Nome?: string;
  contatoEmergencia2RG?: string;
  contatoEmergencia2Telefone?: string;
  contatoEmergencia2Parentesco?: string;
  hospitalTelefone?: string;
  hospitalEndereco?: string;
  medicoTipo?: 'Alopata' | 'Homeopata';
  medicoNome?: string;
  preenchidoEm: string; // YYYY-MM-DD
}

/**
 * Ficha de Anamnese do aluno ("Ficha de Conhecimento e Acompanhamento da
 * Criança") — uma por aluno (não por ano), com estrutura diferente conforme
 * o perfil (Infantil ou Fundamental), espelhando fielmente os dois
 * documentos oficiais (PDF) enviados pelo Thiago.
 */
export interface FichaAnamnese {
  id: string; // = alunoId
  alunoId: string;
  natureza: 'Infantil' | 'Fundamental'; // perfil no momento do preenchimento
  preenchidoEm: string; // YYYY-MM-DD

  // ===== INFANTIL =====
  // 1. Rotina e Autonomia
  autonomiaDiaADia?: string;
  alimentacaoOpcoes?: string[];
  alimentacaoOutro?: string;
  banheiroOpcao?: string;
  reacaoMudancaRotina?: string;
  // 2. Relações e Emoções
  relacionamentoOutrasCriancas?: string;
  quandoContrariado?: string;
  quandoConflito?: string;
  comoDemonstraSentimentos?: string[];
  comoDemonstraSentimentosOutra?: string;
  oQueAjudaTristeBravaFrustrada?: string;
  // 3. Aprendizagem e Interesses (Infantil)
  atividadesInteresseInfantil?: string[];
  atividadesInteresseInfantilOutras?: string;
  quandoAtividadeDificil?: string;
  mantemEnvolvida?: string;
  comoAprendeMelhor?: string;
  // 4. Experiência Escolar
  jaFrequentouOutraEscola?: 'Não' | 'Sim';
  comoFoiExperienciaAnterior?: string;
  adaptacaoNovosAmbientes?: string;
  situacaoEscolarPreocupacao?: 'Não' | 'Sim';
  situacaoEscolarPreocupacaoQual?: string;
  // 5. Para Conhecermos Melhor (Infantil)
  principaisCaracteristicas?: string;
  oQueDeixaInseguro?: string;
  oQueEscolaDeveSaberInfantil?: string;
  expectativasFamilia?: string;
  outrasInformacoesInfantil?: string;

  // ===== FUNDAMENTAL =====
  // 1. Trajetória Escolar
  adaptacaoExperienciasAnteriores?: string;
  oQueFuncionouBem?: string;
  experienciaAnteriorImportante?: string;
  // 2. Aprendizagem — Leitura / Escrita / Matemática
  leituraFazBem?: string[];
  leituraPodeAvancar?: string[];
  leituraPodeAvancarOutro?: string;
  leituraAjuda?: string[];
  leituraAjudaOutro?: string;
  escritaFazBem?: string[];
  escritaPodeAvancar?: string[];
  escritaPodeAvancarOutro?: string;
  escritaAjuda?: string[];
  escritaAjudaOutro?: string;
  matematicaFazBem?: string[];
  matematicaPodeAvancar?: string[];
  matematicaPodeAvancarOutro?: string;
  matematicaAjuda?: string[];
  matematicaAjudaOutro?: string;
  // 3. Envolvimento e Autonomia
  envolvimentoFazBem?: string[];
  envolvimentoPodeAvancar?: string[];
  envolvimentoAjuda?: string[];
  envolvimentoAjudaOutro?: string;
  // 4. Convivência e Relações
  convivenciaFazBem?: string[];
  convivenciaPodeAvancar?: string[];
  convivenciaOQueAjudaConflito?: string;
  convivenciaQuandoContrariada?: string;
  convivenciaQuandoContrariadaOutra?: string;
  // 5. Interesses e Potencialidades
  interessesAtividadesFundamental?: string[];
  interessesAtividadesFundamentalOutras?: string;
  principaisQualidadesFundamental?: string;
  oQueMotiva?: string;
  // 6. Para a Escola Conhecer Melhor (Fundamental)
  habilidadeDesenvolvidaRecentemente?: string;
  aspectoDesenvolverEsteAno?: string;
  oQueProfessorDeveSaber?: string;
  outrasInformacoesFundamental?: string;
}


// ---------- Contratos (aba Contratos) ----------
export type TipoDocContrato = 'contrato' | 'contraturno' | 'aditivo' | 'imagem';
export type StatusContrato = 'nao_gerado' | 'gerado' | 'enviado' | 'assinado' | 'correcao';

/** Andamento de UM documento de UM aluno. Só existe depois da primeira geração (antes disso é "não gerado"). */
export interface ContratoDoc {
  id: string;                 // `${alunoId}_${ano}_${tipo}`
  alunoId: string;
  ano: number;
  tipo: TipoDocContrato;
  status: Exclude<StatusContrato, 'nao_gerado'>;
  numero?: string;            // "014" — o ano vem escrito no modelo ("/2027")
  versao: number;             // sobe a cada nova geração (correção); o número se mantém
  geradoEm?: string;          // YYYY-MM-DD
  enviadoEm?: string;
  assinadoEm?: string;
  nota?: string;              // o que precisa ser corrigido
  link?: string;              // número ou link do documento na plataforma de assinatura
  historico?: { status: StatusContrato; versao: number; geradoEm?: string; enviadoEm?: string; assinadoEm?: string }[];
}

/** Modelo Word (com marcadores {{...}}) guardado no banco — são arquivos pequenos. */
export interface ContratoModelo {
  id: TipoDocContrato;
  nome: string;               // nome do arquivo enviado
  base64: string;
  tamanho: number;            // bytes
  atualizadoEm: string;       // YYYY-MM-DD
  marcadores?: string[];
}

/** Contadores da numeração em sequência (um documento por ano; id = ano). */
export interface ContratoContador {
  id: string;
  contrato: number;
  contraturno: number;
  aditivo: number;
}

// ---------------------------------------------------------------------------
// Vivências (eventos abertos do sítio para famílias interessadas na matrícula)
// Ficam em coleções próprias e NUNCA se misturam com alunos/responsáveis.
// ---------------------------------------------------------------------------

export interface Vivencia {
  id: string;
  titulo: string;
  data: string; // YYYY-MM-DD
  horaInicio?: string; // HH:MM
  horaFim?: string; // HH:MM
  descricao?: string;
  /** Total de vagas (crianças). 0 = sem limite. */
  vagas: number;
  /** Faixa de idade indicada (anos completos na data da vivência). Opcionais, só informativas. */
  idadeMin?: number;
  idadeMax?: number;
  /** Inscrições abertas no link público. */
  aberta: boolean;
  /** Quantidade de crianças inscritas — mantida pela página pública e recalculada pela equipe. */
  inscritos?: number;
  criadoEm: string; // ISO
}

export type PresencaVivencia = 'pendente' | 'presente' | 'faltou';

/** Uma inscrição = UMA criança. Irmãos inscritos juntos compartilham o mesmo `grupoId`. */
export interface VivenciaInscricao {
  id: string;
  vivenciaId: string;
  grupoId: string;
  criancaNome: string;
  criancaNascimento: string; // YYYY-MM-DD
  responsavelNome: string;
  parentesco: string;
  telefone: string;
  email?: string;
  escolaAtual?: string;
  comoConheceu?: string;
  observacoes?: string; // alergias, cuidados, necessidades
  criadoEm: string; // ISO
  presenca: PresencaVivencia;
  /** 'link' = família pelo link público; 'equipe' = lançada pela equipe. */
  origem: 'link' | 'equipe';
}
