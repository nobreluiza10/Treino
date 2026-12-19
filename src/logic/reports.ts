import type { CardioDay, DayFeeling, PeriodLog, Session, SetLog, Settings, WeekOverride, WeekType } from '../types';
import { cycleInfo, prescription, type CycleInfo } from './cycle';
import { addDays, daysInYear, diffDays, monthDays, weekDays, weekStart } from './dates';
import { phaseOf, isPeriodDay, PHASE_LABEL, type Phase } from './menstrual';
import { e1rm, fmtKg, fmtSet } from './progression';
import { sessionMinutes } from './session';

export interface Data {
  sessions: Session[];
  sets: SetLog[];
  cardio: CardioDay[];
  periods: PeriodLog[];
  feelings: DayFeeling[];
  settings: Settings;
  overrides: WeekOverride[];
}

// ---------- dias e metas ----------

export function trainingDates(d: Pick<Data, 'sessions' | 'sets'>): Set<string> {
  const withSets = new Set(d.sets.map((s) => s.sessionId));
  return new Set(d.sessions.filter((s) => withSets.has(s.id) || s.finishedAt).map((s) => s.date));
}

export function cardioDates(cardio: CardioDay[]): Set<string> {
  return new Set(cardio.filter((c) => c.minutes > 0).map((c) => c.date));
}

export function activityDates(d: Pick<Data, 'sessions' | 'sets' | 'cardio'>): Set<string> {
  return new Set([...trainingDates(d), ...cardioDates(d.cardio)]);
}

export interface GoalProgress {
  done: number;
  goal: number;
  perWeek: number; // ritmo para chegar à meta daqui em diante
  pacePct: number; // feito / esperado até hoje
}

export interface Goals {
  year: number;
  started: boolean;
  daysToStart: number;
  training: GoalProgress;
  activity: GoalProgress;
}

function goalProgress(dates: Set<string>, year: number, goal: number, asOf: string): GoalProgress {
  const yStr = String(year);
  const done = [...dates].filter((x) => x.startsWith(yStr) && x <= asOf).length;
  const total = daysInYear(year);
  const elapsed = Math.min(total, Math.max(0, diffDays(asOf, `${year}-01-01`) + 1));
  const left = total - elapsed;
  const remaining = Math.max(0, goal - done);
  const expected = (goal * elapsed) / total;
  return {
    done,
    goal,
    perWeek: left > 0 ? Math.round((remaining / (left / 7)) * 10) / 10 : 0,
    pacePct: expected > 0 ? done / expected : 1,
  };
}

export function goals(d: Data, asOf: string): Goals {
  const year = d.settings.goalYear;
  return {
    year,
    started: asOf >= `${year}-01-01`,
    daysToStart: Math.max(0, diffDays(`${year}-01-01`, asOf)),
    training: goalProgress(trainingDates(d), year, d.settings.goalTraining, asOf),
    activity: goalProgress(activityDates(d), year, d.settings.goalActivity, asOf),
  };
}

// ---------- evolução de carga ----------

export interface ExerciseProgress {
  exerciseId: string;
  name: string;
  key: string;
  weekType?: WeekType;
  now: string;
  before?: string;
  beforeDate?: string;
  deltaKg?: number;
  deltaReps?: number;
  ready: boolean; // completou o topo da faixa em todas as séries
}

function bestSet(sets: SetLog[]): SetLog | undefined {
  return [...sets]
    .filter((s) => s.load !== undefined && s.reps !== undefined && !s.warmup)
    .sort((a, b) => b.load! - a.load! || b.reps! - a.reps!)[0];
}

function groupBy<T>(arr: T[], f: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of arr) {
    const k = f(x);
    const a = m.get(k);
    if (a) a.push(x);
    else m.set(k, [x]);
  }
  return m;
}

/** Quantas séries de trabalho estavam prescritas para o exercício naquela sessão. */
function plannedSets(session: Session | undefined, blockId: string, exerciseId: string, settings: Settings | undefined): number | undefined {
  if (!session || !settings) return undefined;
  const block = session.plan.blocks.find((b) => b.id === blockId);
  const ex = block?.exercises.find((e) => e.id === exerciseId);
  if (!block || !ex) return undefined;
  return prescription(ex, block, session.effectiveType, settings, session.variants?.[ex.id] ?? 'alta').sets;
}

export function exerciseProgress(sets: SetLog[], from: string, to: string, sessions: Session[] = [], settings?: Settings): ExerciseProgress[] {
  const inRange = sets.filter((s) => s.date >= from && s.date <= to && !s.warmup && !s.key.startsWith('abs:'));
  const out: ExerciseProgress[] = [];
  for (const [key, list] of groupBy(inRange, (s) => s.key)) {
    const best = bestSet(list);
    if (!best) continue;
    const prior = sets.filter((s) => s.key === key && s.date < from && !s.warmup);
    const priorBySession = groupBy(prior, (s) => s.sessionId);
    let lastSession: SetLog[] | undefined;
    for (const ss of priorBySession.values()) if (!lastSession || ss[0].date > lastSession[0].date) lastSession = ss;
    const prevBest = lastSession ? bestSet(lastSession) : undefined;
    // "pronto para subir": na última sessão do período, todas as séries prescritas bateram o topo da faixa
    const lastInRange = [...groupBy(list, (s) => s.sessionId).values()].sort((a, b) => b[0].date.localeCompare(a[0].date))[0];
    const first = lastInRange[0];
    const planned = plannedSets(sessions.find((x) => x.id === first.sessionId), first.blockId, first.exerciseId, settings) ?? 2;
    // séries extras (além do prescrito) não contam: uma série a mais com menos repetições não tira o "pronta"
    const work = [...lastInRange].sort((a, b) => a.setIndex - b.setIndex).slice(0, planned);
    const ready = work.length >= planned && work.every((s) => s.reps !== undefined && s.targetMax !== undefined && s.reps >= s.targetMax && s.load !== undefined);
    out.push({
      exerciseId: best.exerciseId,
      name: best.exerciseName,
      key,
      weekType: best.weekType,
      now: fmtSet(best),
      before: prevBest ? fmtSet(prevBest) : undefined,
      beforeDate: prevBest?.date,
      deltaKg: prevBest ? Math.round((best.load! - prevBest.load!) * 10) / 10 : undefined,
      deltaReps: prevBest && best.load === prevBest.load ? best.reps! - prevBest.reps! : undefined,
      ready,
    });
  }
  // exercícios de ciclo primeiro
  return out.sort((a, b) => Number(!!b.weekType) - Number(!!a.weekType) || a.name.localeCompare(b.name));
}

// ---------- desempenho x fase do ciclo ----------

export interface PhasePerf {
  phase: Phase;
  label: string;
  index: number; // 100 = média pessoal
  sets: number;
}

export function phasePerformance(d: Data, from: string, to: string, asOf: string): PhasePerf[] {
  const sets = d.sets.filter((s) => s.date >= from && s.date <= to && s.weekType && s.load && s.reps && !s.warmup);
  const base = new Map<string, number>();
  for (const [key, list] of groupBy(sets, (s) => s.key)) {
    base.set(key, list.reduce((a, s) => a + e1rm(s.load!, s.reps!), 0) / list.length);
  }
  const acc = new Map<Phase, { sum: number; n: number }>();
  for (const s of sets) {
    const ph = phaseOf(s.date, d.periods, asOf);
    if (!ph) continue;
    const b = base.get(s.key)!;
    if (!b) continue;
    const a = acc.get(ph) ?? { sum: 0, n: 0 };
    a.sum += e1rm(s.load!, s.reps!) / b;
    a.n++;
    acc.set(ph, a);
  }
  return (['menstrual', 'folicular', 'ovulatoria', 'lutea'] as Phase[]).map((phase) => {
    const a = acc.get(phase);
    return { phase, label: PHASE_LABEL[phase], index: a ? Math.round((a.sum / a.n) * 1000) / 10 : 0, sets: a?.n ?? 0 };
  });
}

// ---------- relatório semanal ----------

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  cycle: CycleInfo;
  nextCycle: CycleInfo;
  sessions: { date: string; short: string; name: string; lazy: boolean; sets: number; minutes?: number; type: WeekType; adjusted: boolean }[];
  legDone: number;
  armDone: number;
  optionalDone: number;
  legTarget: number;
  armTarget: number;
  legMissing: number;
  armMissing: number;
  trainingDays: number;
  activityDays: number;
  progress: ExerciseProgress[];
  cardio: { minutes: number; days: number; steps: number };
  periodDays: number;
  phases: { phase: Phase; label: string; days: number }[];
  feelingAvg?: number;
  ended: boolean;
}

export function weeklyReport(d: Data, anyDay: string, asOf: string): WeeklyReport {
  const ws = weekStart(anyDay);
  const days = weekDays(ws);
  const we = days[6];
  const cycle = cycleInfo(ws, d.settings.cycleStart, d.overrides);
  const nextCycle = cycleInfo(addDays(ws, 7), d.settings.cycleStart, d.overrides);
  const setsBySession = groupBy(d.sets, (s) => s.sessionId);
  const weekSessions = d.sessions
    .filter((s) => s.date >= ws && s.date <= we && (setsBySession.has(s.id) || s.finishedAt))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt);
  const legDone = weekSessions.filter((s) => s.group === 'perna').length;
  const armRegular = weekSessions.filter((s) => s.group === 'braco' && !s.optionalDay).length;
  const optionalDone = weekSessions.filter((s) => s.optionalDay).length;
  const armDone = armRegular + optionalDone;
  const tDates = trainingDates(d);
  const aDates = activityDates(d);
  const cardioWeek = d.cardio.filter((c) => c.date >= ws && c.date <= we);
  const phaseCount = new Map<Phase, number>();
  for (const day of days) {
    if (day > asOf) continue;
    const ph = phaseOf(day, d.periods, asOf);
    if (ph) phaseCount.set(ph, (phaseCount.get(ph) ?? 0) + 1);
  }
  const feel = d.feelings.filter((f) => f.date >= ws && f.date <= we);
  const ended = asOf >= we;
  const countUpTo = (target: number, done: number) => (ended ? Math.max(0, target - done) : 0);
  return {
    weekStart: ws,
    weekEnd: we,
    cycle,
    nextCycle,
    sessions: weekSessions.map((s) => ({
      date: s.date,
      short: s.workoutShort,
      name: s.workoutName,
      lazy: s.lazy,
      sets: setsBySession.get(s.id)?.filter((x) => !x.warmup).length ?? 0,
      minutes: sessionMinutes(s),
      type: s.effectiveType,
      adjusted: s.menstrualChoice === 'ajustou',
    })),
    legDone,
    armDone,
    optionalDone,
    legTarget: d.settings.weeklyLeg,
    armTarget: d.settings.weeklyArm,
    legMissing: countUpTo(d.settings.weeklyLeg, legDone),
    armMissing: countUpTo(d.settings.weeklyArm, armRegular),
    trainingDays: days.filter((x) => tDates.has(x)).length,
    activityDays: days.filter((x) => aDates.has(x)).length,
    progress: exerciseProgress(d.sets, ws, we, d.sessions, d.settings),
    cardio: {
      minutes: cardioWeek.reduce((a, c) => a + c.minutes, 0),
      days: cardioWeek.filter((c) => c.minutes > 0).length,
      steps: cardioWeek.reduce((a, c) => a + (c.steps ?? 0), 0),
    },
    periodDays: days.filter((x) => x <= asOf && isPeriodDay(x, d.periods, asOf)).length,
    phases: [...phaseCount].map(([phase, n]) => ({ phase, label: PHASE_LABEL[phase], days: n })),
    feelingAvg: feel.length ? Math.round((feel.reduce((a, f) => a + f.level, 0) / feel.length) * 10) / 10 : undefined,
    ended,
  };
}

// ---------- relatório mensal ----------

export interface TrendPoint {
  date: string;
  value: number; // força estimada
  label: string;
}

export interface ExerciseTrend {
  exerciseId: string;
  name: string;
  points: TrendPoint[];
  changePct?: number;
}

export interface MonthlyReport {
  month: string;
  sessions: number;
  lazySessions: number;
  trainingDays: number;
  activityDays: number;
  weeks: { weekStart: string; sessions: number; cardio: number }[];
  trends: ExerciseTrend[];
  cardio: { minutes: number; days: number; steps: number };
  goals: Goals;
  phasePerf: PhasePerf[];
  phaseWindow: { from: string; to: string };
}

export function monthlyReport(d: Data, month: string, asOf: string): MonthlyReport {
  const days = monthDays(month);
  const from = days[0];
  const to = days[days.length - 1];
  const until = asOf < to ? asOf : to;
  const setsBySession = groupBy(d.sets, (s) => s.sessionId);
  const mSessions = d.sessions.filter((s) => s.date >= from && s.date <= to && (setsBySession.has(s.id) || s.finishedAt));
  const tDates = trainingDates(d);
  const aDates = activityDates(d);
  const cardioM = d.cardio.filter((c) => c.date >= from && c.date <= to);

  const weeks: MonthlyReport['weeks'] = [];
  for (let ws = weekStart(from); ws <= to; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const lo = ws < from ? from : ws;
    const hi = we > to ? to : we;
    weeks.push({
      weekStart: ws,
      sessions: mSessions.filter((s) => s.date >= lo && s.date <= hi).length,
      cardio: cardioM.filter((c) => c.date >= lo && c.date <= hi).reduce((a, c) => a + c.minutes, 0),
    });
  }

  // tendência: força estimada da melhor série por sessão (exercícios com carga)
  const mSets = d.sets.filter((s) => s.date >= from && s.date <= to && s.load && s.reps && !s.warmup && !s.key.startsWith('abs:'));
  const trends: ExerciseTrend[] = [];
  for (const [exId, list] of groupBy(mSets, (s) => s.exerciseId)) {
    const points: TrendPoint[] = [];
    for (const ss of groupBy(list, (s) => s.sessionId).values()) {
      const best = [...ss].sort((a, b) => e1rm(b.load!, b.reps!) - e1rm(a.load!, a.reps!))[0];
      points.push({ date: best.date, value: Math.round(e1rm(best.load!, best.reps!) * 10) / 10, label: `${fmtSet(best)}${best.weekType ? ` (${best.weekType})` : ''}` });
    }
    points.sort((a, b) => a.date.localeCompare(b.date));
    const first = points[0];
    const last = points[points.length - 1];
    trends.push({
      exerciseId: exId,
      name: list[0].exerciseName,
      points,
      changePct: points.length >= 2 ? Math.round(((last.value - first.value) / first.value) * 1000) / 10 : undefined,
    });
  }
  trends.sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name));

  const phaseFrom = addDays(until, -89);
  return {
    month,
    sessions: mSessions.length,
    lazySessions: mSessions.filter((s) => s.lazy).length,
    trainingDays: days.filter((x) => tDates.has(x)).length,
    activityDays: days.filter((x) => aDates.has(x)).length,
    weeks,
    trends,
    cardio: {
      minutes: cardioM.reduce((a, c) => a + c.minutes, 0),
      days: cardioM.filter((c) => c.minutes > 0).length,
      steps: cardioM.reduce((a, c) => a + (c.steps ?? 0), 0),
    },
    goals: goals(d, until),
    phasePerf: phasePerformance(d, phaseFrom, until, asOf),
    phaseWindow: { from: phaseFrom, to: until },
  };
}

export { fmtKg };
