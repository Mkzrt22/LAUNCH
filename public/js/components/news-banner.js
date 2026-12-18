// Bandeau de l'accueil : « Bienvenue » à la première connexion, puis « Quoi de neuf ? » après chaque
// nouvelle édition des nouveautés (core/news.js). Il disparaît une fois vu ou fermé (préférence news_seen,
// enregistrée sur le serveur : elle suit la personne d'un appareil à l'autre).
import { h, icon } from '../core/dom.js';
import { state } from '../core/store.js';
import { api } from '../core/api.js';
import { NEWS, LATEST_NEWS } from '../core/news.js';

export function newsBanner() {
  const holder = h('div.news-banner-holder');
  const seen = state.user?.preferences?.news_seen;
  if (!state.user || seen === LATEST_NEWS) return holder;

  const markSeen = () => {
    state.user.preferences = { ...(state.user.preferences || {}), news_seen: LATEST_NEWS };
    api.patch('/auth/preferences', { news_seen: LATEST_NEWS }).catch(() => { /* hors ligne : réessayé à la prochaine fermeture */ });
  };
  const close = () => { markSeen(); holder.replaceChildren(); };
  const closeBtn = h('button.btn.btn-ghost.btn-icon.btn-sm', { attrs: { 'aria-label': 'Fermer', title: 'Fermer' }, onClick: close }, icon('x'));

  const welcome = !seen;
  const latest = NEWS[0];
  const body = welcome
    ? h('div.grow', null,
      h('h2.news-banner-title', null, `Bienvenue sur ${state.settings?.app_name || 'AideSoin'}`),
      h('div.small.muted.mt-s', null, 'Valider un soin, rédiger une transmission, travailler sans réseau, installer l\'application sur le téléphone… l\'aide répond pas à pas aux questions fréquentes.'),
      h('div.row.gap-s.wrap.mt-s', null,
        h('a.btn.btn-primary.btn-sm', { href: '#/aide', onClick: markSeen }, icon('help-circle', 'icon-sm'), 'Ouvrir l\'aide')))
    : h('div.grow', null,
      h('h2.news-banner-title', null, 'Quoi de neuf ?'),
      h('ul.small', null, latest.items.slice(0, 3).map((it) => h('li', null, it.title))),
      h('div.row.gap-s.wrap', null,
        h('a.btn.btn-primary.btn-sm', { href: '#/aide?section=nouveautes', onClick: markSeen }, icon('sparkles', 'icon-sm'), `Voir les ${latest.items.length} nouveautés`)));

  holder.append(h('section.card.news-banner', { attrs: { 'aria-label': welcome ? 'Bienvenue' : 'Nouveautés' } },
    h('span.news-icon', null, icon(welcome ? 'smile' : 'sparkles')), body, closeBtn));
  return holder;
}
