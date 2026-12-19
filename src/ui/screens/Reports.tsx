import { useEffect, useState } from 'preact/hooks';
import { localMonthlyComment, localWeeklyComment, monthlySummary, weeklySummary } from '../../logic/comment';
import { addDays, addMonths, dayAbbr, fmtMonth, fmtShort, monthKey, weekStart } from '../../logic/dates';
import { monthlyReport, weeklyReport, type MonthlyReport, type WeeklyReport } from '../../logic/reports';
import { aiErrorText, generateComment } from '../../services/ai';
import { data, reports, saveReport, settings, showToast, todayIso } from '../../store';
import { BarList, ColumnChart, DataTable, LineChart, fmtN } from '../components/charts';
import { Empty, Meter, Seg } from '../components/common';
import { IconBack, IconChevron, IconSpark } from '../icons';
import { reportMode } from '../nav';

export function Reports() {
  const t = todayIso.value;
  const [ws, setWs] = useState(weekStart(t));
  const [month, setMonth] = useState(monthKey(t));
  const mode = reportMode.value;

  return (
    <div class="screen">
      <div>
        <div class="eyebrow">Relatórios</div>
        <h1 class="title">{mode === 'semanal' ? 'Sua semana' : 'Seu mês'}</h1>
      </div>
      <Seg
        value={mode}
        onChange={(v) => (reportMode.value = v)}
        options={[
          { value: 'semanal', label: 'Semanal' },
          { value: 'mensal', label: 'Mensal' },
        ]}
      />
      {mode === 'semanal' ? (
        <>
          <Nav
            label={`${fmtShort(ws)} a ${fmtShort(addDays(ws, 6))}`}
            onPrev={() => setWs(addDays(ws, -7))}
            onNext={() => setWs(addDays(ws, 7))}
            nextDisabled={addDays(ws, 7) > t}
          />
          <Weekly r={weeklyReport(data.value, ws, t)} />
        </>
      ) : (
        <>
          <Nav label={fmtMonth(month)} onPrev={() => setMonth(addMonths(month, -1))} onNext={() => setMonth(addMonths(month, 1))} nextDisabled={addMonths(month, 1) > monthKey(t)} />
          <Monthly r={monthlyReport(data.value, month, t)} />
        </>
      )}
    </div>
  );
}

function Nav(p: { label: string; onPrev: () => void; onNext: () => void; nextDisabled: boolean }) {
  return (
    <div class="between card" style={{ padding: '8px' }}>
      <button class="icon-btn" onClick={p.onPrev} aria-label="Anterior">
        <IconBack />
      </button>
      <b>{p.label}</b>
      <button class="icon-btn" onClick={p.onNext} aria-label="Próximo" disabled={p.nextDisabled} style={{ opacity: p.nextDisabled ? 0.3 : 1 }}>
        <IconChevron />
      </button>
    </div>
  );
}

// ---------- comentário (IA com reserva local) ----------

function CommentCard({ id, local, summary, hasData, auto }: { id: string; local: string; summary: unknown; hasData: boolean; auto: boolean }) {
  const saved = reports.value.find((r) => r.id === id);
  const [busy, setBusy] = useState(false);
  const key = settings.value.claudeKey;

  const generate = async () => {
    if (!key) return showToast('Cadastre a chave da IA em Mais › Comentário por IA.');
    if (!navigator.onLine) return showToast('Sem internet agora; o comentário do app fica valendo.');
    setBusy(true);
    try {
      const text = await generateComment(key, summary);
      await saveReport({ id, comment: text, source: 'ia', generatedAt: Date.now() });
    } catch (e) {
      showToast(await aiErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  // período encerrado: gera automaticamente uma vez, se houver chave e internet
  useEffect(() => {
    if (auto && !saved && key && hasData && navigator.onLine) void generate();
  }, [id]);

  const text = saved?.comment ?? local;
  return (
    <section class="card stack" aria-label="Comentário">
      <div class="between">
        <div class="eyebrow">{saved?.source === 'ia' ? 'Comentário (IA)' : 'Comentário'}</div>
        {key && (
          <button class="link" onClick={generate} disabled={busy}>
            <IconSpark size={16} /> {busy ? 'Escrevendo…' : saved ? 'Gerar outro' : 'Gerar com IA'}
          </button>
        )}
      </div>
      <p class="comment">{busy && !saved ? local : text}</p>
    </section>
  );
}

// ---------- semanal ----------

function Weekly({ r }: { r: WeeklyReport }) {
  const s = settings.value;
  const hasData = r.sessions.length > 0 || r.cardio.minutes > 0;
  const local = localWeeklyComment(r, s);
  return (
    <>
      <CommentCard id={`W-${r.weekStart}${r.ended ? '' : '-parcial'}`} local={local} summary={weeklySummary(r, s)} hasData={hasData} auto={r.ended} />
      <div class="row small" style={{ gap: '6px' }}>
        <span class="badge cherry">
          {r.cycle.effective} · {s.weeks[r.cycle.effective].label}
        </span>
        {r.cycle.overridden && <span class="badge">trocada (era {r.cycle.scheduled})</span>}
        {!r.ended && <span class="badge">semana em andamento</span>}
      </div>
      <div class="tiles">
        <Tile label="Perna" value={r.legDone} of={r.legTarget} />
        <Tile label="Braço" value={r.armDone} of={r.armTarget} note={r.optionalDone ? `inclui ${r.optionalDone} opcional` : undefined} />
        <Tile label="Dias de musculação" value={r.trainingDays} />
        <Tile label="Dias de atividade" value={r.activityDays} />
      </div>

      <section class="card stack" aria-label="Treinos">
        <div class="h2">Treinos</div>
        {r.sessions.length === 0 && <div class="small">Nenhum treino registrado nesta semana.</div>}
        {r.sessions.map((x) => (
          <div class="between">
            <span>
              <b>{x.short}</b>
              <span class="small">
                {' '}
                · {dayAbbr(x.date)} {fmtShort(x.date)}
                {x.lazy ? ' · preguiça' : ''}
                {x.adjusted ? ' · faixa ajustada' : ''}
              </span>
            </span>
            <span class="small num">
              {x.sets ? `${x.sets} ${x.sets === 1 ? 'série' : 'séries'}` : 'sem séries'}
              {x.minutes ? ` · ${x.minutes} min` : ''}
            </span>
          </div>
        ))}
        {(r.legMissing > 0 || r.armMissing > 0) && (
          <div class="small">
            Ficaram de fora: {[r.legMissing && `${r.legMissing} de perna`, r.armMissing && `${r.armMissing} de braço`].filter(Boolean).join(' e ')}. Faz parte.
          </div>
        )}
      </section>

      <section class="card stack" aria-label="Evolução de carga">
        <div class="h2">Evolução de carga</div>
        <div class="small">Melhor série da semana comparada com a última vez no mesmo tipo de semana.</div>
        {r.progress.length === 0 && <div class="small">Sem séries com carga nesta semana.</div>}
        {r.progress.slice(0, 10).map((p) => (
          <div class="between" style={{ alignItems: 'flex-start' }}>
            <div>
              <b>{p.name}</b>
              <div class="small">
                {p.weekType ?? 'faixa fixa'}
                {p.before ? ` · antes ${p.before} (${fmtShort(p.beforeDate!)})` : ' · primeira vez'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div class="num" style={{ fontWeight: 700 }}>
                {p.now}
              </div>
              {p.deltaKg !== undefined && p.deltaKg !== 0 && <span class={`badge ${p.deltaKg > 0 ? 'ok' : ''}`}>{p.deltaKg > 0 ? `+${fmtN(p.deltaKg)}` : fmtN(p.deltaKg)} kg</span>}
              {p.deltaKg === 0 && p.deltaReps ? <span class={`badge ${p.deltaReps > 0 ? 'ok' : ''}`}>{p.deltaReps > 0 ? `+${p.deltaReps}` : p.deltaReps} rep.</span> : null}
              {p.ready && <div class="small" style={{ color: 'var(--cherry-ink)', fontWeight: 600 }}>pronta para subir carga</div>}
            </div>
          </div>
        ))}
      </section>

      <section class="card stack" aria-label="Cardio e ciclo">
        <div class="h2">Cardio e ciclo</div>
        <div class="between">
          <span>Cardio</span>
          <b class="num">
            {r.cardio.minutes} min · {r.cardio.days} {r.cardio.days === 1 ? 'dia' : 'dias'}
            {r.cardio.steps ? ` · ${r.cardio.steps.toLocaleString('pt-BR')} passos` : ''}
          </b>
        </div>
        <div class="between">
          <span>Fase do ciclo</span>
          <b>{r.phases.length ? r.phases.map((p) => `${p.label} (${p.days}d)`).join(', ') : 'sem registro'}</b>
        </div>
        {r.feelingAvg !== undefined && (
          <div class="between">
            <span>Como se sentiu</span>
            <b>{fmtN(r.feelingAvg)} de 5</b>
          </div>
        )}
      </section>
    </>
  );
}

function Tile({ label, value, of, note }: { label: string; value: number; of?: number; note?: string }) {
  return (
    <div class="tile">
      <div class="label">{label}</div>
      <div class="value">
        {value}
        {of !== undefined && <small> / {of}</small>}
      </div>
      {note && <div class="small">{note}</div>}
    </div>
  );
}

// ---------- mensal ----------

function Monthly({ r }: { r: MonthlyReport }) {
  const hasData = r.sessions > 0 || r.cardio.minutes > 0;
  const g = r.goals;
  const phaseItems = r.phasePerf.map((p) => ({ label: p.label, value: p.index, muted: p.sets < 6, note: p.sets ? `poucos dados (${p.sets} séries)` : 'sem dados' }));
  return (
    <>
      <CommentCard id={`M-${r.month}`} local={localMonthlyComment(r)} summary={monthlySummary(r)} hasData={hasData} auto={r.month < monthKey(todayIso.value)} />
      <div class="tiles">
        <Tile label="Treinos" value={r.sessions} note={r.lazySessions ? `${r.lazySessions} preguiça` : undefined} />
        <Tile label="Dias de musculação" value={r.trainingDays} />
        <Tile label="Dias de atividade" value={r.activityDays} />
        <Tile label="Cardio (min)" value={r.cardio.minutes} />
      </div>

      <section class="card stack" aria-label="Metas">
        <div class="h2">Metas de {g.year}</div>
        {!g.started && <div class="small">A contagem começa em 01/01/{g.year}.</div>}
        <GoalRow label="Musculação" p={g.training} />
        <GoalRow label="Atividade física" p={g.activity} />
      </section>

      <section class="card stack" aria-label="Frequência">
        <div class="h2">Treinos por semana</div>
        {hasData ? (
          <>
            <ColumnChart points={r.weeks.map((w) => ({ label: fmtShort(w.weekStart), value: w.sessions, tip: `semana de ${fmtShort(w.weekStart)}` }))} unit=" treinos" />
            <DataTable head={['Semana', 'Treinos', 'Cardio (min)']} rows={r.weeks.map((w) => [fmtShort(w.weekStart), w.sessions, w.cardio])} />
          </>
        ) : (
          <Empty>Sem treinos neste mês.</Empty>
        )}
      </section>

      {r.cardio.minutes > 0 && (
        <section class="card stack" aria-label="Cardio">
          <div class="h2">Cardio por semana</div>
          <ColumnChart points={r.weeks.map((w) => ({ label: fmtShort(w.weekStart), value: w.cardio, tip: `semana de ${fmtShort(w.weekStart)}` }))} unit=" min" />
        </section>
      )}

      <section class="card stack" aria-label="Tendência de carga">
        <div class="h2">Tendência por exercício</div>
        <div class="small">Força estimada (carga equivalente a 1 repetição), que permite comparar semanas pesadas e leves.</div>
        {r.trends.length === 0 && <Empty>Sem séries com carga neste mês.</Empty>}
        {r.trends.slice(0, 12).map((tr) => (
          <div class="stack" style={{ gap: '4px', paddingTop: '6px', borderTop: '1px solid var(--line)' }}>
            <div class="between">
              <b>{tr.name}</b>
              {tr.changePct !== undefined && <span class={`badge ${tr.changePct > 0 ? 'ok' : ''}`}>{tr.changePct > 0 ? '+' : ''}{fmtN(tr.changePct)}%</span>}
            </div>
            {tr.points.length < 2 ? (
              <p class="small muted">
                Um registro até agora ({fmtShort(tr.points[0].date)}: {tr.points[0].label}). A linha aparece a partir do segundo treino.
              </p>
            ) : (
              <>
                <LineChart points={tr.points.map((p) => ({ label: fmtShort(p.date), value: p.value, tip: `${fmtShort(p.date)} · ${p.label}` }))} height={90} unit=" kg" />
                <DataTable head={['Data', 'Melhor série', 'Força est.']} rows={tr.points.map((p) => [fmtShort(p.date), p.label, p.value])} />
              </>
            )}
          </div>
        ))}
      </section>

      <section class="card stack" aria-label="Desempenho por fase do ciclo">
        <div class="h2">Desempenho × fase do ciclo</div>
        <div class="small">
          Últimos 90 dias ({fmtShort(r.phaseWindow.from)} a {fmtShort(r.phaseWindow.to)}). 100% = sua média em cada exercício.
        </div>
        {phaseItems.some((p) => !p.muted) ? <BarList items={phaseItems} /> : <Empty>Ainda há poucos dados. Com alguns ciclos registrados, aparece aqui se você rende diferente em cada fase.</Empty>}
      </section>
    </>
  );
}

function GoalRow({ label, p }: { label: string; p: MonthlyReport['goals']['training'] }) {
  return (
    <div class="stack" style={{ gap: '6px' }}>
      <div class="between">
        <span>{label}</span>
        <b class="num">
          {p.done} / {p.goal}
        </b>
      </div>
      <Meter value={p.done} max={p.goal} />
      {p.done < p.goal && p.perWeek > 0 && <div class="small">Ritmo para chegar lá: {fmtN(p.perWeek)} por semana.</div>}
    </div>
  );
}
