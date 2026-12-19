import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AudioClip, CardioDay, DayFeeling, PeriodLog, SavedReport, Session, SetLog } from './types';

// Tudo fica no próprio celular (IndexedDB). Cada registro é gravado antes de a
// tela confirmar, então fechar o app ou perder a internet não apaga nada.

interface TreinoDB extends DBSchema {
  kv: { key: string; value: unknown };
  sessions: { key: string; value: Session; indexes: { date: string } };
  sets: { key: string; value: SetLog; indexes: { sessionId: string } };
  audio: { key: string; value: AudioClip; indexes: { status: string } };
  cardio: { key: string; value: CardioDay };
  periods: { key: string; value: PeriodLog };
  feelings: { key: string; value: DayFeeling };
  reports: { key: string; value: SavedReport };
}

export type StoreName = 'sessions' | 'sets' | 'audio' | 'cardio' | 'periods' | 'feelings' | 'reports';
export const DATA_STORES: StoreName[] = ['sessions', 'sets', 'cardio', 'periods', 'feelings', 'reports'];

let dbp: Promise<IDBPDatabase<TreinoDB>> | null = null;

export function db(): Promise<IDBPDatabase<TreinoDB>> {
  dbp ??= openDB<TreinoDB>('treino', 1, {
    upgrade(d) {
      d.createObjectStore('kv');
      d.createObjectStore('sessions', { keyPath: 'id' }).createIndex('date', 'date');
      d.createObjectStore('sets', { keyPath: 'id' }).createIndex('sessionId', 'sessionId');
      d.createObjectStore('audio', { keyPath: 'id' }).createIndex('status', 'status');
      d.createObjectStore('cardio', { keyPath: 'date' });
      d.createObjectStore('periods', { keyPath: 'id' });
      d.createObjectStore('feelings', { keyPath: 'date' });
      d.createObjectStore('reports', { keyPath: 'id' });
    },
  });
  return dbp;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const d = await db();
  const tx = d.transaction('kv', 'readwrite', { durability: 'strict' });
  await tx.store.put(value, key);
  await tx.done;
}

export async function getAll<S extends StoreName>(store: S): Promise<TreinoDB[S]['value'][]> {
  return (await db()).getAll(store);
}

export async function put<S extends StoreName>(store: S, value: TreinoDB[S]['value']): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite', { durability: 'strict' });
  await tx.store.put(value as never);
  await tx.done;
}

export async function putMany<S extends StoreName>(store: S, values: TreinoDB[S]['value'][]): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite', { durability: 'strict' });
  await Promise.all(values.map((v) => tx.store.put(v as never)));
  await tx.done;
}

export async function del(store: StoreName, key: string): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite', { durability: 'strict' });
  await tx.store.delete(key);
  await tx.done;
}

export async function getOne<S extends StoreName>(store: S, key: string): Promise<TreinoDB[S]['value'] | undefined> {
  return (await db()).get(store, key);
}

export async function clearStore(store: StoreName | 'kv'): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await tx.store.clear();
  await tx.done;
}

/** Áudios sem o conteúdo binário (para listar sem pesar a memória). */
export async function audioMeta(): Promise<Omit<AudioClip, 'data'>[]> {
  const d = await db();
  const out: Omit<AudioClip, 'data'>[] = [];
  let cursor = await d.transaction('audio').store.openCursor();
  while (cursor) {
    const { data: _data, ...meta } = cursor.value;
    out.push(meta);
    cursor = await cursor.continue();
  }
  return out;
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
