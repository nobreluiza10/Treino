import * as DB from '../db';
import { lastTime } from '../logic/progression';
import { exerciseSets, presc } from '../logic/session';
import { parseVoice, type VoiceCandidate, type VoiceResult, type VoiceSegment } from '../logic/voice';
import { addSets, buildSet, patchAudio, plan, sessions, sets, settings, updateSession, audios } from '../store';
import type { PlanBlock, PlanExercise, Session, SetLog } from '../types';
import { transcribe, TranscribeError } from './transcribe';

// Fila de áudios: grava primeiro, transcreve quando houver internet, preenche a série.

export function voiceCandidates(session: Session, blockId: string): VoiceCandidate[] {
  const blocks = session.plan.blocks;
  const current = blocks.find((b) => b.id === blockId);
  const ordered = current ? [current, ...blocks.filter((b) => b !== current)] : blocks;
  const out: VoiceCandidate[] = [];
  const seen = new Set<string>();
  const absFirst = current?.kind === 'abs';
  const absList = plan.value.absCatalog.map((a) => ({ id: a.id, name: a.name, aliases: a.aliases, measure: a.measure }));
  if (absFirst) absList.forEach((a) => (seen.add(a.id), out.push(a)));
  for (const b of ordered) {
    for (const e of b.exercises) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      out.push({ id: e.id, name: e.name, aliases: e.aliases, measure: e.measure });
    }
  }
  if (!absFirst && blocks.some((b) => b.kind === 'abs')) absList.forEach((a) => !seen.has(a.id) && (seen.add(a.id), out.push(a)));
  return out;
}

function locate(session: Session, exerciseId: string, preferBlockId: string): { block: PlanBlock; ex: PlanExercise | { id: string; name: string } } | null {
  const blocks = session.plan.blocks;
  const pref = blocks.find((b) => b.id === preferBlockId);
  const inBlock = (b: PlanBlock) => b.exercises.find((e) => e.id === exerciseId);
  if (pref && inBlock(pref)) return { block: pref, ex: inBlock(pref)! };
  for (const b of blocks) if (inBlock(b)) return { block: b, ex: inBlock(b)! };
  const abs = plan.value.absCatalog.find((a) => a.id === exerciseId);
  if (abs) {
    const absBlock = pref?.kind === 'abs' ? pref : blocks.find((b) => b.kind === 'abs');
    if (absBlock) return { block: absBlock, ex: abs };
  }
  return null;
}

/** Cria as séries a partir do que foi entendido no áudio. */
export async function applySegments(session: Session, preferBlockId: string, segments: VoiceSegment[], extra: { audioId?: string; transcript?: string } = {}): Promise<SetLog[]> {
  const created: SetLog[] = [];
  let s = session;
  for (const seg of segments) {
    const loc = locate(s, seg.exerciseId, preferBlockId);
    if (!loc) continue;
    if (loc.block.kind === 'abs') {
      const chosen = s.absChosen?.[loc.block.id] ?? [];
      if (!chosen.includes(loc.ex.id)) {
        s = { ...s, absChosen: { ...s.absChosen, [loc.block.id]: [...chosen, loc.ex.id] } };
        await updateSession(s);
      }
    }
    let load = seg.load;
    if (load === undefined) {
      const sessionSets = [...sets.value, ...created].filter((x) => x.sessionId === s.id);
      const mine = exerciseSets(sessionSets, loc.block.id, loc.ex.id);
      load = mine[mine.length - 1]?.load;
      if (load === undefined && loc.block.kind !== 'abs') {
        const key = presc(s, loc.block, loc.ex as PlanExercise, settings.value).key;
        load = lastTime(sets.value, key, s.id)?.sets[0]?.load;
      }
    }
    const set = buildSet(s, loc.block, loc.ex, { reps: seg.reps, seconds: seg.seconds, load, ...extra });
    // evita índice repetido quando dois segmentos caem no mesmo exercício
    const dup = created.filter((c) => c.blockId === set.blockId && c.exerciseId === set.exerciseId).length;
    set.setIndex += dup;
    created.push(set);
  }
  if (created.length) await addSets(created);
  return created;
}

export interface ProcessOutcome {
  status: 'pendente' | 'aplicado' | 'revisar' | 'erro';
  sets?: SetLog[];
  result?: VoiceResult;
  transcript?: string;
  error?: string;
}

const inFlight = new Set<string>();

export async function processClip(id: string): Promise<ProcessOutcome> {
  if (inFlight.has(id)) return { status: 'pendente' };
  inFlight.add(id);
  try {
    const clip = await DB.getOne('audio', id);
    if (!clip) return { status: 'erro', error: 'Áudio não encontrado.' };
    const session = sessions.value.find((s) => s.id === clip.sessionId);
    if (!session) {
      await patchAudio(id, { status: 'erro', error: 'O treino deste áudio foi apagado.' });
      return { status: 'erro' };
    }
    let transcript = clip.transcript;
    if (!transcript) {
      try {
        const vocab = voiceCandidates(session, clip.blockId).map((c) => c.name);
        transcript = await transcribe(new Blob([clip.data], { type: clip.mime }), clip.mime, settings.value, vocab);
        if (!transcript) {
          const error = 'Não reconheci nenhuma fala nesse áudio.';
          await patchAudio(id, { status: 'revisar', error });
          return { status: 'revisar', error };
        }
        await patchAudio(id, { transcript, error: undefined });
      } catch (e) {
        const err = e as TranscribeError;
        if (err.kind === 'offline') return { status: 'pendente', error: err.message };
        await patchAudio(id, { status: 'revisar', error: err.message });
        return { status: 'revisar', error: err.message };
      }
    }
    const result = parseVoice(transcript, voiceCandidates(session, clip.blockId), clip.exerciseId);
    if (!result.ok) {
      await patchAudio(id, { status: 'revisar', transcript });
      return { status: 'revisar', result, transcript };
    }
    const created = await applySegments(session, clip.blockId, result.segments, { audioId: id, transcript });
    await patchAudio(id, { status: 'aplicado', setIds: created.map((c) => c.id), error: undefined });
    return { status: 'aplicado', sets: created, result, transcript };
  } finally {
    inFlight.delete(id);
  }
}

let running = false;
export async function processPending(): Promise<number> {
  if (running || !navigator.onLine) return 0;
  running = true;
  let applied = 0;
  try {
    const pending = audios.value.filter((a) => a.status === 'pendente').sort((a, b) => a.createdAt - b.createdAt);
    for (const a of pending) {
      const out = await processClip(a.id);
      if (out.status === 'pendente') break; // ainda sem conexão
      if (out.status === 'aplicado') applied++;
    }
  } finally {
    running = false;
  }
  return applied;
}

/**
 * Só transcreve (não preenche): usado para "tentar de novo" e para áudios antigos que ficaram sem
 * transcrição. A série é salva depois que você confere — assim nada entra em dobro.
 */
export async function transcribeOnly(id: string): Promise<{ ok: boolean; error?: string }> {
  if (inFlight.has(id)) return { ok: false };
  inFlight.add(id);
  try {
    const clip = await DB.getOne('audio', id);
    if (!clip) return { ok: false, error: 'Áudio não encontrado.' };
    if (clip.transcript) return { ok: true };
    const session = sessions.value.find((s) => s.id === clip.sessionId);
    const vocab = session ? voiceCandidates(session, clip.blockId).map((c) => c.name) : [];
    try {
      const transcript = await transcribe(new Blob([clip.data], { type: clip.mime }), clip.mime, settings.value, vocab);
      if (!transcript) {
        await patchAudio(id, { status: 'revisar', error: 'Não reconheci nenhuma fala nesse áudio.' });
        return { ok: false, error: 'Não reconheci nenhuma fala nesse áudio.' };
      }
      await patchAudio(id, { transcript, status: 'revisar', error: undefined });
      return { ok: true };
    } catch (e) {
      const error = e instanceof Error ? e.message : 'Falha na transcrição.';
      await patchAudio(id, { error });
      return { ok: false, error };
    }
  } finally {
    inFlight.delete(id);
  }
}

/** Áudios que ficaram para revisar sem nenhuma transcrição (ex.: gravados antes de configurar a chave). */
export function untranscribed() {
  return audios.value.filter((a) => a.status === 'revisar' && !a.transcript);
}
