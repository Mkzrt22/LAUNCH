// Affichage d'une alerte avec ses actions (prise en compte, résolution).
import { h, icon } from '../core/dom.js';
import { can } from '../core/store.js';
import { api } from '../core/api.js';
import { levelBadge, badge, promptText, ok, fail } from '../core/ui.js';
import { relative, residentName } from '../core/format.js';

export function alertItem(a, { onChange, showResident = true } = {}) {
  const tone = a.status === 'resolue' ? '' : a.level === 'critique' ? 'tone-danger' : a.level === 'attention' ? 'tone-warning' : '';
  const ack = async (btn) => {
    try { btn.classList.add('loading'); await api.post(`/alerts/${a.id}/ack`); ok('Alerte prise en compte.'); onChange?.(); } catch (e) { fail(e); btn.classList.remove('loading'); }
  };
  const resolve = async () => {
    const note = await promptText({ title: 'Résoudre l\'alerte', label: 'Ce qui a été fait (facultatif)', placeholder: 'Ex. : IDE prévenu(e), contrôle normal à 11 h…', okLabel: 'Résoudre' });
    if (note === null) return;
    try { await api.post(`/alerts/${a.id}/resolve`, { note: note || null }); ok('Alerte résolue.'); onChange?.(); } catch (e) { fail(e); }
  };
  return h(`div.card.${tone || 'card-flat'}`, { style: { padding: '0.85rem 1rem' } },
    // Sur écran étroit, les boutons passent sous le texte au lieu de le recouvrir
    h('div.row.top.gap-s.wrap', null,
      icon(a.level === 'info' ? 'info' : 'alert', a.level === 'critique' ? 'text-danger' : a.level === 'attention' ? 'text-warning' : 'text-info'),
      h('div', { style: { flex: '1 1 13rem', minWidth: 0 } },
        h('div.row.wrap.gap-s', null,
          h('strong', null, a.title),
          levelBadge(a.level),
          a.status === 'prise_en_compte' ? badge('Prise en compte', 'info', 'eye') : null,
          a.status === 'resolue' ? badge('Résolue', 'success', 'check') : null),
        showResident && a.resident_id ? h('a.small.strong', { href: `#/residents/${a.resident_id}` }, residentName(a, { civility: false, room: true })) : null,
        a.message ? h('div.small.text-2.mt-s', null, a.message) : null,
        h('div.tiny.muted.mt-s', null,
          relative(a.created_at),
          a.created_by_name ? ` · signalée par ${a.created_by_name}` : a.source === 'regle' || a.source === 'observation' ? ' · alerte automatique' : '',
          a.ack_by_name ? ` · vue par ${a.ack_by_name}` : '',
          a.resolved_by_name ? ` · résolue par ${a.resolved_by_name}` : ''),
        a.note ? h('div.small.mt-s', null, icon('check', 'icon-sm'), ' ', a.note) : null),
      a.status !== 'resolue' ? h('div.row.gap-s.wrap', { style: { justifyContent: 'flex-end', marginLeft: 'auto' } },
        a.status === 'active' ? h('button.btn.btn-sm', { onClick: (e) => ack(e.currentTarget) }, icon('eye', 'icon-sm'), 'Vu') : null,
        can('alerts.resolve') ? h('button.btn.btn-sm.btn-success', { onClick: resolve }, icon('check', 'icon-sm'), 'Résoudre') : null) : null));
}
