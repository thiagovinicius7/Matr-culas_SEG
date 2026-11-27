/**
 * Botão "voltar" do navegador/celular dentro do sistema da equipe.
 *
 * O sistema troca de tela sem mudar de página, então o "voltar" saía do sistema.
 * Aqui cada troca de aba e cada janela/gaveta aberta vira um passo no histórico:
 * - voltar com uma janela aberta → fecha a janela;
 * - voltar sem janela aberta → volta para a aba anterior.
 *
 * Quando a janela é fechada pelo X (ou depois de salvar), o passo que ela tinha criado é
 * desfeito em silêncio; enquanto isso, novos passos esperam numa fila para não se embaralharem.
 */
import { useEffect, useRef } from 'react';

let voltandoEmSilencio = false;
const fila: (() => void)[] = [];

if (typeof window !== 'undefined') {
  // Registrado ao carregar o módulo: roda antes dos outros ouvintes de "popstate".
  window.addEventListener('popstate', (e) => {
    if (!voltandoEmSilencio) return;
    voltandoEmSilencio = false;
    e.stopImmediatePropagation();
    fila.splice(0).forEach(f => f());
  });
}

/** Cria um passo no histórico (espera, se houver um "voltar silencioso" em andamento). */
export function empurrarHistorico(estado: Record<string, unknown>) {
  const f = () => window.history.pushState({ ...(window.history.state || {}), ...estado }, '');
  if (voltandoEmSilencio) fila.push(f); else f();
}

/** Troca o estado atual sem criar passo. */
export function trocarHistorico(estado: Record<string, unknown>) {
  const f = () => window.history.replaceState({ ...(window.history.state || {}), ...estado }, '');
  if (voltandoEmSilencio) fila.push(f); else f();
}

function voltarEmSilencio() {
  voltandoEmSilencio = true;
  window.history.back();
}

let contador = 0;

/**
 * Enquanto `aberto` for verdadeiro, o "voltar" fecha esta janela/gaveta (chama `fechar`).
 * Use no componente que controla a janela, ou dentro da própria janela com `aberto = true`.
 */
export function useVoltarFecha(aberto: boolean, fechar: () => void) {
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;
  useEffect(() => {
    if (!aberto) return;
    const id = `janela-${++contador}`;
    let fechadaPeloVoltar = false;
    empurrarHistorico({ janela: id });
    const aoVoltar = () => {
      if (window.history.state?.janela === id) return; // voltou de uma janela aberta por cima desta
      fechadaPeloVoltar = true;
      window.removeEventListener('popstate', aoVoltar);
      fecharRef.current();
    };
    window.addEventListener('popstate', aoVoltar);
    return () => {
      window.removeEventListener('popstate', aoVoltar);
      if (!fechadaPeloVoltar && window.history.state?.janela === id) voltarEmSilencio();
    };
  }, [aberto]);
}
