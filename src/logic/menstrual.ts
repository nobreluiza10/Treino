import type { PeriodLog } from '../types';
import { addDays, diffDays } from './dates';

export type Phase = 'menstrual' | 'folicular' | 'ovulatoria' | 'lutea';

export const PHASE_LABEL: Record<Phase, string> = {
  menstrual: 'Menstruação',
  folicular: 'Folicular',
  ovulatoria: 'Ovulatória',
  lutea: 'Lútea',
};

const DEFAULT_LENGTH = 28;
const DEFAULT_PERIOD = 5;
const OPEN_MAX = 10; // registro sem fim há mais de 10 dias: assume duração padrão

function sorted(logs: PeriodLog[]): PeriodLog[] {
  return [...logs].sort((a, b) => a.start.localeCompare(b.start));
}

/** Último dia da menstruação (estimado se ainda não informado). */
export function periodEnd(log: PeriodLog, todayIso: string): string {
  if (log.end) return log.end;
  const open = diffDays(todayIso, log.start);
  if (open >= 0 && open < OPEN_MAX) return todayIso;
  return addDays(log.start, DEFAULT_PERIOD - 1);
}

export function isPeriodDay(date: string, logs: PeriodLog[], todayIso: string): boolean {
  return logs.some((l) => date >= l.start && date <= periodEnd(l, todayIso));
}

export function avgCycleLength(logs: PeriodLog[]): number {
  const s = sorted(logs);
  const gaps: number[] = [];
  for (let i = 1; i < s.length; i++) {
    const g = diffDays(s[i].start, s[i - 1].start);
    if (g >= 21 && g <= 40) gaps.push(g);
  }
  const recent = gaps.slice(-6);
  if (!recent.length) return DEFAULT_LENGTH;
  return Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
}

/** Fase estimada do ciclo para uma data. null quando ainda não há registro anterior. */
export function phaseOf(date: string, logs: PeriodLog[], todayIso: string): Phase | null {
  const s = sorted(logs);
  let idx = -1;
  for (let i = 0; i < s.length; i++) if (s[i].start <= date) idx = i;
  if (idx < 0) return null;
  const cur = s[idx];
  if (date <= periodEnd(cur, todayIso)) return 'menstrual';
  const len = avgCycleLength(logs);
  const nextStart = s[idx + 1]?.start ?? addDays(cur.start, len);
  if (date >= nextStart) return null; // além da previsão: sem dados
  const ovulation = addDays(nextStart, -14);
  if (date < addDays(ovulation, -1)) return 'folicular';
  if (date <= addDays(ovulation, 1)) return 'ovulatoria';
  return 'lutea';
}

export function openPeriod(logs: PeriodLog[], todayIso: string): PeriodLog | undefined {
  return sorted(logs)
    .reverse()
    .find((l) => !l.end && diffDays(todayIso, l.start) >= 0 && diffDays(todayIso, l.start) < OPEN_MAX);
}

export function nextPeriodEstimate(logs: PeriodLog[]): string | null {
  const s = sorted(logs);
  if (!s.length) return null;
  return addDays(s[s.length - 1].start, avgCycleLength(logs));
}

export const FEELINGS = ['Muito mal', 'Mal', 'Ok', 'Bem', 'Ótima'];
