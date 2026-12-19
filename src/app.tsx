import { useEffect } from 'preact/hooks';
import { processPending } from './services/audioQueue';
import { setSound } from './services/timer';
import { activeSession, audios, ready, refreshToday, settings, showToast } from './store';
import { TimerBar, ToastView } from './ui/components/common';
import { IconChart, IconDrop, IconHeart, IconHome, IconMore } from './ui/icons';
import { go, tab, type Tab } from './ui/nav';
import { Cardio } from './ui/screens/Cardio';
import { Cycle } from './ui/screens/Cycle';
import { More } from './ui/screens/More';
import { Reports } from './ui/screens/Reports';
import { Today } from './ui/screens/Today';

const TABS: { id: Tab; label: string; Icon: typeof IconHome }[] = [
  { id: 'hoje', label: 'Hoje', Icon: IconHome },
  { id: 'cardio', label: 'Cardio', Icon: IconHeart },
  { id: 'ciclo', label: 'Ciclo', Icon: IconDrop },
  { id: 'relatorios', label: 'Relatórios', Icon: IconChart },
  { id: 'mais', label: 'Mais', Icon: IconMore },
];

export function App() {
  useEffect(() => {
    const flush = async () => {
      const n = await processPending();
      if (n > 0) showToast(n === 1 ? 'Um áudio pendente virou série.' : `${n} áudios pendentes viraram séries.`);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshToday();
        void flush();
      }
    };
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', onVisible);
    const t = setInterval(() => {
      refreshToday();
      if (audios.value.some((a) => a.status === 'pendente')) void flush();
    }, 30000);
    void flush();
    return () => {
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(t);
    };
  }, []);

  useEffect(() => setSound(settings.value.timerSound), [settings.value.timerSound]);

  if (!ready.value) return <div class="splash">Treino</div>;

  const review = audios.value.filter((a) => a.status === 'revisar').length;
  const t = tab.value;
  return (
    <div class="app">
      <main>
        {t === 'hoje' && <Today />}
        {t === 'cardio' && <Cardio />}
        {t === 'ciclo' && <Cycle />}
        {t === 'relatorios' && <Reports />}
        {t === 'mais' && <More />}
      </main>
      {!(t === 'hoje' && activeSession.value) && <TimerBar />}
      <ToastView />
      <nav class="tabbar" aria-label="Navegação">
        <div class="tabbar-inner">
          {TABS.map(({ id, label, Icon }) => (
            <button class={`tab ${t === id ? 'on' : ''}`} aria-current={t === id ? 'page' : undefined} onClick={() => go(id, id === 'mais' ? 'menu' : undefined)}>
              <Icon size={26} />
              {id === 'hoje' && activeSession.value ? 'Treino' : label}
              {id === 'mais' && review > 0 && <span class="count">{review}</span>}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
