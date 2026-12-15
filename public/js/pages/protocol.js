// Détail d'un protocole : lecture, attestation « lu et compris », quiz associé, suivi des lectures.
import { h, icon, mount } from '../core/dom.js';
import { can } from '../core/store.js';
import { api } from '../core/api.js';
import { refreshBadges } from '../core/realtime.js';
import { renderMarkdown } from '../core/markdown.js';
import { dateTime, relative, date as fmtDate } from '../core/format.js';
import {
  tabs, badge, errorBox, spinner, withLoading, ok, progress, avatar, segmented,
} from '../core/ui.js';
import { openProtocolForm } from './protocols.js';

const ROLE_LABELS = {
  aide_soignant: 'Aide-soignant(e)',
  infirmier: 'Infirmier(e)',
  cadre: 'Cadre de santé / IDEC',
  admin: 'Administrateur',
};

export default async function protocolPage(ctx) {
  const id = Number(ctx.params.id);
  const editor = can('protocols.edit');
  const tracker = can('protocols.acks');

  let [p, quizzes] = await Promise.all([
    api.get(`/protocols/${id}`),
    api.get('/quizzes').catch(() => []),
  ]);
  let activeTab = tracker && ctx.query.tab === 'lectures' ? 'lectures' : 'contenu';
  const root = h('div.page.page-narrow.protocol-page');
  const body = h('div');

  function ackBlock() {
    if (!p.published) {
      return h('div.callout.callout-warning', null, icon('edit'),
        h('div', null, h('div.strong', null, 'Brouillon'), h('div.small', null, 'Ce protocole n\'est pas encore publié : il n\'est visible que par les personnes habilitées à le modifier.')));
    }
    if (p.acked_at) {
      return h('div.callout.callout-success.ack-box', null, icon('check-circle'),
        h('div', null,
          h('div.strong', null, 'Lu et compris'),
          h('div.small', null, `Vous avez attesté la lecture de la version ${p.version} le ${dateTime(p.acked_at)}.`)));
    }
    return h('div.callout.callout-warning.ack-box', null, icon('eye'),
      h('div.grow', null,
        h('div.strong', null, 'Lecture à attester'),
        h('div.small', null, p.version > 1
          ? `Ce protocole a été mis à jour (version ${p.version}). Merci de le relire puis d'attester votre lecture.`
          : 'Après avoir lu attentivement ce protocole, attestez votre lecture.')),
      h('button.btn.btn-success', { onClick: (ev) => withLoading(ev.currentTarget, acknowledge) }, icon('check'), 'J\'ai lu et compris'));
  }

  async function acknowledge() {
    await api.post(`/protocols/${id}/ack`);
    p = await api.get(`/protocols/${id}`);
    ok('Merci ! Votre lecture est enregistrée.');
    refreshBadges();
    render();
  }

  function quizBlock() {
    const qz = quizzes.find((x) => x.protocol_id === id);
    if (!qz) return null;
    return h('div.card.quiz-link', null, h('div.card-body.row.wrap', null,
      h('span.proto-icon', null, icon('award')),
      h('div.grow', null,
        h('div.strong', null, 'Testez vos connaissances'),
        h('div.small.text-2', null, `${qz.title} · ${qz.questions_count} questions`,
          qz.best_pct !== null ? ` · meilleur score : ${qz.best_pct} %` : '')),
      h('a.btn.btn-outline', { href: `#/formation/${qz.id}` }, icon('award'), qz.attempts ? 'Refaire le quiz' : 'Faire le quiz')));
  }

  function contentView() {
    return h('div.stack.gap-m', null,
      ackBlock(),
      p.summary ? h('div.callout.callout-info', null, icon('info'), h('div', null, p.summary)) : null,
      h('article.card.proto-content', null, h('div.card-body', null, renderMarkdown(p.content))),
      p.published && !p.acked_at ? h('div.center.no-print', null,
        h('button.btn.btn-success.btn-lg', { onClick: (ev) => withLoading(ev.currentTarget, acknowledge) }, icon('check'), 'J\'ai lu et compris')) : null,
      quizBlock(),
      h('p.tiny.muted.disclaimer', null, icon('info', 'icon-sm'), ' Contenu indicatif à valider par l\'IDEC et le médecin coordonnateur de l\'établissement avant application.'));
  }

  async function readsView() {
    const box = h('div', null, h('div.center.mt-m', null, spinner()));
    (async () => {
      try {
        const data = await api.get(`/protocols/${id}/acks`);
        const read = data.users.filter((u) => u.acked_at);
        const pct = data.users.length ? Math.round((read.length / data.users.length) * 100) : 0;
        let filter = 'tous';
        const listEl = h('div.list');
        const roles = ['tous', 'non_lu', 'lu'];
        const renderUsers = () => {
          const items = data.users.filter((u) => (filter === 'tous') || (filter === 'lu' ? u.acked_at : !u.acked_at));
          mount(listEl, items.length ? items.map((u) => {
            const [first, ...rest] = u.name.split(' ');
            return h('div.list-item', null,
              avatar(first, rest.join(' '), 'avatar-sm'),
              h('div.list-item-main', null, h('div.list-item-title', null, u.name), h('div.list-item-meta', null, ROLE_LABELS[u.role] || u.role)),
              u.acked_at ? h('span.small.text-success', { attrs: { title: dateTime(u.acked_at) } }, icon('check', 'icon-sm'), ` ${fmtDate(u.acked_at.slice(0, 10))}`) : badge('Non lu', 'warning'));
          }) : h('div.small.muted.card-body', null, 'Personne dans cette catégorie.'));
        };
        renderUsers();
        mount(box,
          h('div.card', null,
            h('div.card-body.stack.gap-s', null,
              h('div.row.between.wrap', null,
                h('div', null, h('div.strong', null, `Version ${data.version} — taux de lecture`), h('div.small.muted', null, `${read.length} agent(s) sur ${data.users.length} ont attesté leur lecture.`)),
                h('div.kpi-value', { class: pct >= 80 ? 'text-success' : pct >= 50 ? 'text-warning' : 'text-danger' }, `${pct} %`)),
              progress(read.length, data.users.length, '', 'Lectures de l\'équipe'),
              segmented({ tous: `Tous (${data.users.length})`, non_lu: `Non lu (${data.users.length - read.length})`, lu: `Lu (${read.length})` }, filter, (v) => { filter = roles.includes(v) ? v : 'tous'; renderUsers(); })),
            listEl),
          h('p.tiny.muted.mt-s', null, 'Seules les attestations de la version en vigueur sont comptabilisées.'));
      } catch (err) {
        mount(box, errorBox(err, () => render()));
      }
    })();
    return box;
  }

  function render() {
    const header = h('div.page-header', null,
      h('div', null,
        h('a.back-link.no-print', { href: '#/protocoles' }, icon('arrow-left', 'icon-sm'), 'Protocoles'),
        h('div.row.wrap.gap-s.mb-s', null, badge(p.category, 'primary', 'book'), !p.published ? badge('Brouillon', 'neutral') : null),
        h('h1.page-title', null, p.title),
        h('div.page-subtitle.small', null, `Version ${p.version}`,
          p.updated_at ? ` · mise à jour ${relative(p.updated_at)}` : '',
          p.updated_by_name ? ` par ${p.updated_by_name}` : '')),
      h('div.page-actions.no-print', null,
        h('button.btn', { onClick: () => window.print(), attrs: { title: 'Imprimer' } }, icon('printer'), h('span.btn-label', null, 'Imprimer')),
        editor ? h('button.btn', {
          onClick: async () => {
            let cats = [];
            try { cats = (await api.get('/protocols')).map((x) => x.category); } catch { /* ignore */ }
            openProtocolForm({
              protocol: p,
              categories: cats,
              onSaved: async () => { p = await api.get(`/protocols/${id}`); render(); },
            });
          },
        }, icon('edit'), h('span.btn-label', null, 'Modifier')) : null));

    const tabBar = tracker ? tabs([
      ['contenu', 'Protocole'],
      ['lectures', 'Suivi des lectures'],
    ], activeTab, (k) => { activeTab = k; renderBody(); }) : null;
    if (tabBar) tabBar.classList.add('no-print');

    mount(root, header, tabBar, body);
    renderBody();
  }

  async function renderBody() {
    mount(body, activeTab === 'lectures' ? await readsView() : contentView());
  }

  ctx.on('rt:protocol', async (data) => {
    if (Number(data?.id) !== id) return;
    try {
      p = await api.get(`/protocols/${id}`);
      if (ctx.isActive()) render();
    } catch { /* ignore */ }
  });

  render();
  return root;
}
