// Carrega a biblioteca da IA só quando for usada (deixa o app mais leve para abrir).

export async function generateComment(apiKey: string, summary: unknown): Promise<string> {
  const m = await import('./claude');
  return m.aiComment(apiKey, summary);
}

export async function aiErrorText(e: unknown): Promise<string> {
  const m = await import('./claude');
  return m.describeAiError(e);
}
