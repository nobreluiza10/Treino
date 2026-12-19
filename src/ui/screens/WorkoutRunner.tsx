import { useEffect, useState } from 'preact/hooks';
import { goals } from '../../logic/reports';
import { absExercises, blockProgress, exerciseSets, presc, setsOf } from '../../logic/session';
import { data, deleteSession, finishSession, plan, sets, settings, showToast, todayIso } from '../../store';
import { keepAwake, setRestEnabled, stopRest } from '../../services/timer';
import { fmtShort } from '../../logic/dates';
import type { PlanBlock, Session } from '../../types';
import { Field, Sheet } from '../components/common';
import { IconBack, IconChevron } from '../icons';
import { AbsBlock, BisetBlock, SingleBlock } from './blocks';
import { MicButton } from './voice';

function storageKey(id: string) {
  return `treino:bloco:${id}`;
}

function blockTitle(b: PlanBlock): string {
  if (b.kind === 'abs') return 'Abdominais';
  if (b.kind === 'biset') return b.exercises.map((e) => e.name).join(' + ');
  return b.exercises[0]?.name ?? 'Exercício';
}

export function WorkoutRunner({ session }: { session: Session }) {
  const s = settings.value;
  const blocks = session.plan.blocks;
  const sessionSets = setsOf(sets.value, session.id);
  const progress = blocks.map((b) => blockProgress(session, b, sessionSets, s));
  const firstOpen = Math.max(0, progress.findIndex((p) => p.done < p.total));
  const [idx, setIdx] = useState<number>(() => {
    const saved = Number(localStorage.getItem(storageKey(session.id)));
    return Number.isInteger(saved) && saved >= 0 && saved < blocks.length && localStorage.getItem(storageKey(session.id)) !== null ? saved : firstOpen;
  });
  const [preDone, setPreDone] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [minutes, setMinutes] = useState(0);
  const [dur, setDur] = useState('');
  const manual = !!session.manual;

  useEffect(() => {
    void keepAwake(s.keepScreenOn && !manual);
    setRestEnabled(s.autoRest && !manual);
    return () => {
      void keepAwake(false);
      setRestEnabled(true);
    };
  }, [session.id, s.keepScreenOn, s.autoRest]);

  useEffect(() => {
    const upd = () => setMinutes(Math.floor((Date.now() - session.startedAt) / 60000));
    upd();
    const t = setInterval(upd, 15000);
    return () => clearInterval(t);
  }, [session.id]);

  const openFinish = () => {
    const elapsed = Math.floor((Date.now() - session.startedAt) / 60000);
    const guess = session.durationMin ?? (!manual && elapsed > 0 && elapsed <= 300 ? elapsed : undefined);
    setDur(guess !== undefined ? String(guess) : '');
    setFinishing(true);
  };
  const durationValue = (): number | undefined => {
    const n = parseInt(dur, 10);
    return Number.isFinite(n) && n > 0 && n < 600 ? n : undefined;
  };
  const finish = async () => {
    await finishSession(session.id, durationValue());
    stopRest();
    localStorage.removeItem(storageKey(session.id));
    const g = goals(data.value, todayIso.value);
    showToast(g.started ? `Treino registrado! Dia ${g.training.done} de ${g.training.goal} na meta de musculação.` : 'Treino registrado! Bom trabalho.', undefined, 6000);
    window.scrollTo({ top: 0 });
  };

  const goTo = (i: number) => {
    const n = Math.max(0, Math.min(blocks.length - 1, i));
    setIdx(n);
    localStorage.setItem(storageKey(session.id), String(n));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const next = () => {
    if (idx >= blocks.length - 1) openFinish();
    else goTo(idx + 1);
  };

  const block = blocks[idx];
  const wk = s.weeks[session.effectiveType];

  // exercício "em foco" para o microfone
  let focusId = block.exercises[0]?.id ?? '';
  let rest = s.restFixed;
  if (block.kind === 'single' && block.exercises[0]) rest = presc(session, block, block.exercises[0], s).rest;
  if (block.kind === 'biset') {
    const [a, b] = block.exercises;
    focusId = exerciseSets(sessionSets, block.id, a.id).length <= exerciseSets(sessionSets, block.id, b.id).length ? a.id : b.id;
    rest = s.restBiset;
  }
  if (block.kind === 'abs') {
    const chosen = absExercises(session, block, plan.value.absCatalog);
    const pending = chosen.find((c) => exerciseSets(sessionSets, block.id, c.id).length <= Math.min(...chosen.map((x) => exerciseSets(sessionSets, block.id, x.id).length)));
    focusId = pending?.id ?? plan.value.absCatalog[0]?.id ?? '';
    rest = s.restBiset;
  }

  const workSets = sessionSets.filter((x) => !x.warmup).length;
  const doneEx = progress.filter((p) => p.done > 0).length;
  const focusName = (block.kind === 'abs' ? plan.value.absCatalog : block.exercises).find((e) => e.id === focusId)?.name ?? 'Búlgaro';
  const voiceHint = block.kind === 'abs' ? `${focusName}, 15 repetições` : block.kind === 'biset' ? `${focusName}, 12 repetições, 8 quilos` : `${focusName}, 8 repetições, 40 quilos`;

  return (
    <div class="screen">
      <div class="topbar between">
        <div>
          <div class="h2">{session.workoutShort}</div>
          <div class="row small" style={{ gap: '6px' }}>
            <span class="badge cherry">
              {session.effectiveType} · {wk.label}
            </span>
            {session.menstrualChoice === 'ajustou' && <span class="badge">ajustado</span>}
            {session.lazy && <span class="badge">preguiça</span>}
            {manual ? <span>lançado depois · {fmtShort(session.date)}</span> : <span class="num">{minutes <= 300 ? `${minutes} min` : `desde ${fmtShort(session.date)}`}</span>}
          </div>
        </div>
        <button class="btn btn-sm btn-outline" onClick={openFinish}>
          Finalizar
        </button>
      </div>

      {session.plan.preNote && !preDone && sessionSets.length === 0 && (
        <div class="notice cherry between">
          <span>{session.plan.preNote}</span>
          <button class="link" onClick={() => setPreDone(true)}>
            Feito
          </button>
        </div>
      )}

      <section class="card current stack" aria-label="Exercício atual" key={block.id}>
        <div class="between">
          <span class="eyebrow">
            {idx + 1} de {blocks.length}
          </span>
          {(block.optional || block.exercises.some((e) => e.optional)) && <span class="badge">opcional</span>}
        </div>
        {block.kind === 'single' && <SingleBlock session={session} block={block} onDone={next} />}
        {block.kind === 'biset' && <BisetBlock session={session} block={block} onDone={next} />}
        {block.kind === 'abs' && <AbsBlock session={session} block={block} onDone={next} />}
      </section>

      <div class="row">
        <button class="btn btn-block" style={{ flex: 1 }} disabled={idx === 0} onClick={() => goTo(idx - 1)}>
          <IconBack size={20} /> Anterior
        </button>
        <button class="btn btn-block" style={{ flex: 1 }} onClick={next}>
          {idx >= blocks.length - 1 ? 'Terminar' : 'Próximo'} <IconChevron size={20} />
        </button>
      </div>

      <section class="stack" aria-label="Exercícios do treino">
        <div class="eyebrow">{session.date === todayIso.value ? 'Treino de hoje' : `Treino de ${fmtShort(session.date)}`}</div>
        <div class="blocklist">
          {blocks.map((b, i) => {
            const p = progress[i];
            const full = p.done >= p.total;
            return (
              <button class={`blockitem ${i === idx ? 'active' : ''}`} onClick={() => goTo(i)}>
                <span class={`ring ${full ? 'full' : ''}`}>{full ? '✓' : i + 1}</span>
                <span style={{ fontWeight: 600 }}>
                  {blockTitle(b)}
                  {(b.optional || b.exercises.some((e) => e.optional)) && <span class="small"> · opcional</span>}
                </span>
                <span class="prog num">
                  {p.done}/{p.total}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <MicButton session={session} blockId={block.id} exerciseId={focusId} restSec={rest} hint={voiceHint} />

      {finishing && (
        <Sheet onClose={() => setFinishing(false)} label="Finalizar treino">
          <div class="h2">Finalizar {session.workoutShort}?</div>
          <p class="small" style={{ fontSize: '16px' }}>
            {workSets > 0
              ? `${workSets} ${workSets === 1 ? 'série registrada' : 'séries registradas'} em ${doneEx} ${doneEx === 1 ? 'exercício' : 'exercícios'}. Exercícios não feitos ficam só como não feitos, sem drama.`
              : 'Nenhuma série registrada ainda.'}
          </p>
          <Field label="Duração (minutos)" hint={manual ? 'Opcional. Pode copiar do relógio.' : 'Conta desde que você tocou em Começar. Se não bater com o relógio, é só corrigir.'}>
            <input
              class="input num"
              type="number"
              inputMode="numeric"
              placeholder="ex.: 54"
              value={dur}
              onInput={(e) => setDur((e.target as HTMLInputElement).value)}
              aria-label="Duração em minutos"
            />
          </Field>
          <button class="btn btn-primary btn-xl btn-block" onClick={finish}>
            {workSets > 0 ? 'Finalizar treino' : 'Finalizar sem séries (conta como treino)'}
          </button>
          <button class="btn btn-block" onClick={() => setFinishing(false)}>
            {manual ? 'Continuar lançando' : 'Continuar treinando'}
          </button>
          {workSets === 0 && (
            <button
              class="btn btn-block btn-outline"
              onClick={async () => {
                await deleteSession(session.id);
                stopRest();
                showToast('Treino cancelado.');
              }}
            >
              Cancelar este treino
            </button>
          )}
        </Sheet>
      )}
    </div>
  );
}
