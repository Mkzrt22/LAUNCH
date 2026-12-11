// Rendu sûr d'un « markdown léger » (titres, listes, gras, encadrés) en nœuds DOM.
import { h } from './dom.js';

function inline(text) {
  const parts = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(h('strong', null, m[1]));
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function renderMarkdown(src = '') {
  const root = h('div.md');
  const lines = String(src).replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    if (!t) { i++; continue; }
    if (t.startsWith('### ')) { root.appendChild(h('h3', null, inline(t.slice(4)))); i++; continue; }
    if (t.startsWith('## ')) { root.appendChild(h('h2', null, inline(t.slice(3)))); i++; continue; }
    if (t.startsWith('# ')) { root.appendChild(h('h2', null, inline(t.slice(2)))); i++; continue; }
    if (t === '---') { root.appendChild(h('hr')); i++; continue; }
    if (t.startsWith('>')) {
      const quote = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) { quote.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
      root.appendChild(h('blockquote', null, quote.filter(Boolean).map((q) => h('p', null, inline(q)))));
      continue;
    }
    if (/^[-*]\s+/.test(t)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^[-*]\s+/, '')); i++; }
      root.appendChild(h('ul', null, items.map((it) => h('li', null, inline(it)))));
      continue;
    }
    if (/^\d+[.)]\s+/.test(t)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^\d+[.)]\s+/, '')); i++; }
      root.appendChild(h('ol', null, items.map((it) => h('li', null, inline(it)))));
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3} |>|[-*]\s|\d+[.)]\s|---$)/.test(lines[i].trim())) { para.push(lines[i].trim()); i++; }
    root.appendChild(h('p', null, inline(para.join(' '))));
  }
  return root;
}
