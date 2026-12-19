import type { AbsExercise, Plan, PlanBlock, PlanExercise, Workout } from '../types';

// Treino definido no briefing. Tudo aqui pode ser editado depois pelo app
// (Mais > Editar treino); este arquivo é só o ponto de partida.

const PRE_PERNA = 'Antes: mobilidade rápida e ativação com ponte com elástico.';

function ex(id: string, name: string, o: Partial<PlanExercise> = {}): PlanExercise {
  return { id, name, cycle: false, sets: 3, measure: 'reps', equipment: 'maquina', ...o };
}
const fixed = (id: string, name: string, o: Partial<PlanExercise> = {}) =>
  ex(id, name, { min: 12, max: 15, ...o });
const cyc = (id: string, name: string, sets: number, o: Partial<PlanExercise> = {}) =>
  ex(id, name, { cycle: true, sets, ...o });

let n = 0;
const single = (e: PlanExercise, o: Partial<PlanBlock> = {}): PlanBlock => ({
  id: `b${++n}`,
  kind: 'single',
  exercises: [e],
  optional: e.optional,
  ...o,
});
const biset = (a: PlanExercise, b: PlanExercise): PlanBlock => ({
  id: `b${++n}`,
  kind: 'biset',
  exercises: [a, b],
  rounds: 3,
  note: 'Bi-set: descanso só depois do par.',
});
const abs = (): PlanBlock => ({
  id: `b${++n}`,
  kind: 'abs',
  exercises: [],
  rounds: 3,
  note: 'Escolha 2 abdominais do dia.',
});

// Exercícios que aparecem em mais de um treino compartilham o mesmo id,
// para o histórico ("última vez") ser comum.
const A = {
  elevacao: (o: Partial<PlanExercise> = {}) =>
    ex('elevacao-pelvica', 'Elevação pélvica', {
      aliases: ['elevacao pelvica', 'pelvica', 'hip thrust', 'elevacao'],
      equipment: 'barra',
      ...o,
    }),
  bulgaro: (sets: number, o: Partial<PlanExercise> = {}) =>
    cyc('bulgaro', 'Búlgaro', sets, {
      aliases: ['bulgaro', 'agachamento bulgaro', 'recuo no smith', 'recuo', 'passada', 'step up', 'stepup'],
      equipment: 'halter',
      ...o,
    }),
  leg45: (o: Partial<PlanExercise> = {}) =>
    ex('leg-45', 'Leg 45', { aliases: ['leg 45', 'leg quarenta e cinco', 'leg press', 'leg'], ...o }),
  abdutora: (o: Partial<PlanExercise> = {}) =>
    fixed('abdutora', 'Abdutora', { aliases: ['abdutora', 'abdução', 'abducao'], ...o }),
  flexora: (o: Partial<PlanExercise> = {}) =>
    fixed('flexora-sentada', 'Flexora sentada', { aliases: ['flexora'], ...o }),
  elevLateral: () =>
    fixed('elevacao-lateral', 'Elevação lateral', { aliases: ['elevacao lateral', 'lateral'], equipment: 'halter' }),
  crucifixoInv: () =>
    fixed('crucifixo-inverso', 'Crucifixo inverso', { aliases: ['crucifixo inverso', 'crucifixo'], equipment: 'halter' }),
};

const perna1: Workout = {
  id: 'perna-1',
  short: 'Perna 1',
  name: 'Glúteo + posterior',
  group: 'perna',
  preNote: PRE_PERNA,
  blocks: [
    single(
      A.elevacao({
        cycle: true,
        sets: 3,
        warmupSets: 1,
        s1Targets: [8, 8, 6],
        s1Note: '2 séries de 8 e 1 série final de 6 com mais peso.',
      }),
    ),
    single(cyc('stiff', 'Stiff', 4, { aliases: ['stiff', 'stif'], equipment: 'barra' })),
    single(cyc('leg-horizontal-unilateral', 'Leg horizontal unilateral', 3, { aliases: ['leg horizontal', 'horizontal'] })),
    single(A.flexora()),
    single(
      fixed('abdutora-ou-coice', 'Abdutora ou coice no cross', {
        aliases: ['abdutora', 'coice no cross', 'coice'],
        optional: true,
      }),
    ),
  ],
};

const perna2: Workout = {
  id: 'perna-2',
  short: 'Perna 2',
  name: 'Glúteo + quadríceps',
  group: 'perna',
  preNote: PRE_PERNA,
  blocks: [
    single(A.bulgaro(3, { extraSets: 1 })),
    single(A.leg45({ cycle: true, sets: 3, extraSets: 1, min: undefined, max: undefined })),
    single(cyc('agachamento-sumo-maquina', 'Agachamento sumô na máquina', 3, { aliases: ['agachamento sumo', 'sumo'] })),
    single(fixed('extensora', 'Extensora', { aliases: ['extensora'] })),
    single(A.abdutora({ optional: true })),
  ],
};

const perna3: Workout = {
  id: 'perna-3',
  short: 'Perna 3',
  name: 'Glúteo isolado',
  group: 'perna',
  preNote: PRE_PERNA,
  blocks: [
    single(A.elevacao({ min: 12, max: 15, note: 'Pausa de 2 s em cima.' })),
    single(A.bulgaro(3, { note: 'Ou substituto: recuo no smith, passada ou step-up.' })),
    single(
      cyc('hiperextensao-gluteo', 'Hiperextensão com foco em glúteo', 3, {
        aliases: ['hiperextensao', 'hiper extensao', 'hiper'],
        equipment: 'halter',
      }),
    ),
    single(fixed('maquina-gluteo', 'Máquina de glúteo', { aliases: ['maquina de gluteo', 'gluteo na maquina', 'gluteo'] })),
    single(fixed('isolado-cross', 'Isolado no cross', { aliases: ['isolado no cross', 'isolado', 'cross'], equipment: 'cabo', optional: true })),
  ],
};

const preguica: Workout = {
  id: 'perna-preguica',
  short: 'Preguiça',
  name: 'Perna versão curta',
  group: 'perna',
  lazy: true,
  preNote: PRE_PERNA,
  blocks: [
    single(A.elevacao({ min: 10, max: 12 })),
    single(A.leg45({ min: 10, max: 12 })),
    single(A.abdutora()),
    single(A.flexora()),
  ],
};

const bracoA: Workout = {
  id: 'braco-a',
  short: 'Braço A',
  name: 'Costas + bíceps + ombro',
  group: 'braco',
  blocks: [
    single(cyc('puxada-frontal', 'Puxada frontal', 3, { aliases: ['puxada frontal', 'puxada'], equipment: 'cabo' })),
    single(cyc('remada-baixa', 'Remada baixa', 3, { aliases: ['remada baixa', 'remada'], equipment: 'cabo' })),
    biset(
      fixed('desenvolvimento-halteres', 'Desenvolvimento com halteres', { aliases: ['desenvolvimento'], equipment: 'halter' }),
      fixed('rosca-direta', 'Rosca direta', { aliases: ['rosca direta', 'rosca'], equipment: 'barra' }),
    ),
    biset(A.elevLateral(), fixed('triceps-corda', 'Tríceps corda', { aliases: ['triceps corda', 'corda', 'triceps'], equipment: 'cabo' })),
    abs(),
  ],
};

const bracoB: Workout = {
  id: 'braco-b',
  short: 'Braço B',
  name: 'Costas + tríceps + ombro',
  group: 'braco',
  blocks: [
    single(cyc('remada-unilateral', 'Remada unilateral (serrote)', 3, { aliases: ['serrote', 'remada unilateral', 'remada'], equipment: 'halter' })),
    single(cyc('puxada-neutra', 'Puxada com pegada neutra', 3, { aliases: ['pegada neutra', 'puxada neutra', 'puxada'], equipment: 'cabo' })),
    biset(A.elevLateral(), fixed('rosca-martelo', 'Rosca martelo', { aliases: ['rosca martelo', 'martelo', 'rosca'], equipment: 'halter' })),
    biset(A.crucifixoInv(), fixed('triceps-frances', 'Tríceps francês', { aliases: ['triceps frances', 'frances', 'triceps'], equipment: 'halter' })),
    abs(),
  ],
};

const bracoC: Workout = {
  id: 'braco-c',
  short: 'Braço C',
  name: 'Ombro + braço (opcional, ~35 min)',
  group: 'braco',
  optionalDay: true,
  blocks: [
    biset(A.elevLateral(), fixed('triceps-coice', 'Tríceps coice', { aliases: ['triceps coice', 'coice', 'triceps'], equipment: 'halter' })),
    biset(
      fixed('rosca-alternada', 'Rosca alternada', { aliases: ['rosca alternada', 'alternada', 'rosca'], equipment: 'halter' }),
      fixed('triceps-testa', 'Tríceps testa', { aliases: ['triceps testa', 'testa', 'triceps'], equipment: 'barra' }),
    ),
    biset(A.crucifixoInv(), fixed('elevacao-frontal', 'Elevação frontal', { aliases: ['elevacao frontal', 'frontal'], equipment: 'halter' })),
    abs(),
  ],
};

export const DEFAULT_ABS: AbsExercise[] = [
  { id: 'rodinha', name: 'Rodinha', measure: 'reps', aliases: ['rodinha', 'roda'] },
  { id: 'supra-peso', name: 'Supra com peso', measure: 'reps', weighted: true, aliases: ['supra com peso', 'supra'] },
  { id: 'prancha', name: 'Prancha', measure: 'time', aliases: ['prancha'] },
  { id: 'prancha-lateral', name: 'Prancha lateral', measure: 'time', aliases: ['prancha lateral', 'lateral'] },
];

export function defaultPlan(): Plan {
  return structuredClone({
    workouts: [perna1, bracoA, perna2, bracoB, perna3, bracoC, preguica],
    sequence: ['perna-1', 'braco-a', 'perna-2', 'braco-b', 'perna-3', 'braco-c'],
    lazyWorkoutId: 'perna-preguica',
    absCatalog: DEFAULT_ABS,
    version: 1,
  });
}
