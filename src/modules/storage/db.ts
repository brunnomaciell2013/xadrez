// Banco de dados do aparelho (IndexedDB), sem bibliotecas: só a API do próprio navegador.
// Cada "store" é como uma gaveta: partidas, progresso, configurações, relatos e controle interno.
import { StorageFullError, StorageUnavailableError } from './types.ts';

export const DB_NAME = 'xadrez';
/** Suba este número quando mudar a estrutura; o passo correspondente entra em UPGRADES. */
export const DB_VERSION = 1;

export type StoreName = 'games' | 'progress' | 'settings' | 'reports' | 'system';
export const ALL_STORES: StoreName[] = ['games', 'progress', 'settings', 'reports', 'system'];

// Migrações de estrutura: cada versão nova acrescenta um passo; os anteriores nunca mudam.
const UPGRADES: Record<number, (db: IDBDatabase) => void> = {
  1: (db) => {
    const games = db.createObjectStore('games', { keyPath: 'id' });
    games.createIndex('date', 'date');
    db.createObjectStore('progress', { keyPath: 'id' });
    db.createObjectStore('settings');                    // chave livre ('app')
    db.createObjectStore('reports', { keyPath: 'id' });
    db.createObjectStore('system');                      // marcas internas (ex.: migração feita)
  }
};

export function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function isQuota(e: unknown): boolean {
  const n = (e as { name?: string } | null)?.name;
  return n === 'QuotaExceededError' || n === 'NS_ERROR_DOM_QUOTA_REACHED';
}

// ---- aviso de "banco bloqueado por outra aba" ----
// Antes: o app desistia na hora. Agora: avisa o usuário e continua esperando; quando a outra aba
// fecha, o banco abre sozinho e o aviso some.
type BlockedListener = (blocked: boolean) => void;
const blockedListeners = new Set<BlockedListener>();
/** Recebe `true` quando outra aba impede a abertura do banco e `false` quando liberou. Devolve a função para cancelar. */
export function onDbBlocked(fn: BlockedListener): () => void {
  blockedListeners.add(fn);
  return () => { blockedListeners.delete(fn); };
}
function notifyBlocked(v: boolean) { blockedListeners.forEach((f) => { try { f(v); } catch { /* ouvinte com erro não derruba o banco */ } }); }

function defaultFactory(): IDBFactory | undefined {
  try { return globalThis.indexedDB; } catch { return undefined; }   // alguns navegadores lançam erro no modo privado
}

let opening: Promise<IDBDatabase> | null = null;

export function openDb(factory: IDBFactory | undefined = defaultFactory()): Promise<IDBDatabase> {
  if (opening) return opening;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    if (!factory) { reject(new StorageUnavailableError()); return; }
    let r: IDBOpenDBRequest;
    try { r = factory.open(DB_NAME, DB_VERSION); } catch { reject(new StorageUnavailableError()); return; }
    let wasBlocked = false;
    r.onupgradeneeded = (ev) => {
      const db = r.result;
      for (let v = ev.oldVersion + 1; v <= DB_VERSION; v++) UPGRADES[v]?.(db);
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); opening = null; };  // outra aba abriu uma versão nova
      if (wasBlocked) notifyBlocked(false);
      resolve(db);
    };
    r.onerror = () => { if (wasBlocked) notifyBlocked(false); reject(r.error ?? new StorageUnavailableError()); };
    r.onblocked = () => { wasBlocked = true; notifyBlocked(true); };   // continua esperando
  });
  opening = p;
  // se der erro, a próxima tentativa abre de novo (antes ficava "preso" no erro)
  p.catch(() => { if (opening === p) opening = null; });
  return p;
}

/**
 * Executa um trabalho numa ÚNICA transação que pode abranger várias gavetas:
 * ou tudo é gravado, ou nada é (se algo falhar no meio, o navegador desfaz tudo).
 * O trabalho recebe a transação e devolve um valor (pode usar `req` para ler dentro dela).
 */
export async function transaction<T>(stores: StoreName[], work: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = db.transaction(stores, 'readwrite'); } catch (e) { reject(isQuota(e) ? new StorageFullError() : e); return; }
    let result: T;
    let failed: unknown = null;
    const fail = (e: unknown) => {
      if (failed) return;
      failed = e ?? new Error('gravação cancelada');
      try { tx.abort(); } catch { /* já terminou */ }
    };
    tx.oncomplete = () => (failed ? reject(failed) : resolve(result));
    tx.onerror = (ev) => { ev.preventDefault?.(); fail(tx.error); };
    tx.onabort = () => {
      const e = failed ?? tx.error ?? new Error('gravação cancelada');
      reject(isQuota(e) || isQuota(tx.error) ? new StorageFullError() : e);
    };
    try {
      Promise.resolve(work(tx)).then((v) => { result = v; }, fail);
    } catch (e) { fail(e); }
  });
}

/** Lê um registro. */
export async function get<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDb();
  return req(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
}

/** Lê todos os registros de uma gaveta. */
export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return req(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}

/** Grava vários registros de uma vez: ou todos entram, ou nenhum (transação). */
export function putMany(store: StoreName, values: unknown[], keys?: IDBValidKey[]): Promise<void> {
  return transaction([store], (tx) => {
    const os = tx.objectStore(store);
    values.forEach((v, i) => (keys ? os.put(v, keys[i]) : os.put(v)));
  });
}

export function put(store: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
  return putMany(store, [value], key === undefined ? undefined : [key]);
}

export function remove(store: StoreName, key: IDBValidKey): Promise<void> {
  return transaction([store], (tx) => { tx.objectStore(store).delete(key); });
}

/** Fecha a conexão (usado nos testes para apagar/reabrir o banco). */
export async function closeDb(): Promise<void> {
  const p = opening;
  opening = null;
  if (p) { try { (await p).close(); } catch { /* não chegou a abrir */ } }
}
