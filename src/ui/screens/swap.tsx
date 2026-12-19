import { useState } from 'preact/hooks';
import { exerciseSets, setsOf, slug, swapExercise, swapOptions, type SwapChoice } from '../../logic/session';
import { plan, savePlan, sets, showToast, updateSession } from '../../store';
import type { PlanBlock, Session } from '../../types';
import { Field, Seg, Sheet } from '../components/common';

const MAX_OPTIONS = 8;

/** Trocar um exercício do treino: só hoje (aparelho ocupado) ou daqui pra frente (muda o plano). */
export function SwapSheet({ session, block, onClose }: { session: Session; block: PlanBlock; onClose: () => void }) {
  const [oldId, setOldId] = useState(block.exercises[0]?.id ?? '');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<SwapChoice | null>(null);
  const [scope, setScope] = useState<'hoje' | 'sempre'>('hoje');
  const [busy, setBusy] = useState(false);

  const old = block.exercises.find((e) => e.id === oldId);
  const options = swapOptions(plan.value, session.group, block.exercises.map((e) => e.id), query);
  const typed = query.trim();
  const typedNew =
    typed.length >= 3 && !options.some((o) => o.name.toLowerCase() === typed.toLowerCase())
      ? { id: slug(typed), name: typed.charAt(0).toUpperCase() + typed.slice(1) }
      : null;
  const doneOld = old ? exerciseSets(setsOf(sets.value, session.id), block.id, old.id).length : 0;

  const confirm = async () => {
    if (!old || !chosen || chosen.id === old.id) return;
    setBusy(true);
    try {
      const forSession = swapExercise(session.plan, block.id, old.id, chosen);
      if (!forSession) return showToast('Não consegui trocar esse exercício.');
      await updateSession({ ...session, plan: forSession });
      let msg = `Trocado só hoje: ${old.name} → ${chosen.name}.`;
      if (scope === 'sempre') {
        const w = plan.value.workouts.find((x) => x.id === session.workoutId);
        const nw = w && swapExercise(w, block.id, old.id, chosen);
        if (nw) {
          await savePlan({ ...plan.value, workouts: plan.value.workouts.map((x) => (x.id === nw.id ? nw : x)) });
          msg = `Trocado no ${session.workoutShort} daqui pra frente: ${old.name} → ${chosen.name}.`;
        } else {
          msg = `Trocado só hoje (o ${session.workoutShort} mudou no plano desde que você começou).`;
        }
      }
      if (doneOld) msg += ` As ${doneOld} séries de ${old.name} continuam salvas no histórico.`;
      showToast(msg, undefined, 6000);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={onClose} label="Trocar exercício">
      <div class="h2">Trocar exercício</div>
      {block.exercises.length > 1 && (
        <Field label="Qual sai?">
          <Seg value={oldId} onChange={(v) => (setOldId(v), setChosen(null))} options={block.exercises.map((e) => ({ value: e.id, label: e.name }))} />
        </Field>
      )}
      {old && (
        <div class="small">
          Sai <b>{old.name}</b>. O novo mantém as mesmas séries e repetições.
        </div>
      )}
      <Field label="Por qual?">
        <input
          class="input"
          type="search"
          placeholder="Buscar ou digitar um novo"
          value={query}
          onInput={(e) => {
            setQuery((e.target as HTMLInputElement).value);
            setChosen(null);
          }}
          aria-label="Buscar exercício"
        />
      </Field>
      <div class="stack" style={{ gap: '8px' }} role="radiogroup" aria-label="Exercício novo">
        {options.slice(0, MAX_OPTIONS).map((o) => (
          <button role="radio" aria-checked={chosen?.id === o.id} class={`chip ${chosen?.id === o.id ? 'on' : ''}`} style={{ justifyContent: 'flex-start', minHeight: '48px' }} onClick={() => setChosen(o)}>
            {o.name}
          </button>
        ))}
        {typedNew && (
          <button role="radio" aria-checked={chosen?.id === typedNew.id} class={`chip ${chosen?.id === typedNew.id ? 'on' : ''}`} style={{ justifyContent: 'flex-start', minHeight: '48px' }} onClick={() => setChosen(typedNew)}>
            + Novo: “{typedNew.name}”
          </button>
        )}
        {!options.length && !typedNew && <div class="small">Digite o nome do exercício que você vai fazer.</div>}
      </div>
      <Field label="Vale para" hint={scope === 'sempre' ? `Muda no plano do ${session.workoutShort}. Para voltar, é só trocar de novo.` : 'Só neste treino. O plano continua igual.'}>
        <Seg
          value={scope}
          onChange={setScope}
          options={[
            { value: 'hoje', label: 'Só hoje' },
            { value: 'sempre', label: 'Daqui pra frente' },
          ]}
        />
      </Field>
      <button class="btn btn-primary btn-xl btn-block" disabled={!chosen || busy} onClick={confirm}>
        {chosen ? `Trocar por ${chosen.name}` : 'Escolha o exercício'}
      </button>
    </Sheet>
  );
}
