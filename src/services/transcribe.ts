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
  if (!transcribeConfigured(s)) throw new TranscribeError('Falta a chave da transcrição (Mais › Transcrição de áudio).', 'config');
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
  if (!res.ok) throw await httpError(res);
  const json = (await res.json()) as { text?: string };
  return (json.text ?? '').trim();
}

/** Traduz a resposta de erro do serviço numa mensagem clara e diz se vale tentar de novo sozinho. */
async function httpError(res: Response): Promise<TranscribeError> {
  const body = await res.text().catch(() => '');
  if (res.status === 401 || res.status === 403)
    return new TranscribeError('A chave da transcrição foi recusada. Confira se foi copiada inteira (Mais › Transcrição de áudio).', 'auth');
  if (res.status === 429 && /insufficient_quota|billing|quota/i.test(body))
    return new TranscribeError('A conta da OpenAI está sem créditos. Adicione créditos no painel da OpenAI (Billing) e tente de novo.', 'auth');
  if (res.status === 429) return new TranscribeError('Muitos pedidos seguidos ao serviço de transcrição; tento de novo em instantes.', 'offline');
  if (res.status === 404) return new TranscribeError('Endereço ou modelo da transcrição não encontrado (Mais › Transcrição de áudio).', 'config');
  if (res.status >= 500) return new TranscribeError('O serviço de transcrição está instável agora; tento de novo depois.', 'offline');
  return new TranscribeError(`O serviço de transcrição respondeu com erro ${res.status}. ${body.slice(0, 140)}`, 'server');
}

/** 1 segundo de silêncio em WAV: usado só para testar a chave de ponta a ponta. */
function silentWav(seconds = 1, rate = 16000): Blob {
  const n = seconds * rate;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  return new Blob([buf], { type: 'audio/wav' });
}

/** Testa chave, créditos e conexão mandando 1 s de silêncio (custo desprezível). */
export async function testTranscription(s: Settings): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await transcribe(silentWav(), 'audio/wav', s, []);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Falha no teste.' };
  }
}
