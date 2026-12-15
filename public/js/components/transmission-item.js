// Affichage d'une transmission (liste, fiche résident, tableau de bord).
import { h, icon } from '../core/dom.js';
import { state, label } from '../core/store.js';
import { api } from '../core/api.js';
import { badge, priorityBadge, confirm, ok, fail } from '../core/ui.js';
import { relative, residentName } from '../core/format.js';
import { openTransmissionForm } from './transmission-form.js';

export function transmissionItem(t, { showResident = true, onChange, compact = false } = {}) {
  const mine = t.user_id === state.user.id;
  const editHours = state.settings?.security?.transmission_edit_hours ?? 24;
  const canEdit = state.permissions.has('transmissions.moderate') || (mine && Date.now() - Date.parse(t.created_at) < editHours * 3600000);
  const canDelete = state.permissions.has('transmissions.moderate') || (mine && Date.now() - Date.parse(t.created_at) < 3600000);
  const el = h('article.transmission', { class: { unread: !t.is_read && !mine, urgente: t.priority === 'urgente', importante: t.priority === 'importante' } });

  const markRead = async () => {
    if (t.is_read || mine) return;
    try {
      await api.post('/transmissions/read', { ids: [t.id] });
      t.is_read = true;
      el.classList.remove('unread');
      readBtn?.remove();
      onChange?.('read', t);
    } catch (e) { fail(e); }
  };
  const readBtn = !t.is_read && !mine ? h('button.btn.btn-sm.btn-outline', { onClick: markRead }, icon('check', 'icon-sm'), 'Lu') : null;

  el.append(
    h('div.transmission-head', null,
      showResident && t.resident_id ? h('a.strong', { href: `#/residents/${t.resident_id}` }, residentName(t, { civility: false, room: true })) : null,
      showResident && !t.resident_id ? badge('Général', 'info', 'users') : null,
      badge(label('transmission_categories', t.category), 'neutral'),
      priorityBadge(t.priority),
      h('span.spacer'),
      h('span.tiny.muted', { attrs: { title: new Date(t.created_at).toLocaleString('fr-FR') } }, relative(t.created_at)),
    ),
    h('div.transmission-target.mt-s', null, t.target),
    compact ? (t.data ? h('div.small.text-2.truncate', null, t.data) : null) : h('div.dar', null,
      t.data ? [h('div.k', null, 'D'), h('div.v', null, t.data)] : null,
      t.action ? [h('div.k', null, 'A'), h('div.v', null, t.action)] : null,
      t.result ? [h('div.k', null, 'R'), h('div.v', null, t.result)] : null),
    h('div.row.mt-s.wrap', null,
      h('span.tiny.muted', null, `${t.author}${t.shift ? ` · poste du ${t.shift}` : ''}${t.edited_at ? ' · modifiée' : ''}${t.read_count ? ` · lue par ${t.read_count}` : ''}`),
      h('span.spacer'),
      readBtn,
      canEdit && !compact ? h('button.btn.btn-sm.btn-ghost', { onClick: () => openTransmissionForm({ transmission: t, onSaved: () => onChange?.('edit', t) }) }, icon('edit', 'icon-sm'), 'Modifier') : null,
      canDelete && !compact ? h('button.btn.btn-sm.btn-ghost', {
        attrs: { 'aria-label': 'Supprimer la transmission', title: 'Supprimer' },
        onClick: async () => {
          if (!(await confirm('Supprimer cette transmission ? Elle restera tracée dans le journal.', { danger: true, okLabel: 'Supprimer' }))) return;
          try { await api.del(`/transmissions/${t.id}`); ok('Transmission supprimée.'); el.remove(); onChange?.('delete', t); } catch (e) { fail(e); }
        },
      }, icon('trash', 'icon-sm')) : null));
  return el;
}
