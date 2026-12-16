// Ícones próprios, desenhados em SVG simples (sem biblioteca externa).
const P: Record<string, string> = {
  inicio: 'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z',
  jogar: 'M9 4h6l-1 3h2l-2 6h1l1 4H8l1-4h1L8 7h2z M6 20h12',
  analisar: 'M4 19V5 M4 19h16 M7 15l4-4 3 3 5-6',
  aprender: 'M3 8l9-4 9 4-9 4z M7 10v5c3 2 7 2 10 0v-5',
  historico: 'M12 7v5l3 2 M4 12a8 8 0 1 0 2.3-5.6 M4 4v3h3',
  perfil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 20c1-4 4-6 7-6s6 2 7 6',
  config: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19 12l2-1-1-3-2 .3-1.3-1.3L17 5l-3-1-1 2h-2l-1-2-3 1 .3 2L6 8.3 4 8l-1 3 2 1v1l-2 1 1 3 2-.3L7.3 17 7 19l3 1 1-2h2l1 2 3-1-.3-2 1.3-1.3 2 .3 1-3-2-1z',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5',
  lua: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  virar: 'M7 4v16 M4 7l3-3 3 3 M17 20V4 M14 17l3 3 3-3',
  desfazer: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  voltar: 'M15 5l-7 7 7 7', avancar: 'M9 5l7 7-7 7', inicioLista: 'M17 5l-7 7 7 7 M7 5v14', fimLista: 'M7 5l7 7-7 7 M17 5v14',
  bandeira: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  // etapa 4E (PGN)
  arquivo: 'M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 16h6',
  baixar: 'M12 4v11 M7 10l5 5 5-5 M5 20h14',
  compartilhar: 'M12 15V4 M8 8l4-4 4 4 M6 12v8h12v-8',
  copiar: 'M9 9h11v11H9z M5 15H4V4h11v1',
  abrir: 'M3 7h6l2 2h10v10H3z M12 16v-5 M10 13l2-2 2 2',
  fechar: 'M6 6l12 12 M18 6L6 18',
  mais: 'M12 5v14 M5 12h14',
  relogio: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M12 9v4l2.5 1.5 M10 2h4',
  pausa: 'M9 5v14 M15 5v14', play: 'M7 4l13 8-13 8z',
  somOn: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6 M18.5 6.5a7.5 7.5 0 0 1 0 11',
  somOff: 'M4 9h4l5-4v14l-5-4H4z M16 9l5 6 M21 9l-5 6',
  // etapa 4F (Minhas partidas)
  lixeira: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3'
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name] ?? ''} /></svg>;
}
