import type { Equipment, SetLog } from '../types';
import type { Prescription } from './cycle';

export interface LastTime {
  sessionId: string;
  date: string;
  sets: SetLog[]; // séries de trabalho, em ordem
}

/** Última vez que o exercício foi feito com a mesma chave (mesmo tipo de semana ou mesma faixa fixa). */
export function lastTime(all: SetLog[], key: string, excludeSessionId?: string): LastTime | null {
  const bySession = new Map<string, SetLog[]>();
  for (const s of all) {
    if (s.key !== key || s.warmup || s.sessionId === excludeSessionId) continue;
    if (s.reps === undefined && s.seconds === undefined) continue;
    const arr = bySession.get(s.sessionId) ?? [];
    arr.push(s);
    bySession.set(s.sessionId, arr);
  }
  let best: LastTime | null = null;
  for (const [sessionId, sets] of bySession) {
    const date = sets[0].date;
    const created = Math.max(...sets.map((s) => s.createdAt));
    const bestCreated = best ? Math.max(...best.sets.map((s) => s.createdAt)) : -1;
    if (!best || date > best.date || (date === best.date && created > bestCreated)) {
      best = { sessionId, date, sets: [...sets].sort((a, b) => a.setIndex - b.setIndex) };
    }
  }
  return best;
}

export function increment(eq: Equipment | undefined): { kg: number; text: string } {
  switch (eq) {
    case 'barra':
      return { kg: 2, text: 'uma anilha pequena na barra' };
    case 'halter':
      return { kg: 1, text: '1 a 2 kg' };
    case 'peso-corporal':
      return { kg: 1, text: 'um pouco mais de carga' };
    default:
      return { kg: 2, text: '1 a 2 kg' };
  }
}

export interface LoadSuggestion {
  text: string;
  loads: (number | undefined)[]; // carga sugerida por série
}

/** Regra de carga: completou o máximo da faixa em todas as séries -> sugerir subir. */
export function loadSuggestion(last: LastTime | null, p: Prescription, eq: Equipment | undefined): LoadSuggestion | null {
  if (!last || p.measure !== 'reps') return null;
  const work = last.sets;
  if (work.length < p.sets) return null;
  const allTop = work.slice(0, p.sets).every((s, i) => (s.reps ?? 0) >= (p.targets?.[i] ?? p.max) && s.load !== undefined);
  if (!allTop) return null;
  const inc = increment(eq);
  return {
    text: `Você fechou o máximo da faixa em todas as séries. Hoje dá para subir ${inc.text}.`,
    loads: work.map((s) => (s.load !== undefined ? round(s.load + inc.kg) : undefined)),
  };
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Força estimada (Epley) — usada só para comparar tendências entre faixas diferentes. */
export function e1rm(load: number, reps: number): number {
  return load * (1 + reps / 30);
}

export function fmtSet(s: Pick<SetLog, 'reps' | 'seconds' | 'load'>): string {
  const main = s.seconds !== undefined ? `${s.seconds} s` : `${s.reps ?? '–'}`;
  if (s.load === undefined) return main;
  return `${main} × ${fmtKg(s.load)}`;
}

export function fmtKg(n: number): string {
  return `${String(n).replace('.', ',')} kg`;
}
