// Gestion du personnel : comptes, rôles, mots de passe temporaires, verrouillages.
import { h, icon, mount, debounce } from '../core/dom.js';
import { state, can } from '../core/store.js';
import { api } from '../core/api.js';
import {
  modal, confirm, field, select, withLoading, formValues, badge, empty, avatar, pageHeader,
  errorBox, loadingPage, ok, toast,
} from '../core/ui.js';
import { relative, dateTime, userName, plural } from '../core/format.js';

export const ROLE_LABELS = {
  aide_soignant: 'Aide-soignant(e)',
  infirmier: 'Infirmier(e)',
  cadre: 'Cadre de santé / IDEC',
  admin: 'Administrateur',
};
const ROLE_COUNT = { aide_soignant: 'AS', infirmier: 'IDE', cadre: 'cadre(s)', admin: 'admin.' };
const ROLE_TONES = { aide_soignant: 'primary', infirmier: 'info', cadre: 'success', admin: 'neutral' };

const isAdmin = () => state.user?.role === 'admin';
/** Un cadre ne gère que les aides-soignants et infirmiers (règle appliquée aussi par le serveur) */
const manageable = (role) => isAdmin() || ['aide_soignant', 'infirmier'].includes(role);

const slug = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Fenêtre affichant un mot de passe temporaire (affiché une seule fois) */
function showTemporaryPassword(user, password, title) {
  const code = h('code.temp-password', { attrs: { 'aria-label': 'Mot de passe temporaire' } }, password);
  const copyBtn = h('button.btn.btn-sm', {
    type: 'button',
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(password);
        ok('Mot de passe copié');
      } catch {
        // Repli : sélection du texte pour une copie manuelle
        const range = document.createRange();
        range.selectNodeContents(code);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        toast('Copie automatique impossible : le mot de passe est sélectionné, utilisez Ctrl+C.', 'warning');
      }
    },
  }, icon('copy', 'icon-sm'), 'Copier');
  const m = modal({
    title,
    size: 'sm',
    body: h('div.stack', null,
      h('p', null, 'Mot de passe temporaire de ', h('strong', null, userName(user)), ' (identifiant ', h('strong', null, user.username), ') :'),
      h('div.temp-password-box', null, code, copyBtn),
      h('div.callout.callout-warning', null, icon('alert'),
        h('div.small', null,
          h('div.strong', null, 'À transmettre de vive voix ou en main propre'),
          'Jamais par e-mail, SMS ou messagerie. Ce mot de passe ne sera plus affiché. ',
          'La personne devra choisir son propre mot de passe dès sa première connexion.'))),
    footer: [h('button.btn.btn-primary', { onClick: () => m.close() }, icon('check'), "C'est noté")],
  });
}

export default async function adminUsers(ctx) {
  if (!can('users.manage')) {
    return h('div.page', null, empty('lock', 'Accès réservé', 'La gestion du personnel est réservée à l\'encadrement et à l\'administrateur.'));
  }

  let users = [];
  const filters = { q: ctx.query.q || '', role: ctx.query.role || '', status: ctx.query.status || 'actifs' };
  const listEl = h('div');
  const subtitle = h('span');

  async function load() {
    try {
      users = await api.get('/users', { all: 1 });
      if (!ctx.isActive()) return;
      renderList();
    } catch (err) {
      mount(listEl, errorBox(err, load));
    }
  }

  function matches(u) {
    if (filters.role && u.role !== filters.role) return false;
    if (filters.status === 'actifs' && !u.active) return false;
    if (filters.status === 'inactifs' && u.active) return false;
    if (filters.status === 'attention' && !(u.locked || u.must_change_password)) return false;
    if (filters.q) {
      const term = slug(filters.q);
      const hay = slug(`${u.first_name} ${u.last_name} ${u.username} ${u.job_title || ''} ${u.sector_name || ''}`);
      if (!hay.includes(term)) return false;
    }
    return true;
  }

  function statusBadges(u) {
    const out = [];
    if (!u.active) out.push(badge('Désactivé', 'neutral', 'x-circle'));
    if (u.locked) out.push(badge('Verrouillé', 'danger', 'lock'));
    if (u.active && u.must_change_password) out.push(badge('Mot de passe à changer', 'warning', 'key'));
    if (!out.length) out.push(badge('Actif', 'success', 'check'));
    return h('div.row.wrap.gap-xs', null, out);
  }

  function actions(u) {
    if (!manageable(u.role)) return h('span.tiny.muted', null, 'Géré par l\'administrateur');
    const self = u.id === state.user.id;
    const btn = (ic, text, onClick, cls = '') => h(`button.btn.btn-sm.btn-ghost${cls}`, { type: 'button', attrs: { title: text, 'aria-label': `${text} — ${userName(u)}` }, onClick }, icon(ic, 'icon-sm'), h('span.action-label', null, text));
    return h('div.row.wrap.gap-xs.user-actions', null,
      btn('edit', 'Modifier', () => openForm(u)),
      u.active ? btn('key', 'Réinitialiser', (e) => resetPassword(u, e.currentTarget)) : null,
      u.locked ? btn('lock', 'Déverrouiller', (e) => unlock(u, e.currentTarget)) : null,
      self ? null : u.active
        ? btn('x-circle', 'Désactiver', (e) => deactivate(u, e.currentTarget), '.text-danger')
        : btn('refresh', 'Réactiver', (e) => reactivate(u, e.currentTarget)));
  }

  function renderList() {
    const active = users.filter((u) => u.active);
    const byRole = Object.keys(ROLE_LABELS).map((r) => [r, active.filter((u) => u.role === r).length]).filter(([, n]) => n);
    const attention = users.filter((u) => u.locked || (u.active && u.must_change_password)).length;
    mount(subtitle, `${plural(active.length, 'compte actif', 'comptes actifs')} · `, byRole.map(([r, n]) => `${n} ${ROLE_COUNT[r]}`).join(' · '),
      attention ? ` · ${attention} à surveiller` : '');

    const rows = users.filter(matches);
    if (!rows.length) {
      mount(listEl, empty('users', 'Aucun compte ne correspond', 'Modifiez la recherche ou les filtres.'));
      return;
    }
    mount(listEl, h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table.rtable', null,
      h('thead', null, h('tr', null, ['Nom', 'Rôle', 'Fonction', 'Secteur', 'Dernière connexion', 'Statut', 'Actions'].map((t) => h('th', { attrs: { scope: 'col' } }, t)))),
      h('tbody', null, rows.map((u) => h('tr', { class: { inactive: !u.active } },
        h('td', { dataset: { label: 'Nom' } }, h('div.row.gap-s', null, avatar(u.first_name, u.last_name, 'avatar-sm'),
          h('div', null, h('div.strong', null, userName(u), u.id === state.user.id ? h('span.tiny.muted', null, ' (vous)') : null), h('div.tiny.muted', null, u.username)))),
        h('td', { dataset: { label: 'Rôle' } }, badge(u.role_label || ROLE_LABELS[u.role] || u.role, ROLE_TONES[u.role] || 'neutral')),
        h('td', { dataset: { label: 'Fonction' } }, u.job_title || h('span.muted', null, '—')),
        h('td', { dataset: { label: 'Secteur' } }, u.sector_name || h('span.muted', null, 'Tous')),
        h('td', { dataset: { label: 'Dernière connexion' } }, u.last_login_at
          ? h('span', { attrs: { title: dateTime(u.last_login_at) } }, relative(u.last_login_at))
          : h('span.muted', null, 'Jamais')),
        h('td', { dataset: { label: 'Statut' } }, statusBadges(u)),
        h('td', { dataset: { label: 'Actions' } }, actions(u))))))));
  }

  // ── Création / modification ─────────────────────────────────────────
  function openForm(u = null) {
    const editing = !!u;
    const self = editing && u.id === state.user.id;
    const roles = Object.entries(ROLE_LABELS).filter(([k]) => manageable(k));
    let usernameTouched = editing;
    const username = h('input.input', {
      name: 'username', value: u?.username || '', required: true, autocapitalize: 'none', spellcheck: false, autocomplete: 'off',
      minLength: 3, maxLength: 60,
      onInput: () => { usernameTouched = true; },
    });
    const first = h('input.input', { name: 'first_name', value: u?.first_name || '', required: true, maxLength: 80, autocomplete: 'off' });
    const last = h('input.input', { name: 'last_name', value: u?.last_name || '', required: true, maxLength: 80, autocomplete: 'off' });
    const suggest = () => {
      if (usernameTouched) return;
      const f = slug(first.value); const l = slug(last.value);
      username.value = f && l ? `${f[0]}.${l}` : '';
    };
    first.addEventListener('input', suggest);
    last.addEventListener('input', suggest);
    const roleSel = select(roles, u?.role || 'aide_soignant', { name: 'role', required: true, disabled: self });
    const sectors = state.sectors.map((s) => [s.id, s.name]);
    if (u?.sector_id && !sectors.some(([id]) => id === u.sector_id)) sectors.push([u.sector_id, u.sector_name || `Secteur ${u.sector_id}`]);
    const error = h('div.callout.callout-danger', { hidden: true });

    const form = h('form.form-grid', { attrs: { novalidate: true }, onSubmit: (e) => { e.preventDefault(); submit(); } },
      field('Prénom', first, { required: true }),
      field('Nom', last, { required: true }),
      field('Identifiant de connexion', username, { required: true, hint: 'Lettres, chiffres, point, tiret. Ex. : s.lefevre' }),
      field('Rôle', roleSel, { required: true, hint: self ? 'Vous ne pouvez pas modifier votre propre rôle.' : (!isAdmin() ? 'Seul l\'administrateur peut créer des comptes cadre ou administrateur.' : null) }),
      field('Fonction', h('input.input', { name: 'job_title', value: u?.job_title || '', maxLength: 120, placeholder: 'Ex. : Aide-soignante de nuit, AMP, IDEC…' })),
      field('Secteur d\'affectation', select(sectors, u?.sector_id || '', { name: 'sector_id', placeholder: 'Tous les secteurs' })),
      field('Téléphone professionnel', h('input.input', { name: 'phone', type: 'tel', value: u?.phone || '', maxLength: 30, autocomplete: 'off' })),
      field('E-mail professionnel', h('input.input', { name: 'email', type: 'email', value: u?.email || '', maxLength: 160, autocomplete: 'off' })),
      h('div.span-2', null, error),
      h('button', { type: 'submit', hidden: true }));

    const saveBtn = h('button.btn.btn-primary', { onClick: () => submit() }, icon('check'), editing ? 'Enregistrer' : 'Créer le compte');
    const m = modal({
      title: editing ? `Modifier le compte de ${userName(u)}` : 'Nouveau compte',
      size: 'lg',
      body: h('div.stack', null,
        editing ? null : h('div.callout.callout-info', null, icon('info'), h('div.small', null,
          'Un mot de passe temporaire sera généré et affiché une seule fois. La personne devra le changer à sa première connexion.')),
        form),
      footer: [h('button.btn', { onClick: () => m.close() }, 'Annuler'), saveBtn],
    });

    function submit() {
      error.hidden = true;
      for (const el of form.querySelectorAll('input')) el.classList.remove('invalid');
      const invalid = [...form.querySelectorAll('input')].filter((el) => !el.checkValidity()
        || (el === username && !/^[a-zA-Z0-9._-]{3,60}$/.test(el.value.trim())));
      if (invalid.length) {
        invalid.forEach((el) => el.classList.add('invalid'));
        mount(error, icon('alert'), h('div', null, 'Vérifiez les champs signalés (identifiant : 3 caractères minimum, sans espace ni accent ; e-mail valide).'));
        error.hidden = false;
        invalid[0].focus();
        return;
      }
      const body = formValues(form);
      body.username = body.username?.trim();
      body.sector_id = body.sector_id ? Number(body.sector_id) : null;
      if (self) delete body.role;
      withLoading(saveBtn, async () => {
        try {
          if (editing) {
            await api.patch(`/users/${u.id}`, body);
            ok('Compte mis à jour');
            m.close();
          } else {
            const res = await api.post('/users', body);
            m.close();
            showTemporaryPassword(res.user, res.temporary_password, 'Compte créé');
          }
          load();
        } catch (err) {
          mount(error, icon('alert'), h('div', null, err.message));
          error.hidden = false;
        }
      });
    }
  }

  async function resetPassword(u, btn) {
    const yes = await confirm(`Générer un nouveau mot de passe temporaire pour ${userName(u)} ?`, {
      title: 'Réinitialiser le mot de passe', okLabel: 'Réinitialiser',
      detail: 'Ses sessions en cours seront fermées et le compte sera déverrouillé. Le nouveau mot de passe devra être changé à la prochaine connexion.',
    });
    if (!yes) return;
    await withLoading(btn, async () => {
      const res = await api.post(`/users/${u.id}/reset-password`);
      showTemporaryPassword(u, res.temporary_password, 'Mot de passe réinitialisé');
      load();
    });
  }

  async function unlock(u, btn) {
    await withLoading(btn, async () => {
      await api.post(`/users/${u.id}/unlock`);
      ok(`Compte de ${userName(u)} déverrouillé`);
      load();
    });
  }

  async function deactivate(u, btn) {
    const yes = await confirm(`Désactiver le compte de ${userName(u)} ?`, {
      title: 'Désactiver le compte', okLabel: 'Désactiver', danger: true,
      detail: 'La personne sera immédiatement déconnectée et ne pourra plus se connecter. Son historique (transmissions, soins tracés…) est conservé. Le compte pourra être réactivé.',
    });
    if (!yes) return;
    await withLoading(btn, async () => {
      await api.del(`/users/${u.id}`);
      ok('Compte désactivé');
      load();
    });
  }

  async function reactivate(u, btn) {
    const yes = await confirm(`Réactiver le compte de ${userName(u)} ?`, {
      title: 'Réactiver le compte', okLabel: 'Réactiver',
      detail: 'Pensez à réinitialiser son mot de passe si la personne ne s\'en souvient plus.',
    });
    if (!yes) return;
    await withLoading(btn, async () => {
      await api.patch(`/users/${u.id}`, { active: true });
      ok('Compte réactivé');
      load();
    });
  }

  // ── Filtres ─────────────────────────────────────────────────────────
  const search = h('input.input.grow', {
    type: 'search', value: filters.q, placeholder: 'Rechercher (nom, identifiant, fonction…)', attrs: { 'aria-label': 'Rechercher un membre du personnel' },
    onInput: debounce((e) => { filters.q = e.target.value.trim(); renderList(); }, 150),
  });
  const roleFilter = select(ROLE_LABELS, filters.role, {
    placeholder: 'Tous les rôles', attrs: { 'aria-label': 'Filtrer par rôle' },
    onChange: (e) => { filters.role = e.target.value; renderList(); },
  });
  const statusFilter = select([['actifs', 'Comptes actifs'], ['attention', 'À surveiller (verrouillés, mot de passe à changer)'], ['inactifs', 'Comptes désactivés'], ['tous', 'Tous les comptes']], filters.status, {
    attrs: { 'aria-label': 'Filtrer par statut' },
    onChange: (e) => { filters.status = e.target.value; renderList(); },
  });

  mount(listEl, loadingPage());
  load();

  return h('div.page', null,
    pageHeader('Personnel', subtitle, [
      h('button.btn.btn-primary', { onClick: () => openForm() }, icon('user-plus'), h('span.btn-label', null, 'Nouveau compte')),
    ]),
    h('div.filters', null, search, roleFilter, statusFilter),
    listEl,
    h('div.callout.callout-info.mt-m', null, icon('shield'), h('div.small', null,
      h('div.strong', null, 'Bonnes pratiques'),
      'Un compte nominatif par personne, jamais de compte partagé. Désactivez le compte dès le départ d\'un salarié ou d\'un intérimaire. ',
      'Après 5 échecs de connexion, un compte est verrouillé 15 minutes : vous pouvez le déverrouiller ici après avoir vérifié l\'identité de la personne.')));
}
