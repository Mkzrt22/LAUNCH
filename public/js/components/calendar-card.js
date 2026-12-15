// « Mon planning dans l'agenda du téléphone » : lien d'abonnement iCalendar personnel et secret.
import { h, icon, mount } from '../core/dom.js';
import { api } from '../core/api.js';
import { withLoading, ok, fail, confirm, errorBox } from '../core/ui.js';
import { relative, date as frDate } from '../core/format.js';
import { qrSvg } from './qr.js';

async function copy(text, input) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    input?.select();
    document.execCommand?.('copy');
  }
  ok('Lien copié');
}

function howTo() {
  return h('details.small.calendar-howto', null,
    h('summary', null, icon('help-circle', 'icon-sm'), 'Comment l\'ajouter à mon agenda ?'),
    h('ul', null,
      h('li', null, h('strong', null, 'iPhone ou iPad : '), 'touchez « Ajouter à mon agenda », puis « S\'abonner ». Sinon : Réglages › Calendrier › Comptes › Ajouter un compte › Autre › « Ajouter un calendrier avec abonnement », puis collez le lien.'),
      h('li', null, h('strong', null, 'Android (Google Agenda) : '), 'touchez « Google Agenda » et validez l\'ajout, ou, sur un ordinateur : Google Agenda › « Autres agendas » › « + » › « À partir de l\'URL », puis collez le lien. Pensez à activer la synchronisation de ce nouvel agenda dans l\'application.'),
      h('li', null, h('strong', null, 'Outlook : '), '« Ajouter un calendrier » › « S\'abonner à partir du web ».')),
    h('p.tiny.muted', null, 'Selon l\'application, les changements de planning peuvent mettre quelques heures à apparaître : en cas de doute, AideSoin fait foi.'));
}

export function calendarCard() {
  const body = h('div.stack.gap-m', null, h('div.spinner'));
  const root = h('section.card.calendar-card', null,
    h('div.card-header', null, h('h2.card-title', null, icon('calendar-check'), 'Mon planning dans l\'agenda du téléphone')),
    h('div.card-body', null, body));

  async function load() {
    try {
      render(await api.get('/calendar/token'));
    } catch (err) {
      mount(body, errorBox(err, load));
    }
  }

  async function create(btn, replace) {
    if (replace && !await confirm('Créer un nouveau lien ? L\'ancien lien cessera de fonctionner sur les agendas où il a été ajouté.', { okLabel: 'Créer un nouveau lien' })) return;
    await withLoading(btn, async () => {
      try {
        const res = await api.post('/calendar/token', {});
        render(res, res);
      } catch (err) { fail(err); }
    });
  }

  async function revoke(btn) {
    if (!await confirm('Désactiver le lien ? Votre planning disparaîtra des agendas où il a été ajouté.', { okLabel: 'Désactiver', danger: true })) return;
    await withLoading(btn, async () => {
      try {
        render(await api.del('/calendar/token'));
        ok('Lien désactivé');
      } catch (err) { fail(err); }
    });
  }

  function render(st, fresh = null) {
    const intro = h('p.small', null, 'Vos postes s\'affichent dans l\'agenda de votre téléphone ou de votre ordinateur et se mettent à jour quand le planning change.');
    const privacy = h('p.tiny.muted.row.top.gap-xs.calendar-privacy', null, icon('lock', 'icon-sm'),
      h('span', null, 'Le lien donne accès à vos horaires seulement (ni résident, ni collègue). Ne le partagez pas : vous pouvez le désactiver à tout moment.'));
    if (fresh) {
      const url = `${location.origin}${fresh.path}`;
      const webcal = url.replace(/^https?:/, 'webcal:');
      const input = h('input.input.calendar-url', { value: url, readOnly: true, attrs: { 'aria-label': 'Lien d\'abonnement à votre planning' } });
      input.addEventListener('focus', () => input.select());
      mount(body,
        h('div.callout.callout-success', { attrs: { role: 'status' } }, icon('check-circle'),
          h('div', null, h('strong', null, 'Votre lien est prêt. '), 'Ajoutez-le maintenant : pour des raisons de sécurité, il ne sera plus affiché ensuite.')),
        input,
        h('div.row.wrap.gap-s', null,
          h('a.btn.btn-primary', { href: webcal }, icon('calendar-check'), 'Ajouter à mon agenda'),
          h('a.btn', { href: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), 'Google Agenda'),
          h('button.btn', { onClick: () => copy(url, input) }, icon('copy'), 'Copier le lien')),
        h('div.calendar-qr.hide-mobile', null,
          qrSvg(url.replace(/\.ics$/, ''), { label: 'QR code de la page d\'abonnement à votre planning' }),
          h('p.small', null, 'Sur ordinateur : scannez ce code avec l\'appareil photo de votre téléphone, puis choisissez votre agenda.')),
        howTo(),
        privacy);
      return;
    }
    if (st.active) {
      mount(body,
        intro,
        h('p.small', null, icon('check-circle', 'icon-sm text-success'), ` Lien d'abonnement actif depuis le ${frDate(st.created_at.slice(0, 10))}`,
          st.last_used_at ? ` · dernière mise à jour par votre agenda ${relative(st.last_used_at)}` : ' · pas encore utilisé par un agenda', '.'),
        h('div.row.wrap.gap-s', null,
          h('button.btn', { onClick: (e) => create(e.currentTarget, true) }, icon('refresh'), 'Créer un nouveau lien'),
          h('button.btn.btn-ghost', { onClick: (e) => revoke(e.currentTarget) }, icon('x'), 'Désactiver')),
        h('p.tiny.muted', null, 'Le lien n\'est affiché qu\'une fois, à sa création. Pour l\'ajouter sur un autre appareil, créez un nouveau lien.'),
        privacy);
      return;
    }
    mount(body,
      intro,
      h('div', null, h('button.btn.btn-primary', { onClick: (e) => create(e.currentTarget, false) }, icon('plus'), 'Créer mon lien d\'abonnement')),
      privacy);
  }

  load();
  return root;
}
