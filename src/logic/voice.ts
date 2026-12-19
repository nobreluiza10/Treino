import { normalize, wordsToDigits } from './numbers';

// Interpreta frases como "búlgaro, 7 repetições, 12 quilos" sem depender de IA.

export interface VoiceCandidate {
  id: string;
  name: string;
  aliases?: string[];
  measure?: 'reps' | 'time';
}

export interface VoiceSegment {
  exerciseId: string;
  reps?: number;
  seconds?: number;
  load?: number;
  sameLoad?: boolean;
}

export interface VoiceResult {
  ok: boolean;
  segments: VoiceSegment[];
  text: string; // texto normalizado (para depuração)
}

const REPS = new Set(['repeticoes', 'repeticao', 'repeticos', 'reps', 'rep', 'repes', 'vezes']);
const LOAD = new Set(['quilos', 'quilo', 'kg', 'kilos', 'kilo', 'kgs', 'quilogramas', 'k', 'kl']);
const SECS = new Set(['segundos', 'segundo', 'seg', 's']);
const MINS = new Set(['minutos', 'minuto', 'min']);
const SET_WORDS = new Set(['serie', 'series', 'rodada']);

function prep(s: string): string {
  return wordsToDigits(normalize(s)).replace(/(\d)(kg|k|s|x)\b/g, '$1 $2');
}

interface Mention {
  id: string;
  start: number;
  end: number;
  len: number;
  prio: number;
}

function findMentions(text: string, candidates: VoiceCandidate[]): Mention[] {
  const padded = ` ${text} `;
  const all: Mention[] = [];
  candidates.forEach((c, prio) => {
    const forms = new Set([c.name, ...(c.aliases ?? [])].map(prep).filter((f) => f.length > 1));
    for (const f of forms) {
      let from = 0;
      for (;;) {
        const at = padded.indexOf(` ${f} `, from);
        if (at < 0) break;
        all.push({ id: c.id, start: at, end: at + f.length, len: f.length, prio });
        from = at + 1;
      }
    }
  });
  // mais longas primeiro; empate: prioridade (bloco atual antes)
  all.sort((a, b) => b.len - a.len || a.prio - b.prio);
  const accepted: Mention[] = [];
  for (const m of all) {
    if (accepted.some((a) => m.start < a.end && a.start < m.end)) continue;
    accepted.push(m);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

function extractNumbers(seg: string, measure: 'reps' | 'time'): Omit<VoiceSegment, 'exerciseId'> {
  const toks = seg.split(' ').filter(Boolean);
  const out: Omit<VoiceSegment, 'exerciseId'> = {};
  const loose: number[] = [];
  if (/\b(mesmo peso|mesma carga|mesmo carga)\b/.test(seg)) out.sameLoad = true;
  if (/\b(sem peso|sem carga|peso do corpo|peso corporal)\b/.test(seg)) out.load = 0;
  for (let i = 0; i < toks.length; i++) {
    if (!/^\d+(\.\d+)?$/.test(toks[i])) continue;
    const v = Number(toks[i]);
    const next = toks[i + 1] ?? '';
    const prev = toks[i - 1] ?? '';
    if (SET_WORDS.has(prev) || SET_WORDS.has(next)) continue; // "série 2"
    if (REPS.has(next)) out.reps ??= v;
    else if (LOAD.has(next) || prev === 'com' || prev === 'carga' || prev === 'peso') out.load ??= v;
    else if (SECS.has(next)) out.seconds ??= v;
    else if (MINS.has(next)) out.seconds ??= Math.round(v * 60);
    else loose.push(v);
  }
  for (const v of loose) {
    if (measure === 'time' && out.seconds === undefined) out.seconds = v;
    else if (measure === 'reps' && out.reps === undefined && Number.isInteger(v)) out.reps = v;
    else if (out.load === undefined) out.load = v;
  }
  // limites de bom senso
  if (out.reps !== undefined && (out.reps < 1 || out.reps > 60)) delete out.reps;
  if (out.load !== undefined && (out.load < 0 || out.load > 400)) delete out.load;
  if (out.seconds !== undefined && (out.seconds < 1 || out.seconds > 900)) delete out.seconds;
  return out;
}

/**
 * @param candidates em ordem de prioridade (bloco atual primeiro)
 * @param currentId exercício em destaque, usado quando o nome não é dito
 */
export function parseVoice(transcript: string, candidates: VoiceCandidate[], currentId: string): VoiceResult {
  const text = prep(transcript);
  const mentions = findMentions(text, candidates);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const measureOf = (id: string) => byId.get(id)?.measure ?? 'reps';
  const segments: VoiceSegment[] = [];
  const padded = ` ${text} `;

  if (mentions.length === 0) {
    segments.push({ exerciseId: currentId, ...extractNumbers(text, measureOf(currentId)) });
  } else {
    mentions.forEach((m, i) => {
      const from = i === 0 ? 0 : m.start; // números ditos antes do 1º nome valem para ele
      const to = i + 1 < mentions.length ? mentions[i + 1].start : padded.length;
      const piece = padded.slice(from, to).trim();
      segments.push({ exerciseId: m.id, ...extractNumbers(piece, measureOf(m.id)) });
    });
  }
  // mesmo exercício citado duas vezes seguidas: junta
  const merged: VoiceSegment[] = [];
  for (const s of segments) {
    const last = merged[merged.length - 1];
    if (last && last.exerciseId === s.exerciseId) Object.assign(last, Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)));
    else merged.push(s);
  }
  const useful = merged.filter((s) => s.reps !== undefined || s.seconds !== undefined || s.load !== undefined);
  const ok = useful.length > 0 && useful.every((s) => (measureOf(s.exerciseId) === 'time' ? s.seconds !== undefined : s.reps !== undefined));
  return { ok, segments: useful.length ? useful : merged, text };
}
