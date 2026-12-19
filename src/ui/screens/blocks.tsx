import { useState } from 'preact/hooks';
import { fmtShort } from '../../logic/dates';
import { fmtSet, lastTime, loadSuggestion, type LastTime } from '../../logic/progression';
import { absExercises, exerciseSets, presc, setsOf } from '../../logic/session';
import { addSets, buildSet, deleteSets, plan, savePlan, sets, settings, showToast, updateSession, updateSet } from '../../store';
import { startRest } from '../../services/timer';
import type { AbsExercise, PlanBlock, PlanExercise, Session, SetLog } from '../../types';
import { PlayAudio, Sheet, Stepper } from '../components/common';
import { IconCheck, IconMic, IconPlus } from '../icons';
import { slug } from '../../logic/session';
import { SwapSheet } from './swap';

// ---------- utilidades ----------

function lastLabel(session: Session, ex: PlanExercise, last: LastTime | null): string {
  const kind = ex.cycle ? `Última ${session.effectiveType}` : 'Última vez';
  if (!last) return '';
  return `${kind} (${fmtShort(last.date)})`;
}

function undoToast(text: string, created: SetLog[]) {
  showToast(text, { label: 'Desfazer', run: () => deleteSets(created.map((c) => c.id)) });
}

function prefillLoad(i: number, today: SetLog[], last: LastTime | null, sugLoads?: (number | undefined)[]): number | undefined {
  const ref = (k: number) => sugLoads?.[k] ?? last?.sets[k]?.load;
  let base = ref(i);
  const prev = today[i - 1];
  if (i > 0 && prev?.load !== undefined) {
    const refPrev = ref(i - 1);
    base = base !== undefined && refPrev !== undefined ? Math.round((base + (prev.load - refPrev)) * 10) / 10 : base ?? prev.load;
  }
  return base;
}

// ---------- linha de série registrada ----------

function SetRowView({ label, set, onEdit }: { label: string; set: SetLog; onEdit: () => void }) {
  return (
    <button class="setrow done" onClick={onEdit} aria-label={`${label}: ${fmtSet(set)}. Toque para editar.`}>
      <span class="lbl">{label}</span>
      <span class="val num">{fmtSet(set)}</span>
      <span class="row" style={{ gap: '4px', color: 'var(--ok)' }}>
        {set.audioId && <IconMic size={16} />}
        <IconCheck size={20} />
      </span>
    </button>
  );
}

// ---------- edição de série ----------

export function EditSetSheet({ set, onClose }: { set: SetLog; onClose: () => void }) {
  const [reps, setReps] = useState(set.reps);
  const [secs, setSecs] = useState(set.seconds);
  const [load, setLoad] = useState(set.load);
  const timeBased = set.seconds !== undefined && set.reps === undefined;
  return (
    <Sheet onClose={onClose} label="Editar série">
      <div>
        <div class="eyebrow">{set.warmup ? 'Aquecimento' : `Série ${set.setIndex + 1}`}</div>
        <div class="h2">{set.exerciseName}</div>
      </div>
      {set.transcript && (
        <div class="ref">
          <div class="small">Você falou:</div>“{set.transcript}”
        </div>
      )}
      {set.audioId && <PlayAudio id={set.audioId} label="Ouvir áudio" />}
      {timeBased ? <Stepper label="Segundos" value={secs} onChange={setSecs} step={5} unit="segundos" max={900} /> : <Stepper label="Repetições" value={reps} onChange={setReps} step={1} unit="repetições" max={60} />}
      <Stepper label="Carga" value={load} onChange={setLoad} step={1} unit="kg" decimal max={400} />
      <button
        class="btn btn-primary btn-xl btn-block"
        onClick={async () => {
          await updateSet({ ...set, reps: timeBased ? undefined : reps, seconds: timeBased ? secs : undefined, load });
          onClose();
        }}
      >
        Salvar
      </button>
      <button
        class="btn btn-block"
        onClick={async () => {
          await deleteSets([set.id]);
          onClose();
          showToast('Série apagada.');
        }}
      >
        Apagar série
      </button>
    </Sheet>
  );
}

// ---------- bloco simples ----------

export function SingleBlock({ session, block, onDone }: { session: Session; block: PlanBlock; onDone: () => void }) {
  const ex = block.exercises[0];
  const s = settings.value;
  const p = presc(session, block, ex, s);
  const sessionSets = setsOf(sets.value, session.id);
  const done = exerciseSets(sessionSets, block.id, ex.id);
  const warm = exerciseSets(sessionSets, block.id, ex.id, true);
  const last = lastTime(sets.value, p.key, session.id);
  const sug = loadSuggestion(last, p, ex.equipment);
  const [skipWarm, setSkipWarm] = useState(false);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [extra, setExtra] = useState(0);
  const [swapping, setSwapping] = useState(false);
  const total = p.sets + p.extraSets + extra;
  const needWarm = p.warmupSets > warm.length && done.length === 0 && !skipWarm;
  const timeBased = p.measure === 'time';

  const save = async (vals: { reps?: number; seconds?: number; load?: number }, warmup = false) => {
    const set = buildSet(session, block, ex, vals, { warmup });
    await addSets([set]);
    const isLast = !warmup && done.length + 1 >= p.sets + p.extraSets + extra;
    undoToast(warmup ? 'Aquecimento salvo.' : `Série ${set.setIndex + 1} salva: ${fmtSet(set)}`, [set]);
    if (!isLast || warmup) startRest(warmup ? 60 : p.rest, `Descanso · ${ex.name}`);
    else startRest(p.rest, 'Descanso antes do próximo');
  };

  return (
    <div class="stack" style={{ gap: '12px' }}>
      <div>
        <div class="ex-name">{ex.name}</div>
        <div class="range" style={{ marginTop: '6px' }}>
          {p.label}
        </div>
        <div class="small" style={{ marginTop: '2px' }}>
          {p.sets} séries{p.extraSets ? ` (+${p.extraSets} opcional)` : ''}
          {p.warmupSets ? ` · ${p.warmupSets} de aquecimento antes` : ''}
          {p.detail ? ` · ${p.detail}` : ''}
        </div>
        <button class="link" onClick={() => setSwapping(true)}>
          Trocar exercício
        </button>
      </div>

      {ex.cycle && session.effectiveType === 'S3' && s.weeks.S3.altMin && (
        <div class="row wrap" role="group" aria-label="Variação da semana leve">
          {(['alta', 'cadencia'] as const).map((v) => (
            <button
              class={`chip ${(session.variants?.[ex.id] ?? 'alta') === v ? 'on' : ''}`}
              onClick={() => updateSession({ ...session, variants: { ...session.variants, [ex.id]: v } })}
            >
              {v === 'alta' ? `${s.weeks.S3.min} a ${s.weeks.S3.max}` : `${s.weeks.S3.altMin} a ${s.weeks.S3.altMax} cadenciado`}
            </button>
          ))}
        </div>
      )}

      <div class="ref">
        {last ? (
          <>
            <div class="small">{lastLabel(session, ex, last)} — para superar:</div>
            <b class="num">{last.sets.map(fmtSet).join(' · ')}</b>
          </>
        ) : (
          <span class="small">Primeira vez {ex.cycle ? `numa ${session.effectiveType}` : 'nesta faixa'}: o que você fizer hoje vira a referência.</span>
        )}
      </div>

      {sug && <div class="notice cherry">↑ {sug.text}</div>}

      {/* aquecimento */}
      {warm.map((w) => (
        <SetRowView label="Aquecimento" set={w} onEdit={() => setEditing(w)} />
      ))}
      {needWarm && (
        <SetEntry
          key={`${block.id}-warm-${warm.length}`}
          title="Aquecimento"
          timeBased={timeBased}
          reps={10}
          load={undefined}
          onSave={(v) => save(v, true)}
          secondary={{ label: 'Pular aquecimento', run: () => setSkipWarm(true) }}
        />
      )}

      {/* séries de trabalho */}
      {Array.from({ length: Math.max(total, done.length) }, (_, i) => {
        const d = done[i];
        const optional = i >= p.sets && i < p.sets + p.extraSets;
        const isExtra = i >= p.sets + p.extraSets;
        const label = `Série ${i + 1}${isExtra ? ' · extra' : optional ? ' (opc.)' : ''}`;
        if (d) return <SetRowView label={label} set={d} onEdit={() => setEditing(d)} />;
        if (i === done.length && !needWarm) {
          const target = p.targets?.[i];
          return (
            <SetEntry
              key={`${block.id}-${i}`}
              title={`${label}${target ? ` · alvo ${target}` : ''}`}
              timeBased={timeBased}
              reps={timeBased ? undefined : last?.sets[i]?.reps ?? target ?? p.min}
              seconds={timeBased ? last?.sets[i]?.seconds ?? p.min : undefined}
              load={prefillLoad(i, done, last, sug?.loads)}
              optionalLoad={ex.equipment === 'peso-corporal'}
              onSave={(v) => save(v)}
              secondary={
                isExtra && extra > 0
                  ? { label: 'Cancelar', run: () => setExtra(Math.max(0, extra - 1)) }
                  : optional
                    ? { label: 'Pular as opcionais', run: onDone }
                    : undefined
              }
            />
          );
        }
        return (
          <div class="setrow" style={{ opacity: 0.55 }}>
            <span class="lbl">{label}</span>
            <span class="small">{p.targets?.[i] ? `alvo ${p.targets[i]}` : ''}</span>
          </div>
        );
      })}

      {done.length >= p.sets + p.extraSets + extra && (
        <div class="stack">
          <div class="notice ok">Exercício concluído. Mandou bem!</div>
          <button class="btn btn-primary btn-xl btn-block" onClick={onDone}>
            Próximo exercício
          </button>
          <button class="btn btn-block" onClick={() => setExtra(extra + 1)}>
            <IconPlus size={20} /> Fazer mais uma série
          </button>
        </div>
      )}
      {editing && <EditSetSheet set={editing} onClose={() => setEditing(null)} />}
      {swapping && <SwapSheet session={session} block={block} onClose={() => setSwapping(false)} />}
    </div>
  );
}

// ---------- formulário de uma série ----------

function SetEntry(props: {
  title: string;
  timeBased: boolean;
  reps?: number;
  seconds?: number;
  load?: number;
  optionalLoad?: boolean;
  onSave: (v: { reps?: number; seconds?: number; load?: number }) => Promise<void>;
  secondary?: { label: string; run: () => void };
}) {
  const [reps, setReps] = useState(props.reps);
  const [secs, setSecs] = useState(props.seconds);
  const [load, setLoad] = useState(props.load);
  const [busy, setBusy] = useState(false);
  const ok = props.timeBased ? secs !== undefined && secs > 0 : reps !== undefined && reps > 0;
  return (
    <div class="entry">
      <div class="between">
        <b>{props.title}</b>
        {props.secondary && (
          <button class="link" onClick={props.secondary.run}>
            {props.secondary.label}
          </button>
        )}
      </div>
      {props.timeBased ? (
        <Stepper label="Segundos" value={secs} onChange={setSecs} step={5} unit="segundos" max={900} />
      ) : (
        <Stepper label="Repetições" value={reps} onChange={setReps} step={1} unit="repetições" max={60} />
      )}
      <Stepper label="Carga" value={load} onChange={setLoad} step={1} unit={props.optionalLoad ? 'kg (opcional)' : 'kg'} decimal max={400} />
      <button
        class="btn btn-primary btn-xl btn-block"
        disabled={!ok || busy}
        onClick={async () => {
          setBusy(true);
          try {
            await props.onSave({ reps: props.timeBased ? undefined : reps, seconds: props.timeBased ? secs : undefined, load });
          } finally {
            setBusy(false);
          }
        }}
      >
        <IconCheck size={22} /> Salvar série
      </button>
    </div>
  );
}

// ---------- bi-set ----------

export function BisetBlock({ session, block, onDone }: { session: Session; block: PlanBlock; onDone: () => void }) {
  const s = settings.value;
  const [a, b] = block.exercises;
  const rounds = block.rounds ?? 3;
  const sessionSets = setsOf(sets.value, session.id);
  const doneA = exerciseSets(sessionSets, block.id, a.id);
  const doneB = exerciseSets(sessionSets, block.id, b.id);
  const round = Math.min(doneA.length, doneB.length);
  const pa = presc(session, block, a, s);
  const pb = presc(session, block, b, s);
  const lastA = lastTime(sets.value, pa.key, session.id);
  const lastB = lastTime(sets.value, pb.key, session.id);
  const sugA = loadSuggestion(lastA, pa, a.equipment);
  const sugB = loadSuggestion(lastB, pb, b.equipment);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [extraRounds, setExtraRounds] = useState(0);
  const [swapping, setSwapping] = useState(false);
  const totalRounds = rounds + extraRounds;
  const finished = round >= totalRounds;

  return (
    <div class="stack" style={{ gap: '12px' }}>
      <div>
        <div class="eyebrow">Bi-set</div>
        <div class="ex-name">
          {a.name} <span class="muted">+</span> {b.name}
        </div>
        <div class="range" style={{ marginTop: '6px' }}>
          {pa.label} cada
        </div>
        <div class="small">{rounds} rodadas · descanso só depois do par</div>
        <button class="link" onClick={() => setSwapping(true)}>
          Trocar um exercício
        </button>
      </div>
      {(lastA || lastB) && (
        <div class="ref stack" style={{ gap: '4px' }}>
          <div class="small">Última vez — para superar:</div>
          {lastA && (
            <div>
              {a.name}: <b class="num">{lastA.sets.map(fmtSet).join(' · ')}</b>
            </div>
          )}
          {lastB && (
            <div>
              {b.name}: <b class="num">{lastB.sets.map(fmtSet).join(' · ')}</b>
            </div>
          )}
        </div>
      )}
      {(sugA || sugB) && <div class="notice cherry">↑ Você fechou o máximo da faixa em {[sugA && a.name, sugB && b.name].filter(Boolean).join(' e ')}. Dá para subir 1 a 2 kg.</div>}

      {Array.from({ length: Math.max(totalRounds, doneA.length, doneB.length) }, (_, r) => {
        const sa = doneA[r];
        const sb = doneB[r];
        if (sa && sb)
          return (
            <div class="stack" style={{ gap: '6px' }}>
              <SetRowView label={`R${r + 1} · ${short(a.name)}`} set={sa} onEdit={() => setEditing(sa)} />
              <SetRowView label={`R${r + 1} · ${short(b.name)}`} set={sb} onEdit={() => setEditing(sb)} />
            </div>
          );
        if (r === round && !finished)
          return (
            <PairEntry
              key={`${block.id}-${r}-${!!sa}-${!!sb}`}
              title={`Rodada ${r + 1}${r >= rounds ? ' · extra' : ''}`}
              items={[
                { ex: a, done: sa, reps: lastA?.sets[r]?.reps ?? pa.min, load: prefillLoad(r, doneA, lastA, sugA?.loads) },
                { ex: b, done: sb, reps: lastB?.sets[r]?.reps ?? pb.min, load: prefillLoad(r, doneB, lastB, sugB?.loads) },
              ]}
              onSave={async (vals) => {
                const created = vals.map((v) => buildSet(session, block, v.ex, { reps: v.reps, load: v.load }));
                await addSets(created);
                undoToast(`Rodada ${r + 1} salva.`, created);
                startRest(s.restBiset, `Descanso · bi-set`);
              }}
              onEdit={setEditing}
            />
          );
        return (
          <div class="setrow" style={{ opacity: 0.55 }}>
            <span class="lbl">Rodada {r + 1}</span>
          </div>
        );
      })}
      {finished && (
        <div class="stack">
          <div class="notice ok">Bi-set concluído!</div>
          <button class="btn btn-primary btn-xl btn-block" onClick={onDone}>
            Próximo
          </button>
          <button class="btn btn-block" onClick={() => setExtraRounds(extraRounds + 1)}>
            <IconPlus size={20} /> Fazer mais uma rodada
          </button>
        </div>
      )}
      {editing && <EditSetSheet set={editing} onClose={() => setEditing(null)} />}
      {swapping && <SwapSheet session={session} block={block} onClose={() => setSwapping(false)} />}
    </div>
  );
}

function short(name: string) {
  return name.length > 14 ? name.split(' ').slice(0, 2).join(' ') : name;
}

interface PairItem {
  ex: { id: string; name: string };
  done?: SetLog;
  reps?: number;
  seconds?: number;
  load?: number;
  timeBased?: boolean;
  weighted?: boolean;
}

function PairEntry(props: {
  title: string;
  items: PairItem[];
  onSave: (vals: { ex: { id: string; name: string }; reps?: number; seconds?: number; load?: number }[]) => Promise<void>;
  onEdit: (s: SetLog) => void;
}) {
  const [vals, setVals] = useState(props.items.map((i) => ({ reps: i.reps, seconds: i.seconds, load: i.load })));
  const [busy, setBusy] = useState(false);
  const pending = props.items.map((it, k) => ({ it, k })).filter(({ it }) => !it.done);
  const ok = pending.every(({ it, k }) => (it.timeBased ? (vals[k].seconds ?? 0) > 0 : (vals[k].reps ?? 0) > 0));
  const upd = (k: number, patch: Partial<(typeof vals)[number]>) => setVals(vals.map((v, j) => (j === k ? { ...v, ...patch } : v)));
  return (
    <div class="entry">
      <b>{props.title}</b>
      {props.items.map((it, k) =>
        it.done ? (
          <SetRowView label={short(it.ex.name)} set={it.done} onEdit={() => props.onEdit(it.done!)} />
        ) : (
          <div class="stack" style={{ gap: '8px' }}>
            <div style={{ fontWeight: 700, fontSize: '17px' }}>{it.ex.name}</div>
            {it.timeBased ? (
              <Stepper label={`Segundos ${it.ex.name}`} value={vals[k].seconds} onChange={(v) => upd(k, { seconds: v })} step={5} unit="segundos" max={900} />
            ) : (
              <Stepper label={`Repetições ${it.ex.name}`} value={vals[k].reps} onChange={(v) => upd(k, { reps: v })} step={1} unit="repetições" max={100} />
            )}
            {it.weighted !== false && <Stepper label={`Carga ${it.ex.name}`} value={vals[k].load} onChange={(v) => upd(k, { load: v })} step={1} unit="kg" decimal max={400} />}
          </div>
        ),
      )}
      <button
        class="btn btn-primary btn-xl btn-block"
        disabled={!ok || busy || pending.length === 0}
        onClick={async () => {
          setBusy(true);
          try {
            await props.onSave(pending.map(({ it, k }) => ({ ex: it.ex, ...vals[k], ...(it.timeBased ? { reps: undefined } : { seconds: undefined }) })));
          } finally {
            setBusy(false);
          }
        }}
      >
        <IconCheck size={22} /> Salvar {props.title.toLowerCase()}
      </button>
    </div>
  );
}

// ---------- abdominais ----------

export function AbsBlock({ session, block, onDone }: { session: Session; block: PlanBlock; onDone: () => void }) {
  const catalog = plan.value.absCatalog;
  const chosen = absExercises(session, block, catalog);
  const rounds = block.rounds ?? 3;
  const sessionSets = setsOf(sets.value, session.id);
  const doneBy = chosen.map((a) => exerciseSets(sessionSets, block.id, a.id));
  const round = chosen.length ? Math.min(...doneBy.map((d) => d.length)) : 0;
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const finished = chosen.length > 0 && round >= rounds;

  const toggle = (id: string) => {
    const cur = session.absChosen?.[block.id] ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    void updateSession({ ...session, absChosen: { ...session.absChosen, [block.id]: next } });
  };

  const lastFor = (a: AbsExercise) => lastTime(sets.value, `abs:${a.id}`, session.id);

  return (
    <div class="stack" style={{ gap: '12px' }}>
      <div>
        <div class="eyebrow">Bi-set de abdominais</div>
        <div class="ex-name">Abdominais do dia</div>
        <div class="small">Escolha 2 · {rounds} rodadas · repetições ou tempo, conforme o exercício</div>
      </div>
      <div class="row wrap">
        {catalog.map((a) => (
          <button class={`chip ${chosen.some((c) => c.id === a.id) ? 'on' : ''}`} onClick={() => toggle(a.id)} aria-pressed={chosen.some((c) => c.id === a.id)}>
            {a.name}
            <span class="muted" style={{ fontWeight: 500 }}>
              {a.measure === 'time' ? '· tempo' : ''}
            </span>
          </button>
        ))}
        <button class="chip" onClick={() => setAdding(true)}>
          <IconPlus size={16} /> outro
        </button>
      </div>
      {chosen.length > 0 && chosen.some((a) => lastFor(a)) && (
        <div class="ref stack" style={{ gap: '4px' }}>
          <div class="small">Última vez:</div>
          {chosen.map((a) => {
            const l = lastFor(a);
            return l ? (
              <div>
                {a.name}: <b class="num">{l.sets.map(fmtSet).join(' · ')}</b>
              </div>
            ) : null;
          })}
        </div>
      )}
      {chosen.length === 0 && <div class="small">Toque nos abdominais que vai fazer hoje.</div>}
      {chosen.length > 0 &&
        Array.from({ length: Math.max(rounds, ...doneBy.map((d) => d.length)) }, (_, r) => {
          const all = chosen.map((a, k) => doneBy[k][r]);
          if (all.every(Boolean))
            return (
              <div class="stack" style={{ gap: '6px' }}>
                {all.map((sl) => (
                  <SetRowView label={`R${r + 1} · ${short(sl!.exerciseName)}`} set={sl!} onEdit={() => setEditing(sl!)} />
                ))}
              </div>
            );
          if (r === round && !finished)
            return (
              <PairEntry
                key={`${block.id}-${r}-${chosen.map((c) => c.id).join()}-${all.filter(Boolean).length}`}
                title={`Rodada ${r + 1}`}
                items={chosen.map((a, k) => {
                  const l = lastFor(a);
                  return {
                    ex: a,
                    done: all[k],
                    timeBased: a.measure === 'time',
                    weighted: !!a.weighted,
                    reps: a.measure === 'reps' ? l?.sets[r]?.reps ?? 12 : undefined,
                    seconds: a.measure === 'time' ? l?.sets[r]?.seconds ?? 30 : undefined,
                    load: a.weighted ? l?.sets[r]?.load : undefined,
                  };
                })}
                onSave={async (vals) => {
                  const created = vals.map((v) => buildSet(session, block, v.ex, { reps: v.reps, seconds: v.seconds, load: v.load }));
                  await addSets(created);
                  undoToast(`Rodada ${r + 1} salva.`, created);
                  startRest(settings.value.restBiset, 'Descanso · abdominais');
                }}
                onEdit={setEditing}
              />
            );
          return (
            <div class="setrow" style={{ opacity: 0.55 }}>
              <span class="lbl">Rodada {r + 1}</span>
            </div>
          );
        })}
      {finished && (
        <div class="stack">
          <div class="notice ok">Abdominais concluídos!</div>
          <button class="btn btn-primary btn-block" onClick={onDone}>
            Continuar
          </button>
        </div>
      )}
      {adding && (
        <AddAbsSheet
          onClose={() => setAdding(false)}
          onAdd={async (a) => {
            await savePlan({ ...plan.value, absCatalog: [...plan.value.absCatalog, a] });
            const cur = session.absChosen?.[block.id] ?? [];
            await updateSession({ ...session, absChosen: { ...session.absChosen, [block.id]: [...cur, a.id] } });
            setAdding(false);
          }}
        />
      )}
      {editing && <EditSetSheet set={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function AddAbsSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (a: AbsExercise) => void }) {
  const [name, setName] = useState('');
  const [measure, setMeasure] = useState<'reps' | 'time'>('reps');
  const [weighted, setWeighted] = useState(false);
  return (
    <Sheet onClose={onClose} label="Novo abdominal">
      <div class="h2">Novo abdominal</div>
      <label class="field">
        <span>Nome</span>
        <input class="input" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="Ex.: Infra na paralela" />
      </label>
      <div class="seg">
        <button class={measure === 'reps' ? 'on' : ''} onClick={() => setMeasure('reps')}>
          Repetições
        </button>
        <button class={measure === 'time' ? 'on' : ''} onClick={() => setMeasure('time')}>
          Tempo
        </button>
      </div>
      <label class="toggle">
        <span>Usa carga (kg)</span>
        <input type="checkbox" role="switch" checked={weighted} onChange={(e) => setWeighted((e.target as HTMLInputElement).checked)} />
      </label>
      <button
        class="btn btn-primary btn-xl btn-block"
        disabled={!name.trim()}
        onClick={() => {
          const base = slug(name);
          const exists = plan.value.absCatalog.some((a) => a.id === base);
          onAdd({ id: exists ? `${base}-${Date.now().toString(36)}` : base, name: name.trim(), measure, weighted, aliases: [name.trim().toLowerCase()] });
        }}
      >
        Adicionar e marcar
      </button>
    </Sheet>
  );
}
