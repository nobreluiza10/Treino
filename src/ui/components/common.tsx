import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { audioBlob, showToast, toast } from '../../store';
import { addRest, rest, stopRest, tick } from '../../services/timer';
import { IconMinus, IconPlay, IconPlus, IconStop } from '../icons';

// ---------- Stepper: − número + (toque no número para digitar) ----------

export function Stepper(props: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  step: number;
  min?: number;
  max?: number;
  unit: string;
  decimal?: boolean;
  label?: string;
}) {
  const { value, onChange, step, min = 0, max = 999, unit, decimal } = props;
  const [text, setText] = useState(value === undefined ? '' : fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value === undefined ? '' : fmt(value));
  }, [value]);
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  const bump = (d: number) => onChange(clamp((value ?? 0) + d));
  return (
    <div class="stepper" role="group" aria-label={props.label ?? unit}>
      <button class="step" type="button" aria-label={`menos ${step}`} onClick={() => bump(-step)}>
        <IconMinus size={26} />
      </button>
      <div class="center">
        <input
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={text}
          placeholder="–"
          aria-label={props.label ?? unit}
          onFocus={(e) => {
            focused.current = true;
            (e.target as HTMLInputElement).select();
          }}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
          onBlur={() => {
            focused.current = false;
            const t = text.replace(',', '.').trim();
            if (t === '') return onChange(undefined);
            const n = Number(t);
            if (Number.isFinite(n)) onChange(clamp(n));
            else setText(value === undefined ? '' : fmt(value));
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <div class="unit">{unit}</div>
      </div>
      <button class="step" type="button" aria-label={`mais ${step}`} onClick={() => bump(step)}>
        <IconPlus size={26} />
      </button>
    </div>
  );
}

function fmt(n: number) {
  return String(n).replace('.', ',');
}

// ---------- Folha inferior (modal) ----------

export function Sheet(props: { onClose: () => void; children: ComponentChildren; label?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div class="backdrop" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={props.label}>
        <div class="grip" />
        {props.children}
      </div>
    </div>
  );
}

export function Meter({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div class="meter" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label class="toggle">
      <span>
        {props.label}
        {props.hint && <div class="small">{props.hint}</div>}
      </span>
      <input type="checkbox" role="switch" checked={props.checked} onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)} />
    </label>
  );
}

export function Field(props: { label: string; children: ComponentChildren; hint?: string }) {
  return (
    <label class="field">
      <span>{props.label}</span>
      {props.children}
      {props.hint && <div class="small">{props.hint}</div>}
    </label>
  );
}

export function Seg<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="seg" role="tablist">
      {props.options.map((o) => (
        <button type="button" role="tab" aria-selected={o.value === props.value} class={o.value === props.value ? 'on' : ''} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Tocar áudio gravado ----------

let currentAudio: HTMLAudioElement | null = null;

export function PlayAudio({ id, label = 'Ouvir' }: { id: string; label?: string }) {
  const [playing, setPlaying] = useState(false);
  const play = async () => {
    if (playing && currentAudio) {
      currentAudio.pause();
      setPlaying(false);
      return;
    }
    const blob = await audioBlob(id);
    if (!blob) return showToast('Áudio não encontrado neste aparelho.');
    currentAudio?.pause();
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    currentAudio = a;
    a.onended = () => {
      setPlaying(false);
      URL.revokeObjectURL(url);
    };
    setPlaying(true);
    a.play().catch(() => setPlaying(false));
  };
  return (
    <button type="button" class="btn btn-sm btn-outline" onClick={play} aria-label={playing ? 'Parar áudio' : 'Ouvir áudio'}>
      {playing ? <IconStop size={18} /> : <IconPlay size={18} />} {playing ? 'Parar' : label}
    </button>
  );
}

// ---------- Aviso rápido ----------

export function ToastView() {
  const t = toast.value;
  if (!t) return null;
  return (
    <div class="toast" role="status" key={t.id}>
      <span>{t.text}</span>
      {t.action && (
        <button
          onClick={() => {
            t.action!.run();
            toast.value = null;
          }}
        >
          {t.action.label}
        </button>
      )}
    </div>
  );
}

// ---------- Timer de descanso ----------

/** Conteúdo do timer (usado na barra do treino e, fora dele, flutuando). */
export function TimerInline() {
  const r = rest.value;
  if (!r) return null;
  const left = Math.max(0, Math.ceil((r.endsAt - tick.value) / 1000));
  const pct = r.done ? 100 : Math.min(100, ((r.total - left) / r.total) * 100);
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div class={`timer-inner ${r.done ? 'done' : ''}`} aria-live="polite">
      <div style={{ flex: 1, minWidth: 0 }}>
        <div class="tlabel">{r.done ? 'Descanso concluído' : r.label}</div>
        <div class="clock">{r.done ? 'Bora!' : `${mm}:${ss}`}</div>
        {!r.done && (
          <div class="bar">
            <span style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <button class="tbtn" onClick={() => addRest(30)} aria-label="Mais 30 segundos">
        +30
      </button>
      <button class="tbtn" onClick={() => stopRest()} aria-label="Encerrar descanso">
        OK
      </button>
    </div>
  );
}

export function TimerBar() {
  if (!rest.value) return null;
  return (
    <div class="timer-float">
      <TimerInline />
    </div>
  );
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <div class="card soft small" style={{ textAlign: 'center', padding: '22px 16px' }}>{children}</div>;
}
