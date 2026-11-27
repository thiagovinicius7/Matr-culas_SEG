import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import * as htmlToImage from 'html-to-image';
import { Share2, Copy, Download, MessageCircle, Loader2, Image as ImageIcon, ChevronDown } from 'lucide-react';
import {
  PIX_CHAVE_FORMATADA, ZAP_FINANCEIRO_FORMATADO, PERCENTUAL_DESCONTO_JANEIRO,
  gerarPixCopiaECola, moeda,
} from '../situacao/situacao';
import type { CriancaSituacao } from '../situacao/situacao';

/**
 * Só para a equipe (fica dentro da gaveta do aluno, na aba Contratos):
 * monta a mesma "tela da família" — nome, turma, contratos, valores e QR do Pix da 1ª parcela —
 * como uma imagem pronta para mandar no WhatsApp, como lembrete de pagamento.
 * Usa os mesmos cálculos da página pública, então o valor é o mesmo que a família vê pelo CPF.
 */

type ShowToast = (title: string, description?: string, type?: 'success' | 'error' | 'info', duration?: number) => void;

const LOGO_LOCAL = './icons/icon-192.png'; // base './' no vite.config

interface Props {
  c: CriancaSituacao;
  responsavel?: string;
  telefone?: string; // só números, sem DDI
  showToast: ShowToast;
}

export default function LembretePix({ c, responsavel, telefone, showToast }: Props) {
  const cartaoRef = useRef<HTMLDivElement>(null);
  const [qr, setQr] = useState('');
  const [gerando, setGerando] = useState<'' | 'share' | 'copy' | 'down'>('');
  const [aberto, setAberto] = useState(false);
  const codigo = c.novembro > 0 ? gerarPixCopiaECola(c.novembro) : '';
  const primeiroNome = c.nome.split(' ')[0];
  const nomeResp = (responsavel || '').split(' ')[0];
  const percentual = c.percentual ?? PERCENTUAL_DESCONTO_JANEIRO;
  const nomeArquivo = `Pix 1a parcela - ${c.nome}.png`;

  useEffect(() => {
    let vivo = true;
    if (!codigo) { setQr(''); return; }
    QRCode.toDataURL(codigo, { width: 360, margin: 1, color: { dark: '#1F3F24', light: '#FFFFFF' } })
      .then(u => { if (vivo) setQr(u); }).catch(() => setQr(''));
    return () => { vivo = false; };
  }, [codigo]);

  const mensagem =
    `Olá${nomeResp ? `, ${nomeResp}` : ''}! 🌱\n` +
    `Passando para lembrar da 1ª parcela da mensalidade de janeiro de 2027 de ${primeiroNome}: ${moeda(c.novembro)}, com vencimento em novembro.\n\n` +
    `Na imagem estão o QR code e a chave Pix (CNPJ ${PIX_CHAVE_FORMATADA}). Pix copia e cola:\n${codigo}\n\n` +
    `Depois de pagar, é só mandar o comprovante para o financeiro: ${ZAP_FINANCEIRO_FORMATADO}.\n` +
    `Se já pagou, por favor desconsidere. Obrigado! 💚\n\nSítio-Escola Geranium`;

  const gerarBlob = async (): Promise<Blob> => {
    const el = cartaoRef.current;
    if (!el) throw new Error('Cartão não encontrado');
    // duas passadas: a primeira "aquece" fontes e imagens (Safari às vezes sai em branco na primeira)
    await htmlToImage.toBlob(el, { pixelRatio: 1, cacheBust: true }).catch(() => null);
    const blob = await htmlToImage.toBlob(el, { pixelRatio: 2.7, cacheBust: true, backgroundColor: '#F5F1E6' });
    if (!blob) throw new Error('Não foi possível gerar a imagem');
    return blob;
  };

  const baixar = async () => {
    setGerando('down');
    try {
      const blob = await gerarBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = nomeArquivo; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Imagem baixada', 'Anexe no WhatsApp da família.', 'success');
    } catch (e: any) { showToast('Não foi possível gerar a imagem', String(e?.message || e), 'error', 8000); }
    finally { setGerando(''); }
  };

  const copiar = async () => {
    setGerando('copy');
    try {
      const ClipItem = (window as any).ClipboardItem;
      if (!ClipItem || !navigator.clipboard?.write) throw new Error('Este navegador não copia imagens. Use "Baixar imagem".');
      // passa a Promise direto para o ClipboardItem (exigência do Safari)
      await navigator.clipboard.write([new ClipItem({ 'image/png': gerarBlob() })]);
      showToast('Imagem copiada', 'Abra a conversa da família no WhatsApp e cole (Ctrl+V).', 'success', 6000);
    } catch (e: any) { showToast('Não foi possível copiar a imagem', String(e?.message || e), 'error', 8000); }
    finally { setGerando(''); }
  };

  const podeCompartilhar = typeof navigator !== 'undefined' && !!(navigator as any).canShare;
  const compartilhar = async () => {
    setGerando('share');
    try {
      const blob = await gerarBlob();
      const arquivo = new File([blob], nomeArquivo, { type: 'image/png' });
      if (!(navigator as any).canShare?.({ files: [arquivo] })) throw new Error('Este aparelho não compartilha imagens. Use "Baixar imagem".');
      await navigator.share({ files: [arquivo], text: mensagem });
    } catch (e: any) {
      if (e?.name !== 'AbortError') showToast('Não foi possível compartilhar', String(e?.message || e), 'error', 8000);
    } finally { setGerando(''); }
  };

  const copiarTexto = async () => {
    try { await navigator.clipboard.writeText(mensagem); showToast('Mensagem copiada', 'Cole no WhatsApp junto com a imagem.', 'success'); }
    catch { showToast('Não foi possível copiar', 'Selecione o texto e copie manualmente.', 'error'); }
  };

  const btn = 'flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-md cursor-pointer disabled:opacity-50';
  const icone = (k: typeof gerando, I: React.ElementType) => gerando === k ? <Loader2 size={12} className="animate-spin" /> : <I size={12} />;

  if (c.novembro <= 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 text-[11px] text-slate-500">
        <h4 className="font-bold text-sm text-slate-700 flex items-center gap-1.5 mb-1"><ImageIcon size={14} /> Lembrete do Pix</h4>
        Esta criança não tem valor de 1ª parcela calculado (confira a Carta).
      </section>
    );
  }

  return (
    <section className="bg-orange-50 border border-orange-200 rounded-xl p-3.5 space-y-3">
      <button type="button" onClick={() => setAberto(v => !v)} aria-expanded={aberto} className="w-full flex items-start justify-between gap-2 text-left cursor-pointer">
        <span>
          <span className="font-bold text-sm text-orange-900 flex items-center gap-1.5"><ImageIcon size={14} /> Lembrete do Pix (só a equipe vê)</span>
          {aberto && <span className="block text-[11px] text-orange-900/80">A mesma tela que a família vê pelo CPF, em imagem, para mandar no WhatsApp.</span>}
        </span>
        <ChevronDown size={18} className={`shrink-0 text-orange-900/70 transition-transform ${aberto ? 'rotate-180' : ''}`} />
      </button>
      {c.pagoNovembro && <p className="text-[11px] font-bold text-emerald-800 bg-emerald-100 rounded px-2 py-1">✓ Esta família já pagou a 1ª parcela. Não precisa mandar lembrete.</p>}
      {aberto && <>

      {/* ---------- cartão que vira imagem ---------- */}
      <div className="overflow-x-auto">
        <div ref={cartaoRef} style={{ width: 400 }} className="mx-auto bg-brand-sand p-3 font-sans">
          <div className="bg-white rounded-2xl overflow-hidden border border-slate-200">
            <div className="bg-brand-green-dark text-white px-5 py-4 flex items-center gap-3">
              <div className="bg-white rounded-xl p-1.5 shrink-0"><img src={LOGO_LOCAL} alt="" className="h-10 w-10 object-contain" /></div>
              <div className="min-w-0">
                <div className="font-display font-black text-[17px] uppercase tracking-tight leading-tight">Sítio-Escola Geranium</div>
                <div className="text-emerald-200 text-[11px] font-medium">Situação da matrícula 2027</div>
              </div>
            </div>

            <div className="px-5 pt-4 pb-3 bg-brand-cream border-b border-slate-200">
              <div className="font-display font-bold text-[19px] text-brand-green-dark leading-tight">{c.nome}</div>
              <div className="text-[12px] text-slate-600 mt-0.5">Turma em 2027: <strong className="text-slate-800">{c.turma}</strong></div>
            </div>

            {c.contratos.length > 0 && (
              <div className="px-5 py-3 space-y-1 border-b border-slate-100">
                {c.contratos.map(d => (
                  <div key={d.nome} className="flex justify-between gap-3 text-[12px]">
                    <span className="text-slate-700">{d.nome}</span>
                    <span className={`font-bold ${d.status === 'assinado' ? 'text-emerald-700' : d.status === 'enviado' ? 'text-amber-800' : 'text-slate-500'}`}>
                      {d.status === 'assinado' ? 'Assinado' : d.status === 'enviado' ? 'Aguardando assinatura' : 'Em preparação'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="px-5 py-3 space-y-1 text-[12px]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Mensalidade de janeiro de 2027</div>
              <div className="flex justify-between"><span className="text-slate-600">Valor da mensalidade</span><strong className="text-slate-800">{moeda(c.mensalidade)}</strong></div>
              {c.desconto > 0 && (
                <div className="flex justify-between"><span className="text-emerald-700">Desconto de {String(percentual).replace('.', ',')}%</span><strong className="text-emerald-700">− {moeda(c.desconto)}</strong></div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-1"><span className="text-slate-600">{c.desconto > 0 ? 'Restante, em duas parcelas' : 'Em duas parcelas de 50%'}</span><strong className="text-slate-800">{moeda(c.novembro + c.janeiro)}</strong></div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="rounded-lg bg-brand-orange text-white p-2.5">
                  <div className="text-[9px] font-bold uppercase tracking-wide opacity-90">1ª parcela · novembro</div>
                  <div className="text-[19px] font-black leading-tight">{moeda(c.novembro)}</div>
                </div>
                <div className="rounded-lg bg-slate-100 text-slate-800 p-2.5">
                  <div className="text-[9px] font-bold uppercase tracking-wide text-slate-500">2ª parcela · janeiro</div>
                  <div className="text-[19px] font-black leading-tight">{moeda(c.janeiro)}</div>
                </div>
              </div>
            </div>

            <div className="mx-5 mb-4 rounded-xl border-2 border-brand-green-dark p-3 text-center">
              <div className="text-[13px] font-bold text-brand-green-dark">Pague a 1ª parcela via Pix</div>
              {qr && <img src={qr} alt="" className="w-44 h-44 mx-auto my-1.5" />}
              <div className="text-[11px] text-slate-600">No app do banco: <strong>Pix → Ler QR code</strong></div>
              <div className="text-[11px] text-slate-600 mt-1">Ou pela chave Pix (CNPJ): <strong className="text-slate-800">{PIX_CHAVE_FORMATADA}</strong></div>
              <div className="text-[13px] mt-1">Valor: <strong className="text-brand-orange">{moeda(c.novembro)}</strong></div>
            </div>

            <div className="bg-brand-green-dark text-white text-center text-[11px] px-4 py-2.5 leading-snug">
              Pagou? Envie o comprovante ao financeiro: <strong>{ZAP_FINANCEIRO_FORMATADO}</strong><br />
              <span className="text-emerald-200">Se já pagou, desconsidere este lembrete. 💚</span>
            </div>
          </div>
        </div>
      </div>

      {/* ---------- ações ---------- */}
      <div className="flex flex-wrap gap-2">
        {podeCompartilhar && (
          <button onClick={compartilhar} disabled={!!gerando} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>{icone('share', Share2)} Compartilhar (celular)</button>
        )}
        <button onClick={copiar} disabled={!!gerando} className={`${btn} bg-white border border-orange-300 text-orange-900 hover:bg-orange-100`}>{icone('copy', Copy)} Copiar imagem</button>
        <button onClick={baixar} disabled={!!gerando} className={`${btn} bg-white border border-orange-300 text-orange-900 hover:bg-orange-100`}>{icone('down', Download)} Baixar imagem</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={copiarTexto} className={`${btn} bg-white border border-slate-300 text-slate-700 hover:bg-slate-50`}><Copy size={12} /> Copiar mensagem</button>
        {telefone && (
          <a href={`https://wa.me/55${telefone}?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer"
            className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}><MessageCircle size={12} /> Abrir WhatsApp da família</a>
        )}
      </div>
      <p className="text-[10px] text-orange-900/70">
        No computador: <strong>Copiar imagem</strong>, depois <strong>Abrir WhatsApp da família</strong> e cole a imagem na conversa (Ctrl+V).
        No celular: <strong>Compartilhar</strong> e escolha o WhatsApp.
      </p>
      </>}
    </section>
  );
}
