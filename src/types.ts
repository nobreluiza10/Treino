// Tipos centrais do app. Datas sempre como 'AAAA-MM-DD' (dia local).

export type WeekType = 'S1' | 'S2' | 'S3';
export type Group = 'perna' | 'braco';
export type Measure = 'reps' | 'time';
export type Equipment = 'maquina' | 'barra' | 'halter' | 'cabo' | 'peso-corporal';
export type S3Variant = 'alta' | 'cadencia'; // 15–20 ou 10–12 com descida de 3 s e pausa de 1 s

export interface WeekDef {
  type: WeekType;
  label: string; // "Pesada"
  min: number;
  max: number;
  effort: string; // "terminando com 1 a 2 repetições sobrando"
  restMin: number; // segundos
  restMax: number;
  // Somente S3: alternativa cadenciada
  altMin?: number;
  altMax?: number;
  altNote?: string;
}

export interface PlanExercise {
  id: string; // estável: liga o histórico entre treinos (ex.: 'bulgaro')
  name: string;
  aliases?: string[]; // outras formas de falar o nome (para o áudio)
  cycle: boolean; // segue S1/S2/S3
  sets: number; // séries obrigatórias
  extraSets?: number; // séries opcionais (ex.: "3 a 4" = 3 + 1)
  warmupSets?: number;
  min?: number; // faixa fixa (quando cycle = false)
  max?: number;
  measure?: Measure; // padrão: reps
  equipment?: Equipment;
  note?: string;
  optional?: boolean;
  s1Targets?: number[]; // esquema especial na S1 (ex.: [8, 8, 6])
  s1Note?: string;
}

export type BlockKind = 'single' | 'biset' | 'abs';

export interface PlanBlock {
  id: string;
  kind: BlockKind;
  exercises: PlanExercise[]; // 1 (single), 2 (biset), 0 (abs: escolhidos na hora)
  rounds?: number; // biset/abs: número de rodadas
  optional?: boolean;
  note?: string;
}

export interface Workout {
  id: string;
  short: string; // "Perna 1"
  name: string; // "Glúteo + posterior"
  group: Group;
  optionalDay?: boolean; // treino C
  lazy?: boolean; // treino preguiça
  preNote?: string;
  blocks: PlanBlock[];
}

export interface AbsExercise {
  id: string;
  name: string;
  measure: Measure;
  weighted?: boolean;
  aliases?: string[];
}

export interface Plan {
  workouts: Workout[];
  sequence: string[]; // ordem sugerida
  lazyWorkoutId: string;
  absCatalog: AbsExercise[];
  version: number;
}

export interface Session {
  id: string;
  date: string;
  workoutId: string;
  workoutShort: string;
  workoutName: string;
  group: Group;
  lazy: boolean;
  optionalDay: boolean;
  scheduledType: WeekType;
  effectiveType: WeekType;
  menstrualChoice?: 'manteve' | 'ajustou';
  variants?: Record<string, S3Variant>; // S3: exercício -> variação escolhida
  replaces?: string; // treino preguiça: qual treino de perna ele substituiu
  plan: Workout; // cópia do treino no dia (editar o plano não altera o histórico)
  absChosen?: Record<string, string[]>; // blockId -> ids de abdominais escolhidos
  startedAt: number;
  finishedAt?: number;
  durationMin?: number; // duração informada à mão (ex.: tirada do relógio)
  manual?: boolean; // lançado depois, fora da academia: sem cronômetro nem tela acesa
  note?: string;
}

export interface SetLog {
  id: string;
  sessionId: string;
  date: string;
  blockId: string;
  exerciseId: string;
  exerciseName: string;
  setIndex: number; // 0-based (rodada, no bi-set)
  warmup?: boolean;
  reps?: number;
  seconds?: number;
  load?: number; // kg
  weekType?: WeekType; // tipo efetivo da semana (exercícios de ciclo)
  key: string; // chave de comparação ("mesmo tipo de semana")
  targetMin?: number;
  targetMax?: number;
  variant?: S3Variant;
  audioId?: string;
  transcript?: string;
  createdAt: number;
}

export type AudioStatus = 'pendente' | 'aplicado' | 'revisar' | 'erro';

export interface AudioClip {
  id: string;
  sessionId: string;
  blockId: string;
  exerciseId: string; // exercício em destaque no momento da gravação
  createdAt: number;
  mime: string;
  data: ArrayBuffer;
  durationMs?: number;
  status: AudioStatus;
  transcript?: string;
  error?: string;
  setIds?: string[];
}

export interface CardioDay {
  date: string;
  minutes: number;
  steps?: number;
  note?: string;
}

export interface PeriodLog {
  id: string;
  start: string;
  end?: string;
}

export interface DayFeeling {
  date: string;
  level: number; // 1 (muito mal) a 5 (ótima)
  note?: string;
}

export interface WeekOverride {
  weekStart: string; // segunda-feira
  type: WeekType;
}

export interface SavedReport {
  id: string; // 'W-2027-01-04' | 'M-2027-01'
  comment: string;
  source: 'ia' | 'app';
  generatedAt: number;
}

export interface Settings {
  cycleStart: string;
  weeks: Record<WeekType, WeekDef>;
  restFixed: number;
  restBiset: number;
  goalYear: number;
  goalTraining: number;
  goalActivity: number;
  weeklyLeg: number;
  weeklyArm: number;
  transcribeUrl: string;
  transcribeModel: string;
  transcribeKey: string;
  claudeKey: string;
  timerSound: boolean;
  autoRest: boolean; // inicia o descanso sozinho depois de cada série
  keepScreenOn: boolean; // mantém a tela acesa durante o treino
  lastBackupAt?: number;
  activeSessionId?: string;
}
