// Módulo PGN (etapa 4E): ler e escrever partidas no formato PGN. Sem tela e sem internet.
// Usado pelas telas Jogar (exportar) e Analisar (abrir arquivo, escolher partida, exportar, guardar).
export * from './types.ts';
export { readPgn, readPgnAsync, moveLabel, PGN_LIMITS, RESULTS } from './parse.ts';
export { writeGame, writeRecord, writeRecords, writePgnGame, formatClk, playerNames, pgnFileName, fileNameFor, type WritableGame, type WriteOptions } from './write.ts';
export { hash64, gameKey, importedId, importedRecord, pathKey, indexTree, nagText, displayComment, commentClock, type FileAlternative, type FileNote } from './identity.ts';
export { decodePgnBytes, sizeProblem, type DecodeResult } from './decode.ts';
