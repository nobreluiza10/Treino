import { signal } from '@preact/signals';

// Timer de descanso + tela acesa durante o treino.
// Observação: com o iPhone bloqueado, web apps não tocam alarme; por isso
// mantemos a tela acesa enquanto há um treino em andamento.

export interface Rest {
  endsAt: number;
  total: number;
  label: string;
  done?: boolean;
}

export const rest = signal<Rest | null>(null);
export const tick = signal(Date.now());

let interval: ReturnType<typeof setInterval> | undefined;
let ctx: AudioContext | null = null;
let soundOn = true;

export function setSound(on: boolean) {
  soundOn = on;
}

/** Precisa ser chamado num toque do usuário para o som funcionar no iPhone. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* sem áudio */
  }
}

function beep(times = 3) {
  if (!soundOn || !ctx) return;
  const t0 = ctx.currentTime;
  for (let i = 0; i < times; i++) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = i === times - 1 ? 1175 : 880;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.35);
    g.gain.exponentialRampToValueAtTime(0.4, t0 + i * 0.35 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.35 + 0.25);
    o.connect(g).connect(ctx.destination);
    o.start(t0 + i * 0.35);
    o.stop(t0 + i * 0.35 + 0.3);
  }
  navigator.vibrate?.([200, 100, 200]);
}

function loop() {
  clearInterval(interval);
  interval = setInterval(() => {
    tick.value = Date.now();
    const r = rest.value;
    if (r && !r.done && Date.now() >= r.endsAt) {
      rest.value = { ...r, done: true };
      beep();
      setTimeout(() => {
        if (rest.value?.done && rest.value.endsAt === r.endsAt) stopRest();
      }, 8000);
    }
  }, 250);
}

let restEnabled = true;
/** Desliga o descanso automático (ajuste da usuária ou treino lançado depois). */
export function setRestEnabled(on: boolean) {
  restEnabled = on;
  if (!on) stopRest();
}

export function startRest(seconds: number, label: string) {
  if (!restEnabled) return;
  unlockAudio();
  rest.value = { endsAt: Date.now() + seconds * 1000, total: seconds, label };
  tick.value = Date.now();
  loop();
}

export function addRest(seconds: number) {
  const r = rest.value;
  if (!r) return;
  const base = r.done ? Date.now() : r.endsAt;
  rest.value = { ...r, endsAt: Math.max(Date.now() + 5000, base + seconds * 1000), total: r.total + seconds, done: false };
}

export function stopRest() {
  rest.value = null;
  clearInterval(interval);
}

// ---------- tela acesa ----------

let lock: WakeLockSentinel | null = null;
let wantLock = false;

export async function keepAwake(on: boolean) {
  wantLock = on;
  try {
    if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => (lock = null));
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    /* sem suporte: segue normal */
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && wantLock) void keepAwake(true);
  });
}
