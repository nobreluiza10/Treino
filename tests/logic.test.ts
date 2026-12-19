import { describe, expect, it } from 'vitest';
import { cycleInfo, DEFAULT_WEEKS, prescription } from '../src/logic/cycle';
import { addDays, weekStart } from '../src/logic/dates';
import { isPeriodDay, phaseOf } from '../src/logic/menstrual';
import { wordsToDigits, normalize } from '../src/logic/numbers';
import { lastTime, loadSuggestion } from '../src/logic/progression';
import { exerciseProgress, goals, weeklyReport } from '../src/logic/reports';
import { sessionMinutes, suggestNext, swapExercise, swapOptions } from '../src/logic/session';
import { parseVoice } from '../src/logic/voice';
import { localWeeklyComment } from '../src/logic/comment';
import { defaultPlan } from '../src/plan/defaultPlan';
import { DEFAULT_SETTINGS } from '../src/store';
import type { Session, SetLog } from '../src/types';

const plan = defaultPlan();
const w = (id: string) => plan.workouts.find((x) => x.id === id)!;
const cands = (id: string) =>
  w(id).blocks.flatMap((b) => b.exercises).map((e) => ({ id: e.id, name: e.name, aliases: e.aliases, measure: e.measure }));

describe('números falados', () => {
  it('converte por extenso', () => {
    expect(wordsToDigits(normalize('sete repetições doze quilos'))).toBe('7 repeticoes 12 quilos');
    expect(wordsToDigits(normalize('vinte e cinco quilos'))).toBe('25 quilos');
    expect(wordsToDigits(normalize('doze e meio'))).toBe('12.5');
    expect(wordsToDigits(normalize('12,5 kg'))).toBe('12.5 kg');
    expect(wordsToDigits(normalize('cento e vinte'))).toBe('120');
  });
});

describe('interpretação do áudio', () => {
  it('frase completa', () => {
    const r = parseVoice('Búlgaro, 7 repetições, 12 quilos', cands('perna-2'), 'leg-45');
    expect(r.ok).toBe(true);
    expect(r.segments).toEqual([{ exerciseId: 'bulgaro', reps: 7, load: 12 }]);
  });
  it('sem nome usa o exercício em destaque', () => {
    const r = parseVoice('sete, doze', cands('perna-2'), 'leg-45');
    expect(r.segments[0]).toMatchObject({ exerciseId: 'leg-45', reps: 7, load: 12 });
  });
  it('números antes do nome', () => {
    const r = parseVoice('10 repetições com 40 kg no leg 45', cands('perna-2'), 'bulgaro');
    expect(r.segments[0]).toMatchObject({ exerciseId: 'leg-45', reps: 10, load: 40 });
  });
  it('leg quarenta e cinco por extenso', () => {
    const r = parseVoice('leg quarenta e cinco oito repetições cem quilos', cands('perna-2'), 'bulgaro');
    expect(r.segments[0]).toMatchObject({ exerciseId: 'leg-45', reps: 8, load: 100 });
  });
  it('bi-set com dois exercícios', () => {
    const r = parseVoice('desenvolvimento 12 repetições 8 quilos, rosca direta 15 repetições 10 quilos', cands('braco-a'), 'desenvolvimento-halteres');
    expect(r.ok).toBe(true);
    expect(r.segments).toEqual([
      { exerciseId: 'desenvolvimento-halteres', reps: 12, load: 8 },
      { exerciseId: 'rosca-direta', reps: 15, load: 10 },
    ]);
  });
  it('prancha em segundos', () => {
    const abs = plan.absCatalog.map((a) => ({ id: a.id, name: a.name, aliases: a.aliases, measure: a.measure }));
    const r = parseVoice('prancha quarenta segundos', abs, 'rodinha');
    expect(r.segments[0]).toMatchObject({ exerciseId: 'prancha', seconds: 40 });
    const r2 = parseVoice('prancha lateral 30 segundos', abs, 'rodinha');
    expect(r2.segments[0]).toMatchObject({ exerciseId: 'prancha-lateral', seconds: 30 });
  });
  it('ignora número da série', () => {
    const r = parseVoice('série 2, oito repetições, 50 quilos', cands('perna-1'), 'stiff');
    expect(r.segments[0]).toMatchObject({ exerciseId: 'stiff', reps: 8, load: 50 });
  });
  it('não entendeu: sem repetições', () => {
    const r = parseVoice('hoje está difícil', cands('perna-1'), 'stiff');
    expect(r.ok).toBe(false);
  });
  it('tríceps prioriza o bloco atual', () => {
    const c = w('braco-c');
    const block2 = c.blocks[1];
    const ordered = [...block2.exercises, ...c.blocks.filter((b) => b !== block2).flatMap((b) => b.exercises)].map((e) => ({ id: e.id, name: e.name, aliases: e.aliases }));
    const r = parseVoice('tríceps 12 repetições 10 quilos', ordered, 'rosca-alternada');
    expect(r.segments[0].exerciseId).toBe('triceps-testa');
  });
});

describe('ciclo de 3 semanas', () => {
  const start = '2027-01-04';
  it('S1, S2, S3 e repete', () => {
    expect(cycleInfo('2027-01-04', start, []).scheduled).toBe('S1');
    expect(cycleInfo('2027-01-10', start, []).scheduled).toBe('S1');
    expect(cycleInfo('2027-01-11', start, []).scheduled).toBe('S2');
    expect(cycleInfo('2027-01-20', start, []).scheduled).toBe('S3');
    expect(cycleInfo('2027-01-25', start, []).scheduled).toBe('S1');
    const w12 = cycleInfo('2027-03-28', start, []);
    expect(w12.blockWeek).toBe(12);
    expect(cycleInfo('2027-03-29', start, []).block).toBe(2);
  });
  it('antes do início continua a sequência (modo teste)', () => {
    expect(cycleInfo('2026-12-28', start, []).scheduled).toBe('S3');
    expect(cycleInfo('2026-12-21', start, []).scheduled).toBe('S2');
    expect(cycleInfo('2026-12-21', start, []).started).toBe(false);
  });
  it('válvula de escape troca a semana', () => {
    const i = cycleInfo('2027-01-06', start, [{ weekStart: '2027-01-04', type: 'S3' }]);
    expect(i.scheduled).toBe('S1');
    expect(i.effective).toBe('S3');
    expect(i.overridden).toBe(true);
  });
  it('faixas por tipo de semana e esquema especial da S1', () => {
    const b = w('perna-1').blocks[0];
    const s = { weeks: DEFAULT_WEEKS, restFixed: 75, restBiset: 75 };
    const p1 = prescription(b.exercises[0], b, 'S1', s);
    expect(p1.targets).toEqual([8, 8, 6]);
    expect(p1.warmupSets).toBe(1);
    expect(p1.rest).toBe(150);
    const p2 = prescription(b.exercises[0], b, 'S2', s);
    expect([p2.min, p2.max, p2.sets]).toEqual([10, 12, 3]);
    const p3 = prescription(b.exercises[0], b, 'S3', s, 'cadencia');
    expect([p3.min, p3.max]).toEqual([10, 12]);
    expect(p3.key).toBe('elevacao-pelvica|S3c');
    const flex = w('perna-1').blocks[3];
    const pf = prescription(flex.exercises[0], flex, 'S1', s);
    expect([pf.min, pf.max, pf.key]).toEqual([12, 15, 'flexora-sentada|12-15']);
  });
});

function mkSet(o: Partial<SetLog>): SetLog {
  return { id: Math.random().toString(36), sessionId: 's', date: '2027-01-05', blockId: 'b', exerciseId: 'bulgaro', exerciseName: 'Búlgaro', setIndex: 0, key: 'bulgaro|S1', createdAt: 1, ...o };
}

describe('progressão de carga', () => {
  const b = w('perna-2').blocks[0];
  const s = { weeks: DEFAULT_WEEKS, restFixed: 75, restBiset: 75 };
  const p = prescription(b.exercises[0], b, 'S1', s);
  it('última vez no mesmo tipo de semana', () => {
    const all = [
      mkSet({ sessionId: 'a', date: '2027-01-05', setIndex: 0, reps: 7, load: 12 }),
      mkSet({ sessionId: 'b', date: '2027-01-12', key: 'bulgaro|S2', reps: 12, load: 8 }),
      mkSet({ sessionId: 'c', date: '2027-01-26', setIndex: 0, reps: 8, load: 12 }),
    ];
    const lt = lastTime(all, 'bulgaro|S1');
    expect(lt?.sessionId).toBe('c');
  });
  it('sugere subir quando bate o máximo em todas as séries', () => {
    const sets = [0, 1, 2].map((i) => mkSet({ sessionId: 'x', setIndex: i, reps: 8, load: 12 }));
    const sug = loadSuggestion({ sessionId: 'x', date: '2027-01-05', sets }, p, 'halter');
    expect(sug?.loads).toEqual([13, 13, 13]);
    const notYet = [8, 8, 7].map((r, i) => mkSet({ sessionId: 'x', setIndex: i, reps: r, load: 12 }));
    expect(loadSuggestion({ sessionId: 'x', date: '2027-01-05', sets: notYet }, p, 'halter')).toBeNull();
  });
});

describe('ciclo menstrual', () => {
  const logs = [
    { id: '1', start: '2027-01-02', end: '2027-01-06' },
    { id: '2', start: '2027-01-30', end: '2027-02-03' },
  ];
  it('dias de menstruação e fases estimadas', () => {
    expect(isPeriodDay('2027-01-04', logs, '2027-02-10')).toBe(true);
    expect(isPeriodDay('2027-01-07', logs, '2027-02-10')).toBe(false);
    expect(phaseOf('2027-01-04', logs, '2027-02-10')).toBe('menstrual');
    expect(phaseOf('2027-01-10', logs, '2027-02-10')).toBe('folicular');
    expect(phaseOf('2027-01-16', logs, '2027-02-10')).toBe('ovulatoria');
    expect(phaseOf('2027-01-22', logs, '2027-02-10')).toBe('lutea');
  });
  it('registro em aberto vale até hoje', () => {
    const open = [{ id: '3', start: '2027-03-01' }];
    expect(isPeriodDay('2027-03-03', open, '2027-03-03')).toBe(true);
  });
});

describe('relatórios e metas', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const sess = (id: string, date: string, workoutId: string, group: 'perna' | 'braco', extra: Partial<Session> = {}): Session => ({
    id, date, workoutId, workoutShort: workoutId, workoutName: workoutId, group, lazy: false, optionalDay: false,
    scheduledType: 'S1', effectiveType: 'S1', plan: w(workoutId) ?? w('perna-1'), startedAt: Date.parse(date), finishedAt: Date.parse(date) + 1, ...extra,
  });
  const sessions = [sess('a', '2027-01-04', 'perna-1', 'perna'), sess('b', '2027-01-05', 'braco-a', 'braco'), sess('c', '2027-01-07', 'perna-preguica', 'perna', { lazy: true })];
  const sets = [mkSet({ sessionId: 'a', date: '2027-01-04', reps: 8, load: 40, key: 'stiff|S1', exerciseId: 'stiff', exerciseName: 'Stiff', targetMax: 8 })];
  const data = { sessions, sets, cardio: [{ date: '2027-01-09', minutes: 40 }], periods: [], feelings: [], settings, overrides: [] };

  it('contagem de dias de musculação e de atividade', () => {
    const g = goals(data, '2027-01-10');
    expect(g.training.done).toBe(3);
    expect(g.activity.done).toBe(4);
    expect(g.started).toBe(true);
  });
  it('relatório semanal: faltas só depois de a semana acabar, sem contar o C', () => {
    const r = weeklyReport(data, '2027-01-06', '2027-01-10');
    expect(r.legDone).toBe(2);
    expect(r.armDone).toBe(1);
    expect(r.legMissing).toBe(1);
    expect(r.armMissing).toBe(1);
    expect(r.cardio.minutes).toBe(40);
    const parcial = weeklyReport(data, '2027-01-06', '2027-01-08');
    expect(parcial.legMissing).toBe(0);
    const txt = localWeeklyComment(r, settings);
    expect(txt.length).toBeGreaterThan(20);
    expect(txt).not.toMatch(/falhou|fracass|deveria/i);
  });
  it('relatório só diz "pronta para subir carga" com todas as séries prescritas no topo', () => {
    const blockId = w('perna-1').blocks.find((b) => b.exercises.some((e) => e.id === 'stiff'))!.id;
    const st = (i: number) => mkSet({ sessionId: 'a', date: '2027-01-04', blockId, setIndex: i, reps: 8, load: 40, key: 'stiff|S1', exerciseId: 'stiff', exerciseName: 'Stiff', targetMax: 8 });
    const duas = exerciseProgress([st(0), st(1)], '2027-01-04', '2027-01-10', sessions, settings);
    expect(duas[0].ready).toBe(false);
    const quatro = exerciseProgress([st(0), st(1), st(2), st(3)], '2027-01-04', '2027-01-10', sessions, settings);
    expect(quatro[0].ready).toBe(true);
  });
  it('treino lançado depois: duração digitada vale, e sem séries conta como dia de musculação', () => {
    const t0 = Date.parse('2027-01-11T18:00:00');
    const ao_vivo = sess('l1', '2027-01-11', 'perna-2', 'perna', { startedAt: t0, finishedAt: t0 + 61 * 60000 });
    expect(sessionMinutes(ao_vivo)).toBe(61);
    expect(sessionMinutes({ ...ao_vivo, durationMin: 54 })).toBe(54);
    expect(sessionMinutes({ ...ao_vivo, finishedAt: t0 + 20 * 3600000 })).toBeUndefined(); // esqueceu aberto
    const depois = sess('l2', '2027-01-12', 'braco-b', 'braco', { manual: true, durationMin: 54 });
    const d2 = { ...data, sessions: [...sessions, ao_vivo, depois] };
    expect(goals(d2, '2027-01-12').training.done).toBe(5);
    const r = weeklyReport(d2, '2027-01-13', '2027-01-17');
    const item = r.sessions.find((x) => x.date === '2027-01-12')!;
    expect(item.sets).toBe(0);
    expect(item.minutes).toBe(54);
  });
  it('série extra (6 reps, carga maior) não tira o "pronta para subir carga"', () => {
    const blockId = w('perna-1').blocks.find((b) => b.exercises.some((e) => e.id === 'stiff'))!.id;
    const st = (i: number, reps = 8, load = 40) => mkSet({ sessionId: 'a', date: '2027-01-04', blockId, setIndex: i, reps, load, key: 'stiff|S1', exerciseId: 'stiff', exerciseName: 'Stiff', targetMax: 8 });
    const r = exerciseProgress([st(0), st(1), st(2), st(3), st(4, 6, 50)], '2027-01-04', '2027-01-10', sessions, settings);
    expect(r[0].ready).toBe(true);
    expect(r[0].now).toBe('6 × 50 kg'); // a melhor série aparece
  });
  it('próximo treino sugerido segue a sequência e o preguiça ocupa o lugar da perna', () => {
    expect(suggestNext(plan, [])?.workout.id).toBe('perna-1');
    const lazy = sess('z', '2027-01-08', 'perna-preguica', 'perna', { lazy: true, replaces: 'perna-2' });
    expect(suggestNext(plan, [...sessions, lazy])?.workout.id).toBe('braco-b');
    const after3 = sess('y', '2027-01-09', 'perna-3', 'perna');
    const n = suggestNext(plan, [after3]);
    expect(n?.workout.id).toBe('braco-c');
    expect(n?.alternative?.id).toBe('perna-1');
  });
  it('datas', () => {
    expect(weekStart('2027-01-10')).toBe('2027-01-04');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
});

describe('trocar exercício', () => {
  const perna2 = w('perna-2');
  const blk = perna2.blocks.find((b) => b.exercises.some((e) => e.id === 'bulgaro'))!;
  it('mantém séries e faixa do ciclo e troca nome e equipamento', () => {
    const out = swapExercise(perna2, blk.id, 'bulgaro', { id: 'afundo-smith', name: 'Afundo no Smith', equipment: 'barra' })!;
    const ex = out.blocks.find((b) => b.id === blk.id)!.exercises[0];
    const old = blk.exercises[0];
    expect(ex).toMatchObject({ id: 'afundo-smith', name: 'Afundo no Smith', equipment: 'barra', cycle: old.cycle, sets: old.sets, extraSets: old.extraSets });
    expect(perna2.blocks.find((b) => b.id === blk.id)!.exercises[0].id).toBe('bulgaro'); // original intacto
    expect(prescription(ex, out.blocks.find((b) => b.id === blk.id)!, 'S1', { weeks: DEFAULT_WEEKS, restFixed: 75, restBiset: 75 }).key).toBe('afundo-smith|S1');
  });
  it('bloco ou exercício inexistente não troca', () => {
    expect(swapExercise(perna2, 'nao-existe', 'bulgaro', { id: 'x', name: 'X' })).toBeNull();
    expect(swapExercise(perna2, blk.id, 'nao-existe', { id: 'x', name: 'X' })).toBeNull();
  });
  it('opções: sem repetir, sem os do bloco, mesmo grupo primeiro e busca sem acento', () => {
    const opts = swapOptions(plan, 'perna', ['bulgaro'], '');
    expect(opts.some((o) => o.id === 'bulgaro')).toBe(false);
    expect(new Set(opts.map((o) => o.id)).size).toBe(opts.length);
    const legIds = new Set(plan.workouts.filter((x) => x.group === 'perna').flatMap((x) => x.blocks.flatMap((bb) => bb.exercises.map((e) => e.id))));
    const isLeg = opts.map((o) => legIds.has(o.id));
    expect(isLeg.indexOf(false)).toBeGreaterThan(isLeg.lastIndexOf(true));
    expect(swapOptions(plan, 'perna', [], 'elevacao').some((o) => o.id === 'elevacao-pelvica')).toBe(true);
  });
});
