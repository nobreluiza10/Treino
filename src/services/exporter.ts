import * as DB from '../db';
import { phaseOf, PHASE_LABEL, periodEnd } from '../logic/menstrual';
import { sessionMinutes } from '../logic/session';
import { cardio, feelings, init, periods, sessions, sets, settings, todayIso, updateSettings } from '../store';

// Exportação (CSV para planilha) e backup completo (JSON) com restauração.

function csvCell(v: unknown): string {
  if (v === undefined || v === null) return '';
  const s = String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Ponto e vírgula + vírgula decimal: abre direto no Excel/Numbers em português.
function toCsv(header: string[], rows: unknown[][]): string {
  const num = (v: unknown) => (typeof v === 'number' ? String(v).replace('.', ',') : v);
  return '\uFEFF' + [header, ...rows].map((r) => r.map((v) => csvCell(num(v))).join(';')).join('\n');
}

export function setsCsv(): string {
  const byId = new Map(sessions.value.map((s) => [s.id, s]));
  const rows = [...sets.value]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((s) => {
      const ss = byId.get(s.sessionId);
      const ph = phaseOf(s.date, periods.value, todayIso.value);
      return [
        s.date,
        ss?.workoutShort,
        ss?.lazy ? 'sim' : '',
        ss?.effectiveType,
        ss?.menstrualChoice ?? '',
        s.exerciseName,
        s.warmup ? 'aquecimento' : s.setIndex + 1,
        s.reps,
        s.seconds,
        s.load,
        s.targetMin !== undefined ? `${s.targetMin}-${s.targetMax}` : '',
        s.variant === 'cadencia' ? 'cadenciada' : '',
        ph ? PHASE_LABEL[ph] : '',
        s.audioId ? 'sim' : '',
        s.transcript ?? '',
      ];
    });
  return toCsv(
    ['data', 'treino', 'preguiça', 'semana', 'menstruação', 'exercício', 'série', 'repetições', 'segundos', 'carga_kg', 'faixa', 'variação', 'fase_ciclo', 'áudio', 'transcrição'],
    rows,
  );
}

export function cardioCsv(): string {
  const rows = [...cardio.value].sort((a, b) => a.date.localeCompare(b.date)).map((c) => [c.date, c.minutes, c.steps, c.note]);
  return toCsv(['data', 'minutos_cardio', 'passos', 'observação'], rows);
}

/** Um treino por linha — inclui os lançados sem séries. */
export function sessionsCsv(): string {
  const count = new Map<string, number>();
  for (const x of sets.value) if (!x.warmup) count.set(x.sessionId, (count.get(x.sessionId) ?? 0) + 1);
  const rows = [...sessions.value]
    .filter((s) => s.finishedAt || count.has(s.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt)
    .map((s) => [
      s.date,
      s.workoutShort,
      s.group === 'perna' ? 'perna' : 'braço',
      s.lazy ? 'sim' : '',
      s.effectiveType,
      s.menstrualChoice ?? '',
      sessionMinutes(s),
      count.get(s.id) ?? 0,
      s.manual ? 'sim' : '',
    ]);
  return toCsv(['data', 'treino', 'grupo', 'preguiça', 'semana', 'menstruação', 'duração_min', 'séries', 'lançado_depois'], rows);
}

export function cycleCsv(): string {
  const p = [...periods.value].sort((a, b) => a.start.localeCompare(b.start));
  const rows: unknown[][] = p.map((x) => ['menstruação', x.start, x.end ?? periodEnd(x, todayIso.value) + ' (estimado)', '', '']);
  for (const f of [...feelings.value].sort((a, b) => a.date.localeCompare(b.date))) rows.push(['como me senti', f.date, '', f.level, f.note]);
  return toCsv(['tipo', 'data', 'fim', 'nível_1a5', 'observação'], rows);
}

function bufToB64(buf: ArrayBuffer): string {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function b64ToBuf(b64: string): ArrayBuffer {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes.buffer;
}

export async function backupJson(withAudio: boolean): Promise<string> {
  const out: Record<string, unknown> = { app: 'treino', formato: 1, criadoEm: new Date().toISOString() };
  out.settings = { ...settings.value, transcribeKey: '', claudeKey: '' }; // chaves não vão no backup
  out.plan = await DB.kvGet('plan');
  out.overrides = (await DB.kvGet('overrides')) ?? [];
  for (const st of DB.DATA_STORES) out[st] = await DB.getAll(st);
  const audio = await DB.getAll('audio');
  out.audio = audio.map((a) => ({ ...a, data: withAudio ? bufToB64(a.data) : undefined }));
  return JSON.stringify(out);
}

export async function restoreBackup(text: string): Promise<void> {
  const j = JSON.parse(text);
  if (j.app !== 'treino') throw new Error('Este arquivo não parece um backup do app.');
  const keep = { transcribeKey: settings.value.transcribeKey, claudeKey: settings.value.claudeKey };
  await DB.kvSet('settings', { ...j.settings, ...keep, activeSessionId: undefined });
  if (j.plan) await DB.kvSet('plan', j.plan);
  await DB.kvSet('overrides', j.overrides ?? []);
  for (const st of DB.DATA_STORES) {
    await DB.clearStore(st);
    if (Array.isArray(j[st])) await DB.putMany(st, j[st]);
  }
  if (Array.isArray(j.audio)) {
    // áudios: mantém os que já estão no aparelho, adiciona os que vieram com conteúdo
    const withData = j.audio.filter((a: { data?: string }) => a.data);
    await DB.putMany('audio', withData.map((a: { data: string }) => ({ ...a, data: b64ToBuf(a.data) })));
  }
  await init();
}

/** Compartilha (iPhone: "Salvar em Arquivos" / iCloud Drive) ou baixa o arquivo. */
export async function shareFile(name: string, content: string, mime: string): Promise<'shared' | 'downloaded'> {
  const file = new File([content], name, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') throw e;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

export async function doBackup(withAudio: boolean) {
  const json = await backupJson(withAudio);
  const stamp = todayIso.value;
  await shareFile(`treino-backup-${stamp}.json`, json, 'application/json');
  await updateSettings({ lastBackupAt: Date.now() });
}
