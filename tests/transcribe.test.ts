import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/store';
import { testTranscription, transcribe, TranscribeError } from '../src/services/transcribe';

Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });

const s = { ...DEFAULT_SETTINGS, transcribeKey: 'chave-de-teste' };
const audio = new Blob([new Uint8Array(800)], { type: 'audio/mp4' });
const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })));

async function errorOf(p: Promise<unknown>): Promise<TranscribeError> {
  try {
    await p;
  } catch (e) {
    return e as TranscribeError;
  }
  throw new Error('esperava erro');
}

describe('transcrição: mensagens claras para cada problema', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sem chave: pede para configurar, sem chamar o serviço', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const e = await errorOf(transcribe(audio, 'audio/mp4', { ...s, transcribeKey: '' }, []));
    expect(e.kind).toBe('config');
    expect(f).not.toHaveBeenCalled();
  });
  it('chave recusada', async () => {
    reply(401, { error: { message: 'Incorrect API key' } });
    const e = await errorOf(transcribe(audio, 'audio/mp4', s, []));
    expect(e.kind).toBe('auth');
    expect(e.message).toMatch(/recusada/);
  });
  it('conta sem créditos não vira "sem internet"', async () => {
    reply(429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } });
    const e = await errorOf(transcribe(audio, 'audio/mp4', s, []));
    expect(e.kind).toBe('auth');
    expect(e.message).toMatch(/sem créditos/);
  });
  it('excesso momentâneo de pedidos fica na fila', async () => {
    reply(429, { error: { code: 'rate_limit_exceeded' } });
    expect((await errorOf(transcribe(audio, 'audio/mp4', s, []))).kind).toBe('offline');
  });
  it('teste da chave: sucesso e falha', async () => {
    reply(200, { text: '' });
    expect(await testTranscription(s)).toEqual({ ok: true });
    reply(401, {});
    const r = await testTranscription(s);
    expect(r.ok).toBe(false);
  });
});
