import type { AbsExercise, Plan, PlanBlock, PlanExercise, Session, SetLog, Settings, Workout } from '../types';
import { prescription, type Prescription } from './cycle';

export function presc(session: Session, block: PlanBlock, ex: PlanExercise, settings: Settings): Prescription {
  return prescription(ex, block, session.effectiveType, settings, session.variants?.[ex.id] ?? 'alta');
}

export function setsOf(all: SetLog[], sessionId: string): SetLog[] {
  return all.filter((s) => s.sessionId === sessionId);
}

export function exerciseSets(sessionSets: SetLog[], blockId: string, exerciseId: string, warmup = false): SetLog[] {
  return sessionSets
    .filter((s) => s.blockId === blockId && s.exerciseId === exerciseId && !!s.warmup === warmup)
    .sort((a, b) => a.setIndex - b.setIndex);
}

export function nextIndex(list: SetLog[]): number {
  return list.length ? Math.max(...list.map((s) => s.setIndex)) + 1 : 0;
}

export function absExercises(session: Session, block: PlanBlock, catalog: AbsExercise[]): AbsExercise[] {
  const ids = session.absChosen?.[block.id] ?? [];
  return ids.map((id) => catalog.find((a) => a.id === id)).filter((a): a is AbsExercise => !!a);
}

/** Progresso do bloco: séries obrigatórias feitas / previstas. */
export function blockProgress(session: Session, block: PlanBlock, sessionSets: SetLog[], settings: Settings): { done: number; total: number } {
  if (block.kind === 'abs') {
    const rounds = block.rounds ?? 3;
    const chosen = session.absChosen?.[block.id] ?? [];
    const per = chosen.map((id) => sessionSets.filter((s) => s.blockId === block.id && s.exerciseId === id).length);
    const done = chosen.length ? Math.min(rounds, Math.min(...per)) : 0;
    return { done, total: rounds };
  }
  if (block.kind === 'biset') {
    const rounds = block.rounds ?? 3;
    const per = block.exercises.map((e) => exerciseSets(sessionSets, block.id, e.id).length);
    return { done: Math.min(rounds, Math.min(...per)), total: rounds };
  }
  const ex = block.exercises[0];
  const p = presc(session, block, ex, settings);
  return { done: Math.min(p.sets, exerciseSets(sessionSets, block.id, ex.id).length), total: p.sets };
}

export interface NextSuggestion {
  workout: Workout;
  alternative?: Workout; // quando o próximo é o treino C (opcional)
}

export function suggestNext(plan: Plan, sessions: Session[]): NextSuggestion | null {
  const seq = plan.sequence.map((id) => plan.workouts.find((w) => w.id === id)).filter((w): w is Workout => !!w);
  if (!seq.length) return null;
  const last = [...sessions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)
    .find((s) => seq.some((w) => w.id === (s.replaces ?? s.workoutId)));
  const lastIdx = last ? seq.findIndex((w) => w.id === (last.replaces ?? last.workoutId)) : -1;
  const next = seq[(lastIdx + 1) % seq.length];
  if (next.optionalDay && seq.length > 1) {
    return { workout: next, alternative: seq[(lastIdx + 2) % seq.length] };
  }
  return { workout: next };
}

export function hasCycleExercises(w: Workout): boolean {
  return w.blocks.some((b) => b.kind === 'single' && b.exercises.some((e) => e.cycle));
}

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'exercicio'
  );
}

export function allPlanExercises(plan: Plan): PlanExercise[] {
  return plan.workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises));
}

/** Duração do treino em minutos: a digitada vale mais; senão, do início ao fim (se for plausível). */
export function sessionMinutes(s: Session): number | undefined {
  if (s.durationMin !== undefined) return s.durationMin;
  if (s.manual || !s.finishedAt) return undefined;
  const m = Math.round((s.finishedAt - s.startedAt) / 60000);
  return m > 0 && m <= 300 ? m : undefined;
}

export interface SwapChoice {
  id: string;
  name: string;
  aliases?: string[];
  equipment?: PlanExercise['equipment'];
  measure?: PlanExercise['measure'];
}

/**
 * Troca um exercício dentro de um treino mantendo a prescrição (séries, faixa, se segue o ciclo).
 * O que é do exercício (nome, apelidos, equipamento, observação) vem do escolhido.
 * Retorna null se o bloco ou o exercício não existirem.
 */
export function swapExercise(workout: Workout, blockId: string, oldId: string, chosen: SwapChoice): Workout | null {
  const bi = workout.blocks.findIndex((b) => b.id === blockId);
  if (bi < 0) return null;
  const block = workout.blocks[bi];
  const ei = block.exercises.findIndex((e) => e.id === oldId);
  if (ei < 0) return null;
  const old = block.exercises[ei];
  const next: PlanExercise = {
    id: chosen.id,
    name: chosen.name,
    aliases: chosen.aliases,
    cycle: old.cycle,
    sets: old.sets,
    extraSets: old.extraSets,
    warmupSets: old.warmupSets,
    min: old.min,
    max: old.max,
    measure: chosen.measure ?? old.measure,
    equipment: chosen.equipment ?? old.equipment,
    optional: old.optional,
  };
  const exercises = block.exercises.map((e, i) => (i === ei ? next : e));
  return { ...workout, blocks: workout.blocks.map((b, i) => (i === bi ? { ...b, exercises } : b)) };
}

/** Opções para a troca: exercícios do plano (sem repetir), primeiro os do mesmo grupo, filtrados pela busca. */
export function swapOptions(plan: Plan, group: Workout['group'], exclude: string[], query: string): SwapChoice[] {
  const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const q = norm(query.trim());
  const seen = new Set(exclude);
  const out: { c: SwapChoice; same: boolean }[] = [];
  for (const w of plan.workouts)
    for (const b of w.blocks)
      for (const e of b.exercises) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        const hay = norm([e.name, ...(e.aliases ?? [])].join(' '));
        if (q && !hay.includes(q)) continue;
        out.push({ c: { id: e.id, name: e.name, aliases: e.aliases, equipment: e.equipment, measure: e.measure }, same: w.group === group });
      }
  return out.sort((a, b) => Number(b.same) - Number(a.same) || a.c.name.localeCompare(b.c.name, 'pt-BR')).map((x) => x.c);
}
