import { signal } from '@preact/signals';

export type Tab = 'hoje' | 'cardio' | 'ciclo' | 'relatorios' | 'mais';

export const tab = signal<Tab>('hoje');
/** Subpáginas da aba "Mais": 'menu', 'plano', 'treino:<id>', 'historico', 'sessao:<id>', 'ciclo', 'metas', 'audio', 'ia', 'exportar', 'instalar', 'revisar' */
export const moreRoute = signal<string>('menu');
export const reportMode = signal<'semanal' | 'mensal'>('semanal');

export function go(t: Tab, route?: string) {
  tab.value = t;
  if (route) moreRoute.value = route;
  window.scrollTo({ top: 0 });
}
