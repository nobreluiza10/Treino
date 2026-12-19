import type { Settings } from '../types';
import { fmtShort } from './dates';
import type { MonthlyReport, WeeklyReport } from './reports';

// Comentário curto, honesto e gentil — versão do próprio app (funciona offline).
// A versão por IA (services/claude.ts) recebe o mesmo resumo de dados.

function pick<T>(arr: T[], seed: string): T {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return arr[h % arr.length];
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function nextWeekTip(r: WeeklyReport, s: Settings): string {
  const w = s.weeks[r.nextCycle.effective];
  const base = `Semana que vem é ${r.nextCycle.effective} (${w.label.toLowerCase()}, ${w.min} a ${w.max} repetições)`;
  switch (r.nextCycle.effective) {
    case 'S1':
      return `${base}: vale respeitar o descanso maior e terminar com 1 ou 2 repetições sobrando.`;
    case 'S2':
      return `${base}: foque em terminar cada série com 1 repetição sobrando.`;
    default:
      return `${base}: dá para testar a versão cadenciada (descida de 3 s) em algum exercício.`;
  }
}

export function localWeeklyComment(r: WeeklyReport, s: Settings): string {
  const total = r.legDone + r.armDone;
  const target = r.legTarget + r.armTarget;
  const out: string[] = [];
  const seed = r.weekStart;

  if (total === 0) {
    out.push(pick(['Semana mais quieta por aqui, e tudo bem: descanso também faz parte.', 'Sem treino registrado nesta semana. Acontece, e a próxima começa do zero, sem dívida.'], seed));
  } else if (total >= target) {
    out.push(pick([`Semana completa: ${plural(r.legDone, 'treino', 'treinos')} de perna e ${r.armDone} de braço. Bonito de ver.`, `Você fez tudo o que estava planejado (${total} treinos). Constância é o que mais conta.`], seed));
  } else {
    out.push(pick([`Foram ${plural(total, 'treino', 'treinos')} nesta semana, e cada um soma para a meta do ano.`, `${plural(total, 'treino', 'treinos')} registrados. Não foi a semana cheia, mas foi semana com treino.`], seed));
  }

  const up = r.progress.filter((p) => (p.deltaKg ?? 0) > 0).sort((a, b) => (b.deltaKg ?? 0) - (a.deltaKg ?? 0));
  const ready = r.progress.filter((p) => p.ready);
  if (up.length) {
    const p = up[0];
    out.push(`Destaque para ${p.name}${p.weekType ? ` (${p.weekType})` : ''}: ${p.now}, ${String(p.deltaKg).replace('.', ',')} kg a mais que em ${fmtShort(p.beforeDate!)}.`);
  } else if (ready.length) {
    out.push(`${ready.map((p) => p.name).slice(0, 2).join(' e ')} ${ready.length > 1 ? 'já pedem' : 'já pede'} um pouco mais de carga no próximo treino do mesmo tipo.`);
  }

  if (r.periodDays > 0) {
    out.push('Teve menstruação nesta semana; ajustar a intensidade nesses dias é estratégia, não recuo.');
  } else if (r.cardio.minutes > 0) {
    out.push(`O cardio somou ${r.cardio.minutes} minutos em ${plural(r.cardio.days, 'dia', 'dias')}.`);
  }

  if (r.legMissing > 0 && total > 0) {
    out.push('Se na próxima semana a energia estiver baixa, o treino preguiça de perna conta do mesmo jeito.');
  } else {
    out.push(nextWeekTip(r, s));
  }
  return out.slice(0, 4).join(' ');
}

export function localMonthlyComment(r: MonthlyReport): string {
  const out: string[] = [];
  if (r.sessions === 0) {
    out.push('Mês sem treinos registrados. Sem problema: o próximo começa quando você quiser, e o plano continua aqui.');
  } else {
    out.push(`Foram ${plural(r.sessions, 'treino', 'treinos')} em ${plural(r.trainingDays, 'dia', 'dias')} de musculação${r.activityDays > r.trainingDays ? `, e ${r.activityDays} dias de atividade contando o cardio` : ''}.`);
  }
  const rising = r.trends.filter((t) => (t.changePct ?? 0) > 0).sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0));
  if (rising.length) out.push(`A força estimada subiu em ${rising.slice(0, 2).map((t) => t.name).join(' e ')}.`);
  const g = r.goals;
  if (g.started) {
    if (g.training.pacePct >= 1) out.push(`Na meta de ${g.training.goal} dias você está no ritmo (${g.training.done} até agora).`);
    else out.push(`Para os ${g.training.goal} dias, um ritmo de ${String(g.training.perWeek).replace('.', ',')} treinos por semana daqui em diante resolve. Dá para ajustar com calma.`);
  }
  const ph = r.phasePerf.filter((p) => p.sets >= 6);
  if (ph.length >= 2) {
    const best = [...ph].sort((a, b) => b.index - a.index)[0];
    out.push(`Pelos seus números, a fase ${best.label.toLowerCase()} tem sido a de melhor rendimento — informação útil para planejar as semanas pesadas.`);
  }
  if (out.length === 1 && r.sessions > 0) out.push('Com mais algumas semanas registradas, este resumo passa a mostrar a evolução de cada exercício.');
  return out.slice(0, 4).join(' ');
}

/** Resumo enxuto enviado à IA (somente números, sem dados pessoais além do treino). */
export function weeklySummary(r: WeeklyReport, s: Settings) {
  return {
    tipo: 'semanal',
    semana: `${r.weekStart} a ${r.weekEnd}`,
    semanaEncerrada: r.ended,
    tipoDeSemana: `${r.cycle.effective} (${s.weeks[r.cycle.effective].label})`,
    proximaSemana: `${r.nextCycle.effective} (${s.weeks[r.nextCycle.effective].label}, ${s.weeks[r.nextCycle.effective].min}-${s.weeks[r.nextCycle.effective].max} repetições)`,
    treinos: r.sessions.map((x) => `${x.date} ${x.short}${x.lazy ? ' (versão preguiça)' : ''}${x.adjusted ? ' (faixa ajustada pela menstruação)' : ''}: ${x.sets ? `${x.sets} séries` : 'feito, séries não lançadas'}${x.minutes ? `, ${x.minutes} min` : ''}`),
    planejado: `${r.legTarget} de perna + ${r.armTarget} de braço (treino C de braço é opcional e nunca conta como falta)`,
    feitos: { perna: r.legDone, braco: r.armDone, opcionalC: r.optionalDone },
    faltaram: { perna: r.legMissing, braco: r.armMissing },
    diasMusculacao: r.trainingDays,
    diasAtividadeFisica: r.activityDays,
    evolucaoCarga: r.progress.slice(0, 8).map((p) => ({
      exercicio: p.name,
      semana: p.weekType ?? 'faixa fixa',
      agora: p.now,
      anterior: p.before ?? 'primeira vez',
      prontoParaSubirCarga: p.ready,
    })),
    cardio: r.cardio,
    diasDeMenstruacao: r.periodDays,
    fasesDoCiclo: r.phases.map((p) => `${p.label}: ${p.days} dias`),
    comoSeSentiu: r.feelingAvg ? `${r.feelingAvg} de 5` : 'não informado',
  };
}

export function monthlySummary(r: MonthlyReport) {
  return {
    tipo: 'mensal',
    mes: r.month,
    treinos: r.sessions,
    treinosPreguica: r.lazySessions,
    diasMusculacao: r.trainingDays,
    diasAtividadeFisica: r.activityDays,
    treinosPorSemana: r.weeks.map((w) => `${w.weekStart}: ${w.sessions}`),
    tendenciaForcaEstimada: r.trends.slice(0, 8).map((t) => ({ exercicio: t.name, sessoes: t.points.length, variacaoPct: t.changePct ?? null })),
    cardio: r.cardio,
    metas: {
      ano: r.goals.year,
      musculacao: `${r.goals.training.done} de ${r.goals.training.goal} (ritmo necessário: ${r.goals.training.perWeek}/semana)`,
      atividadeFisica: `${r.goals.activity.done} de ${r.goals.activity.goal} (ritmo necessário: ${r.goals.activity.perWeek}/semana)`,
      anoComecou: r.goals.started,
    },
    desempenhoPorFase: r.phasePerf.map((p) => `${p.label}: ${p.sets >= 6 ? `${p.index}% da média` : 'poucos dados'}`),
  };
}
