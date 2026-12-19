import Anthropic from '@anthropic-ai/sdk';

// Comentário dos relatórios escrito pelo Claude. Só números do treino vão para a API.
// A chave fica salva somente neste celular.

const SYSTEM = `Você escreve o comentário curto de um relatório de treino de musculação de uma mulher que treina há 5 anos, 5 a 6 vezes por semana.
O treino faz bem a ela, mas não é a coisa mais importante da vida dela.

Regras:
- Português do Brasil, segunda pessoa ("você"), no feminino.
- 2 a 4 frases, em um único parágrafo. Sem títulos, listas, emojis ou markdown.
- Tom de incentivo: honesto e gentil, sem cobrança, sem culpa, sem bronca. Semanas com menos treino não são fracasso.
- Use só os números recebidos. Não invente dados nem compare com outras pessoas.
- Cite no máximo um ou dois destaques concretos (ex.: um exercício que evoluiu, a constância, o cardio).
- Se houve menstruação ou ajuste de faixa, trate como escolha inteligente, nunca como recuo.
- Termine com uma sugestão prática e leve para a próxima semana (relatório semanal) ou o próximo mês (relatório mensal).
- Não dê orientação médica.`;

export async function aiComment(apiKey: string, summary: unknown): Promise<string> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 60000 });
  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: `Dados do relatório (JSON):\n${JSON.stringify(summary, null, 1)}\n\nEscreva o comentário.`,
      },
    ],
  });
  if (response.stop_reason === 'refusal') throw new Error('A IA não gerou o comentário desta vez.');
  const text = response.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim();
  if (!text) throw new Error('Resposta vazia.');
  return text;
}

export function describeAiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'A chave da IA foi recusada. Confira em Mais › Comentário por IA.';
  if (e instanceof Anthropic.RateLimitError) return 'A IA está ocupada agora. Tente de novo em instantes.';
  if (e instanceof Anthropic.APIConnectionError) return 'Sem conexão com a IA agora.';
  if (e instanceof Anthropic.APIError) return `A IA respondeu com erro ${e.status}.`;
  return e instanceof Error ? e.message : 'Não foi possível gerar o comentário.';
}
