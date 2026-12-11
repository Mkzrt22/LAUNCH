// Graphiques SVG légers (courbes et histogrammes), sans dépendance.
import { s, h } from './dom.js';
import { num, shortDate, time } from './format.js';

const W = 640;

function niceRange(min, max, padRatio = 0.08) {
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * padRatio;
  return [min - pad, max + pad];
}

/**
 * Courbe temporelle.
 * points : [{ t: timestamp ms, y, y2?, label? }]
 * options : { height, unit, yMin, yMax, bands: [{ from, to, cls }], digits, xFormat: 'date'|'time' }
 */
export function lineChart(points, opts = {}) {
  const height = opts.height || 200;
  const m = { l: 42, r: 12, t: 12, b: 26 };
  const iw = W - m.l - m.r; const ih = height - m.t - m.b;
  if (!points.length) return h('div.empty.small', null, 'Aucune donnée sur la période');
  const ts = points.map((p) => p.t);
  const ys = points.flatMap((p) => [p.y, p.y2]).filter((v) => v !== null && v !== undefined);
  let [y0, y1] = niceRange(opts.yMin ?? Math.min(...ys), opts.yMax ?? Math.max(...ys));
  for (const b of opts.bands || []) { y0 = Math.min(y0, b.from ?? y0); y1 = Math.max(y1, Math.min(b.to ?? y1, y1)); }
  if (opts.yMin !== undefined) y0 = Math.min(opts.yMin, Math.min(...ys));
  if (opts.yMax !== undefined) y1 = Math.max(opts.yMax, Math.max(...ys));
  const t0 = Math.min(...ts); const t1 = Math.max(...ts) === t0 ? t0 + 86400000 : Math.max(...ts);
  const x = (t) => m.l + ((t - t0) / (t1 - t0)) * iw;
  const y = (v) => m.t + ih - ((v - y0) / (y1 - y0)) * ih;
  const digits = opts.digits ?? 1;

  const ticks = 4;
  const grid = [];
  for (let i = 0; i <= ticks; i++) {
    const v = y0 + ((y1 - y0) * i) / ticks;
    grid.push(s('line', { class: 'grid-line', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    grid.push(s('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, num(v, digits)));
  }
  const bands = (opts.bands || []).map((b) => {
    const top = y(Math.min(b.to ?? y1, y1)); const bottom = y(Math.max(b.from ?? y0, y0));
    return s('rect', { class: b.cls || 'band-danger', x: m.l, width: iw, y: top, height: Math.max(0, bottom - top) });
  });
  const xLabels = [];
  const nLabels = Math.min(6, points.length);
  for (let i = 0; i < nLabels; i++) {
    const t = t0 + ((t1 - t0) * i) / Math.max(1, nLabels - 1);
    const d = new Date(t);
    const lbl = opts.xFormat === 'time' ? time(d.toISOString()) : shortDate(d.toISOString().slice(0, 10)).replace(/\.$/, '');
    xLabels.push(s('text', { x: x(t), y: height - 6, 'text-anchor': i === 0 ? 'start' : i === nLabels - 1 ? 'end' : 'middle' }, lbl));
  }
  const path = (key) => points.filter((p) => p[key] !== null && p[key] !== undefined)
    .map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');
  const series = [s('path', { class: 'line', d: path('y') })];
  if (points.some((p) => p.y2 !== null && p.y2 !== undefined)) series.push(s('path', { class: 'line-2', d: path('y2') }));
  const dots = points.map((p) => {
    const title = s('title', null, `${p.label || ''} ${num(p.y, digits)}${p.y2 != null ? ` / ${num(p.y2, digits)}` : ''} ${opts.unit || ''}`);
    return [
      s('circle', { class: `pt${p.alert ? ' alert' : ''}`, cx: x(p.t), cy: y(p.y), r: points.length > 40 ? 2.5 : 3.5 }, title),
      p.y2 != null ? s('circle', { class: 'pt-2', cx: x(p.t), cy: y(p.y2), r: points.length > 40 ? 2.5 : 3.5 }) : null,
    ];
  });
  return s('svg', { class: 'chart', viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': opts.label || 'Graphique' },
    bands, grid, s('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }), series, dots, xLabels);
}

/**
 * Histogramme vertical.
 * items : [{ label, value, cls?, title? }]
 * options : { height, target, max, unit, showValues }
 */
export function barChart(items, opts = {}) {
  const height = opts.height || 190;
  const m = { l: 40, r: 10, t: 16, b: 28 };
  const iw = W - m.l - m.r; const ih = height - m.t - m.b;
  if (!items.length) return h('div.empty.small', null, 'Aucune donnée sur la période');
  const max = Math.max(opts.max || 0, opts.target || 0, ...items.map((i) => i.value || 0)) || 1;
  const y = (v) => m.t + ih - (v / max) * ih;
  const bw = iw / items.length;
  const grid = [];
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4;
    grid.push(s('line', { class: 'grid-line', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    grid.push(s('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, num(v, 0)));
  }
  const every = Math.ceil(items.length / 12);
  const bars = items.map((it, i) => {
    const bx = m.l + i * bw + bw * 0.15; const w = bw * 0.7;
    const v = it.value || 0;
    return [
      s('rect', { class: `bar ${it.cls || ''}`, x: bx, y: y(v), width: w, height: Math.max(0, m.t + ih - y(v)), rx: 3 },
        s('title', null, it.title || `${it.label} : ${num(v, 0)} ${opts.unit || ''}`)),
      opts.showValues && v ? s('text', { class: 'value-label', x: bx + w / 2, y: y(v) - 4, 'text-anchor': 'middle' }, num(v, 0)) : null,
      i % every === 0 ? s('text', { x: bx + w / 2, y: height - 8, 'text-anchor': 'middle' }, it.label) : null,
    ];
  });
  const target = opts.target ? s('line', { class: 'target', x1: m.l, x2: W - m.r, y1: y(opts.target), y2: y(opts.target) }) : null;
  return s('svg', { class: 'chart', viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': opts.label || 'Histogramme' },
    grid, s('line', { class: 'axis', x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }), bars, target);
}

/** Barres horizontales simples : [{ label, value }] */
export function hBars(items, { max, unit = '', format } = {}) {
  const mx = max || Math.max(1, ...items.map((i) => i.value));
  return h('div', null, items.map((it) => h('div.hbar', null,
    h('div.truncate', { attrs: { title: it.label } }, it.label),
    h('div.track', null, h('div.fill', { style: { width: `${Math.round((it.value / mx) * 100)}%`, background: it.color || null } })),
    h('div.strong.tabular', null, format ? format(it.value) : `${num(it.value, 0)}${unit}`))));
}

/** Anneau de score (quiz, taux) */
export function ring(pctValue, { size = 120, label } = {}) {
  const r = 52; const c = 2 * Math.PI * r;
  const tone = pctValue >= 80 ? 'var(--success)' : pctValue >= 50 ? 'var(--warning)' : 'var(--danger)';
  return s('svg', { class: 'score-ring', viewBox: '0 0 120 120', width: size, height: size },
    s('circle', { cx: 60, cy: 60, r, fill: 'none', stroke: 'var(--surface-3)', 'stroke-width': 12 }),
    s('circle', { cx: 60, cy: 60, r, fill: 'none', stroke: tone, 'stroke-width': 12, 'stroke-linecap': 'round', 'stroke-dasharray': `${(c * pctValue) / 100} ${c}`, transform: 'rotate(-90 60 60)' }),
    s('text', { x: 60, y: label ? 62 : 68, 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 700, fill: 'var(--text)' }, `${pctValue}%`),
    label ? s('text', { x: 60, y: 82, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--text-3)' }, label) : null);
}
