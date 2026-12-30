import { COPY, fmt, Lang, POSTER_FONT_FAMILY } from './i18n';
import { FinalSummary, pickTale } from './levels';

export const POSTER_SIZE = { w: 1080, h: 1350 };
export const POSTER_SITE = 'snip-on-spark.pages.dev';

export interface PosterData {
  lang: Lang;
  title: string;
  story: string;
  label: string;
  score: string;
  hit: boolean;
  record: string;
  versus: string;
  beaten: boolean;
  stats: [string, string][];
  more: [string, string][];
  name: string;
  dare: string;
  host: string;
  link: string;
  text: string;
}

export function buildPosterData(
  lang: Lang,
  summary: FinalSummary,
  {
    high = 0,
    top = 1,
    beat = null,
  }: { high?: number; top?: number; beat?: number | null } = {},
): PosterData {
  const copy = COPY[lang];
  const end = copy.end;
  const tale = pickTale(summary);
  const pair: [string, string] = copy.tale[tale.key] ?? ['', ''];
  const fill = (s: string) =>
    fmt(s, {
      n: tale.n !== undefined ? Number(tale.n).toLocaleString('en-US') : '',
      l: tale.l ?? '',
    });
  const num = (n: number) => Math.max(0, Math.floor(n)).toLocaleString('en-US');
  const hit = summary.score > high;
  const url = `${window.location.origin}${window.location.pathname}?s=${summary.score}`;

  return {
    lang,
    title: fill(pair[0]),
    story: fill(pair[1]),
    label: end.label,
    score: num(summary.score),
    hit,
    record: hit
      ? high
        ? end.record
        : end.first
      : !summary.score && !high
        ? end.none
        : summary.score === high
          ? end.tie
          : fmt(end.short, { n: num(high - summary.score) }),
    versus:
      beat === null
        ? ''
        : summary.score > beat
          ? fmt(end.over, { n: num(summary.score - beat) })
          : summary.score === beat
            ? fmt(end.even, { n: num(beat) })
            : fmt(end.under, { n: num(beat - summary.score) }),
    beaten: beat !== null && summary.score > beat,
    stats: [
      [end.reached, fmt(end.level, { n: summary.reached })],
      [end.longest, fmt(end.row, { n: summary.longest })],
    ],
    more: [
      [end.cuts, String(summary.cuts)],
      [
        end.fastest,
        summary.fastest === null
          ? end.dash
          : fmt(end.msec, { n: summary.fastest }),
      ],
      [end.top, fmt(end.level, { n: top })],
    ],
    name: copy.name,
    dare: copy.share.dare,
    host: window.location.host || POSTER_SITE,
    link: url,
    text: summary.score
      ? fmt(copy.share.text, {
          n: num(summary.score),
          l: summary.reached,
          k: summary.longest,
        })
      : copy.share.text0,
  };
}

export const endMood = (summary: FinalSummary, high: number): string =>
  summary.score
    ? summary.reached < 5
      ? 'peek'
      : summary.score > high
        ? 'party'
        : 'glare'
    : 'zero';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  maxW: number,
  color: string,
  { align = 'center' as CanvasTextAlign, ink = true, alpha = 1 } = {},
): { size: number; width: number } {
  ctx.font = `700 ${size}px ${POSTER_FONT_FAMILY}`;
  let w = ctx.measureText(text).width;
  if (w > maxW) {
    size *= maxW / w;
    ctx.font = `700 ${size}px ${POSTER_FONT_FAMILY}`;
    w = ctx.measureText(text).width;
  }
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = alpha;
  if (ink) {
    ctx.fillStyle = '#0a3f43';
    ctx.fillText(text, x, y + Math.max(3, size * 0.06));
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.globalAlpha = 1;
  return { size, width: w };
}

function hasContent(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    let min = 765;
    let max = 0;
    let trans = 0;
    for (let i = 0; i < data.length; i += 4 * 997) {
      const l = data[i] + data[i + 1] + data[i + 2];
      if (l < min) min = l;
      if (l > max) max = l;
      if (data[i + 3] < 250) trans++;
    }
    return !trans && max > 200 && max - min > 90;
  } catch {
    return false;
  }
}

function drawFallbackArt(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  const g = ctx.createRadialGradient(w / 2, h * 0.42, 60, w / 2, h * 0.42, h * 0.75);
  g.addColorStop(0, '#3fb3a8');
  g.addColorStop(0.55, '#1f8a8a');
  g.addColorStop(1, '#0a444e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const hand = (x: number, y: number, r: number, dir: number) => {
    ctx.fillStyle = '#e4d2b4';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.03, r * 0.21, r * 0.22, -dir * 0.2, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#fff1d6';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.21, r * 0.22, -dir * 0.2, 0, 7);
    ctx.fill();
  };

  const trio = [
    { cx: 266, cy: 1020, r: 134, hi: '#d2444a', col: '#a3202c', lo: '#64101a', look: 0.7, trait: 'blush', mouth: 'gasp', pose: 'cheeks' },
    { cx: 814, cy: 1020, r: 134, hi: '#4a72d8', col: '#1f3f9e', lo: '#102460', look: -0.7, trait: 'bags', mouth: 'teeth', pose: 'head' },
    { cx: 540, cy: 1026, r: 134, hi: '#8a4cc4', col: '#571f8a', lo: '#320f54', look: 0.2, trait: 'plaster', mouth: 'teeth', pose: 'belly' },
  ];

  for (const b of trio) {
    const gy = b.cy + b.r + 14;
    ctx.fillStyle = 'rgba(4,40,46,.42)';
    ctx.beginPath();
    ctx.ellipse(b.cx, gy + 4, b.r * 1.04, b.r * 0.19, 0, 0, 7);
    ctx.fill();
    const grad = ctx.createRadialGradient(b.cx - b.r * 0.32, b.cy - b.r * 0.36, b.r * 0.12, b.cx, b.cy, b.r * 1.08);
    grad.addColorStop(0, b.hi);
    grad.addColorStop(0.55, b.col);
    grad.addColorStop(1, b.lo);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(b.cx, b.cy, b.r, 0, 7);
    ctx.fill();
    for (const s of [-1, 1]) {
      const ex = b.cx + s * b.r * 0.31;
      const ey = b.cy - b.r * 0.04;
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.ellipse(ex, ey, b.r * 0.25, b.r * 0.33, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#08080a';
      ctx.beginPath();
      ctx.ellipse(ex + b.look * b.r * 0.09, ey + b.r * 0.01, b.r * 0.095, b.r * 0.115, 0, 0, 7);
      ctx.fill();
    }
    for (const s of [-1, 1]) {
      if (b.pose === 'cheeks') hand(b.cx + s * b.r * 0.72, b.cy + b.r * 0.38, b.r, s);
      else if (b.pose === 'head') hand(b.cx + s * b.r * 0.64, b.cy - b.r * 0.56, b.r, s);
      else hand(b.cx + s * b.r * 0.27, b.cy + b.r * 0.72, b.r, s);
    }
  }
  ctx.restore();
}

export function drawPoster(
  data: PosterData,
  grab3D?: () => HTMLCanvasElement | null,
): { canvas: HTMLCanvasElement; real: boolean } {
  const { w, h } = POSTER_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  let real = false;
  try {
    const snap = grab3D?.();
    if (snap) {
      ctx.drawImage(snap, 0, 0, w, h);
      real = hasContent(ctx, w, h);
    }
  } catch {
    real = false;
  }
  if (!real) drawFallbackArt(ctx, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(6,44,50,.5)');
  grad.addColorStop(0.5, 'rgba(6,44,50,.14)');
  grad.addColorStop(0.62, 'rgba(6,44,50,0)');
  grad.addColorStop(0.9, 'rgba(6,44,50,.2)');
  grad.addColorStop(1, 'rgba(6,44,50,.6)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  drawText(ctx, data.name, 60, 92, 46, 560, '#fff4dc', { align: 'left' });
  drawText(ctx, data.label, w - 60, 90, 38, 380, '#fff4dc', { align: 'right', alpha: 0.9 });
  drawText(ctx, data.title, w / 2, 212, 92, 940, '#fff4dc');
  drawText(ctx, data.story, w / 2, 272, 40, 940, '#d8f3ea');
  drawText(ctx, data.score, w / 2, 522, 290, 900, '#ffcf3a');

  if (data.hit) {
    ctx.font = `700 42px ${POSTER_FONT_FAMILY}`;
    const bw = ctx.measureText(data.record).width + 56;
    ctx.save();
    ctx.translate(w / 2, 611);
    ctx.rotate(-0.035);
    ctx.fillStyle = '#0a3f43';
    roundRect(ctx, -bw / 2, -30, bw, 74, 20);
    ctx.fill();
    ctx.fillStyle = '#ff4f3a';
    roundRect(ctx, -bw / 2, -37, bw, 74, 20);
    ctx.fill();
    drawText(ctx, data.record, 0, 14, 42, bw, '#fff8e8', { ink: false });
    ctx.restore();
  } else {
    drawText(ctx, data.record, w / 2, 606, 40, 940, '#fff4dc');
  }

  data.stats.forEach(([lbl, val], idx) => {
    const cx = w / 2 + (idx ? 1 : -1) * 215;
    drawText(ctx, lbl, cx, 684, 34, 390, '#d8f3ea');
    drawText(ctx, val, cx, 754, 68, 400, '#fff4dc');
  });

  return { canvas, real };
}
