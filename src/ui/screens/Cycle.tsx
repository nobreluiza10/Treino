import { useState } from 'preact/hooks';
import { addDays, diffDays, fmtShort } from '../../logic/dates';
import { FEELINGS, PHASE_LABEL, avgCycleLength, nextPeriodEstimate, openPeriod, periodEnd, phaseOf } from '../../logic/menstrual';
import { deletePeriod, feelings, newId, periods, saveFeeling, savePeriod, showToast, todayIso } from '../../store';
import type { PeriodLog } from '../../types';
import { Sheet } from '../components/common';
import { IconEdit } from '../icons';

const PHASE_HINT: Record<string, string> = {
  menstrual: 'Dias de menstruação. Em semana pesada, o app sugere a faixa moderada — a decisão é sua.',
  folicular: 'Depois da menstruação. Fase estimada.',
  ovulatoria: 'Por volta da ovulação. Fase estimada.',
  lutea: 'Antes da próxima menstruação. Fase estimada.',
};

export function Cycle() {
  const t = todayIso.value;
  const logs = periods.value;
  const open = openPeriod(logs, t);
  const phase = phaseOf(t, logs, t);
  const next = nextPeriodEstimate(logs);
  const todayFeel = feelings.value.find((f) => f.date === t);
  const [note, setNote] = useState(todayFeel?.note ?? '');
  const [editing, setEditing] = useState<PeriodLog | null>(null);
  const [startDate, setStartDate] = useState(t);

  const sortedLogs = [...logs].sort((a, b) => b.start.localeCompare(a.start));

  return (
    <div class="screen">
      <div>
        <div class="eyebrow">Ciclo menstrual</div>
        <h1 class="title">{open ? `Menstruação · dia ${diffDays(t, open.start) + 1}` : phase ? `Fase ${PHASE_LABEL[phase].toLowerCase()}` : 'Seu ciclo'}</h1>
        {phase && <p class="small" style={{ marginTop: '4px' }}>{PHASE_HINT[phase]}</p>}
      </div>

      <section class="card stack">
        {open ? (
          <>
            <div class="small">Começou em {fmtShort(open.start)}.</div>
            <button
              class="btn btn-primary btn-xl btn-block"
              onClick={async () => {
                await savePeriod({ ...open, end: t });
                showToast('Fim da menstruação registrado.');
              }}
            >
              Terminou hoje
            </button>
            <button
              class="btn btn-block"
              onClick={async () => {
                await savePeriod({ ...open, end: diffDays(t, open.start) >= 1 ? addDays(t, -1) : t });
                showToast('Fim registrado como ontem.');
              }}
            >
              Terminou ontem
            </button>
          </>
        ) : (
          <>
            <label class="field">
              <span>Data de início</span>
              <input class="input" type="date" value={startDate} max={t} onChange={(e) => setStartDate((e.target as HTMLInputElement).value || t)} />
            </label>
            <button
              class="btn btn-primary btn-xl btn-block"
              onClick={async () => {
                await savePeriod({ id: newId(), start: startDate });
                showToast(startDate === t ? 'Início registrado. Cuide-se hoje.' : `Início registrado em ${fmtShort(startDate)}.`);
              }}
            >
              {startDate === t ? 'Menstruação começou hoje' : `Começou em ${fmtShort(startDate)}`}
            </button>
          </>
        )}
        {next && !open && (
          <div class="small">
            Próxima prevista para por volta de {fmtShort(next)} (ciclo médio de {avgCycleLength(logs)} dias).
          </div>
        )}
      </section>

      <section class="card stack" aria-label="Como você está hoje">
        <div class="h2">Como você está hoje?</div>
        <div class="feel">
          {FEELINGS.map((label, i) => (
            <button class={todayFeel?.level === i + 1 ? 'on' : ''} onClick={() => saveFeeling({ date: t, level: i + 1, note: note || undefined })} aria-pressed={todayFeel?.level === i + 1}>
              <span class="lvl">{i + 1}</span>
              {label}
            </button>
          ))}
        </div>
        <label class="field">
          <span>Observação (opcional)</span>
          <textarea
            class="input"
            value={note}
            placeholder="Ex.: cólica, pouca energia, dormi mal…"
            onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)}
            onBlur={() => todayFeel && saveFeeling({ ...todayFeel, note: note || undefined })}
          />
        </label>
        {!todayFeel && note && <div class="small">Escolha um número acima para salvar a observação.</div>}
      </section>

      <section class="stack" aria-label="Histórico">
        <div class="eyebrow">Histórico</div>
        {sortedLogs.length === 0 && <div class="card soft small">Ainda sem registros. Com alguns ciclos, o relatório mostra se você rende diferente em cada fase.</div>}
        {sortedLogs.map((l) => {
          const end = periodEnd(l, t);
          const days = diffDays(end, l.start) + 1;
          return (
            <div class="card between" style={{ padding: '12px 14px' }}>
              <div>
                <b>
                  {fmtShort(l.start)} a {fmtShort(end)}
                </b>
                <div class="small">
                  {days} dias{!l.end ? ' (fim não informado)' : ''}
                </div>
              </div>
              <button class="icon-btn" onClick={() => setEditing(l)} aria-label="Editar registro">
                <IconEdit />
              </button>
            </div>
          );
        })}
      </section>
      <p class="small muted">
        As fases são estimadas a partir das datas informadas (ovulação ~14 dias antes da próxima menstruação). Servem para ver tendências no seu desempenho, não como orientação médica.
      </p>

      {editing && <EditPeriod log={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditPeriod({ log, onClose }: { log: PeriodLog; onClose: () => void }) {
  const [start, setStart] = useState(log.start);
  const [end, setEnd] = useState(log.end ?? '');
  return (
    <Sheet onClose={onClose} label="Editar menstruação">
      <div class="h2">Editar registro</div>
      <label class="field">
        <span>Início</span>
        <input class="input" type="date" value={start} onChange={(e) => setStart((e.target as HTMLInputElement).value)} />
      </label>
      <label class="field">
        <span>Fim</span>
        <input class="input" type="date" value={end} min={start} onChange={(e) => setEnd((e.target as HTMLInputElement).value)} />
      </label>
      <button
        class="btn btn-primary btn-xl btn-block"
        disabled={!start || (!!end && end < start)}
        onClick={async () => {
          await savePeriod({ ...log, start, end: end || undefined });
          onClose();
        }}
      >
        Salvar
      </button>
      <button
        class="btn btn-block"
        onClick={async () => {
          await deletePeriod(log.id);
          onClose();
        }}
      >
        Apagar registro
      </button>
    </Sheet>
  );
}
