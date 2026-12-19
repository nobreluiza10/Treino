import type { Settings } from '../types';
import { extFor } from './recorder';

// Transcrição na nuvem. Usa o formato de API de transcrição da OpenAI
// (POST {url}/audio/transcriptions), que outros serviços também aceitam.
// A chave fica salva só neste celular.

export class TranscribeError extends Error {
  constructor(
    message: string,
    public kind: 'offline' | 'auth' | 'config' | 'server',
  ) {
    super(message);
  }
}

export function transcribeConfigured(s: Settings): boolean {
  return !!(s.transcribeKey && s.transcribeUrl && s.transcribeModel);
}

export async function transcribe(blob: Blob, mime: string, s: Settings, vocabulary: string[]): Promise<string> {
  if (!transcribeConfigured(s)) throw new TranscribeError('Configure a transcrição em Mais › Transcrição de áudio.', 'config');
  if (!navigator.onLine) throw new TranscribeError('Sem internet agora.', 'offline');
  const form = new FormData();
  form.append('file', new File([blob], `serie.${extFor(mime)}`, { type: mime }));
  form.append('model', s.transcribeModel);
  form.append('language', 'pt');
  form.append('response_format', 'json');
  // dica de vocabulário: nomes dos exercícios e unidades
  form.append('prompt', `Registro de treino de musculação. ${vocabulary.join(', ')}. Repetições, quilos, segundos.`);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  let res: Response;
  try {
    res = await fetch(`${s.transcribeUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.transcribeKey}` },
      body: form,
      signal: ctrl.signal,
    });
  } catch {
    throw new TranscribeError('Não consegui falar com o serviço de transcrição (internet fraca?).', 'offline');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 || res.status === 403) throw new TranscribeError('A chave da transcrição foi recusada. Confira em Mais › Transcrição de áudio.', 'auth');
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new TranscribeError(`O serviço de transcrição respondeu com erro ${res.status}. ${body.slice(0, 140)}`, res.status >= 500 || res.status === 429 ? 'offline' : 'server');
  }
  const json = (await res.json()) as { text?: string };
  return (json.text ?? '').trim();
}
