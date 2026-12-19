import { computed, signal } from '@preact/signals';
import * as DB from './db';
import { DEFAULT_WEEKS, cycleInfo } from './logic/cycle';
import { today, weekStart } from './logic/dates';
import type { Data } from './logic/reports';
import { exerciseSets, nextIndex, presc } from './logic/session';
import { defaultPlan } from './plan/defaultPlan';
import type {
  AudioClip,
  CardioDay,
  DayFeeling,
  PeriodLog,
  Plan,
  PlanBlock,
  PlanExercise,
  SavedReport,
  Session,
  SetLog,
  Settings,
  WeekOverride,
  WeekType,
  Workout,
} from './types';

export const DEFAULT_SETTINGS: Settings = {
  cycleStart: '2027-01-04',
  weeks: DEFAULT_WEEKS,
  restFixed: 75,
  restBiset: 75,
  goalYear: 2027,
  goalTraining: 205,
  goalActivity: 250,
  weeklyLeg: 3,
  weeklyArm: 2,
  transcribeUrl: 'https://api.openai.com/v1',
  transcribeModel: 'gpt-4o-mini-transcribe',
  transcribeKey: '',
  claudeKey: '',
  timerSound: true,
  autoRest: true,
  keepScreenOn: false,
};

export type AudioMeta = Omit<AudioClip, 'data'>;

export const ready = signal(false);
export const settings = signal<Settings>(DEFAULT_SETTINGS);
export const plan = signal<Plan>(defaultPlan());
export const overrides = signal<WeekOverride[]>([]);
export const sessions = signal<Session[]>([]);
export const sets = signal<SetLog[]>([]);
export const cardio = signal<CardioDay[]>([]);
export const periods = signal<PeriodLog[]>([]);
export const feelings = signal<DayFeeling[]>([]);
export const reports = signal<SavedReport[]>([]);
export const audios = signal<AudioMeta[]>([]);
export const todayIso = signal(today());
export const persisted = signal(false);

export const data = computed<Data>(() => ({
  sessions: sessions.value,
  sets: sets.value,
  cardio: cardio.value,
  periods: periods.value,
  feelings: feelings.value,
  settings: settings.value,
  overrides: overrides.value,
}));

export const activeSession = computed(() => {
  const id = settings.value.activeSessionId;
  return id ? sessions.value.find((s) => s.id === id && !s.finishedAt) : undefined;
});

export const currentCycle = computed(() => cycleInfo(todayIso.value, settings.value.cycleStart, overrides.value));

// ---------- avisos rápidos ----------

export interface Toast {
  text: string;
  action?: { label: string; run: () => void };
  id: number;
}
export const toast = signal<Toast | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(text: string, action?: Toast['action'], ms = 4500) {
  clearTimeout(toastTimer);
  toast.value = { text, action, id: Date.now() };
  toastTimer = setTimeout(() => (toast.value = null), ms);
}

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------- carga inicial ----------

export async function init() {
  const [s, p, o, ss, st, c, pe, f, r, a] = await Promise.all([
    DB.kvGet<Settings>('settings'),
    DB.kvGet<Plan>('plan'),
    DB.kvGet<WeekOverride[]>('overrides'),
    DB.getAll('sessions'),
    DB.getAll('sets'),
    DB.getAll('cardio'),
    DB.getAll('periods'),
    DB.getAll('feelings'),
    DB.getAll('reports'),
    DB.audioMeta(),
  ]);
  settings.value = { ...DEFAULT_SETTINGS, ...s, weeks: { ...DEFAULT_WEEKS, ...s?.weeks } };
  if (p) plan.value = p;
  else await DB.kvSet('plan', plan.value);
  overrides.value = o ?? [];
  sessions.value = ss;
  sets.value = st;
  cardio.value = c;
  periods.value = pe;
  feelings.value = f;
  reports.value = r;
  audios.value = a;
  ready.value = true;
  persisted.value = await DB.requestPersistence();
}

export function refreshToday() {
  const t = today();
  if (t !== todayIso.value) todayIso.value = t;
}

// ---------- ajustes, plano, semana ----------

export async function updateSettings(patch: Partial<Settings>) {
  const next = { ...settings.value, ...patch };
  await DB.kvSet('settings', next);
  settings.value = next;
}

export async function savePlan(next: Plan) {
  const v = { ...next, version: (next.version ?? 0) + 1 };
  await DB.kvSet('plan', v);
  plan.value = v;
}

export async function setWeekOverride(date: string, type: WeekType | null) {
  const ws = weekStart(date);
  const next = overrides.value.filter((o) => o.weekStart !== ws);
  if (type) next.push({ weekStart: ws, type });
  await DB.kvSet('overrides', next);
  overrides.value = next;
}

// ---------- sessões e séries ----------

export interface StartOpts {
  effectiveType: WeekType;
  menstrualChoice?: 'manteve' | 'ajustou';
  replaces?: string;
  /** Lançamento depois do treino: outra data e/ou duração digitada. */
  date?: string;
  durationMin?: number;
  manual?: boolean;
}

function newSession(workout: Workout, opts: StartOpts): Session {
  const date = opts.date ?? todayIso.value;
  const info = date === todayIso.value ? currentCycle.value : cycleInfo(date, settings.value.cycleStart, overrides.value);
  return {
    id: newId(),
    date,
    workoutId: workout.id,
    workoutShort: workout.short,
    workoutName: workout.name,
    group: workout.group,
    lazy: !!workout.lazy,
    optionalDay: !!workout.optionalDay,
    scheduledType: info.scheduled,
    effectiveType: opts.effectiveType,
    menstrualChoice: opts.menstrualChoice,
    replaces: opts.replaces,
    plan: structuredClone(workout),
    startedAt: Date.now(),
    durationMin: opts.durationMin,
    manual: opts.manual || undefined,
  };
}

export async function startSession(workout: Workout, opts: StartOpts): Promise<Session> {
  const s = newSession(workout, opts);
  await DB.put('sessions', s);
  sessions.value = [...sessions.value, s];
  await updateSettings({ activeSessionId: s.id });
  return s;
}

/** "Só marcar como feito": treino lançado depois, sem séries. Conta como dia de musculação. */
export async function logDoneSession(workout: Workout, opts: StartOpts): Promise<Session> {
  const s = { ...newSession(workout, { ...opts, manual: true }), finishedAt: Date.now() };
  await DB.put('sessions', s);
  sessions.value = [...sessions.value, s];
  return s;
}

export async function updateSession(s: Session) {
  await DB.put('sessions', s);
  sessions.value = sessions.value.map((x) => (x.id === s.id ? s : x));
}

export async function finishSession(id: string, durationMin?: number) {
  const s = sessions.value.find((x) => x.id === id);
  if (!s) return;
  await updateSession({ ...s, finishedAt: Date.now(), durationMin: durationMin ?? s.durationMin });
  if (settings.value.activeSessionId === id) await updateSettings({ activeSessionId: undefined });
}

export async function deleteSession(id: string) {
  const own = sets.value.filter((x) => x.sessionId === id);
  for (const x of own) await DB.del('sets', x.id);
  await DB.del('sessions', id);
  sets.value = sets.value.filter((x) => x.sessionId !== id);
  sessions.value = sessions.value.filter((x) => x.id !== id);
  if (settings.value.activeSessionId === id) await updateSettings({ activeSessionId: undefined });
}

export interface SetValues {
  reps?: number;
  seconds?: number;
  load?: number;
  audioId?: string;
  transcript?: string;
}

/** Monta o registro de uma série com a chave de comparação correta. */
export function buildSet(session: Session, block: PlanBlock, exercise: PlanExercise | { id: string; name: string }, values: SetValues, opts: { warmup?: boolean; setIndex?: number } = {}): SetLog {
  const sessionSets = sets.value.filter((x) => x.sessionId === session.id);
  const list = exerciseSets(sessionSets, block.id, exercise.id, !!opts.warmup);
  const setIndex = opts.setIndex ?? nextIndex(list);
  const base: SetLog = {
    id: newId(),
    sessionId: session.id,
    date: session.date,
    blockId: block.id,
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    setIndex,
    warmup: opts.warmup || undefined,
    key: `abs:${exercise.id}`,
    createdAt: Date.now(),
    ...clean(values),
  };
  if (block.kind === 'abs') return base;
  const p = presc(session, block, exercise as PlanExercise, settings.value);
  return {
    ...base,
    key: p.key,
    weekType: p.weekType,
    variant: p.variant,
    targetMin: p.targets ? p.targets[setIndex] ?? p.min : p.min,
    targetMax: p.targets ? p.targets[setIndex] ?? p.max : p.max,
  };
}

function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !Number.isNaN(v))) as Partial<T>;
}

export async function addSets(list: SetLog[]) {
  await DB.putMany('sets', list);
  sets.value = [...sets.value, ...list];
}

export async function updateSet(s: SetLog) {
  await DB.put('sets', s);
  sets.value = sets.value.map((x) => (x.id === s.id ? s : x));
}

export async function deleteSets(ids: string[]) {
  for (const id of ids) await DB.del('sets', id);
  sets.value = sets.value.filter((x) => !ids.includes(x.id));
}

// ---------- cardio ----------

export async function saveCardio(day: CardioDay) {
  if (!day.minutes && !day.steps && !day.note) {
    await DB.del('cardio', day.date);
    cardio.value = cardio.value.filter((c) => c.date !== day.date);
    return;
  }
  await DB.put('cardio', day);
  cardio.value = [...cardio.value.filter((c) => c.date !== day.date), day];
}

// ---------- ciclo menstrual ----------

export async function savePeriod(p: PeriodLog) {
  await DB.put('periods', p);
  periods.value = [...periods.value.filter((x) => x.id !== p.id), p];
}

export async function deletePeriod(id: string) {
  await DB.del('periods', id);
  periods.value = periods.value.filter((x) => x.id !== id);
}

export async function saveFeeling(f: DayFeeling) {
  await DB.put('feelings', f);
  feelings.value = [...feelings.value.filter((x) => x.date !== f.date), f];
}

// ---------- relatórios ----------

export async function saveReport(r: SavedReport) {
  await DB.put('reports', r);
  reports.value = [...reports.value.filter((x) => x.id !== r.id), r];
}

// ---------- áudio ----------

export async function saveAudio(clip: AudioClip) {
  await DB.put('audio', clip);
  const { data: _d, ...meta } = clip;
  audios.value = [...audios.value.filter((a) => a.id !== clip.id), meta];
}

export async function patchAudio(id: string, patch: Partial<AudioMeta>) {
  const full = await DB.getOne('audio', id);
  if (!full) return;
  const next = { ...full, ...patch };
  await DB.put('audio', next);
  const { data: _d, ...meta } = next;
  audios.value = audios.value.map((a) => (a.id === id ? meta : a));
}

export async function deleteAudio(id: string) {
  await DB.del('audio', id);
  audios.value = audios.value.filter((a) => a.id !== id);
}

export async function audioBlob(id: string): Promise<Blob | null> {
  const a = await DB.getOne('audio', id);
  return a ? new Blob([a.data], { type: a.mime }) : null;
}
