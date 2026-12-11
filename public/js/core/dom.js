// Mini-bibliothèque DOM : création d'éléments sûre (aucun innerHTML → pas d'injection XSS).
//
//   h('div.card.big', { onClick: fn, dataset: { id: 3 }, style: { color: 'red' } }, 'texte', autreNoeud, [liste])
//   h('input.input', { type: 'text', value: 'x', onInput: (e) => … })
//
// - le sélecteur accepte des classes (div.a.b) et un identifiant (div#id)
// - props.class / props.className : chaîne, tableau ou objet { classe: booléen }
// - props.on<Event> : écouteur d'événement (onClick, onInput, onSubmit…)
// - les enfants null / false / undefined / true sont ignorés ; les tableaux sont aplatis

import { ICONS } from './icons.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const BOOL_PROPS = new Set(['checked', 'disabled', 'selected', 'readOnly', 'required', 'multiple', 'hidden', 'autofocus']);

function classList(v) {
  if (!v) return [];
  if (typeof v === 'string') return v.split(/\s+/).filter(Boolean);
  if (Array.isArray(v)) return v.flatMap(classList);
  if (typeof v === 'object') return Object.entries(v).filter(([, on]) => on).map(([k]) => k);
  return [];
}

export function appendChildren(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false || c === true) continue;
    if (Array.isArray(c)) appendChildren(el, c);
    else if (c instanceof Node) el.appendChild(c);
    else el.appendChild(document.createTextNode(String(c)));
  }
  return el;
}

function applyProps(el, props, isSvg) {
  if (!props) return;
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === 'class' || key === 'className') {
      for (const c of classList(value)) el.classList.add(c);
    } else if (key === 'style') {
      if (typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          if (v === null || v === undefined) continue;
          if (k.startsWith('--')) el.style.setProperty(k, v);
          else el.style[k] = v;
        }
      }
    } else if (key === 'dataset') {
      for (const [k, v] of Object.entries(value)) if (v !== undefined && v !== null) el.dataset[k] = v;
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'ref' && typeof value === 'function') {
      value(el);
    } else if (key === 'attrs') {
      for (const [k, v] of Object.entries(value)) if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? '' : v);
    } else if (isSvg) {
      el.setAttribute(key, value);
    } else if (BOOL_PROPS.has(key)) {
      el[key] = !!value;
    } else if (key in el && !key.includes('-') && key !== 'list' && key !== 'form') {
      el[key] = value;
    } else if (value !== false) {
      el.setAttribute(key, value === true ? '' : value);
    }
  }
}

export function h(selector, props, ...children) {
  if (props instanceof Node || Array.isArray(props) || typeof props !== 'object' || props === null) {
    if (props !== null && props !== undefined) children.unshift(props);
    props = null;
  }
  const m = selector.match(/^([a-zA-Z][a-zA-Z0-9-]*)?((?:[.#][^.#]+)*)$/);
  const tag = (m && m[1]) || 'div';
  const el = document.createElement(tag);
  if (m && m[2]) {
    for (const part of m[2].match(/[.#][^.#]+/g)) {
      if (part[0] === '.') el.classList.add(part.slice(1));
      else el.id = part.slice(1);
    }
  }
  applyProps(el, props, false);
  return appendChildren(el, children);
}

/** Élément SVG */
export function s(tag, props, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  applyProps(el, props, true);
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Icône SVG (jeu d'icônes inspiré de Feather, licence MIT) */
export function icon(name, cls = '') {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('class', `icon ${cls}`.trim());
  const def = ICONS[name] || ICONS.dots;
  for (const [tag, attrs] of def) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
    el.appendChild(child);
  }
  return el;
}

export function frag(...children) {
  return appendChildren(document.createDocumentFragment(), children);
}

export function mount(target, ...children) {
  target.replaceChildren();
  appendChildren(target, children);
  return target;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Remplace un nœud par un autre (utile pour rafraîchir une partie de page) */
export function replace(oldNode, newNode) {
  if (oldNode && oldNode.parentNode) oldNode.parentNode.replaceChild(newNode, oldNode);
  return newNode;
}

/** Rend une zone de page rafraîchissable : const zone = region(() => h(...)); zone.el ; zone.refresh() */
export function region(renderFn) {
  let el = renderFn();
  return {
    get el() { return el; },
    refresh() {
      const next = renderFn();
      el = replace(el, next);
      return el;
    },
  };
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
