import type { PlanBlock, PlanExercise, S3Variant, Settings, WeekDef, WeekOverride, WeekType } from '../types';
import { diffDays, weekStart } from './dates';

export const WEEK_ORDER: WeekType[] = ['S1', 'S2', 'S3'];

export const DEFAULT_WEEKS: Record<WeekType, WeekDef> = {
  S1: { type: 'S1', label: 'Pesada', min: 6, max: 8, effort: 'terminando com 1 a 2 repetições sobrando', restMin: 120, restMax: 180 },
  S2: { type: 'S2', label: 'Moderada', min: 10, max: 12, effort: 'terminando com 1 repetição sobrando', restMin: 90, restMax: 120 },
  S3: {
    type: 'S3',
    label: 'Leve com estímulo',
    min: 15,
    max: 20,
    effort: 'até a falha ou quase',
    restMin: 60,
    restMax: 90,
    altMin: 10,
    altMax: 12,
    altNote: 'descida de 3 s e pausa de 1 s',
  },
};

export interface CycleInfo {
  scheduled: WeekType;
  effective: WeekType;
  overridden: boolean;
  weekIndex: number; // semanas desde o início do ciclo (negativo = antes de começar)
  blockWeek: number; // 1..12
  block: number; // 1, 2, ...
  started: boolean;
}

export function cycleInfo(date: string, cycleStart: string, overrides: WeekOverride[]): CycleInfo {
  const ws = weekStart(date);
  const idx = Math.floor(diffDays(ws, weekStart(cycleStart)) / 7);
  const scheduled = WEEK_ORDER[((idx % 3) + 3) % 3];
  const ov = overrides.find((o) => o.weekStart === ws);
  return {
    scheduled,
    effective: ov ? ov.type : scheduled,
    overridden: !!ov && ov.type !== scheduled,
    weekIndex: idx,
    blockWeek: (((idx % 12) + 12) % 12) + 1,
    block: Math.floor(idx / 12) + 1,
    started: idx >= 0,
  };
}

export function fmtRest(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s} s`;
  return s ? `${m}:${String(s).padStart(2, '0')}` : `${m} min`;
}

export function restRangeLabel(w: WeekDef): string {
  return `${fmtRest(w.restMin)} a ${fmtRest(w.restMax)}`;
}

export function defaultRest(w: WeekDef): number {
  // ponto médio arredondado para 15 s
  return Math.round((w.restMin + w.restMax) / 2 / 15) * 15;
}

export interface Prescription {
  sets: number;
  extraSets: number;
  warmupSets: number;
  min: number;
  max: number;
  measure: 'reps' | 'time';
  targets?: number[]; // alvo por série (esquema especial)
  label: string; // "6 a 8 repetições"
  detail?: string; // esforço / observação
  rest: number; // segundos sugeridos
  key: string; // chave de comparação
  weekType?: WeekType;
  variant?: S3Variant;
}

export function unitWord(measure: 'reps' | 'time', n?: number): string {
  if (measure === 'time') return 's';
  return n === 1 ? 'repetição' : 'repetições';
}

export function prescription(
  ex: PlanExercise,
  block: PlanBlock,
  weekType: WeekType,
  settings: Pick<Settings, 'weeks' | 'restFixed' | 'restBiset'>,
  variant: S3Variant = 'alta',
): Prescription {
  const measure = ex.measure ?? 'reps';
  const sets = block.kind === 'single' ? ex.sets : block.rounds ?? ex.sets;
  const rest = block.kind === 'single' ? settings.restFixed : settings.restBiset;
  if (ex.cycle && block.kind === 'single') {
    const w = settings.weeks[weekType];
    const useAlt = weekType === 'S3' && variant === 'cadencia' && w.altMin && w.altMax;
    const min = useAlt ? w.altMin! : w.min;
    const max = useAlt ? w.altMax! : w.max;
    const targets = weekType === 'S1' && ex.s1Targets?.length ? ex.s1Targets : undefined;
    const label = targets ? `${targets.join(' · ')} repetições` : `${min} a ${max} repetições`;
    const detailParts = [targets && ex.s1Note ? ex.s1Note : null, useAlt ? w.altNote : null, w.effort, ex.note].filter(Boolean);
    return {
      sets: targets ? targets.length : sets,
      extraSets: targets ? 0 : ex.extraSets ?? 0,
      warmupSets: ex.warmupSets ?? 0,
      min,
      max,
      measure,
      targets,
      label,
      detail: detailParts.join(' · '),
      rest: defaultRest(w),
      key: `${ex.id}|${weekType}${useAlt ? 'c' : ''}`,
      weekType,
      variant: weekType === 'S3' ? variant : undefined,
    };
  }
  const min = ex.min ?? 12;
  const max = ex.max ?? 15;
  return {
    sets,
    extraSets: ex.extraSets ?? 0,
    warmupSets: ex.warmupSets ?? 0,
    min,
    max,
    measure,
    label: measure === 'time' ? `${min} a ${max} s` : `${min} a ${max} repetições`,
    detail: ex.note,
    rest,
    key: `${ex.id}|${min}-${max}`,
  };
}

/** Faixa do tipo de semana em texto curto: "6 a 8" */
export function weekRangeLabel(w: WeekDef): string {
  return `${w.min} a ${w.max}`;
}
