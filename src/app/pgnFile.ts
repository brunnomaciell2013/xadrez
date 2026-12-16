// Etapa 4E: levar o PGN para fora do app (compartilhar, baixar, copiar) e ler arquivos .pgn do aparelho.
// Tudo acontece no próprio aparelho: nenhum arquivo passa por servidor ou internet.
import { decodePgnBytes, sizeProblem } from '../modules/pgn/index.ts';

/** iPhone/iPad (inclui iPad que se apresenta como Mac). */
export function isIOS(): boolean {
  try { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); } catch { return false; }
}
/** Celular ou tablet (tela de toque): o "Compartilhar" vem primeiro. */
export function isTouchDevice(): boolean { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } }

/**
 * Tipos de arquivo aceitos ao escolher um arquivo. No iPhone fica SEM filtro: o iOS não conhece a
 * extensão .pgn e deixaria esses arquivos apagados (sem poder tocar). O conteúdo é conferido depois.
 */
export function pgnAccept(): string | undefined {
  return isIOS() ? undefined : '.pgn,.txt,text/plain,application/x-chess-pgn,application/vnd.chess-pgn';
}

function pgnFile(text: string, name: string, type = 'text/plain'): File {
  return new File([text], name, { type });
}

/** O aparelho consegue compartilhar um ARQUIVO pelo menu do sistema? */
export function canShareFile(): boolean {
  try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [pgnFile('*', 'teste.pgn')] }); }
  catch { return false; }
}

export type OutResult = { ok: true; message: string } | { ok: false; cancelled?: boolean; message: string };

/** Menu "Compartilhar" do sistema (WhatsApp, Arquivos, e-mail…). */
export async function sharePgn(text: string, name: string): Promise<OutResult> {
  try {
    // "text/plain" com nome .pgn: é o tipo que o Android e o iPhone aceitam compartilhar
    await navigator.share({ files: [pgnFile(text, name)], title: name });
    return { ok: true, message: 'Arquivo enviado pelo menu Compartilhar.' };
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return { ok: false, cancelled: true, message: 'Compartilhamento cancelado.' };
    return { ok: false, message: 'Não foi possível compartilhar neste aparelho. Use "Baixar" ou "Copiar".' };
  }
}

/** Baixa o arquivo .pgn (computador e celular). */
export function downloadPgn(text: string, name: string): OutResult {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);        // o iPhone precisa do endereço por um tempo
    return { ok: true, message: `Arquivo "${name}" baixado.` };
  } catch { return { ok: false, message: 'Não foi possível baixar o arquivo neste aparelho. Use "Copiar".' }; }
}

/** Copia o texto PGN (para colar no Chess.com, Lichess, WhatsApp…). */
export async function copyPgn(text: string): Promise<OutResult> {
  try { await navigator.clipboard.writeText(text); return { ok: true, message: 'PGN copiado. Agora é só colar onde quiser.' }; }
  catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return { ok: true, message: 'PGN copiado. Agora é só colar onde quiser.' };
    } catch { /* segue para a mensagem */ }
    return { ok: false, message: 'Este navegador não deixou copiar. Use "Baixar" ou "Compartilhar".' };
  }
}

/** Lê um arquivo escolhido pelo usuário e devolve o texto (ou a explicação do problema). */
export async function readPgnFile(file: File): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const sp = sizeProblem(file.size);
  if (sp) return { ok: false, error: sp };
  let buf: ArrayBuffer;
  try { buf = await file.arrayBuffer(); } catch { return { ok: false, error: 'Não foi possível ler o arquivo.' }; }
  const d = decodePgnBytes(new Uint8Array(buf));
  return d.ok ? { ok: true, text: d.text } : { ok: false, error: d.error };
}
