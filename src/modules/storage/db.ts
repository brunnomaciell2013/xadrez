// Banco de dados do aparelho (IndexedDB), sem bibliotecas: só a API do próprio navegador.
// Cada "store" é como uma gaveta: partidas, progresso, configurações, relatos e controle interno.
import { StorageFullError } from './types.ts';

export const DB_NAME = 'xadrez';
/** Suba este número quando mudar a estrutura; o passo correspondente entra em UPGRADES. */
export const DB_VERSION = 1;

export type StoreName = 'games' | 'progress' | 'settings' | 'reports' | 'system';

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

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function isQuota(e: unknown): boolean {
  const n = (e as { name?: string } | null)?.name;
  return n === 'QuotaExceededError' || n === 'NS_ERROR_DOM_QUOTA_REACHED';
}

let opening: Promise<IDBDatabase> | null = null;

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const r = factory.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = (ev) => {
      const db = r.result;
      for (let v = ev.oldVersion + 1; v <= DB_VERSION; v++) UPGRADES[v]?.(db);
    };
    r.onsuccess = () => {
      const db = r.result;
      db.onversionchange = () => { db.close(); opening = null; };  // outra aba abriu uma versão nova
      resolve(db);
    };
    r.onerror = () => { opening = null; reject(r.error); };
    r.onblocked = () => reject(new Error('Feche as outras abas do app para atualizar o banco de dados.'));
  });
  return opening;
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
export async function putMany(store: StoreName, values: unknown[], keys?: IDBValidKey[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    let tx: IDBTransaction;
    try { tx = db.transaction(store, 'readwrite'); } catch (e) { reject(e); return; }
    const os = tx.objectStore(store);
    try { values.forEach((v, i) => (keys ? os.put(v, keys[i]) : os.put(v))); } catch (e) { tx.abort(); reject(isQuota(e) ? new StorageFullError() : e); return; }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(isQuota(tx.error) ? new StorageFullError() : tx.error);
    tx.onabort = () => reject(isQuota(tx.error) ? new StorageFullError() : (tx.error ?? new Error('gravação cancelada')));
  });
}

export function put(store: StoreName, value: unknown, key?: IDBValidKey): Promise<void> {
  return putMany(store, [value], key === undefined ? undefined : [key]);
}

export async function remove(store: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
}

/** Só para testes: fecha a conexão para permitir apagar/reabrir o banco. */
export async function closeDb(): Promise<void> {
  if (opening) (await opening).close();
  opening = null;
}
