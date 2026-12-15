// QR code en SVG (vectoriel : net à l'impression comme à l'écran).
import { s } from '../core/dom.js';
import { encodeQr, qrPath } from '../core/qrcode.js';

/**
 * @param {string} text contenu (URL…)
 * @param {{ label?: string, ecl?: 'L'|'M'|'Q'|'H', border?: number, cls?: string }} opts
 */
export function qrSvg(text, { label = 'QR code', ecl = 'M', border = 4, cls = 'qr' } = {}) {
  const qr = encodeQr(text, { ecl });
  const dim = qr.size + border * 2;
  return s('svg', {
    viewBox: `0 0 ${dim} ${dim}`,
    class: cls,
    role: 'img',
    'aria-label': label,
    'shape-rendering': 'crispEdges',
  },
  s('rect', { width: dim, height: dim, fill: '#fff' }),
  s('path', { d: qrPath(qr, border), fill: '#000' }));
}
