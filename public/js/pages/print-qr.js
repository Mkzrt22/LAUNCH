// Étiquettes QR des chambres : scannées avec l'appareil photo d'un téléphone, elles ouvrent
// le dossier du résident de la chambre (après connexion). Le QR code ne contient aucune donnée de santé.
import { h, icon, mount } from '../core/dom.js';
import { state, sectorName } from '../core/store.js';
import { api } from '../core/api.js';
import { errorBox, sectorSelect, checkbox, select } from '../core/ui.js';
import { residentName } from '../core/format.js';
import { setQuery } from '../core/router.js';
import { qrSvg } from '../components/qr.js';

export const roomUrl = (room) => `${location.origin}/#/chambre/${encodeURIComponent(room)}`;

export default async function printQr(ctx) {
  ctx.setTitle('Étiquettes QR des chambres');
  const f = {
    sector: ctx.query.sector ? Number(ctx.query.sector) : state.sector,
    names: ctx.query.noms === '1',
    large: ctx.query.taille === 'grande',
  };
  const pageEl = h('div.print-page.qr-sheet');
  let residents = [];

  async function load() {
    mount(pageEl, h('div.page-loading', null, h('div.spinner')));
    try {
      residents = await api.get('/residents', f.sector ? { sector: f.sector } : {});
      if (!ctx.isActive()) return;
      render();
    } catch (err) {
      mount(pageEl, errorBox(err, load));
    }
  }

  function render() {
    const rooms = new Map();
    for (const r of residents) {
      if (!r.room) continue;
      if (!rooms.has(r.room)) rooms.set(r.room, { room: r.room, sector_id: r.sector_id, residents: [] });
      rooms.get(r.room).residents.push(r);
    }
    const list = [...rooms.values()].sort((a, b) => a.room.localeCompare(b.room, 'fr', { numeric: true }));
    pageEl.classList.toggle('qr-large', f.large);
    mount(pageEl,
      h('h1.sr-only', null, 'Étiquettes QR des chambres'),
      list.length
        ? h('div.qr-grid', null, list.map((x) => h('article.qr-label', null,
          qrSvg(roomUrl(x.room), { label: `QR code de la chambre ${x.room}`, ecl: 'Q' }),
          h('div.qr-room', null, `Chambre ${x.room}`),
          f.names ? h('div.qr-names', null, x.residents.map((r) => residentName(r, { civility: true })).join(' · ')) : null,
          h('div.qr-sector', null, sectorName(x.sector_id) || ''),
          h('div.qr-hint', null, 'Scannez avec l\'appareil photo pour ouvrir le dossier (connexion requise).'))))
        : h('p', null, 'Aucune chambre occupée pour ce secteur.'));
  }

  const toolbar = h('div.print-toolbar.wrap', null,
    h('a.btn', { href: '#/residents' }, icon('arrow-left', 'icon-sm'), 'Retour'),
    sectorSelect(f.sector, (v) => { f.sector = v; setQuery({ sector: v || null }); load(); }),
    select([['petite', '12 étiquettes par page'], ['grande', '4 étiquettes par page']], f.large ? 'grande' : 'petite', {
      attrs: { 'aria-label': 'Taille des étiquettes' },
      onChange: (e) => { f.large = e.target.value === 'grande'; setQuery({ taille: f.large ? 'grande' : null }); render(); },
    }),
    checkbox('Noms des résidents', f.names, (v) => { f.names = v; setQuery({ noms: v ? '1' : null }); render(); }),
    h('button.btn.btn-primary', { onClick: () => window.print() }, icon('printer'), 'Imprimer'));
  const note = h('div.callout.callout-info.no-print.qr-note', null, icon('info'),
    h('div.small', null, 'Chaque QR code contient seulement l\'adresse de l\'application et le numéro de la chambre : aucune donnée de santé. ',
      'Collez l\'étiquette à l\'intérieur de la chambre ou dans le classeur du chariot de soins. Si le résident change de chambre, l\'étiquette reste valable : elle ouvre le dossier de l\'occupant actuel.'));

  const root = h('div.page.print-wrap', null, toolbar, note, pageEl);
  await load();
  return root;
}
