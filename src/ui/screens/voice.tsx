import { useEffect, useRef, useState } from 'preact/hooks';
import { fmtSet } from '../../logic/progression';
import { parseVoice } from '../../logic/voice';
import { applySegments, processClip, transcribeOnly, voiceCandidates } from '../../services/audioQueue';
import { canRecord, cancelRecording, startRecording, stopRecording } from '../../services/recorder';
import { transcribeConfigured } from '../../services/transcribe';
import { rest, startRest, unlockAudio } from '../../services/timer';
import { audios, deleteAudio, deleteSets, newId, patchAudio, saveAudio, sessions, settings, showToast, type AudioMeta } from '../../store';
import type { Session } from '../../types';
import { PlayAudio, Sheet, Stepper, TimerInline } from '../components/common';
import { IconMic, IconStop } from '../icons';
import { go } from '../nav';

const MAX_MS = 12000;

/** Botão grande de microfone: toque para falar, toque para parar. */
export function MicButton({ session, blockId, exerciseId, restSec, hint }: { session: Session; blockId: string; exerciseId: string; restSec: number; hint: string }) {
  const [state, setState] = useState<'idle' | 'rec' | 'busy'>('idle');
  const [review, setReview] = useState<string | null>(null);
  const autoStop = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ctx = useRef({ blockId, exerciseId });
  ctx.current = { blockId, exerciseId };

  useEffect(() => () => {
    clearTimeout(autoStop.current);
    cancelRecording();
  }, []);

  if (!canRecord())
    return rest.value ? (
      <div class="dock">
        <div class="left">
          <TimerInline />
        </div>
      </div>
    ) : null;

  const finish = async () => {
    clearTimeout(autoStop.current);
    setState('busy');
    try {
      const { blob, mime, durationMs } = await stopRecording();
      if (durationMs < 400 || blob.size < 500) {
        setState('idle');
        return showToast('Áudio curto demais. Toque, fale e toque de novo.');
      }
      const id = newId();
      // 1) grava o áudio no aparelho antes de qualquer coisa
      await saveAudio({ id, sessionId: session.id, blockId: ctx.current.blockId, exerciseId: ctx.current.exerciseId, createdAt: Date.now(), mime, data: await blob.arrayBuffer(), durationMs, status: 'pendente' });
      // 2) tenta transcrever e preencher
      const out = await processClip(id);
      if (out.status === 'aplicado' && out.sets?.length) {
        const created = out.sets;
        const txt = created.map((c) => `${c.exerciseName}: ${fmtSet(c)}`).join(' · ');
        showToast(`Salvo: ${txt}`, {
          label: 'Desfazer',
          run: async () => {
            await deleteSets(created.map((c) => c.id));
            await patchAudio(id, { status: 'revisar', setIds: [] });
          },
        }, 6000);
        startRest(restSec, 'Descanso');
      } else if (out.status === 'revisar') {
        setReview(id);
      } else if (out.status === 'pendente') {
        showToast(transcribeConfigured(settings.value) ? 'Sem internet agora: o áudio ficou salvo e vira série quando a conexão voltar.' : 'Áudio salvo.');
      } else {
        showToast(out.error ?? 'Não consegui processar o áudio.');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Falha ao gravar.');
    } finally {
      setState('idle');
    }
  };

  const onTap = async () => {
    if (state === 'busy') return;
    if (state === 'rec') return finish();
    unlockAudio();
    try {
      await startRecording();
      setState('rec');
      autoStop.current = setTimeout(finish, MAX_MS);
    } catch {
      showToast('Não consegui acessar o microfone. Permita o microfone para este app nos Ajustes do iPhone.');
    }
  };

  return (
    <div class="dock">
      <div class="left">
        {state === 'rec' ? (
          <div class="status">Ouvindo… toque para parar</div>
        ) : state === 'busy' ? (
          <div class="status">Entendendo…</div>
        ) : rest.value ? (
          <TimerInline />
        ) : (
          <div class="hint">
            Toque no microfone e fale:
            <br />
            <b>“{hint}”</b>
          </div>
        )}
      </div>
      <button class={`mic ${state === 'rec' ? 'rec' : state === 'busy' ? 'busy' : ''}`} onClick={onTap} aria-label={state === 'rec' ? 'Parar gravação' : 'Registrar série por voz'}>
        {state === 'rec' ? <IconStop size={28} /> : <IconMic size={32} />}
      </button>
      {review && <ReviewSheet clipId={review} onClose={() => setReview(null)} />}
    </div>
  );
}

/** Mostra o que foi transcrito para corrigir com um toque. */
export function ReviewSheet({ clipId, onClose }: { clipId: string; onClose: () => void }) {
  const clip = audios.value.find((a) => a.id === clipId);
  const session = clip && sessions.value.find((s) => s.id === clip.sessionId);
  if (!clip || !session) return null;
  // recria o formulário quando a transcrição chega (ex.: depois de "Tentar de novo")
  return <ReviewInner key={clip.transcript ?? 'sem-texto'} clip={clip} session={session} onClose={onClose} />;
}

function ReviewInner({ clip, session, onClose }: { clip: AudioMeta; session: Session; onClose: () => void }) {
  const cands = voiceCandidates(session, clip.blockId);
  const parsed = clip.transcript ? parseVoice(clip.transcript, cands, clip.exerciseId) : null;
  const first = parsed?.segments[0];
  const [exId, setExId] = useState(first?.exerciseId ?? clip.exerciseId);
  const measure = cands.find((c) => c.id === exId)?.measure ?? 'reps';
  const [reps, setReps] = useState(first?.reps);
  const [secs, setSecs] = useState(first?.seconds);
  const [load, setLoad] = useState(first?.load);
  const ok = measure === 'time' ? (secs ?? 0) > 0 : (reps ?? 0) > 0;
  const [retrying, setRetrying] = useState(false);

  return (
    <Sheet onClose={onClose} label="Conferir áudio">
      <div class="h2">Confere para mim?</div>
      {clip.transcript ? (
        <div class="ref">
          <div class="small">Entendi assim:</div>
          <b>“{clip.transcript}”</b>
        </div>
      ) : (
        <div class="stack" style={{ gap: '8px' }}>
          <div class="notice">{clip.error ?? 'Ainda não transcrito.'} Ouça e preencha abaixo.</div>
          {!transcribeConfigured(settings.value) ? (
            <button
              class="btn btn-block btn-outline"
              onClick={() => {
                onClose();
                go('mais', 'audio');
              }}
            >
              Configurar a transcrição
            </button>
          ) : (
            <button
              class="btn btn-block btn-outline"
              disabled={retrying}
              onClick={async () => {
                setRetrying(true);
                const r = await transcribeOnly(clip.id);
                setRetrying(false);
                if (!r.ok && r.error) showToast(r.error);
              }}
            >
              {retrying ? 'Transcrevendo…' : 'Tentar transcrever de novo'}
            </button>
          )}
        </div>
      )}
      <PlayAudio id={clip.id} label="Ouvir o que falei" />
      <label class="field">
        <span>Exercício</span>
        <select class="input" value={exId} onChange={(e) => setExId((e.target as HTMLSelectElement).value)}>
          {cands.map((c) => (
            <option value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>
      {measure === 'time' ? (
        <Stepper label="Segundos" value={secs} onChange={setSecs} step={5} unit="segundos" max={900} />
      ) : (
        <Stepper label="Repetições" value={reps} onChange={setReps} step={1} unit="repetições" max={60} />
      )}
      <Stepper label="Carga" value={load} onChange={setLoad} step={1} unit="kg" decimal max={400} />
      <button
        class="btn btn-primary btn-xl btn-block"
        disabled={!ok}
        onClick={async () => {
          const created = await applySegments(session, clip.blockId, [{ exerciseId: exId, reps: measure === 'time' ? undefined : reps, seconds: measure === 'time' ? secs : undefined, load }], {
            audioId: clip.id,
            transcript: clip.transcript,
          });
          await patchAudio(clip.id, { status: 'aplicado', setIds: created.map((c) => c.id), error: undefined });
          showToast(created.length ? `Salvo: ${created[0].exerciseName} ${fmtSet(created[0])}` : 'Não encontrei esse exercício no treino.');
          onClose();
        }}
      >
        Salvar série
      </button>
      <button
        class="btn btn-block"
        onClick={async () => {
          await deleteAudio(clip.id);
          onClose();
          showToast('Áudio descartado.');
        }}
      >
        Descartar áudio
      </button>
    </Sheet>
  );
}
