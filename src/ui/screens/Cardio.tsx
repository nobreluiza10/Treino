import { useState } from 'preact/hooks';
import { addDays, dayAbbr, fmtShort, weekDays, weekStart } from '../../logic/dates';
import { cardio, saveCardio, todayIso } from '../../store';
import { Stepper } from '../components/common';
import { IconBack, IconChevron } from '../icons';

export function Cardio() {
  const t = todayIso.value;
  const [ws, setWs] = useState(weekStart(t));
  const days = weekDays(ws);
  const byDate = new Map(cardio.value.map((c) => [c.date, c]));
  const week = days.map((d) => byDate.get(d));
  const total = week.reduce((a, c) => a + (c?.minutes ?? 0), 0);
  const nDays = week.filter((c) => (c?.minutes ?? 0) > 0).length;
  const steps = week.reduce((a, c) => a + (c?.steps ?? 0), 0);

  return (
    <div class="screen">
      <div>
        <div class="eyebrow">Cardio</div>
        <h1 class="title">Lançamento da semana</h1>
        <p class="small" style={{ marginTop: '4px' }}>
          Minutos de cardio por dia e, se quiser, os passos. Cada dia com cardio conta para a meta de atividade física.
        </p>
      </div>

      <div class="between card" style={{ padding: '8px' }}>
        <button class="icon-btn" onClick={() => setWs(addDays(ws, -7))} aria-label="Semana anterior">
          <IconBack />
        </button>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700 }}>
            {fmtShort(days[0])} a {fmtShort(days[6])}
          </div>
          <div class="small num">
            {total} min · {nDays} {nDays === 1 ? 'dia' : 'dias'}
            {steps ? ` · ${steps.toLocaleString('pt-BR')} passos` : ''}
          </div>
        </div>
        <button class="icon-btn" onClick={() => setWs(addDays(ws, 7))} aria-label="Próxima semana" disabled={addDays(ws, 7) > t}>
          <IconChevron />
        </button>
      </div>

      {days.map((d) => {
        const c = byDate.get(d);
        const future = d > t;
        return (
          <div class="card stack" style={{ opacity: future ? 0.5 : 1, gap: '8px' }}>
            <div class="between">
              <b>
                {dayAbbr(d)} · {fmtShort(d)}
                {d === t ? ' (hoje)' : ''}
              </b>
              {(c?.minutes ?? 0) > 0 && <span class="badge ok">conta como atividade</span>}
            </div>
            <Stepper
              label={`Minutos de cardio em ${fmtShort(d)}`}
              value={c?.minutes}
              onChange={(v) => saveCardio({ date: d, minutes: v ?? 0, steps: c?.steps, note: c?.note })}
              step={5}
              unit="minutos"
              max={600}
            />
            <label class="field">
              <span>Passos (opcional)</span>
              <input
                class="input num"
                inputMode="numeric"
                value={c?.steps ?? ''}
                placeholder="–"
                onChange={(e) => {
                  const raw = (e.target as HTMLInputElement).value.replace(/\D/g, '');
                  void saveCardio({ date: d, minutes: c?.minutes ?? 0, steps: raw ? Number(raw) : undefined, note: c?.note });
                }}
              />
            </label>
          </div>
        );
      })}
      <p class="small muted">
        Os números vêm do seu widget: o app não lê o Apple Saúde sozinho (limitação de web apps no iPhone).
      </p>
    </div>
  );
}
