// Ouverture d'un dossier depuis l'étiquette QR d'une chambre (#/chambre/112).
import { h, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { navigate } from '../core/router.js';
import { empty, roomBadge } from '../core/ui.js';
import { residentName } from '../core/format.js';

export default async function roomPage(ctx) {
  const room = ctx.params.room || '';
  ctx.setTitle(`Chambre ${room}`);
  const list = await api.get(`/residents/by-room/${encodeURIComponent(room)}`);
  if (list.length === 1) {
    navigate(`/residents/${list[0].id}`, { replace: true });
    return h('div.page');
  }
  return h('div.page', null,
    h('div.page-header', null,
      h('div', null, h('h1.page-title', null, `Chambre ${room}`),
        h('div.page-subtitle', null, list.length ? 'Choisissez le résident' : 'Étiquette QR de chambre'))),
    list.length
      ? h('div.card', null, h('div.list', null, list.map((r) => h('a.list-item', { href: `#/residents/${r.id}` },
        roomBadge(r.room),
        h('div.list-item-main', null, h('div.list-item-title', null, residentName(r, { civility: true }))),
        icon('chevron-right', 'muted')))))
      : empty('home', 'Aucun résident dans cette chambre', 'La chambre est peut-être libre, ou le résident a changé de chambre.',
        h('a.btn', { href: '#/residents' }, icon('users'), 'Liste des résidents')));
}
