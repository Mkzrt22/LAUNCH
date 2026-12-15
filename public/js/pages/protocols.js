// Bibliothèque des protocoles et fiches techniques (avec attestation de lecture).
import { h, icon, mount, debounce } from '../core/dom.js';
import { can } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery, navigate } from '../core/router.js';
import { renderMarkdown } from '../core/markdown.js';
import { relative, plural } from '../core/format.js';
import {
  pageHeader, empty, badge, modal, field, switchInput, withLoading, ok, progress,
} from '../core/ui.js';

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Formulaire de création / modification d'un protocole (partagé avec la page de détail).
 * openProtocolForm({ protocol, categories, onSaved })
 */
export function openProtocolForm({ protocol = null, categories = [], onSaved } = {}) {
  const listId = `proto-cats-${Math.random().toString(36).slice(2, 8)}`;
  const title = h('input.input', { value: protocol?.title || '', maxLength: 160, placeholder: 'Ex. : Prévention des escarres' });
  const category = h('input.input', { value: protocol?.category || '', maxLength: 60, list: listId, placeholder: 'Choisir ou saisir une catégorie' });
  const datalist = h('datalist', { id: listId }, [...new Set(categories)].sort((a, b) => a.localeCompare(b, 'fr')).map((c) => h('option', { value: c })));
  const summary = h('textarea.textarea', { value: protocol?.summary || '', maxLength: 600, rows: 2, placeholder: 'Résumé en une ou deux phrases (affiché dans la bibliothèque)' });
  const content = h('textarea.textarea.proto-editor', {
    value: protocol?.content || '',
    maxLength: 60000,
    placeholder: '## Objectif\nTexte…\n\n## Matériel\n- élément 1\n- élément 2\n\n## Étapes\n1. Première étape\n2. Deuxième étape\n\n> Point de vigilance important',
  });
  const preview = h('div.proto-preview.card.card-flat');
  const updatePreview = debounce(() => mount(preview, content.value.trim() ? renderMarkdown(content.value) : h('div.muted.small', null, 'L\'aperçu du contenu s\'affichera ici.')), 200);
  content.addEventListener('input', updatePreview);
  updatePreview();
  let published = protocol ? !!protocol.published : true;
  const pub = switchInput('Publié (visible par toute l\'équipe)', published, (v) => { published = v; });

  const m = modal({
    title: protocol ? 'Modifier le protocole' : 'Nouveau protocole',
    size: 'xl',
    body: h('div.stack', null,
      h('div.form-grid', null,
        field('Titre', title, { required: true }),
        h('div', null, field('Catégorie', category, { required: true }), datalist)),
      field('Résumé', summary),
      h('div.proto-edit-grid', null,
        field('Contenu', content, {
          required: true,
          hint: 'Mise en forme : « ## Titre », « ### Sous-titre », « - » liste, « 1. » liste numérotée, « **gras** », « > » encadré de vigilance.',
        }),
        h('div.field', null, h('label', null, 'Aperçu'), preview)),
      protocol ? h('div.callout.callout-warning.small', null, icon('info'),
        h('div', null, 'Toute modification du contenu crée une nouvelle version : chaque agent devra de nouveau attester sa lecture.')) : null,
      pub),
    footer: [
      h('button.btn', { onClick: () => m.close() }, 'Annuler'),
      h('button.btn.btn-primary', {
        onClick: (ev) => {
          for (const [el, v] of [[title, title.value], [category, category.value], [content, content.value]]) {
            if (!v.trim()) { el.classList.add('invalid'); el.focus(); return undefined; }
          }
          return withLoading(ev.currentTarget, async () => {
            const payload = {
              title: title.value.trim(),
              category: category.value.trim(),
              summary: summary.value.trim() || null,
              content: content.value.replace(/\s+$/, ''),
              published,
            };
            const saved = protocol ? await api.patch(`/protocols/${protocol.id}`, payload) : await api.post('/protocols', payload);
            m.close();
            ok(protocol ? (saved.version > protocol.version ? `Protocole mis à jour (version ${saved.version})` : 'Protocole mis à jour') : 'Protocole créé');
            onSaved?.(saved);
          });
        },
      }, icon('check'), 'Enregistrer'),
    ],
  });
  return m;
}

export default async function protocolsPage(ctx) {
  const editor = can('protocols.edit');
  const filters = {
    q: ctx.query.q || '',
    cat: ctx.query.cat || '',
    unread: ctx.query.unread === '1',
  };
  let protocols = await api.get('/protocols');

  const headerZone = h('div');
  const chipsZone = h('div.filters.category-chips');
  const listZone = h('div.stack.gap-l');

  const search = h('input.input.grow', {
    type: 'search', value: filters.q, placeholder: 'Rechercher un protocole (ex. : chute, escarre, déglutition)…',
    attrs: { 'aria-label': 'Rechercher un protocole' },
    onInput: debounce((e) => { filters.q = e.target.value; sync(); renderList(); }, 150),
  });

  function sync() {
    setQuery({ q: filters.q || null, cat: filters.cat || null, unread: filters.unread ? '1' : null });
  }

  const categories = () => [...new Set(protocols.map((p) => p.category))].sort((a, b) => a.localeCompare(b, 'fr'));

  function renderHeader() {
    const published = protocols.filter((p) => p.published);
    const read = published.filter((p) => p.acked).length;
    mount(headerZone,
      pageHeader('Protocoles', 'Fiches techniques et conduites à tenir de l\'établissement', [
        editor ? h('button.btn.btn-primary', {
          onClick: () => openProtocolForm({
            categories: categories(),
            onSaved: (p) => navigate(`/protocoles/${p.id}`),
          }),
        }, icon('plus'), h('span.btn-label', null, 'Nouveau protocole')) : null,
      ].filter(Boolean)),
      h('div.card.reading-progress', null, h('div.card-body.row.wrap', null,
        h('div.reading-progress-main', null,
          h('div.row.between', null,
            h('div.strong', null, 'Ma lecture des protocoles'),
            h('div.tabular.strong', null, `${read} / ${published.length}`)),
          progress(read, published.length, '', 'Protocoles lus'),
          h('div.small.muted', null, read === published.length
            ? 'Vous avez lu tous les protocoles en vigueur. Merci !'
            : `${plural(published.length - read, 'protocole reste', 'protocoles restent')} à lire et à attester.`)),
        read < published.length ? h('button.btn.btn-sm', {
          class: { 'btn-outline': !filters.unread, 'btn-primary': filters.unread },
          onClick: () => { filters.unread = !filters.unread; sync(); renderChips(); renderList(); renderHeader(); },
        }, icon('filter', 'icon-sm'), filters.unread ? 'Afficher tout' : 'Seulement « À lire »') : null)));
  }

  function renderChips() {
    const cats = categories();
    const chip = (key, text, n) => h('button.chip', {
      type: 'button', class: { active: filters.cat === key }, attrs: { 'aria-pressed': String(filters.cat === key) },
      onClick: () => { filters.cat = filters.cat === key ? '' : key; sync(); renderChips(); renderList(); },
    }, text, n !== undefined ? h('span.chip-count', null, String(n)) : null);
    mount(chipsZone,
      chip('', 'Toutes', protocols.length),
      cats.map((c) => chip(c, c, protocols.filter((p) => p.category === c).length)));
  }

  function card(p) {
    return h('a.card.card-link.proto-card', { href: `#/protocoles/${p.id}`, class: { unread: !p.acked && p.published } },
      h('div.card-body.stack.gap-s', null,
        h('div.row.top', null,
          h('span.proto-icon', null, icon('book')),
          h('div.proto-card-main', null,
            h('div.strong.proto-title', null, p.title),
            p.summary ? h('div.small.text-2.proto-summary', null, p.summary) : null)),
        h('div.row.wrap.gap-s.proto-meta', null,
          !p.published ? badge('Brouillon', 'neutral', 'edit')
            : p.acked ? badge('Lu', 'success', 'check') : badge('À lire', 'warning', 'eye'),
          h('span.tiny.muted', null, `Version ${p.version}`),
          p.updated_at ? h('span.tiny.muted', null, `· mis à jour ${relative(p.updated_at)}`) : null)));
  }

  function renderList() {
    const term = norm(filters.q.trim());
    const items = protocols.filter((p) => (!filters.cat || p.category === filters.cat)
      && (!filters.unread || (!p.acked && p.published))
      && (!term || norm(`${p.title} ${p.summary || ''} ${p.category}`).includes(term)));
    if (!items.length) {
      mount(listZone, empty('book', 'Aucun protocole trouvé',
        filters.q || filters.cat || filters.unread ? 'Modifiez la recherche ou les filtres.' : 'La bibliothèque est vide pour le moment.',
        filters.q || filters.cat || filters.unread ? h('button.btn', {
          onClick: () => { filters.q = ''; filters.cat = ''; filters.unread = false; search.value = ''; sync(); renderHeader(); renderChips(); renderList(); },
        }, 'Réinitialiser les filtres') : null));
      return;
    }
    const groups = new Map();
    for (const p of items) {
      if (!groups.has(p.category)) groups.set(p.category, []);
      groups.get(p.category).push(p);
    }
    mount(listZone, [...groups.entries()].map(([cat, list]) => h('section.stack.gap-s', null,
      h('h2.section-title', null, cat, h('span.badge.badge-neutral', null, String(list.length)),
        h('span.tiny.muted', null, `${list.filter((p) => p.acked).length} lu(s)`)),
      h('div.grid.proto-grid', null, list.map(card)))));
  }

  ctx.on('rt:protocol', async () => {
    try {
      protocols = await api.get('/protocols');
      if (!ctx.isActive()) return;
      renderHeader(); renderChips(); renderList();
    } catch { /* ignore */ }
  });

  renderHeader();
  renderChips();
  renderList();
  return h('div.page.protocols-page', null,
    headerZone,
    h('div.filters', null, search),
    chipsZone,
    listZone,
    h('p.tiny.muted.mt-l', null, 'Les protocoles sont fournis à titre indicatif et doivent être validés par l\'IDEC et le médecin coordonnateur de l\'établissement.'));
}
