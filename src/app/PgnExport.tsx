// Etapa 4E: botão "Exportar PGN" com as opções Compartilhar, Baixar e Copiar (só as que o aparelho aceita).
import { useState } from 'react';
import { Icon } from '../modules/ui/index.ts';
import { canShareFile, copyPgn, downloadPgn, isTouchDevice, sharePgn } from './pgnFile.ts';

export function PgnExport({ label, build, testId }: { label: string; build: () => Promise<{ text: string; name: string } | { error: string }> | { text: string; name: string } | { error: string }; testId: string }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const share = canShareFile();
  async function run(kind: 'share' | 'download' | 'copy') {
    setMsg(null);
    let r: { text: string; name: string } | { error: string };
    try { r = await build(); } catch (e) { setMsg('Não foi possível montar o PGN: ' + (e as Error).message); return; }
    if ('error' in r) { setMsg(r.error); return; }
    const out = kind === 'share' ? await sharePgn(r.text, r.name) : kind === 'download' ? downloadPgn(r.text, r.name) : await copyPgn(r.text);
    setMsg(out.message);
  }
  const btns = [
    share && <button key="s" className="btn" onClick={() => void run('share')} data-testid={testId + '-share'}><Icon name="compartilhar" /> Compartilhar</button>,
    <button key="d" className="btn" onClick={() => void run('download')} data-testid={testId + '-download'}><Icon name="baixar" /> Baixar .pgn</button>,
    <button key="c" className="btn" onClick={() => void run('copy')} data-testid={testId + '-copy'}><Icon name="copiar" /> Copiar</button>
  ].filter(Boolean);
  if (!isTouchDevice() && share) btns.push(btns.shift()!);           // no computador, "Baixar" vem primeiro
  return (
    <div className="pgn-export">
      <button className="btn" onClick={() => { setOpen(!open); setMsg(null); }} aria-expanded={open} data-testid={testId}><Icon name="arquivo" /> {label}</button>
      {open && <div className="pgn-export-menu" role="group" aria-label={label}>{btns}</div>}
      {msg && <p className="sm notice" role="status" data-testid={testId + '-msg'}>{msg}</p>}
    </div>
  );
}
