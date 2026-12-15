// Journal d'audit : qui a consulté ou modifié quoi, et quand (traçabilité exigée pour les données de santé).
import { h, icon, mount } from '../core/dom.js';
import { can } from '../core/store.js';
import { api } from '../core/api.js';
import { setQuery } from '../core/router.js';
import {
  select, withLoading, badge, empty, pageHeader, errorBox, loadingPage, ok,
} from '../core/ui.js';
import { dateTime, relative, today, addDays, num, date as frDate } from '../core/format.js';

const PAGE_SIZE = 50;

const ACTIONS = {
  login: ['Connexion', 'success'],
  logout: ['Déconnexion', 'neutral'],
  login_failed: ['Échec de connexion', 'danger'],
  login_locked: ['Connexion refusée (compte verrouillé)', 'danger'],
  account_locked: ['Compte verrouillé', 'danger'],
  password_changed: ['Mot de passe modifié', 'info'],
  password_change_failed: ['Échec changement de mot de passe', 'warning'],
  reset_password: ['Réinitialisation du mot de passe', 'warning'],
  unlock: ['Déverrouillage du compte', 'info'],
  view: ['Consultation', 'info'],
  create: ['Création', 'primary'],
  update: ['Modification', 'primary'],
  delete: ['Suppression', 'warning'],
  archive: ['Archivage', 'warning'],
  deactivate: ['Désactivation', 'warning'],
  validate: ['Validation de soin', 'success'],
  cancel: ['Annulation', 'warning'],
  export: ['Export', 'warning'],
  ack: ['Prise en compte / lecture', 'neutral'],
  resolve: ['Résolution', 'success'],
  submit: ['Quiz soumis', 'neutral'],
  pattern: ['Trame de planning appliquée', 'primary'],
  accept: ['Échange accepté', 'success'],
  refuse: ['Échange refusé', 'neutral'],
  approve: ['Échange validé', 'success'],
  reject: ['Échange rejeté', 'warning'],
  complete: ['Rendez-vous réalisé', 'success'],
  reopen: ['Réouverture', 'neutral'],
  subscribe: ['Notifications activées', 'neutral'],
  unsubscribe: ['Notifications désactivées', 'neutral'],
  renew: ['Reconduction', 'primary'],
  stop: ['Arrêt', 'warning'],
  apply: ['Mise en place', 'neutral'],
  remove: ['Retrait', 'neutral'],
  check: ['Contrôle de surveillance', 'neutral'],
};

const ENTITIES = {
  resident: 'Dossier résident',
  transmission: 'Transmission',
  transmissions: 'Transmissions (export)',
  observation: 'Observation / surveillance',
  care_log: 'Soin tracé',
  care_logs: 'Soins tracés (export)',
  care_task: 'Plan de soins',
  alert: 'Alerte',
  incident: 'Événement indésirable',
  incidents: 'Événements indésirables (export)',
  wound: 'Plaie',
  wound_note: 'Suivi de plaie',
  assessment: 'Évaluation (échelle)',
  schedule: 'Planning',
  swap_request: "Demande d'échange",
  user: 'Compte utilisateur',
  protocol: 'Protocole',
  settings: 'Paramètres',
  sector: 'Secteur',
  announcement: 'Annonce',
  message: 'Message',
  channel: 'Fil de discussion',
  quiz: 'Quiz',
  appointment: 'Rendez-vous (agenda)',
  push: 'Notifications (appareil)',
  restraint: 'Contention',
  calendar: 'Lien d\'agenda personnel',
  nutrition_assessment: 'Bilan nutritionnel',
};

const DETAIL_KEYS = {
  keys: 'paramètres', fields: 'champs', from: 'du', to: 'au', attempts: 'tentatives', username: 'identifiant', role: 'rôle',
  status: 'statut', type: 'type', reason: 'motif', prescriber: 'prescripteur', anomaly: 'anomalie', score: 'score', total: 'sur', count: 'nombre', fromIso: null, toIso: null, version: 'version',
};

const ROLE_SHORT = { aide_soignant: 'AS', infirmier: 'IDE', cadre: 'Cadre', admin: 'Admin' };

function formatValue(v) {
  if (v === null || v === undefined) return '—';
  if (Array.isArray(v)) return v.map(formatValue).join(', ');
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (typeof v === 'object') return JSON.stringify(v);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return frDate(v);
  return String(v);
}

/** Détails JSON → texte compact lisible */
function detailsText(raw) {
  if (!raw) return '';
  let d;
  try { d = JSON.parse(raw); } catch { return String(raw); }
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return formatValue(d);
  return Object.entries(d)
    .filter(([k]) => DETAIL_KEYS[k] !== null)
    .map(([k, v]) => `${DETAIL_KEYS[k] || k} : ${formatValue(v)}`)
    .join(' · ');
}

function actionBadge(action) {
  const [lbl, tone] = ACTIONS[action] || [action, 'neutral'];
  return badge(lbl, tone);
}

function entityCell(row) {
  const lbl = ENTITIES[row.entity] || row.entity || '—';
  return h('div', null, h('div', null, lbl));
}

function idCell(row) {
  if (!row.entity_id) return h('span.muted', null, '—');
  if (row.entity === 'resident') return h('a', { href: `#/residents/${encodeURIComponent(row.entity_id)}` }, `n° ${row.entity_id}`);
  if (row.entity === 'protocol') return h('a', { href: `#/protocoles/${encodeURIComponent(row.entity_id)}` }, `n° ${row.entity_id}`);
  return h('span.tabular', null, `n° ${row.entity_id}`);
}

export default async function auditPage(ctx) {
  if (!can('audit.view')) {
    return h('div.page', null, empty('lock', 'Accès réservé', "Le journal d'audit est réservé à l'encadrement et à l'administrateur."));
  }

  const f = {
    user_id: ctx.query.user_id || '',
    entity: ctx.query.entity || '',
    entity_id: ctx.query.entity_id || '',
    action: ctx.query.action || '',
    from: ctx.query.from || '',
    to: ctx.query.to || '',
  };
  let offset = Math.max(0, Number(ctx.query.offset) || 0);
  let loadId = 0;

  let users = [];
  try { users = await api.get('/users', { all: 1 }); } catch { /* filtre utilisateur indisponible */ }

  const result = h('div');
  const pager = h('div.row.wrap.gap-s.audit-pager');
  const summary = h('span.small.muted');

  const params = () => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v !== null));

  async function load() {
    const id = ++loadId;
    setQuery({ ...f, offset: offset || null });
    mount(result, loadingPage());
    try {
      const data = await api.get('/audit', { ...params(), limit: PAGE_SIZE, offset });
      if (id !== loadId || !ctx.isActive()) return;
      render(data);
    } catch (err) {
      if (id !== loadId) return;
      mount(result, errorBox(err, load));
      mount(pager);
    }
  }

  function render({ total, rows }) {
    mount(summary, total ? `${num(total, 0)} évènement(s) · ${offset + 1}–${Math.min(offset + PAGE_SIZE, total)}` : '');
    if (!rows.length) {
      mount(result, empty('shield', 'Aucun évènement', 'Aucune entrée ne correspond à ces filtres.'));
      mount(pager);
      return;
    }
    mount(result, h('div.table-wrap', { attrs: { tabindex: '0' } }, h('table.table.rtable.audit-table', null,
      h('thead', null, h('tr', null, ['Date et heure', 'Utilisateur', 'Action', 'Objet', 'Identifiant', 'Détails', 'Adresse IP'].map((t) => h('th', { attrs: { scope: 'col' } }, t)))),
      h('tbody', null, rows.map((r) => {
        const details = detailsText(r.details);
        return h('tr', { class: { 'audit-alert': ['login_failed', 'account_locked', 'login_locked'].includes(r.action) } },
          h('td.nowrap', { dataset: { label: 'Date' } }, h('span', { attrs: { title: relative(r.created_at) } }, dateTime(r.created_at))),
          h('td', { dataset: { label: 'Utilisateur' } }, r.user_name
            ? h('button.link-button', {
              type: 'button', attrs: { title: 'Filtrer sur cet utilisateur' },
              onClick: () => { f.user_id = String(r.user_id); userSel.value = f.user_id; offset = 0; load(); },
            }, r.user_name, r.user_role ? h('span.tiny.muted', null, ` · ${ROLE_SHORT[r.user_role] || r.user_role}`) : null)
            : h('span.muted', null, 'Système / anonyme')),
          h('td', { dataset: { label: 'Action' } }, actionBadge(r.action)),
          h('td', { dataset: { label: 'Objet' } }, entityCell(r)),
          h('td', { dataset: { label: 'Identifiant' } }, idCell(r)),
          h('td.audit-details', { dataset: { label: 'Détails' } }, details ? h('span', { attrs: { title: r.details } }, details) : h('span.muted', null, '—')),
          h('td.tiny.muted.nowrap', { dataset: { label: 'IP' } }, r.ip || '—'));
      })))));

    const pages = Math.ceil(total / PAGE_SIZE);
    const page = Math.floor(offset / PAGE_SIZE) + 1;
    mount(pager,
      h('button.btn.btn-sm', { disabled: offset === 0, onClick: () => { offset = 0; load(); }, attrs: { 'aria-label': 'Première page' } }, icon('chevron-left', 'icon-sm'), icon('chevron-left', 'icon-sm')),
      h('button.btn.btn-sm', { disabled: offset === 0, onClick: () => { offset = Math.max(0, offset - PAGE_SIZE); load(); } }, icon('chevron-left', 'icon-sm'), 'Précédent'),
      h('span.small', null, `Page ${page} / ${pages}`),
      h('button.btn.btn-sm', { disabled: offset + PAGE_SIZE >= total, onClick: () => { offset += PAGE_SIZE; load(); } }, 'Suivant', icon('chevron-right', 'icon-sm')));
  }

  // ── Filtres ─────────────────────────────────────────────────────────
  const onFilter = (key) => (e) => { f[key] = e.target.value; offset = 0; load(); };
  const userSel = select(
    users.map((u) => [u.id, `${u.last_name} ${u.first_name}${u.active ? '' : ' (désactivé)'}`]),
    f.user_id, { placeholder: 'Tous les utilisateurs', attrs: { 'aria-label': 'Utilisateur' }, onChange: onFilter('user_id') },
  );
  const entitySel = select(ENTITIES, f.entity, { placeholder: 'Tous les objets', attrs: { 'aria-label': 'Objet' }, onChange: (e) => { f.entity = e.target.value; f.entity_id = ''; offset = 0; load(); renderChips(); } });
  const actionSel = select(Object.fromEntries(Object.entries(ACTIONS).map(([k, [lbl]]) => [k, lbl])), f.action, { placeholder: 'Toutes les actions', attrs: { 'aria-label': 'Action' }, onChange: onFilter('action') });
  const fromIn = h('input.input', { type: 'date', value: f.from, max: today(), attrs: { 'aria-label': 'Du' }, onChange: onFilter('from') });
  const toIn = h('input.input', { type: 'date', value: f.to, max: today(), attrs: { 'aria-label': 'Au' }, onChange: onFilter('to') });

  const chips = h('div.row.wrap.gap-s');
  function renderChips() {
    mount(chips, f.entity_id ? h('button.chip.active', {
      type: 'button',
      onClick: () => { f.entity_id = ''; offset = 0; load(); renderChips(); },
      attrs: { title: 'Retirer ce filtre' },
    }, `${ENTITIES[f.entity] || f.entity || 'Objet'} n° ${f.entity_id}`, icon('x', 'icon-sm')) : null);
  }
  renderChips();

  const quick = (label, fn) => h('button.chip', { type: 'button', onClick: fn }, label);
  const setRange = (fromVal, toVal) => { f.from = fromVal; f.to = toVal; fromIn.value = fromVal; toIn.value = toVal; offset = 0; load(); };

  const resetBtn = h('button.btn.btn-ghost.btn-sm', {
    onClick: () => {
      Object.keys(f).forEach((k) => { f[k] = ''; });
      [userSel, entitySel, actionSel, fromIn, toIn].forEach((el) => { el.value = ''; });
      offset = 0; renderChips(); load();
    },
  }, icon('x', 'icon-sm'), 'Réinitialiser');

  const exportBtn = h('button.btn', {
    onClick: (e) => withLoading(e.currentTarget, async () => {
      await api.download('/audit/export.csv', params());
      ok('Journal exporté');
    }),
  }, icon('download'), h('span.btn-label', null, 'Exporter (CSV)'));

  load();

  return h('div.page', null,
    pageHeader("Journal d'audit", 'Traçabilité des connexions, consultations et modifications', [exportBtn]),
    h('div.callout.callout-info.mb-m', null, icon('shield'), h('div.small', null,
      h('div.strong', null, 'Pourquoi ce journal ?'),
      'Les données des résidents sont des données de santé : la loi impose de pouvoir retrouver qui a consulté ou modifié un dossier, et quand '
      + '(RGPD, référentiel HDS, article L1110-4 du Code de la santé publique). Ce journal est inaltérable depuis l\'application. '
      + 'Consultez-le en cas de doute sur un accès injustifié et conservez-le selon la politique de l\'établissement.')),
    h('div.filters', null, userSel, actionSel, entitySel,
      h('label.row.gap-xs.small', null, 'Du', fromIn), h('label.row.gap-xs.small', null, 'au', toIn), resetBtn),
    h('div.row.wrap.gap-s.mb-m', null,
      quick("Aujourd'hui", () => setRange(today(), today())),
      quick('7 derniers jours', () => setRange(addDays(today(), -6), today())),
      quick('30 derniers jours', () => setRange(addDays(today(), -29), today())),
      quick('Échecs de connexion', () => { f.action = 'login_failed'; actionSel.value = 'login_failed'; offset = 0; load(); }),
      quick('Consultations de dossiers', () => { f.action = 'view'; f.entity = 'resident'; actionSel.value = 'view'; entitySel.value = 'resident'; offset = 0; load(); }),
      quick('Exports', () => { f.action = 'export'; actionSel.value = 'export'; offset = 0; load(); }),
      chips),
    h('div.row.between.wrap.mb-s', null, summary),
    result,
    h('div.mt-m', null, pager));
}
