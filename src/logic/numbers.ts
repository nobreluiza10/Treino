// Converte números falados em português ("doze e meio", "vinte e cinco") para dígitos.

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^a-z0-9.\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const UNITS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezasseis: 16,
  dezessete: 17, dezassete: 17, dezoito: 18, dezenove: 19, dezanove: 19,
};
const TENS: Record<string, number> = {
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
};
const HUNDREDS: Record<string, number> = {
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400,
  quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};

function wordValue(w: string): number | undefined {
  return UNITS[w] ?? TENS[w] ?? HUNDREDS[w];
}

/**
 * Troca sequências de números por extenso por dígitos, preservando o resto do texto.
 * "sete repeticoes doze e meio quilos" -> "7 repeticoes 12.5 quilos"
 */
export function wordsToDigits(text: string): string {
  const tokens = text.split(' ');
  const out: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    const v = wordValue(t);
    if (v === undefined) {
      out.push(t);
      i++;
      continue;
    }
    let total = v;
    let j = i + 1;
    // "vinte e cinco", "cento e vinte e cinco"
    while (j + 1 < tokens.length && tokens[j] === 'e') {
      const next = wordValue(tokens[j + 1]);
      if (next === undefined || next >= total || (total % 10 !== 0 && next < 10)) break;
      total += next;
      j += 2;
    }
    // "doze e meio" / "doze virgula cinco"
    if (j + 1 < tokens.length && tokens[j] === 'e' && (tokens[j + 1] === 'meio' || tokens[j + 1] === 'meia')) {
      total += 0.5;
      j += 2;
    } else if (j + 1 < tokens.length && (tokens[j] === 'virgula' || tokens[j] === 'ponto')) {
      const dec = wordValue(tokens[j + 1]) ?? (/^\d$/.test(tokens[j + 1]) ? Number(tokens[j + 1]) : undefined);
      if (dec !== undefined && dec < 10) {
        total += dec / 10;
        j += 2;
      }
    }
    out.push(String(total));
    i = j;
  }
  // dígitos seguidos de "e meio"
  return out.join(' ').replace(/(\d+) e (meio|meia)\b/g, (_, d) => String(Number(d) + 0.5));
}
