import { useState } from 'preact/hooks';
import { cycleInfo, restRangeLabel } from '../../logic/cycle';
import { addDays, dayAbbr, diffDays, fmtLong, fmtShort, weekDays, weekStart, weekdayMon } from '../../logic/dates';
import { isPeriodDay, openPeriod } from '../../logic/menstrual';
import { cardioDates, goals, trainingDates } from '../../logic/reports';
import { hasCycleExercises, suggestNext } from '../../logic/session';
import {
  activeSession,
  audios,
  currentCycle,
  data,
  logDoneSession,
  overrides,
  periods,
  plan,
  sessions,
  setWeekOverride,
  settings,
  showToast,
  startSession,
  todayIso,
} from '../../store';
import type { WeekType, Workout } from '../../types';
import { Field, Meter, Seg, Sheet } from '../components/common';
import { IconChevron } from '../icons';
import { go, reportMode } from '../nav';
import { WorkoutRunner } from './WorkoutRunner';

export function Today() {
  if (activeSession.value) return <WorkoutRunner session={activeSession.value} />;
  return <TodayHome />;
}

function TodayHome() {
  const [askMenstrual, setAskMenstrual] = useState<{ workout: Workout; replaces?: string } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [logLater, setLogLater] = useState(false);
  const t = todayIso.value;
  const s = settings.value;
  const cyc = currentCycle.value;
  const wk = s.weeks[cyc.effective];
  const sug = suggestNext(plan.value, sessions.value);
  const inPeriod = isPeriodDay(t, periods.value, t);
  const open = openPeriod(periods.value, t);
  const g = goals(data.value, t);
  const review = audios.value.filter((a) => a.status === 'revisar').length;
  const pendingAudio = audios.value.filter((a) => a.status === 'pendente').length;
  const isSunday = weekdayMon(t) === 6;
  const backupDue = sessions.value.length > 0 && (!s.lastBackupAt || Date.now() - s.lastBackupAt > 7 * 86400000);

  const lazy = plan.value.workouts.find((w) => w.id === plan.value.lazyWorkoutId);
  const nextLeg = (() => {
    if (!sug) return undefined;
    const seq = plan.value.sequence;
    const start = seq.indexOf(sug.workout.id);
    for (let i = 0; i < seq.length; i++) {
      const w = plan.value.workouts.find((x) => x.id === seq[(start + i) % seq.length]);
      if (w?.group === 'perna') return w;
    }
  })();

  const begin = async (workout: Workout, replaces?: string, forceType?: WeekType, choice?: 'manteve' | 'ajustou') => {
    if (!forceType && inPeriod && cyc.effective === 'S1' && hasCycleExercises(workout)) {
      setAskMenstrual({ workout, replaces });
      return;
    }
    await startSession(workout, { effectiveType: forceType ?? cyc.effective, replaces, menstrualChoice: choice });
    window.scrollTo({ top: 0 });
  };

  const tDates = trainingDates(data.value);
  const cDates = cardioDates(data.value.cardio);
  const days = weekDays(weekStart(t));

  return (
    <div class="screen">
      <div class="between">
        <div>
          <div class="eyebrow">{fmtLong(t)}</div>
          <h1 class="title">Bom treino!</h1>
        </div>
      </div>

      {/* Semana do ciclo */}
      <section class="hero" aria-label="Semana do ciclo">
        <div class="eyebrow">
          {cyc.started ? `Bloco ${cyc.block} · semana ${cyc.blockWeek} de 12` : `Semana de teste · o ciclo começa em ${fmtShort(s.cycleStart)}`}
        </div>
        <div class="big">
          {cyc.effective} · {wk.label}
        </div>
        <div class="sub">
          {wk.min} a {wk.max} repetições · {wk.effort}
          {cyc.effective === 'S3' && wk.altMin ? ` (ou ${wk.altMin} a ${wk.altMax} com ${wk.altNote})` : ''}
        </div>
        <div class="sub">Descanso de {restRangeLabel(wk)}</div>
        <div class="hero-actions">
          {cyc.scheduled === 'S1' && !cyc.overridden && (
            <button
              class="pill-light"
              onClick={async () => {
                await setWeekOverride(t, 'S3');
                showToast('Semana trocada por leve. Respeitar o corpo também é treino.', { label: 'Desfazer', run: () => setWeekOverride(t, null) });
              }}
            >
              Trocar por semana leve
            </button>
          )}
          {cyc.overridden && (
            <button class="pill-light" onClick={() => setWeekOverride(t, null)}>
              Trocada (era {cyc.scheduled}) · desfazer
            </button>
          )}
        </div>
      </section>

      {inPeriod && (
        <div class="notice cherry">
          Menstruação{open ? ` · dia ${diffDays(t, open.start) + 1}` : ''}.{' '}
          {cyc.effective === 'S1' ? 'Se quiser, o app sugere a faixa moderada ao começar o treino — a decisão é sua.' : 'Vá no seu ritmo hoje.'}
        </div>
      )}

      {review > 0 && (
        <button class="notice" style={{ textAlign: 'left' }} onClick={() => go('mais', 'revisar')}>
          {review === 1 ? '1 áudio precisa' : `${review} áudios precisam`} de uma conferida rápida. Toque para revisar.
        </button>
      )}
      {pendingAudio > 0 && <div class="notice">{pendingAudio} áudio(s) aguardando internet para virar série. Nada se perde.</div>}

      {/* Próximo treino */}
      {sug && (
        <section class="card stack" aria-label="Próximo treino">
          <div class="eyebrow">{sug.workout.optionalDay ? 'Próximo (opcional)' : 'Próximo treino'}</div>
          <div>
            <div class="h2">{sug.workout.short}</div>
            <div class="small">{sug.workout.name}</div>
          </div>
          <button class="btn btn-primary btn-xl btn-block" onClick={() => begin(sug.workout)}>
            Começar {sug.workout.short}
          </button>
          {sug.alternative && (
            <button class="btn btn-block" onClick={() => begin(sug.alternative!)}>
              Pular o opcional: começar {sug.alternative.short}
            </button>
          )}
          {lazy && nextLeg && (
            <button class="btn btn-soft btn-block" style={{ flexDirection: 'column', gap: 0, padding: '8px 18px' }} onClick={() => begin(lazy, nextLeg.id)}>
              Treino preguiça
              <span style={{ fontSize: '13px', fontWeight: 550 }}>versão curta, no lugar do {nextLeg.short} · conta normalmente</span>
            </button>
          )}
          <button class="link" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Esconder outros treinos' : 'Escolher outro treino'}
          </button>
          {showAll && (
            <div class="stack">
              {plan.value.workouts
                .filter((w) => !w.lazy)
                .map((w) => (
                  <button class="listbtn" onClick={() => begin(w)}>
                    <span>
                      {w.short}
                      <div class="small" style={{ fontWeight: 500 }}>
                        {w.name}
                      </div>
                    </span>
                    <IconChevron class="chev" />
                  </button>
                ))}
            </div>
          )}
        </section>
      )}

      <button class="btn btn-outline btn-block" onClick={() => setLogLater(true)}>
        Lançar treino já feito
      </button>

      {/* Metas do ano */}
      <section class="card stack" aria-label="Metas do ano">
        <div class="between">
          <div class="eyebrow">Metas de {g.year}</div>
          {!g.started && <span class="badge">começa em {g.daysToStart} dias</span>}
        </div>
        <div class="grid2">
          <div class="goal stack" style={{ gap: '6px' }}>
            <div class="small">Musculação</div>
            <div class="value">
              {g.training.done} <span class="of">/ {g.training.goal}</span>
            </div>
            <Meter value={g.training.done} max={g.training.goal} />
          </div>
          <div class="goal stack" style={{ gap: '6px' }}>
            <div class="small">Atividade física</div>
            <div class="value">
              {g.activity.done} <span class="of">/ {g.activity.goal}</span>
            </div>
            <Meter value={g.activity.done} max={g.activity.goal} />
          </div>
        </div>
        {g.started && g.training.done < g.training.goal && (
          <div class="small">
            Para chegar lá: cerca de {String(g.training.perWeek).replace('.', ',')} dias de musculação por semana daqui em diante.
          </div>
        )}
      </section>

      {/* Semana */}
      <section class="card stack" aria-label="Esta semana">
        <div class="between">
          <div class="eyebrow">Esta semana</div>
          <div class="row small">
            <span class="dot t" /> treino <span class="dot c" /> cardio
          </div>
        </div>
        <div class="weekstrip">
          {days.map((d) => (
            <div class={`daycell ${d === t ? 'today' : ''}`}>
              <span>{dayAbbr(d)}</span>
              <span class="num">{d.slice(8)}</span>
              <span class="dots">
                {tDates.has(d) && <span class="dot t" />}
                {cDates.has(d) && <span class="dot c" />}
              </span>
            </div>
          ))}
        </div>
      </section>

      {isSunday && (
        <button
          class="card stack"
          style={{ textAlign: 'left' }}
          onClick={() => {
            reportMode.value = 'semanal';
            go('relatorios');
          }}
        >
          <div class="eyebrow">Domingo</div>
          <div class="h2">Seu relatório da semana está pronto</div>
          <div class="small">Treinos, evolução de carga, cardio e um comentário para a próxima semana. Lembre de lançar o cardio antes.</div>
        </button>
      )}

      {backupDue && (
        <button class="notice" style={{ textAlign: 'left' }} onClick={() => go('mais', 'exportar')}>
          Faz mais de uma semana sem cópia de segurança. Toque para salvar uma no iCloud Drive (1 toque).
        </button>
      )}

      {logLater && <LogLaterSheet defaultWorkout={sug?.workout} nextLegId={nextLeg?.id} onClose={() => setLogLater(false)} />}

      {askMenstrual && (
        <Sheet onClose={() => setAskMenstrual(null)} label="Ajuste por menstruação">
          <div class="h2">Semana pesada + menstruação</div>
          <p class="small" style={{ fontSize: '16px' }}>
            Hoje cai uma semana pesada (S1, {s.weeks.S1.min} a {s.weeks.S1.max}). Quer ajustar para a faixa moderada ({s.weeks.S2.min} a {s.weeks.S2.max} repetições)? A decisão é sua.
          </p>
          <button
            class="btn btn-primary btn-xl btn-block"
            onClick={async () => {
              const a = askMenstrual;
              setAskMenstrual(null);
              await begin(a.workout, a.replaces, 'S2', 'ajustou');
            }}
          >
            Ajustar para {s.weeks.S2.min} a {s.weeks.S2.max}
          </button>
          <button
            class="btn btn-xl btn-block"
            onClick={async () => {
              const a = askMenstrual;
              setAskMenstrual(null);
              await begin(a.workout, a.replaces, 'S1', 'manteve');
            }}
          >
            Manter pesado
          </button>
        </Sheet>
      )}
    </div>
  );
}

/** Lançar depois: treino feito sem o app aberto (esqueceu, ou prefere lançar no fim). */
function LogLaterSheet({ defaultWorkout, nextLegId, onClose }: { defaultWorkout?: Workout; nextLegId?: string; onClose: () => void }) {
  const t = todayIso.value;
  const s = settings.value;
  const workouts = plan.value.workouts;
  const [workoutId, setWorkoutId] = useState(defaultWorkout?.id ?? workouts[0]?.id ?? '');
  const [date, setDate] = useState(t);
  const [dur, setDur] = useState('');
  const workout = workouts.find((w) => w.id === workoutId);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= t ? date : t;
  const cyc = cycleInfo(validDate, s.cycleStart, overrides.value);
  const [type, setType] = useState<WeekType>(cyc.effective);
  const usesCycle = !!workout && hasCycleExercises(workout);
  const effectiveType = usesCycle ? type : cyc.effective;
  const period = isPeriodDay(validDate, periods.value, t);
  const choice = usesCycle && period && cyc.effective === 'S1' ? (effectiveType === 'S1' ? 'manteve' : 'ajustou') : undefined;
  const minutes = (() => {
    const n = parseInt(dur, 10);
    return Number.isFinite(n) && n > 0 && n < 600 ? n : undefined;
  })();
  const opts = () => ({
    date: validDate,
    durationMin: minutes,
    effectiveType,
    menstrualChoice: choice as 'manteve' | 'ajustou' | undefined,
    replaces: workout?.lazy ? nextLegId : undefined,
    manual: true,
  });
  const changeDate = (d: string) => {
    setDate(d);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= t) setType(cycleInfo(d, s.cycleStart, overrides.value).effective);
  };

  return (
    <Sheet onClose={onClose} label="Lançar treino já feito">
      <div class="h2">Lançar treino já feito</div>
      <Field label="Treino">
        <select class="input" value={workoutId} onChange={(e) => setWorkoutId((e.target as HTMLSelectElement).value)}>
          {workouts.map((w) => (
            <option value={w.id}>{w.lazy ? `${w.short} (versão curta)` : w.short}</option>
          ))}
        </select>
      </Field>
      <div class="row wrap" style={{ gap: '8px' }}>
        <button class={`chip ${validDate === t ? 'on' : ''}`} onClick={() => changeDate(t)}>
          Hoje
        </button>
        <button class={`chip ${validDate === addDays(t, -1) ? 'on' : ''}`} onClick={() => changeDate(addDays(t, -1))}>
          Ontem
        </button>
      </div>
      <Field label="Dia">
        <input class="input" type="date" value={date} max={t} onChange={(e) => changeDate((e.target as HTMLInputElement).value)} />
      </Field>
      <Field label="Duração (minutos)" hint="Opcional. Pode copiar do relógio.">
        <input class="input num" type="number" inputMode="numeric" placeholder="ex.: 54" value={dur} onInput={(e) => setDur((e.target as HTMLInputElement).value)} aria-label="Duração em minutos" />
      </Field>
      {usesCycle && (
        <Field label={`Faixa que você fez (semana de ${fmtShort(validDate)}: ${cyc.effective})`}>
          <Seg
            value={type}
            onChange={setType}
            options={(['S1', 'S2', 'S3'] as WeekType[]).map((w) => ({ value: w, label: `${w} · ${s.weeks[w].min}–${s.weeks[w].max}` }))}
          />
        </Field>
      )}
      <button
        class="btn btn-primary btn-xl btn-block"
        disabled={!workout}
        onClick={async () => {
          if (!workout) return;
          await startSession(workout, opts());
          onClose();
          window.scrollTo({ top: 0 });
        }}
      >
        Lançar as séries
      </button>
      <button
        class="btn btn-xl btn-block"
        disabled={!workout}
        onClick={async () => {
          if (!workout) return;
          await logDoneSession(workout, opts());
          onClose();
          const g = goals(data.value, t);
          showToast(g.started && validDate >= `${g.year}-01-01` ? `Treino lançado. Dia ${g.training.done} de ${g.training.goal} na meta de musculação.` : 'Treino lançado.', undefined, 5000);
        }}
      >
        Só marcar como feito
      </button>
      <div class="small">Sem séries, o treino conta para a meta, mas não entra na evolução de carga.</div>
    </Sheet>
  );
}
