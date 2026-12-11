// Messagerie d'équipe : canaux, messages directs et annonces de l'encadrement.
import { h, icon, mount } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import { navigate, setQuery } from '../core/router.js';
import { refreshBadges } from '../core/realtime.js';
import { renderMarkdown } from '../core/markdown.js';
import {
  today, addDays, shortDate, date as fmtDate, time, isoDay, dayLabel, relative, dateTime, plural,
} from '../core/format.js';
import {
  pageHeader, tabs, empty, errorBox, loadingPage, spinner, avatar, badge, count, modal, field, segmented,
  switchInput, withLoading, ok, fail, confirm,
} from '../core/ui.js';

const ROLE_LABELS = {
  aide_soignant: 'Aide-soignant(e)',
  infirmier: 'Infirmier(e)',
  cadre: 'Cadre de santé / IDEC',
  admin: 'Administrateur',
};
const PAGE_SIZE = 60;
const desktop = () => window.matchMedia('(min-width: 901px)').matches;

/** Date courte pour la liste des discussions */
function listDate(iso) {
  if (!iso) return '';
  const d = isoDay(iso);
  const t = today();
  if (d === t) return time(iso);
  if (d === addDays(t, -1)) return 'Hier';
  if (d > addDays(t, -6)) return shortDate(d).split(' ')[0];
  return fmtDate(d).slice(0, 5);
}

export default async function messagesPage(ctx) {
  // #/messages?to=12 : ouvre (ou crée) la conversation directe puis redirige
  if (ctx.query.to) {
    try {
      const ch = await api.post('/comms/channels/direct', { user_id: Number(ctx.query.to) });
      navigate(`/messages/${ch.id}`, { replace: true });
      return loadingPage();
    } catch (err) {
      fail(err);
      navigate('/messages', { replace: true });
      return loadingPage();
    }
  }

  let activeTab = ctx.query.tab === 'annonces' ? 'annonces' : 'discussions';
  const content = h('div');
  const annCount = h('span', null, count(state.badges?.announcements || 0));
  const msgCount = h('span', null, count(state.badges?.messages || 0));
  ctx.on('badges', () => {
    mount(annCount, count(state.badges?.announcements || 0));
    mount(msgCount, count(state.badges?.messages || 0));
  });

  const tabBar = tabs([
    ['discussions', 'Discussions', msgCount],
    ['annonces', 'Annonces', annCount],
  ], activeTab, (k) => {
    activeTab = k;
    setQuery({ tab: k === 'annonces' ? 'annonces' : null });
    showTab();
  });

  // ════════════════════════════════════════════════════════════════════
  //  Discussions
  // ════════════════════════════════════════════════════════════════════
  const chat = {
    channels: [],
    activeId: ctx.params.id ? Number(ctx.params.id) : null,
    messages: [],
    hasMore: false,
    loading: false,
  };
  const layout = h('div.chat-layout');
  const listEl = h('div.chat-list', { attrs: { 'aria-label': 'Discussions' } });
  const mainEl = h('div.chat-main');
  layout.append(listEl, mainEl);
  let messagesEl = null;
  let composeInput = null;

  async function loadChannels() {
    chat.channels = await api.get('/comms/channels');
    renderList();
  }

  function channelItem(c) {
    const unread = c.id === chat.activeId ? 0 : c.unread;
    const ic = c.kind === 'direct' && c.other_user
      ? avatar(c.other_user.first_name, c.other_user.last_name)
      : h('span.avatar.channel-avatar', { attrs: { 'aria-hidden': 'true' } }, icon(c.sector_id ? 'layers' : 'users', 'icon-sm'));
    return h('button.list-item.channel-item', {
      type: 'button',
      class: { active: c.id === chat.activeId, unread: unread > 0 },
      attrs: { 'aria-current': c.id === chat.activeId ? 'true' : null },
      onClick: () => openChannel(c.id),
    },
    ic,
    h('div.list-item-main', null,
      h('div.list-item-title.truncate', null, c.name),
      h('div.list-item-meta.truncate', null, c.last_message || c.description || 'Aucun message')),
    h('div.channel-side', null,
      c.last_message_at ? h('div.tiny.muted', null, listDate(c.last_message_at)) : null,
      count(unread)));
  }

  /** Canal général en premier, puis le secteur de l'agent, puis les autres secteurs */
  function sortedPublics() {
    const mySector = state.user?.sector_id;
    const rank = (c) => (!c.sector_id ? 0 : c.sector_id === mySector ? 1 : 2);
    return chat.channels.filter((c) => c.kind !== 'direct')
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'fr'));
  }

  function renderList() {
    const publics = sortedPublics();
    const directs = chat.channels.filter((c) => c.kind === 'direct')
      .sort((a, b) => (b.last_message_at || b.created_at || '').localeCompare(a.last_message_at || a.created_at || ''));
    mount(listEl,
      h('div.chat-list-head', null,
        h('div.strong', null, 'Discussions'),
        h('div.spacer'),
        h('button.btn.btn-sm.btn-primary', { onClick: openNewMessage, attrs: { title: 'Écrire à un(e) collègue' } }, icon('plus'), 'Nouveau message')),
      publics.length ? h('div.chat-list-section', null, "Canaux d'équipe") : null,
      publics.map(channelItem),
      h('div.chat-list-section', null, 'Messages directs'),
      directs.length ? directs.map(channelItem) : h('div.small.muted.chat-list-empty', null, 'Aucune conversation privée. Utilisez « Nouveau message » pour écrire à un(e) collègue.'));
  }

  function renderNoChannel() {
    layout.classList.remove('has-active');
    mount(mainEl, h('div.chat-placeholder', null, empty('message', 'Choisissez une discussion', 'Sélectionnez un canal ou un(e) collègue dans la liste.')));
  }

  function closeChannel() {
    chat.activeId = null;
    chat.messages = [];
    history.replaceState(null, '', '#/messages');
    renderList();
    renderNoChannel();
  }

  async function openChannel(id) {
    chat.activeId = id;
    chat.messages = [];
    chat.hasMore = false;
    const ch = chat.channels.find((c) => c.id === id);
    if (!ch) {
      // Canal inconnu (ou non autorisé) : on recharge la liste une fois
      await loadChannels();
      if (!chat.channels.some((c) => c.id === id)) {
        fail('Discussion introuvable');
        closeChannel();
        return;
      }
    }
    if (location.hash.split('?')[0] !== `#/messages/${id}`) history.replaceState(null, '', `#/messages/${id}`);
    layout.classList.add('has-active');
    renderList();
    renderChannel();
    try {
      const rows = await api.get(`/comms/channels/${id}/messages`);
      if (chat.activeId !== id || !ctx.isActive()) return;
      chat.messages = rows;
      chat.hasMore = rows.length >= PAGE_SIZE;
      renderMessages({ toBottom: true });
      markRead(id);
    } catch (err) {
      if (chat.activeId === id && messagesEl) mount(messagesEl, errorBox(err, () => openChannel(id)));
    }
  }

  async function markRead(id) {
    const c = chat.channels.find((x) => x.id === id);
    try {
      await api.post(`/comms/channels/${id}/read`);
      if (c && c.unread) { c.unread = 0; renderList(); }
      refreshBadges();
    } catch { /* hors ligne : sans gravité */ }
  }

  function renderChannel() {
    const c = chat.channels.find((x) => x.id === chat.activeId);
    if (!c) return renderNoChannel();
    messagesEl = h('div.chat-messages', { attrs: { role: 'log', 'aria-live': 'polite', 'aria-label': `Messages — ${c.name}` } }, h('div.chat-loading', null, spinner()));
    const sub = c.kind === 'direct'
      ? ['Message direct', c.other_user ? ROLE_LABELS[c.other_user.role] : null].filter(Boolean).join(' · ')
      : c.description || "Canal d'équipe";
    const canWrite = can('messages.write');
    composeInput = h('textarea.textarea', {
      placeholder: canWrite ? `Écrire à ${c.kind === 'direct' ? c.name : `#${c.name}`}…` : 'Vous ne pouvez pas écrire dans la messagerie.',
      disabled: !canWrite,
      maxLength: 4000,
      rows: 1,
      attrs: { 'aria-label': 'Votre message', enterkeyhint: 'send' },
      onInput: (e) => autoGrow(e.target),
      onKeydown: (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          send();
        }
      },
    });
    const sendBtn = h('button.btn.btn-primary.btn-icon', { disabled: !canWrite, attrs: { 'aria-label': 'Envoyer', title: 'Envoyer (Entrée)' }, onClick: () => send() }, icon('send'));
    sendBtn.dataset.role = 'send';
    mount(mainEl,
      h('div.chat-head', null,
        h('button.btn.btn-ghost.btn-icon.only-mobile', { onClick: closeChannel, attrs: { 'aria-label': 'Retour à la liste' } }, icon('arrow-left')),
        c.kind === 'direct' && c.other_user
          ? avatar(c.other_user.first_name, c.other_user.last_name, 'avatar-sm')
          : h('span.avatar.avatar-sm.channel-avatar', { attrs: { 'aria-hidden': 'true' } }, icon(c.sector_id ? 'layers' : 'users', 'icon-sm')),
        h('div.chat-head-main', null, h('div.strong.truncate', null, c.name), h('div.tiny.muted.truncate', null, sub))),
      messagesEl,
      h('div.chat-compose', null, composeInput, sendBtn),
      h('div.chat-hint.tiny.muted.hide-mobile', null, 'Entrée pour envoyer · Maj + Entrée pour aller à la ligne. Pas de données médicales détaillées ici : utilisez les transmissions du dossier résident.'));
    if (desktop() && canWrite) setTimeout(() => composeInput?.focus({ preventScroll: true }), 50);
  }

  function autoGrow(el) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight + 2))}px`;
  }

  function bubble(m, prev) {
    const mine = m.user_id === state.user.id;
    const deleted = !!m.deleted_at;
    const grouped = prev && prev.user_id === m.user_id && !prev.deleted_at
      && isoDay(prev.created_at) === isoDay(m.created_at)
      && (Date.parse(m.created_at) - Date.parse(prev.created_at)) < 5 * 60000;
    const canDelete = !deleted && (mine || can('users.manage'));
    return h('div.bubble', { class: { mine, deleted, grouped }, dataset: { id: m.id } },
      !mine && !grouped ? h('div.author', null, m.author, m.author_role && m.author_role !== 'aide_soignant' ? h('span.author-role', null, ` · ${ROLE_LABELS[m.author_role] || ''}`) : null) : null,
      h('div.body', null, deleted ? 'Message supprimé' : m.body),
      h('div.time', null,
        canDelete ? h('button.bubble-delete', { type: 'button', attrs: { 'aria-label': 'Supprimer ce message', title: 'Supprimer' }, onClick: () => removeMessage(m) }, icon('trash', 'icon-sm')) : null,
        h('time', { attrs: { datetime: m.created_at, title: dateTime(m.created_at) } }, time(m.created_at))));
  }

  function renderMessages({ toBottom = false, keepFromBottom = null } = {}) {
    if (!messagesEl) return;
    const wasAtBottom = messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 80;
    const nodes = [];
    if (chat.hasMore) {
      nodes.push(h('div.center.chat-more', null, h('button.btn.btn-sm.btn-ghost', {
        onClick: (ev) => withLoading(ev.currentTarget, loadOlder),
      }, icon('chevron-up'), 'Messages plus anciens')));
    }
    if (!chat.messages.length) {
      nodes.push(h('div.chat-empty', null, empty('message', 'Aucun message', 'Soyez le premier ou la première à écrire dans cette discussion.')));
    }
    let lastDay = null; let prev = null;
    for (const m of chat.messages) {
      const d = isoDay(m.created_at);
      if (d !== lastDay) {
        nodes.push(h('div.day-sep', null, h('span', null, dayLabel(d))));
        lastDay = d;
        prev = null;
      }
      nodes.push(bubble(m, prev));
      prev = m;
    }
    mount(messagesEl, nodes);
    if (keepFromBottom !== null) messagesEl.scrollTop = messagesEl.scrollHeight - keepFromBottom;
    else if (toBottom || wasAtBottom) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function loadOlder() {
    const id = chat.activeId;
    const first = chat.messages[0];
    if (!first) return;
    const fromBottom = messagesEl.scrollHeight - messagesEl.scrollTop;
    const rows = await api.get(`/comms/channels/${id}/messages`, { before: first.id });
    if (chat.activeId !== id) return;
    const known = new Set(chat.messages.map((m) => m.id));
    chat.messages = [...rows.filter((m) => !known.has(m.id)), ...chat.messages];
    chat.hasMore = rows.length >= PAGE_SIZE;
    renderMessages({ keepFromBottom: fromBottom });
  }

  async function fetchNew() {
    const id = chat.activeId;
    if (!id) return;
    const last = chat.messages[chat.messages.length - 1];
    try {
      const rows = await api.get(`/comms/channels/${id}/messages`, last ? { after: last.id } : undefined);
      if (chat.activeId !== id || !ctx.isActive()) return;
      const known = new Set(chat.messages.map((m) => m.id));
      const fresh = rows.filter((m) => !known.has(m.id));
      if (fresh.length) {
        chat.messages.push(...fresh);
        renderMessages();
        if (document.visibilityState === 'visible') markRead(id);
      }
    } catch { /* ignore : nouvel essai au prochain événement */ }
  }

  async function send() {
    const id = chat.activeId;
    const text = composeInput?.value.trim();
    if (!id || !text) return;
    const btn = mainEl.querySelector('[data-role=send]');
    await withLoading(btn, async () => {
      const m = await api.post(`/comms/channels/${id}/messages`, { body: text });
      composeInput.value = '';
      autoGrow(composeInput);
      if (chat.activeId === id && !chat.messages.some((x) => x.id === m.id)) {
        chat.messages.push(m);
        renderMessages({ toBottom: true });
      }
      const c = chat.channels.find((x) => x.id === id);
      if (c) { c.last_message = m.body; c.last_message_at = m.created_at; renderList(); }
    });
    composeInput?.focus({ preventScroll: true });
  }

  async function removeMessage(m) {
    if (!(await confirm('Supprimer ce message ? Il apparaîtra comme « Message supprimé » pour tous les participants.', { okLabel: 'Supprimer', danger: true }))) return;
    try {
      await api.del(`/comms/messages/${m.id}`);
      m.deleted_at = new Date().toISOString();
      m.body = '';
      renderMessages();
    } catch (err) { fail(err); }
  }

  function openNewMessage() {
    const listBox = h('div.list.people-list', null, h('div.center.mt-m', null, spinner()));
    const search = h('input.input', { type: 'search', placeholder: 'Rechercher un(e) collègue…', attrs: { 'aria-label': 'Rechercher un(e) collègue' } });
    let users = [];
    const renderPeople = () => {
      const term = search.value.trim().toLowerCase();
      const filtered = users.filter((u) => u.id !== state.user.id && u.role !== 'admin'
        && (!term || `${u.first_name} ${u.last_name} ${u.job_title || ''} ${u.sector_name || ''}`.toLowerCase().includes(term)));
      mount(listBox, filtered.length ? filtered.map((u) => h('button.list-item', {
        type: 'button',
        onClick: async (ev) => {
          const btn = ev.currentTarget;
          await withLoading(btn, async () => {
            const ch = await api.post('/comms/channels/direct', { user_id: u.id });
            m.close();
            await loadChannels();
            openChannel(ch.id);
          });
        },
      }, avatar(u.first_name, u.last_name),
      h('div.list-item-main', null,
        h('div.list-item-title', null, `${u.first_name} ${u.last_name}`),
        h('div.list-item-meta', null, [u.job_title || ROLE_LABELS[u.role], u.sector_name].filter(Boolean).join(' · '))),
      icon('chevron-right'))) : h('div.small.muted.center.mt-m', null, 'Aucun(e) collègue trouvé(e).'));
    };
    search.addEventListener('input', renderPeople);
    const m = modal({
      title: 'Nouveau message',
      body: h('div.stack', null, search, listBox),
    });
    api.get('/users').then((list) => { users = list; renderPeople(); }).catch((err) => mount(listBox, errorBox(err)));
  }

  async function showDiscussions() {
    await loadChannels();
    if (!ctx.isActive()) return null;
    if (chat.activeId) openChannel(chat.activeId);
    else if (desktop() && chat.channels.length) {
      const ordered = [...sortedPublics(), ...chat.channels.filter((c) => c.kind === 'direct')];
      const first = ordered.find((c) => c.unread > 0) || ordered[0];
      openChannel(first.id);
    } else renderNoChannel();
    return layout;
  }

  ctx.on('rt:message', (data) => {
    if (activeTab !== 'discussions') return;
    if (data.channel_id === chat.activeId) {
      if (data.deleted) {
        const m = chat.messages.find((x) => x.id === data.id);
        if (m && !m.deleted_at) { m.deleted_at = new Date().toISOString(); m.body = ''; renderMessages(); }
      } else fetchNew();
    }
    // Liste : derniers messages et compteurs
    api.get('/comms/channels').then((rows) => {
      if (!ctx.isActive()) return;
      chat.channels = rows;
      renderList();
    }).catch(() => {});
  });

  // Retour sur l'onglet du navigateur : on marque la discussion ouverte comme lue
  const onVisible = () => {
    if (document.visibilityState === 'visible' && activeTab === 'discussions' && chat.activeId) fetchNew().then(() => markRead(chat.activeId));
  };
  document.addEventListener('visibilitychange', onVisible);
  ctx.onCleanup(() => document.removeEventListener('visibilitychange', onVisible));

  // ════════════════════════════════════════════════════════════════════
  //  Annonces
  // ════════════════════════════════════════════════════════════════════
  const ann = { showExpired: false };
  const writer = can('announcements.write');

  async function showAnnouncements() {
    const rows = await api.get('/comms/announcements', ann.showExpired ? { all: '1' } : undefined);
    const unread = rows.filter((a) => !a.is_read);
    const t = today();
    const toolbar = h('div.filters', null,
      unread.length ? h('div.small', null, h('span.strong', null, plural(unread.length, 'annonce non lue', 'annonces non lues'))) : h('div.small.muted', null, 'Vous êtes à jour.'),
      h('div.spacer'),
      writer ? switchInput('Afficher les annonces expirées', ann.showExpired, (v) => { ann.showExpired = v; showTab(); }) : null,
      unread.length > 1 ? h('button.btn.btn-sm', {
        onClick: (ev) => withLoading(ev.currentTarget, async () => {
          await Promise.all(unread.map((a) => api.post(`/comms/announcements/${a.id}/read`)));
          refreshBadges();
          ok('Toutes les annonces sont marquées comme lues.');
          showTab({ silent: true });
        }),
      }, icon('check'), 'Tout marquer comme lu') : null,
      writer ? h('button.btn.btn-primary', { onClick: () => openAnnouncementForm() }, icon('plus'), 'Nouvelle annonce') : null);

    const card = (a) => {
      const expired = a.expires_at && a.expires_at < t;
      const readBtn = !a.is_read ? h('button.btn.btn-sm.btn-primary', {
        onClick: (ev) => withLoading(ev.currentTarget, async () => {
          await api.post(`/comms/announcements/${a.id}/read`);
          refreshBadges();
          showTab({ silent: true });
        }),
      }, icon('check'), 'Marquer comme lu') : h('span.small.text-success.row.gap-xs', null, icon('check-circle', 'icon-sm'), 'Lu');
      const own = a.author_id === state.user.id || can('users.manage');
      return h('article.card.announcement', { class: { unread: !a.is_read, important: a.priority === 'importante', expired } },
        h('div.card-header', null,
          a.pinned ? h('span.text-primary', { attrs: { title: 'Épinglée' } }, icon('pin', 'icon-sm')) : null,
          h('h2.card-title', null, a.title),
          h('div.spacer'),
          a.priority === 'importante' ? badge('Importante', 'warning', 'alert') : null,
          !a.is_read ? badge('Nouveau', 'primary') : null,
          expired ? badge('Expirée', 'neutral') : null),
        h('div.card-body', null,
          h('div.small.muted.mb-s', null, `${a.author}${a.author_role ? ` · ${ROLE_LABELS[a.author_role] || ''}` : ''} · ${relative(a.created_at)}${a.expires_at ? ` · jusqu'au ${fmtDate(a.expires_at)}` : ''}`),
          renderMarkdown(a.body)),
        h('div.card-footer', null,
          readBtn,
          h('div.spacer'),
          writer ? h('button.btn.btn-sm.btn-ghost', { onClick: () => openReads(a) }, icon('eye'), `Lu par ${a.read_count}`) : null,
          writer && own ? h('button.btn.btn-sm.btn-ghost.btn-icon', { onClick: () => openAnnouncementForm(a), attrs: { 'aria-label': 'Modifier', title: 'Modifier' } }, icon('edit')) : null,
          writer && own ? h('button.btn.btn-sm.btn-ghost.btn-icon', { onClick: () => removeAnnouncement(a), attrs: { 'aria-label': 'Supprimer', title: 'Supprimer' } }, icon('trash')) : null));
    };

    return h('div.stack.announcements', null,
      toolbar,
      rows.length ? rows.map(card) : empty('inbox', 'Aucune annonce', writer ? 'Publiez une annonce pour informer toute l\'équipe.' : 'Les annonces de l\'encadrement apparaîtront ici.'));
  }

  async function openReads(a) {
    const box = h('div', null, h('div.center', null, spinner()));
    modal({ title: `Lectures — ${a.title}`, body: box });
    try {
      const rows = await api.get(`/comms/announcements/${a.id}/reads`);
      const read = rows.filter((r) => r.read_at);
      const pct = rows.length ? Math.round((read.length / rows.length) * 100) : 0;
      mount(box,
        h('div.row.mb-m', null, h('div.kpi-value', null, `${pct} %`), h('div.small.muted', null, `${read.length} lecture(s) sur ${rows.length} agent(s)`)),
        h('div.list', null, rows.map((r) => h('div.list-item', null,
          h('div.list-item-main', null, h('div.list-item-title', null, r.name), h('div.list-item-meta', null, ROLE_LABELS[r.role] || r.role)),
          r.read_at ? h('span.small.text-success', null, `Lu ${relative(r.read_at)}`) : badge('Non lu', 'warning')))));
    } catch (err) { mount(box, errorBox(err)); }
  }

  async function removeAnnouncement(a) {
    if (!(await confirm(`Supprimer l'annonce « ${a.title} » ?`, { okLabel: 'Supprimer', danger: true }))) return;
    try {
      await api.del(`/comms/announcements/${a.id}`);
      ok('Annonce supprimée');
      refreshBadges();
      showTab({ silent: true });
    } catch (err) { fail(err); }
  }

  function openAnnouncementForm(a = null) {
    const title = h('input.input', { value: a?.title || '', maxLength: 160, placeholder: 'Ex. : Réunion d\'équipe jeudi 14 h' });
    const body = h('textarea.textarea.ann-body', { value: a?.body || '', maxLength: 6000, rows: 8, placeholder: 'Votre message… (une ligne commençant par « - » crée une liste, **texte** met en gras)' });
    let priority = a?.priority || 'normale';
    let pinned = !!a?.pinned;
    const prio = segmented({ normale: 'Normale', importante: 'Importante' }, priority, (v) => { priority = v; });
    const pin = switchInput('Épingler en haut de la liste', pinned, (v) => { pinned = v; });
    const expires = h('input.input', { type: 'date', value: a?.expires_at || '', min: today() });
    const preview = h('div.md-preview', { hidden: true });
    let previewing = false;
    const togglePreview = h('button.btn.btn-sm.btn-ghost', {
      type: 'button',
      onClick: () => {
        previewing = !previewing;
        preview.hidden = !previewing;
        body.hidden = previewing;
        if (previewing) mount(preview, body.value.trim() ? renderMarkdown(body.value) : h('div.muted.small', null, 'Rien à prévisualiser.'));
        mount(togglePreview, icon(previewing ? 'edit' : 'eye', 'icon-sm'), previewing ? 'Modifier' : 'Aperçu');
      },
    }, icon('eye', 'icon-sm'), 'Aperçu');
    const m = modal({
      title: a ? 'Modifier l\'annonce' : 'Nouvelle annonce',
      size: 'lg',
      body: h('div.stack', null,
        field('Titre', title, { required: true }),
        h('div.field', null, h('div.row', null, h('label', { htmlFor: 'ann-body' }, 'Message', h('span.req', null, ' *')), h('div.spacer'), togglePreview), body, preview),
        h('div.form-grid', null,
          h('div.field', null, h('label', null, 'Priorité'), prio),
          field("Date d'expiration", expires, { hint: 'Facultatif : l\'annonce disparaît après cette date.' })),
        pin),
      footer: [
        h('button.btn', { onClick: () => m.close() }, 'Annuler'),
        h('button.btn.btn-primary', {
          onClick: (ev) => {
            if (!title.value.trim()) { title.classList.add('invalid'); title.focus(); return undefined; }
            if (!body.value.trim()) { body.classList.add('invalid'); if (!previewing) body.focus(); return undefined; }
            return withLoading(ev.currentTarget, async () => {
              const payload = { title: title.value.trim(), body: body.value.trim(), priority, pinned, expires_at: expires.value || null };
              if (a) await api.patch(`/comms/announcements/${a.id}`, payload);
              else await api.post('/comms/announcements', payload);
              m.close();
              ok(a ? 'Annonce modifiée' : 'Annonce publiée');
              showTab({ silent: true });
            });
          },
        }, icon('send'), a ? 'Enregistrer' : 'Publier'),
      ],
    });
    body.id = 'ann-body';
  }

  ctx.on('rt:announcement', () => { if (activeTab === 'annonces') showTab({ silent: true }); });

  // ════════════════════════════════════════════════════════════════════
  let seq = 0;
  async function showTab({ silent = false } = {}) {
    const id = ++seq;
    if (!silent) mount(content, loadingPage());
    try {
      const node = activeTab === 'annonces' ? await showAnnouncements() : await showDiscussions();
      if (id !== seq || !ctx.isActive() || !node) return;
      mount(content, node);
      if (activeTab === 'discussions' && messagesEl && chat.messages.length) messagesEl.scrollTop = messagesEl.scrollHeight;
    } catch (err) {
      if (id !== seq || !ctx.isActive()) return;
      mount(content, errorBox(err, () => showTab()));
    }
  }

  showTab();
  return h('div.page.messages-page', null,
    pageHeader('Messages', 'Discussions d\'équipe et annonces de l\'encadrement'),
    tabBar,
    content);
}
