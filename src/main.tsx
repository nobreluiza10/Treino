import { render } from 'preact';
import { App } from './app';
import { init } from './store';
import './styles.css';

render(<App />, document.getElementById('app')!);

init().catch((e) => {
  console.error(e);
  document.getElementById('app')!.innerHTML =
    '<div class="splash" style="padding:24px;text-align:center">Não foi possível abrir os dados deste aparelho. Feche e abra o app de novo.</div>';
});
