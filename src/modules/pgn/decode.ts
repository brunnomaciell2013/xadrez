// Leitura dos BYTES de um arquivo .pgn (etapa 4E): acentos em UTF-8 ou no formato antigo do Windows,
// sem quebrar com arquivos que não são texto. Tudo no aparelho, sem internet.
import { PGN_LIMITS } from './parse.ts';

export type DecodeResult = { ok: true; text: string; encoding: string } | { ok: false; error: string };

export function sizeProblem(bytes: number): string | null {
  if (bytes <= 0) return 'O arquivo está vazio.';
  if (bytes > PGN_LIMITS.maxBytes) return `O arquivo é grande demais (${(bytes / 1048576).toFixed(1)} MB). O limite é ${PGN_LIMITS.maxBytes / 1048576} MB; divida o arquivo em partes menores.`;
  return null;
}

export function decodePgnBytes(bytes: Uint8Array): DecodeResult {
  const sp = sizeProblem(bytes.length);
  if (sp) return { ok: false, error: sp };
  let text: string, encoding: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) { text = new TextDecoder('utf-16le').decode(bytes.subarray(2)); encoding = 'utf-16le'; }
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) { text = new TextDecoder('utf-16be').decode(bytes.subarray(2)); encoding = 'utf-16be'; }
  else {
    if (bytes.includes(0)) return { ok: false, error: 'Este arquivo não é um texto PGN (parece ser uma imagem, documento ou outro tipo de arquivo).' };
    const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(body); encoding = 'utf-8'; }
    catch { text = new TextDecoder('windows-1252').decode(body); encoding = 'windows-1252'; }
  }
  text = text.replace(/^﻿/, '');
  if (!text.trim()) return { ok: false, error: 'O arquivo está vazio.' };
  // texto com muitos caracteres de controle não é PGN
  const ctrl = (text.slice(0, 4096).match(/[\u0000-\u0008\u000E-\u001F]/g) ?? []).length;
  if (ctrl > 8) return { ok: false, error: 'Este arquivo não é um texto PGN.' };
  return { ok: true, text, encoding };
}
