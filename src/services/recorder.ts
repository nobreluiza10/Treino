// Gravação de áudio com MediaRecorder (funciona no Safari do iPhone; grava em audio/mp4).

let stream: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let chunks: Blob[] = [];
let startedAt = 0;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

export function canRecord(): boolean {
  return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

function pickMime(): string {
  const options = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
}

export async function startRecording(): Promise<void> {
  clearTimeout(releaseTimer);
  if (!stream || stream.getTracks().every((t) => t.readyState === 'ended')) {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  }
  const mime = pickMime();
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start();
  startedAt = Date.now();
}

export function isRecording(): boolean {
  return recorder?.state === 'recording';
}

export function stopRecording(): Promise<{ blob: Blob; mime: string; durationMs: number }> {
  return new Promise((resolve, reject) => {
    if (!recorder || recorder.state !== 'recording') return reject(new Error('Nada sendo gravado.'));
    const r = recorder;
    r.onstop = () => {
      const mime = r.mimeType || chunks[0]?.type || 'audio/mp4';
      resolve({ blob: new Blob(chunks, { type: mime }), mime, durationMs: Date.now() - startedAt });
      // mantém o microfone aberto por 1 min para a próxima série; depois libera
      releaseTimer = setTimeout(releaseMic, 60000);
    };
    r.stop();
  });
}

export function cancelRecording() {
  if (recorder?.state === 'recording') {
    recorder.onstop = null;
    recorder.stop();
  }
  releaseTimer = setTimeout(releaseMic, 60000);
}

export function releaseMic() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
}

export function extFor(mime: string): string {
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  return 'm4a';
}
