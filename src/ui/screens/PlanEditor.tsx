import { useState } from 'preact/hooks';
import { slug } from '../../logic/session';
import { defaultPlan } from '../../plan/defaultPlan';
import { newId, plan, savePlan, showToast } from '../../store';
import type { AbsExercise, Equipment, Plan, PlanBlock, PlanExercise, Workout } from '../../types';
import { Field, Seg, Toggle } from '../components/common';
import { IconChevron, IconDown, IconPlus, IconTrash, IconUp } from '../icons';
import { moreRoute } from '../nav';
import { AddAbsSheet } from './blocks';
import { SubHeader } from './More';

const EQUIP: { value: Equipment; label: string }[] = [
  { value: 'maquina', label: 'Máquina' },
  { value: 'cabo', label: 'Cabo / polia' },
  { value: 'halter', label: 'Halter' },
  { value: 'barra', label: 'Barra' },
  { value: 'peso-corporal', label: 'Peso do corpo' },
];

function move<T>(arr: T[], i: number, d: number): T[] {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const out = [...arr];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export function PlanEditor() {
  const p = plan.value;
  const [addingAbs, setAddingAbs] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const save = (next: Plan) => savePlan(next);
  const byId = (id: string) => p.workouts.find((w) => w.id === id);

  return (
    <div class="screen">
      <SubHeader title="Editar treino" />
      <p class="small">As mudanças valem para os próximos treinos. O histórico guarda o treino como ele era no dia.</p>

      <div class="eyebrow">Treinos</div>
      {p.workouts.map((w) => (
        <button class="listbtn" onClick={() => ((moreRoute.value = `treino:${w.id}`), window.scrollTo({ top: 0 }))}>
          <span>
            {w.short}
            {w.lazy && <span class="badge" style={{ marginLeft: '6px' }}>preguiça</span>}
            {w.optionalDay && <span class="badge" style={{ marginLeft: '6px' }}>opcional</span>}
            <div class="small" style={{ fontWeight: 500 }}>
              {w.name} · {w.blocks.length} blocos
            </div>
          </span>
          <IconChevron class="chev" />
        </button>
      ))}
      <button
        class="btn btn-soft btn-block"
        onClick={async () => {
          const w: Workout = { id: `treino-${Date.now().toString(36)}`, short: 'Novo treino', name: 'Descrição', group: 'perna', blocks: [] };
          await save({ ...p, workouts: [...p.workouts, w] });
          moreRoute.value = `treino:${w.id}`;
        }}
      >
        <IconPlus size={20} /> Novo treino
      </button>

      <section class="card stack">
        <div class="h2">Ordem sugerida</div>
        <div class="small">O app sugere o próximo treino seguindo esta ordem.</div>
        {p.sequence.map((id, i) => (
          <div class="between">
            <span>
              {i + 1}. {byId(id)?.short ?? '(removido)'}
            </span>
            <span class="row" style={{ gap: '2px' }}>
              <button class="icon-btn" aria-label="Subir" onClick={() => save({ ...p, sequence: move(p.sequence, i, -1) })}>
                <IconUp size={20} />
              </button>
              <button class="icon-btn" aria-label="Descer" onClick={() => save({ ...p, sequence: move(p.sequence, i, 1) })}>
                <IconDown size={20} />
              </button>
              <button class="icon-btn" aria-label="Tirar da ordem" onClick={() => save({ ...p, sequence: p.sequence.filter((_, j) => j !== i) })}>
                <IconTrash size={20} />
              </button>
            </span>
          </div>
        ))}
        <div class="row wrap">
          {p.workouts
            .filter((w) => !w.lazy && !p.sequence.includes(w.id))
            .map((w) => (
              <button class="chip" onClick={() => save({ ...p, sequence: [...p.sequence, w.id] })}>
                <IconPlus size={16} /> {w.short}
              </button>
            ))}
        </div>
      </section>

      <section class="card stack">
        <div class="h2">Abdominais disponíveis</div>
        {p.absCatalog.map((a, i) => (
          <AbsRow
            a={a}
            onChange={(na) => save({ ...p, absCatalog: p.absCatalog.map((x, j) => (j === i ? na : x)) })}
            onDelete={() => save({ ...p, absCatalog: p.absCatalog.filter((_, j) => j !== i) })}
          />
        ))}
        <button class="btn btn-soft btn-block" onClick={() => setAddingAbs(true)}>
          <IconPlus size={20} /> Adicionar abdominal
        </button>
      </section>

      {confirmReset ? (
        <div class="card stack">
          <b>Voltar ao treino original do início? Suas edições no plano serão perdidas (o histórico não muda).</b>
          <button
            class="btn btn-primary btn-block"
            onClick={async () => {
              await save({ ...defaultPlan(), version: p.version });
              setConfirmReset(false);
              showToast('Treino original restaurado.');
            }}
          >
            Sim, restaurar
          </button>
          <button class="btn btn-block" onClick={() => setConfirmReset(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button class="btn btn-outline btn-block" onClick={() => setConfirmReset(true)}>
          Restaurar treino original
        </button>
      )}
      {addingAbs && (
        <AddAbsSheet
          onClose={() => setAddingAbs(false)}
          onAdd={async (a) => {
            await save({ ...p, absCatalog: [...p.absCatalog, a] });
            setAddingAbs(false);
          }}
        />
      )}
    </div>
  );
}

function AbsRow({ a, onChange, onDelete }: { a: AbsExercise; onChange: (a: AbsExercise) => void; onDelete: () => void }) {
  return (
    <div class="stack" style={{ gap: '6px', borderTop: '1px solid var(--line)', paddingTop: '8px' }}>
      <div class="row">
        <input class="input" value={a.name} onChange={(e) => onChange({ ...a, name: (e.target as HTMLInputElement).value })} aria-label="Nome do abdominal" />
        <button class="icon-btn" onClick={onDelete} aria-label="Remover abdominal">
          <IconTrash size={20} />
        </button>
      </div>
      <div class="row wrap">
        <button class={`chip ${a.measure === 'reps' ? 'on' : ''}`} onClick={() => onChange({ ...a, measure: 'reps' })}>
          Repetições
        </button>
        <button class={`chip ${a.measure === 'time' ? 'on' : ''}`} onClick={() => onChange({ ...a, measure: 'time' })}>
          Tempo
        </button>
        <button class={`chip ${a.weighted ? 'on' : ''}`} onClick={() => onChange({ ...a, weighted: !a.weighted })}>
          Com carga
        </button>
      </div>
    </div>
  );
}

// ---------- editor de um treino ----------

function newExercise(): PlanExercise {
  return { id: '', name: '', cycle: false, sets: 3, min: 12, max: 15, measure: 'reps', equipment: 'maquina' };
}

export function WorkoutEditor({ id }: { id: string }) {
  const original = plan.value.workouts.find((w) => w.id === id);
  const [draft, setDraft] = useState<Workout | null>(original ? structuredClone(original) : null);
  const [dirty, setDirty] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  if (!draft) return <PlanEditor />;

  const upd = (patch: Partial<Workout>) => {
    setDraft({ ...draft, ...patch });
    setDirty(true);
  };
  const updBlock = (i: number, b: PlanBlock) => upd({ blocks: draft.blocks.map((x, j) => (j === i ? b : x)) });
  const addBlock = (kind: PlanBlock['kind']) => {
    const b: PlanBlock =
      kind === 'single'
        ? { id: `b-${newId().slice(0, 8)}`, kind, exercises: [newExercise()] }
        : kind === 'biset'
          ? { id: `b-${newId().slice(0, 8)}`, kind, exercises: [newExercise(), newExercise()], rounds: 3, note: 'Bi-set: descanso só depois do par.' }
          : { id: `b-${newId().slice(0, 8)}`, kind, exercises: [], rounds: 3, note: 'Escolha 2 abdominais do dia.' };
    upd({ blocks: [...draft.blocks, b] });
  };

  const commit = async () => {
    // exercício novo: id a partir do nome. Mesmo nome de um exercício que já existe
    // (ex.: "Búlgaro" em outro dia) = mesmo id, então o histórico é compartilhado.
    const fixIds = (e: PlanExercise): PlanExercise =>
      e.id ? e : { ...e, id: slug(e.name), aliases: e.aliases?.length ? e.aliases : [e.name.toLowerCase()] };
    const invalid = draft.blocks.some((b) => b.exercises.some((e) => !e.name.trim()));
    if (invalid) return showToast('Dê um nome para todos os exercícios antes de salvar.');
    const w: Workout = { ...draft, blocks: draft.blocks.map((b) => ({ ...b, exercises: b.exercises.map(fixIds), optional: b.kind === 'single' ? b.exercises[0]?.optional : b.optional })) };
    await savePlan({ ...plan.value, workouts: plan.value.workouts.map((x) => (x.id === id ? w : x)) });
    setDraft(w);
    setDirty(false);
    showToast('Treino salvo.');
  };

  return (
    <div class="screen">
      <SubHeader title={draft.short || 'Treino'} back="plano" />
      <section class="card stack">
        <div class="grid2">
          <Field label="Nome curto">
            <input class="input" value={draft.short} onInput={(e) => upd({ short: (e.target as HTMLInputElement).value })} />
          </Field>
          <Field label="Grupo">
            <select class="input" value={draft.group} onChange={(e) => upd({ group: (e.target as HTMLSelectElement).value as Workout['group'] })}>
              <option value="perna">Perna</option>
              <option value="braco">Braço</option>
            </select>
          </Field>
        </div>
        <Field label="Descrição">
          <input class="input" value={draft.name} onInput={(e) => upd({ name: (e.target as HTMLInputElement).value })} />
        </Field>
        <Field label="Lembrete antes do treino (opcional)">
          <input class="input" value={draft.preNote ?? ''} onInput={(e) => upd({ preNote: (e.target as HTMLInputElement).value || undefined })} />
        </Field>
        {!draft.lazy && <Toggle label="Treino opcional (não conta como falta)" checked={!!draft.optionalDay} onChange={(v) => upd({ optionalDay: v })} />}
      </section>

      {draft.blocks.map((b, i) => (
        <section class="card stack">
          <div class="between">
            <b>
              {i + 1}. {b.kind === 'single' ? 'Exercício' : b.kind === 'biset' ? 'Bi-set' : 'Abdominais (escolha na hora)'}
            </b>
            <span class="row" style={{ gap: '2px' }}>
              <button class="icon-btn" aria-label="Subir bloco" onClick={() => upd({ blocks: move(draft.blocks, i, -1) })}>
                <IconUp size={20} />
              </button>
              <button class="icon-btn" aria-label="Descer bloco" onClick={() => upd({ blocks: move(draft.blocks, i, 1) })}>
                <IconDown size={20} />
              </button>
              <button class="icon-btn" aria-label="Remover bloco" onClick={() => upd({ blocks: draft.blocks.filter((_, j) => j !== i) })}>
                <IconTrash size={20} />
              </button>
            </span>
          </div>
          {b.kind !== 'single' && (
            <Field label="Rodadas">
              <input class="input num" type="number" inputMode="numeric" value={b.rounds ?? 3} onChange={(e) => updBlock(i, { ...b, rounds: Number((e.target as HTMLInputElement).value) || 3 })} />
            </Field>
          )}
          {b.exercises.map((e, k) => (
            <ExerciseForm
              ex={e}
              single={b.kind === 'single'}
              label={b.kind === 'biset' ? `Exercício ${k === 0 ? 'A' : 'B'}` : undefined}
              onChange={(ne) => updBlock(i, { ...b, exercises: b.exercises.map((x, j) => (j === k ? ne : x)) })}
            />
          ))}
        </section>
      ))}

      <div class="row wrap">
        <button class="btn btn-soft" onClick={() => addBlock('single')}>
          <IconPlus size={18} /> Exercício
        </button>
        <button class="btn btn-soft" onClick={() => addBlock('biset')}>
          <IconPlus size={18} /> Bi-set
        </button>
        <button class="btn btn-soft" onClick={() => addBlock('abs')}>
          <IconPlus size={18} /> Abdominais
        </button>
      </div>

      {dirty && (
        <button class="btn btn-primary btn-xl btn-block" onClick={commit} style={{ position: 'sticky', bottom: 'calc(var(--tab-h) + 12px + var(--safe-b))', zIndex: 4, boxShadow: 'var(--shadow)' }}>
          Salvar alterações
        </button>
      )}

      {!draft.lazy &&
        (confirmDel ? (
          <div class="card stack">
            <b>Apagar o treino “{draft.short}”? O histórico continua guardado.</b>
            <button
              class="btn btn-primary btn-block"
              onClick={async () => {
                const p = plan.value;
                await savePlan({ ...p, workouts: p.workouts.filter((w) => w.id !== id), sequence: p.sequence.filter((x) => x !== id) });
                moreRoute.value = 'plano';
              }}
            >
              Sim, apagar
            </button>
            <button class="btn btn-block" onClick={() => setConfirmDel(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button class="btn btn-outline btn-block" onClick={() => setConfirmDel(true)}>
            Apagar este treino
          </button>
        ))}
    </div>
  );
}

function ExerciseForm({ ex, single, label, onChange }: { ex: PlanExercise; single: boolean; label?: string; onChange: (e: PlanExercise) => void }) {
  const set = (patch: Partial<PlanExercise>) => onChange({ ...ex, ...patch });
  const int = (v: string, fallback = 0) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
  };
  const cycle = single && ex.cycle;
  return (
    <div class="stack" style={{ gap: '10px', borderTop: label ? '1px solid var(--line)' : undefined, paddingTop: label ? '10px' : 0 }}>
      {label && <div class="eyebrow">{label}</div>}
      <Field label="Nome" hint={ex.id ? 'O histórico continua ligado a este exercício. Se for um exercício diferente, remova e adicione um novo.' : undefined}>
        <input class="input" value={ex.name} placeholder="Ex.: Cadeira abdutora" onInput={(e) => set({ name: (e.target as HTMLInputElement).value })} />
      </Field>
      {single && <Toggle label="Segue o ciclo (S1/S2/S3)" checked={ex.cycle} onChange={(v) => set({ cycle: v, min: v ? undefined : ex.min ?? 12, max: v ? undefined : ex.max ?? 15 })} />}
      {single && (
        <div class="grid2">
          <Field label="Séries">
            <input class="input num" type="number" inputMode="numeric" value={ex.sets} onChange={(e) => set({ sets: Math.max(1, int((e.target as HTMLInputElement).value, 3)) })} />
          </Field>
          <Field label="Séries opcionais a mais">
            <input class="input num" type="number" inputMode="numeric" value={ex.extraSets ?? 0} onChange={(e) => set({ extraSets: int((e.target as HTMLInputElement).value) || undefined })} />
          </Field>
          <Field label="Aquecimento (séries)">
            <input class="input num" type="number" inputMode="numeric" value={ex.warmupSets ?? 0} onChange={(e) => set({ warmupSets: int((e.target as HTMLInputElement).value) || undefined })} />
          </Field>
        </div>
      )}
      {!cycle && (
        <>
          <Seg
            value={ex.measure ?? 'reps'}
            onChange={(v) => set({ measure: v })}
            options={[
              { value: 'reps', label: 'Repetições' },
              { value: 'time', label: 'Segundos' },
            ]}
          />
          <div class="grid2">
            <Field label="Faixa mín.">
              <input class="input num" type="number" inputMode="numeric" value={ex.min ?? 12} onChange={(e) => set({ min: int((e.target as HTMLInputElement).value, 12) })} />
            </Field>
            <Field label="Faixa máx.">
              <input class="input num" type="number" inputMode="numeric" value={ex.max ?? 15} onChange={(e) => set({ max: int((e.target as HTMLInputElement).value, 15) })} />
            </Field>
          </div>
        </>
      )}
      {cycle && (
        <div class="grid2">
          <Field label="Esquema especial na S1" hint="Opcional. Ex.: 8,8,6">
            <input
              class="input"
              inputMode="numeric"
              value={ex.s1Targets?.join(',') ?? ''}
              onChange={(e) => {
                const arr = (e.target as HTMLInputElement).value
                  .split(/[,;\s]+/)
                  .map((x) => parseInt(x, 10))
                  .filter((n) => n > 0);
                set({ s1Targets: arr.length ? arr : undefined });
              }}
            />
          </Field>
          <Field label="Nota da S1">
            <input class="input" value={ex.s1Note ?? ''} onInput={(e) => set({ s1Note: (e.target as HTMLInputElement).value || undefined })} />
          </Field>
        </div>
      )}
      <Field label="Equipamento" hint="Define a sugestão de aumento de carga.">
        <select class="input" value={ex.equipment ?? 'maquina'} onChange={(e) => set({ equipment: (e.target as HTMLSelectElement).value as Equipment })}>
          {EQUIP.map((o) => (
            <option value={o.value}>{o.label}</option>
          ))}
        </select>
      </Field>
      <Field label="Observação">
        <input class="input" value={ex.note ?? ''} placeholder="Ex.: pausa de 2 s em cima" onInput={(e) => set({ note: (e.target as HTMLInputElement).value || undefined })} />
      </Field>
      <Field label="Outros nomes para o áudio" hint="Separados por vírgula. Ex.: abdução, cadeira">
        <input class="input" value={(ex.aliases ?? []).join(', ')} onChange={(e) => set({ aliases: (e.target as HTMLInputElement).value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) })} />
      </Field>
      {single && <Toggle label="Exercício opcional" checked={!!ex.optional} onChange={(v) => set({ optional: v || undefined })} />}
    </div>
  );
}
