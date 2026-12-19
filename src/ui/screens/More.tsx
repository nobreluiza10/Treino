import { useState } from 'preact/hooks';
import { DEFAULT_WEEKS, fmtRest } from '../../logic/cycle';
import { fmtLong, fmtShort } from '../../logic/dates';
import { fmtSet } from '../../logic/progression';
import { aiErrorText, generateComment } from '../../services/ai';
import { cardioCsv, cycleCsv, doBackup, restoreBackup, sessionsCsv, setsCsv, shareFile } from '../../services/exporter';
import { sessionMinutes } from '../../logic/session';
import { transcribeOnly, untranscribed } from '../../services/audioQueue';
import { testTranscription } from '../../services/transcribe';
import { audios, deleteSession, persisted, sessions, sets, settings, showToast, todayIso, updateSession, updateSettings } from '../../store';
import type { Session, Settings, SetLog, WeekType } from '../../types';
import { PlayAudio, Field, Toggle } from '../components/common';
import { IconBack, IconChevron, IconMic } from '../icons';
import { moreRoute } from '../nav';
import { EditSetSheet } from './blocks';
import { PlanEditor, WorkoutEditor } from './PlanEditor';
import { ReviewSheet } from './voice';

export function More() {
  const r = moreRoute.value;
  if (r === 'plano') return <PlanEditor />;
  if (r.startsWith('treino:')) return <WorkoutEditor id={r.slice(7)} />;
  if (r === 'historico') return <History />;
  if (r.startsWith('sessao:')) return <SessionDetail id={r.slice(7)} />;
  if (r === 'ciclo') return <CycleSettings />;
  if (r === 'metas') return <GoalSettings />;
  if (r === 'audio') return <AudioSettings />;
  if (r === 'ia') return <AiSettings />;
  if (r === 'exportar') return <ExportPage />;
  if (r === 'instalar') return <InstallPage />;
  if (r === 'revisar') return <ReviewPage />;
  return <Menu />;
}

export function SubHeader({ title, back = 'menu' }: { title: string; back?: string }) {
  return (
    <div class="row" style={{ gap: '4px', marginLeft: '-8px' }}>
      <button class="icon-btn" onClick={() => (moreRoute.value = back)} aria-label="Voltar">
        <IconBack />
      </button>
      <h1 class="h2">{title}</h1>
    </div>
  );
}

function Item({ label, hint, to }: { label: string; hint?: string; to: string }) {
  return (
    <button class="listbtn" onClick={() => ((moreRoute.value = to), window.scrollTo({ top: 0 }))}>
      <span>
        {label}
        {hint && (
          <div class="small" style={{ fontWeight: 500 }}>
            {hint}
          </div>
        )}
      </span>
      <IconChevron class="chev" />
    </button>
  );
}

function Menu() {
  const s = settings.value;
  const review = audios.value.filter((a) => a.status === 'revisar').length;
  return (
    <div class="screen">
      <div>
        <div class="eyebrow">Mais</div>
        <h1 class="title">Ajustes e dados</h1>
      </div>
      {review > 0 && <Item label={`Revisar áudios (${review})`} hint="Áudios que o app não entendeu sozinho" to="revisar" />}
      <div class="eyebrow">Treino</div>
      <Item label="Editar treino" hint="Exercícios, séries, faixas, bi-sets e abdominais" to="plano" />
      <Item label="Histórico" hint="Todos os treinos, séries e áudios" to="historico" />
      <Item label="Ciclo de 3 semanas" hint={`Início em ${fmtShort(s.cycleStart)}/${s.cycleStart.slice(0, 4)} · faixas e descansos`} to="ciclo" />
      <Item label="Metas" hint={`${s.goalTraining} dias de musculação · ${s.goalActivity} de atividade em ${s.goalYear}`} to="metas" />
      <div class="eyebrow">Inteligência</div>
      <Item label="Transcrição de áudio" hint={s.transcribeKey ? 'Configurada' : 'Falta a chave do serviço'} to="audio" />
      <Item label="Comentário por IA" hint={s.claudeKey ? 'Configurado' : 'Opcional: sem chave, o app escreve o comentário'} to="ia" />
      <div class="eyebrow">Dados</div>
      <Item label="Exportar e backup" hint="Planilha (CSV), cópia de segurança e restauração" to="exportar" />
      <Item label="Instalar no iPhone" hint="Como deixar o app na tela de início" to="instalar" />
      <p class="small muted">
        Dados salvos neste aparelho{persisted.value ? ' (armazenamento protegido)' : ''}. Funciona sem internet.
      </p>
    </div>
  );
}

// ---------- histórico ----------

function History() {
  const list = [...sessions.value].sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
  const count = (id: string) => sets.value.filter((x) => x.sessionId === id && !x.warmup).length;
  return (
    <div class="screen">
      <SubHeader title="Histórico" />
      {list.length === 0 && <div class="card soft small">Nenhum treino ainda. O primeiro fica registrado aqui.</div>}
      {list.map((s) => (
        <button class="listbtn" onClick={() => (moreRoute.value = `sessao:${s.id}`)}>
          <span>
            {s.workoutShort} <span class="badge cherry">{s.effectiveType}</span>
            <div class="small" style={{ fontWeight: 500 }}>
              {fmtLong(s.date)} · {count(s.id) ? `${count(s.id)} ${count(s.id) === 1 ? 'série' : 'séries'}` : 'sem séries'}
              {sessionMinutes(s) ? ` · ${sessionMinutes(s)} min` : ''}
              {s.lazy ? ' · preguiça' : ''}
              {!s.finishedAt ? ' · em andamento' : ''}
            </div>
          </span>
          <IconChevron class="chev" />
        </button>
      ))}
    </div>
  );
}

function SessionDetail({ id }: { id: string }) {
  const s = sessions.value.find((x) => x.id === id);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [confirm, setConfirm] = useState(false);
  if (!s) return <History />;
  const own = sets.value.filter((x) => x.sessionId === id).sort((a, b) => a.createdAt - b.createdAt);
  const byEx = new Map<string, SetLog[]>();
  for (const x of own) byEx.set(x.exerciseName, [...(byEx.get(x.exerciseName) ?? []), x]);
  return (
    <div class="screen">
      <SubHeader title={`${s.workoutShort} · ${fmtShort(s.date)}`} back="historico" />
      <div class="row small wrap" style={{ gap: '6px' }}>
        <span class="badge cherry">
          {s.effectiveType} · {settings.value.weeks[s.effectiveType].label}
        </span>
        {s.menstrualChoice && <span class="badge">menstruação: {s.menstrualChoice === 'ajustou' ? 'ajustou a faixa' : 'manteve pesado'}</span>}
        {s.lazy && <span class="badge">preguiça</span>}
        {s.manual && <span class="badge">lançado depois</span>}
      </div>
      <DurationRow session={s} />
      {byEx.size === 0 && <div class="card soft small">Sem séries registradas. O treino conta para a meta do mesmo jeito.</div>}
      {[...byEx].map(([name, list]) => (
        <section class="card stack" style={{ gap: '8px' }}>
          <b>{name}</b>
          {list.map((x) => (
            <button class="setrow done" onClick={() => setEditing(x)}>
              <span class="lbl">{x.warmup ? 'Aquec.' : `Série ${x.setIndex + 1}`}</span>
              <span class="val num">{fmtSet(x)}</span>
              {x.audioId ? <IconMic size={16} /> : <span />}
            </button>
          ))}
          {list.some((x) => x.audioId) && <div class="small">Toque numa série com microfone para ouvir o áudio.</div>}
        </section>
      ))}
      {confirm ? (
        <div class="card stack">
          <b>Apagar este treino e todas as séries?</b>
          <button
            class="btn btn-primary btn-block"
            onClick={async () => {
              await deleteSession(id);
              moreRoute.value = 'historico';
              showToast('Treino apagado.');
            }}
          >
            Sim, apagar
          </button>
          <button class="btn btn-block" onClick={() => setConfirm(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button class="btn btn-outline btn-block" onClick={() => setConfirm(true)}>
          Apagar treino
        </button>
      )}
      {editing && <EditSetSheet set={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function DurationRow({ session }: { session: Session }) {
  const current = sessionMinutes(session);
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(current !== undefined ? String(current) : '');
  if (!editing)
    return (
      <div class="card between">
        <span>
          Duração: <b class="num">{current !== undefined ? `${current} min` : 'não informada'}</b>
        </span>
        <button class="link" onClick={() => setEditing(true)}>
          {current !== undefined ? 'Corrigir' : 'Informar'}
        </button>
      </div>
    );
  const save = async () => {
    const n = parseInt(val, 10);
    const durationMin = Number.isFinite(n) && n > 0 && n < 600 ? n : undefined;
    await updateSession({ ...session, durationMin });
    setEditing(false);
    showToast('Duração salva.');
  };
  return (
    <div class="card stack">
      <Field label="Duração (minutos)" hint={session.manual ? 'Pode copiar do relógio. Deixe vazio para não informar.' : 'Pode copiar do relógio. Deixe vazio para usar o tempo marcado pelo app.'}>
        <input class="input num" type="number" inputMode="numeric" placeholder="ex.: 54" value={val} onInput={(e) => setVal((e.target as HTMLInputElement).value)} aria-label="Duração em minutos" />
      </Field>
      <div class="row">
        <button class="btn btn-primary" style={{ flex: 1 }} onClick={save}>
          Salvar
        </button>
        <button class="btn" style={{ flex: 1 }} onClick={() => setEditing(false)}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// ---------- ciclo ----------

function NumField({ label, value, onChange, hint, step = 1 }: { label: string; value: number; onChange: (n: number) => void; hint?: string; step?: number }) {
  return (
    <Field label={label} hint={hint}>
      <input class="input num" type="number" inputMode="numeric" step={step} value={value} onChange={(e) => onChange(Number((e.target as HTMLInputElement).value))} />
    </Field>
  );
}

function CycleSettings() {
  const s = settings.value;
  const setWeek = (t: WeekType, patch: Partial<Settings['weeks'][WeekType]>) => updateSettings({ weeks: { ...s.weeks, [t]: { ...s.weeks[t], ...patch } } });
  return (
    <div class="screen">
      <SubHeader title="Ciclo de 3 semanas" />
      <section class="card stack">
        <Field label="Início da S1 (segunda-feira)" hint="O ciclo repete S1 → S2 → S3 a cada 3 semanas; um bloco tem 12 semanas.">
          <input class="input" type="date" value={s.cycleStart} onChange={(e) => (e.target as HTMLInputElement).value && updateSettings({ cycleStart: (e.target as HTMLInputElement).value })} />
        </Field>
      </section>
      {(['S1', 'S2', 'S3'] as WeekType[]).map((t) => {
        const w = s.weeks[t];
        return (
          <section class="card stack">
            <div class="h2">
              {t} · {w.label}
            </div>
            <div class="grid2">
              <NumField label="Repetições mín." value={w.min} onChange={(n) => setWeek(t, { min: n })} />
              <NumField label="Repetições máx." value={w.max} onChange={(n) => setWeek(t, { max: n })} />
              <NumField label="Descanso mín. (s)" value={w.restMin} step={15} onChange={(n) => setWeek(t, { restMin: n })} />
              <NumField label="Descanso máx. (s)" value={w.restMax} step={15} onChange={(n) => setWeek(t, { restMax: n })} />
            </div>
            <Field label="Esforço">
              <input class="input" value={w.effort} onChange={(e) => setWeek(t, { effort: (e.target as HTMLInputElement).value })} />
            </Field>
            {t === 'S3' && (
              <div class="grid2">
                <NumField label="Cadenciado mín." value={w.altMin ?? 10} onChange={(n) => setWeek(t, { altMin: n })} />
                <NumField label="Cadenciado máx." value={w.altMax ?? 12} onChange={(n) => setWeek(t, { altMax: n })} />
              </div>
            )}
            <div class="small">
              Timer começa em {fmtRest(Math.round((w.restMin + w.restMax) / 2 / 15) * 15)}.
            </div>
          </section>
        );
      })}
      <section class="card stack">
        <div class="h2">Descansos fixos</div>
        <div class="grid2">
          <NumField label="Exercícios de faixa fixa (s)" value={s.restFixed} step={15} onChange={(n) => updateSettings({ restFixed: n })} />
          <NumField label="Depois do bi-set (s)" value={s.restBiset} step={15} onChange={(n) => updateSettings({ restBiset: n })} />
        </div>
      </section>
      <section class="card stack">
        <div class="h2">Descanso e tela</div>
        <Toggle label="Começar o descanso sozinho depois de cada série" checked={s.autoRest} onChange={(v) => updateSettings({ autoRest: v })} />
        <Toggle label="Som ao fim do descanso" checked={s.timerSound} onChange={(v) => updateSettings({ timerSound: v })} />
        <Toggle label="Manter a tela acesa durante o treino" checked={s.keepScreenOn} onChange={(v) => updateSettings({ keepScreenOn: v })} />
        <div class="small">
          Com a tela apagada o descanso continua contando: ao abrir o app, aparece quanto falta. O som só toca com o app aberto na tela (limite do iPhone).
        </div>
      </section>
      <button class="btn btn-outline btn-block" onClick={() => updateSettings({ weeks: DEFAULT_WEEKS })}>
        Restaurar faixas originais
      </button>
    </div>
  );
}

function GoalSettings() {
  const s = settings.value;
  return (
    <div class="screen">
      <SubHeader title="Metas" />
      <section class="card stack">
        <NumField label="Ano" value={s.goalYear} onChange={(n) => updateSettings({ goalYear: n })} />
        <NumField label="Dias de musculação no ano" value={s.goalTraining} onChange={(n) => updateSettings({ goalTraining: n })} />
        <NumField label="Dias de atividade física no ano" value={s.goalActivity} onChange={(n) => updateSettings({ goalActivity: n })} hint="Musculação ou cardio. Dia só de cardio conta aqui, não na musculação." />
      </section>
      <section class="card stack">
        <div class="h2">Semana planejada</div>
        <div class="grid2">
          <NumField label="Treinos de perna" value={s.weeklyLeg} onChange={(n) => updateSettings({ weeklyLeg: n })} />
          <NumField label="Treinos de braço" value={s.weeklyArm} onChange={(n) => updateSettings({ weeklyArm: n })} />
        </div>
        <div class="small">O treino C (opcional) nunca conta como falta.</div>
      </section>
    </div>
  );
}

// ---------- chaves ----------

function AudioSettings() {
  const s = settings.value;
  const [key, setKey] = useState(s.transcribeKey);
  const [url, setUrl] = useState(s.transcribeUrl);
  const [model, setModel] = useState(s.transcribeModel);
  const [test, setTest] = useState<{ busy?: boolean; ok?: boolean; error?: string } | null>(null);
  const [redo, setRedo] = useState<{ done: number; total: number } | null>(null);
  const old = untranscribed();
  const saveAndTest = async () => {
    await updateSettings({ transcribeKey: key, transcribeUrl: url, transcribeModel: model });
    if (!key) return setTest({ ok: false, error: 'Cole a chave antes de testar.' });
    setTest({ busy: true });
    const r = await testTranscription({ ...settings.value, transcribeKey: key, transcribeUrl: url, transcribeModel: model });
    setTest(r.ok ? { ok: true } : { ok: false, error: r.error });
    showToast(r.ok ? 'Transcrição funcionando! O que você falar vira série sozinho.' : r.error, undefined, 6000);
  };
  const redoOld = async () => {
    const list = untranscribed();
    let done = 0;
    setRedo({ done, total: list.length });
    for (const a of list) {
      const r = await transcribeOnly(a.id);
      if (r.ok) done++;
      setRedo({ done, total: list.length });
    }
    showToast(done ? `${done} ${done === 1 ? 'áudio transcrito' : 'áudios transcritos'}. Confira e salve em Revisar áudios.` : 'Não consegui transcrever os áudios antigos.');
    if (done) moreRoute.value = 'revisar';
  };
  return (
    <div class="screen">
      <SubHeader title="Transcrição de áudio" />
      <p class="small">
        O áudio é sempre salvo no aparelho primeiro. Com internet, ele é enviado a um serviço de transcrição; o app entende a frase e preenche a série. Sem internet, fica na fila.
      </p>
      <section class="card stack">
        <Field label="Chave do serviço (API key)" hint="Fica salva só neste celular. Crie a chave no painel do serviço e, se possível, defina um limite de gastos baixo.">
          <input class="input" type="password" autocomplete="off" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value.trim())} placeholder="cole a chave aqui" />
        </Field>
        <Field label="Endereço da API" hint="Padrão: OpenAI. Aceita serviços com a mesma API de transcrição.">
          <input class="input" value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value.trim())} />
        </Field>
        <Field label="Modelo">
          <input class="input" value={model} onInput={(e) => setModel((e.target as HTMLInputElement).value.trim())} />
        </Field>
        <button class="btn btn-primary btn-block" disabled={test?.busy} onClick={saveAndTest}>
          {test?.busy ? 'Testando…' : 'Salvar e testar'}
        </button>
        {test?.ok && <div class="notice ok">Funcionando. A partir de agora, o que você falar vira série sozinho.</div>}
        {test && test.ok === false && <div class="notice warn">{test.error}</div>}
        {test?.ok && old.length > 0 && (
          <button class="btn btn-block" disabled={!!redo && redo.done < redo.total} onClick={redoOld}>
            {redo && redo.done < redo.total ? `Transcrevendo ${redo.done + 1} de ${redo.total}…` : `Transcrever ${old.length} ${old.length === 1 ? 'áudio antigo' : 'áudios antigos'} (você confere antes de salvar)`}
          </button>
        )}
      </section>
      <section class="card soft small stack">
        <b>Como conseguir a chave (OpenAI)</b>
        <span>
          1) Entre em platform.openai.com e crie a conta. 2) Em Billing, adicione um crédito (o mínimo deles basta por muito tempo). 3) Em API keys, toque em “Create new secret key”, copie e cole aqui. 4) Toque em Salvar e testar.
        </span>
      </section>
      <section class="card soft small stack">
        <b>Como falar</b>
        <span>“Búlgaro, 7 repetições, 12 quilos” · “sete, doze” (vale para o exercício em destaque) · “prancha, 40 segundos” · no bi-set: “desenvolvimento 12 com 8, rosca 15 com 10”.</span>
      </section>
    </div>
  );
}

function AiSettings() {
  const s = settings.value;
  const [key, setKey] = useState(s.claudeKey);
  const [busy, setBusy] = useState(false);
  return (
    <div class="screen">
      <SubHeader title="Comentário por IA" />
      <p class="small">
        O comentário curto dos relatórios pode ser escrito pelo Claude, a partir dos seus números (sem nome nem dados pessoais). Sem chave ou sem internet, o próprio app escreve o comentário.
      </p>
      <section class="card stack">
        <Field label="Chave da API da Anthropic" hint="Crie em console.anthropic.com (conta separada do claude.ai). Fica salva só neste celular.">
          <input class="input" type="password" autocomplete="off" value={key} onInput={(e) => setKey((e.target as HTMLInputElement).value.trim())} placeholder="sk-ant-…" />
        </Field>
        <button
          class="btn btn-primary btn-block"
          onClick={async () => {
            await updateSettings({ claudeKey: key });
            showToast('Chave salva.');
          }}
        >
          Salvar
        </button>
        <button
          class="btn btn-block"
          disabled={!key || busy}
          onClick={async () => {
            setBusy(true);
            try {
              const txt = await generateComment(key, { tipo: 'teste', pedido: 'Responda com uma frase curta de incentivo para o treino de hoje.' });
              showToast(`Funcionou: “${txt.slice(0, 90)}”`, undefined, 7000);
            } catch (e) {
              showToast(await aiErrorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Testando…' : 'Testar'}
        </button>
      </section>
    </div>
  );
}

// ---------- exportar ----------

function ExportPage() {
  const s = settings.value;
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await f();
      showToast(ok);
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') showToast(e instanceof Error ? e.message : 'Não foi possível.');
    } finally {
      setBusy(false);
    }
  };
  const stamp = todayIso.value;
  return (
    <div class="screen">
      <SubHeader title="Exportar e backup" />
      <section class="card stack">
        <div class="h2">Planilha (CSV)</div>
        <div class="small">Abre no Excel, Numbers ou Google Planilhas.</div>
        <button class="btn btn-block" disabled={busy} onClick={() => run(() => shareFile(`treino-series-${stamp}.csv`, setsCsv(), 'text/csv'), 'Arquivo pronto.')}>
          Séries (histórico completo)
        </button>
        <button class="btn btn-block" disabled={busy} onClick={() => run(() => shareFile(`treino-treinos-${stamp}.csv`, sessionsCsv(), 'text/csv'), 'Arquivo pronto.')}>
          Treinos (um por linha, com duração)
        </button>
        <button class="btn btn-block" disabled={busy} onClick={() => run(() => shareFile(`treino-cardio-${stamp}.csv`, cardioCsv(), 'text/csv'), 'Arquivo pronto.')}>
          Cardio
        </button>
        <button class="btn btn-block" disabled={busy} onClick={() => run(() => shareFile(`treino-ciclo-${stamp}.csv`, cycleCsv(), 'text/csv'), 'Arquivo pronto.')}>
          Ciclo menstrual
        </button>
      </section>
      <section class="card stack">
        <div class="h2">Cópia de segurança</div>
        <div class="small">
          Salve no iCloud Drive (“Salvar em Arquivos”). Se o app for apagado ou você trocar de celular, é só restaurar.
          {s.lastBackupAt ? ` Última cópia: ${new Date(s.lastBackupAt).toLocaleDateString('pt-BR')}.` : ' Nenhuma cópia feita ainda.'}
        </div>
        <button class="btn btn-primary btn-block" disabled={busy} onClick={() => run(() => doBackup(false), 'Cópia salva.')}>
          Fazer backup agora
        </button>
        <button class="btn btn-block" disabled={busy} onClick={() => run(() => doBackup(true), 'Cópia com áudios salva.')}>
          Backup com os áudios (arquivo maior)
        </button>
        <label class="btn btn-outline btn-block" style={{ position: 'relative' }}>
          Restaurar de um backup
          <input
            type="file"
            accept="application/json,.json"
            style={{ position: 'absolute', inset: 0, opacity: 0 }}
            onChange={async (e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (!f) return;
              if (!confirm('Restaurar substitui os dados atuais deste aparelho pelos do backup. Continuar?')) return;
              await run(async () => restoreBackup(await f.text()), 'Backup restaurado.');
            }}
          />
        </label>
        <div class="small muted">As chaves de API não vão no backup, por segurança.</div>
      </section>
    </div>
  );
}

function InstallPage() {
  return (
    <div class="screen">
      <SubHeader title="Instalar no iPhone" />
      <section class="card stack">
        <ol class="stack" style={{ paddingLeft: '20px', margin: 0, fontSize: '16px' }}>
          <li>Abra o endereço do app no <b>Safari</b>.</li>
          <li>
            Toque em <b>Compartilhar</b> (quadrado com seta).
          </li>
          <li>
            Escolha <b>Adicionar à Tela de Início</b> e confirme.
          </li>
          <li>Abra sempre pelo ícone: assim funciona sem internet e em tela cheia.</li>
          <li>Na primeira gravação, permita o uso do microfone.</li>
        </ol>
      </section>
      <section class="card soft small stack">
        <b>Bom saber</b>
        <span>Os dados ficam no aparelho. Se você apagar o ícone da tela de início, os dados vão junto, por isso o lembrete de backup semanal.</span>
        <span>O timer de descanso toca com o app aberto; a tela fica acesa durante o treino.</span>
      </section>
    </div>
  );
}

function ReviewPage() {
  const list = audios.value.filter((a) => a.status === 'revisar' || a.status === 'erro').sort((a, b) => b.createdAt - a.createdAt);
  const [open, setOpen] = useState<string | null>(null);
  const sessionOf = (id: string): Session | undefined => sessions.value.find((s) => s.id === id);
  return (
    <div class="screen">
      <SubHeader title="Revisar áudios" />
      {list.length === 0 && <div class="card soft small">Tudo certo: nenhum áudio esperando revisão.</div>}
      {list.map((a) => {
        const s = sessionOf(a.sessionId);
        return (
          <div class="card stack">
            <div class="between">
              <b>{s ? `${s.workoutShort} · ${fmtShort(s.date)}` : 'Treino apagado'}</b>
              <span class="small">{new Date(a.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <div class="small">{a.transcript ? `“${a.transcript}”` : a.error ?? 'Sem transcrição'}</div>
            <div class="row">
              <PlayAudio id={a.id} />
              {s && (
                <button class="btn btn-sm btn-primary" onClick={() => setOpen(a.id)}>
                  Corrigir
                </button>
              )}
            </div>
          </div>
        );
      })}
      {open && <ReviewSheet clipId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
