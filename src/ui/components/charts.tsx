import { useRef, useState } from 'preact/hooks';

// Gráficos simples em SVG, série única (cor cereja), com toque para ver o valor
// e tabela com os números (acessível sem depender da cor).

const W = 320;

interface Pt {
  label: string; // eixo x / tooltip
  value: number;
  tip?: string;
}

function useTip() {
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);
  return { tip, setTip };
}

export function LineChart({ points, height = 120, unit = '' }: { points: Pt[]; height?: number; unit?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const { tip, setTip } = useTip();
  if (points.length === 0) return null;
  const padL = 6;
  const padR = 34;
  const padT = 14;
  const padB = 22;
  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const span = hi - lo;
  lo -= span * 0.15;
  hi += span * 0.15;
  const x = (i: number) => (points.length === 1 ? (W - padR + padL) / 2 : padL + (i * (W - padL - padR)) / (points.length - 1));
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (height - padT - padB);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${d} L${x(points.length - 1).toFixed(1)},${height - padB} L${x(0).toFixed(1)},${height - padB} Z`;
  const last = points[points.length - 1];

  const onMove = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    points.forEach((_, i) => Math.abs(x(i) - px) < Math.abs(x(best) - px) && (best = i));
    setTip({ i: best, x: (x(best) / W) * r.width, y: (y(points[best].value) / height) * r.height });
  };

  return (
    <div class="chart-wrap">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${height}`}
        width="100%"
        role="img"
        aria-label={`Gráfico de linha com ${points.length} pontos`}
        style={{ display: 'block', touchAction: 'pan-y' }}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setTip(null)}
      >
        <line x1={padL} x2={W - padR} y1={height - padB} y2={height - padB} stroke="var(--line)" stroke-width="1" />
        <path d={area} fill="var(--cherry)" opacity="0.1" />
        <path d={d} fill="none" stroke="var(--cherry)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        {tip && <line x1={x(tip.i)} x2={x(tip.i)} y1={padT - 6} y2={height - padB} stroke="var(--muted)" stroke-width="1" />}
        {points.map((p, i) => (
          <circle cx={x(i)} cy={y(p.value)} r={tip?.i === i || i === points.length - 1 ? 4.5 : 3} fill="var(--cherry)" stroke="var(--surface)" stroke-width="2" />
        ))}
        <text x={x(points.length - 1) + 8} y={y(last.value) + 4} font-size="12" font-weight="700" fill="var(--ink)">
          {fmtN(last.value)}
          {unit}
        </text>
        <text x={padL} y={height - 6} font-size="11" fill="var(--muted)">
          {points[0].label}
        </text>
        {points.length > 1 && (
          <text x={W - padR} y={height - 6} font-size="11" fill="var(--muted)" text-anchor="end">
            {last.label}
          </text>
        )}
      </svg>
      {tip && (
        <div class="chart-tip" style={{ left: `${tip.x}px`, top: `${tip.y}px` }}>
          <b>
            {fmtN(points[tip.i].value)}
            {unit}
          </b>{' '}
          · {points[tip.i].tip ?? points[tip.i].label}
        </div>
      )}
    </div>
  );
}

export function ColumnChart({ points, height = 130, unit = '' }: { points: Pt[]; height?: number; unit?: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const { tip, setTip } = useTip();
  if (!points.length) return null;
  const padT = 18;
  const padB = 22;
  const max = Math.max(1, ...points.map((p) => p.value));
  const band = W / points.length;
  const bw = Math.min(24, band * 0.6);
  const h = (v: number) => ((height - padT - padB) * v) / max;
  return (
    <div class="chart-wrap">
      <svg ref={ref} viewBox={`0 0 ${W} ${height}`} width="100%" role="img" aria-label={`Gráfico de colunas com ${points.length} barras`} style={{ display: 'block' }} onPointerLeave={() => setTip(null)}>
        <line x1={0} x2={W} y1={height - padB} y2={height - padB} stroke="var(--line)" stroke-width="1" />
        {points.map((p, i) => {
          const cx = band * i + band / 2;
          const bh = h(p.value);
          const top = height - padB - bh;
          const r = Math.min(4, bh);
          const path = bh > 0 ? `M${cx - bw / 2},${height - padB} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${height - padB} Z` : '';
          const show = (e: PointerEvent) => {
            const rect = ref.current!.getBoundingClientRect();
            setTip({ i, x: (cx / W) * rect.width, y: (top / height) * rect.height });
            e.preventDefault();
          };
          return (
            <g>
              {path && <path d={path} fill="var(--cherry)" opacity={tip && tip.i !== i ? 0.55 : 1} />}
              <text x={cx} y={top - 5} font-size="12" font-weight="700" text-anchor="middle" fill="var(--ink)">
                {p.value ? fmtN(p.value) : ''}
              </text>
              <text x={cx} y={height - 6} font-size="11" text-anchor="middle" fill="var(--muted)">
                {p.label}
              </text>
              <rect x={band * i} y={0} width={band} height={height} fill="transparent" onPointerDown={show} onPointerMove={show} />
            </g>
          );
        })}
      </svg>
      {tip && (
        <div class="chart-tip" style={{ left: `${tip.x}px`, top: `${tip.y}px` }}>
          <b>
            {fmtN(points[tip.i].value)}
            {unit}
          </b>{' '}
          · {points[tip.i].tip ?? points[tip.i].label}
        </div>
      )}
    </div>
  );
}

/** Barras horizontais com linha de referência (ex.: 100% = média). */
export function BarList({ items, ref100 = 100, unit = '%' }: { items: { label: string; value: number; note?: string; muted?: boolean }[]; ref100?: number; unit?: string }) {
  const valid = items.filter((i) => !i.muted);
  const lo = Math.min(ref100, ...valid.map((i) => i.value)) - 4;
  const hi = Math.max(ref100, ...valid.map((i) => i.value)) + 4;
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100;
  return (
    <div class="stack" style={{ gap: '12px' }}>
      {items.map((it) => (
        <div>
          <div class="between small">
            <span style={{ fontWeight: 600, color: 'var(--ink)' }}>{it.label}</span>
            <span class="num" style={{ fontWeight: 700, color: 'var(--ink)' }}>
              {it.muted ? it.note : `${fmtN(it.value)}${unit}`}
            </span>
          </div>
          <div style={{ position: 'relative', height: '12px', marginTop: '6px', background: 'var(--surface-2)', borderRadius: '6px' }}>
            {!it.muted && (
              <span
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${Math.min(pos(ref100), pos(it.value))}%`,
                  width: `${Math.max(1.5, Math.abs(pos(it.value) - pos(ref100)))}%`,
                  background: 'var(--cherry)',
                  borderRadius: '4px',
                }}
              />
            )}
            <span style={{ position: 'absolute', top: '-4px', bottom: '-4px', left: `${pos(ref100)}%`, borderLeft: '1.5px dashed var(--ink-2)' }} />
          </div>
        </div>
      ))}
      <div class="small muted">Linha tracejada = sua média ({ref100}{unit}).</div>
    </div>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details>
      <summary>Ver números</summary>
      <table class="datatable">
        <thead>
          <tr>
            {head.map((h) => (
              <th>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr>
              {r.map((c) => (
                <td>{typeof c === 'number' ? fmtN(c) : c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function fmtN(n: number): string {
  return (Math.round(n * 10) / 10).toString().replace('.', ',');
}
