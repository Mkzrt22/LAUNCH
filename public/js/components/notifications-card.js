// Carte « Notifications » du profil : activation sur l'appareil, préférences, appareils.
import { h, icon, mount } from '../core/dom.js';
import { api } from '../core/api.js';
import { switchInput, withLoading, ok, fail, toast, confirm, spinner } from '../core/ui.js';
import { relative, date as frDate, isoDay } from '../core/format.js';
import { pushSupport, currentSubscription, enablePush, disablePush, isIos, pushSynced } from '../core/push.js';

const REASONS = {
  'ios-install': () => h('div', null,
    h('div.strong', null, 'Sur iPhone et iPad, installez d\'abord AideSoin'),
    h('ol.install-steps.mt-xs', null,
      h('li', null, 'Dans Safari, touchez le bouton Partager ', icon('upload', 'icon-sm'), '.'),
      h('li', null, 'Choisissez « Sur l\'écran d\'accueil ».'),
      h('li', null, 'Ouvrez AideSoin depuis la nouvelle icône, puis revenez ici.')),
    h('div.tiny.muted', null, 'iOS 16.4 ou plus récent est nécessaire.')),
  unsupported: () => 'Ce navigateur ne permet pas de recevoir des notifications. Essayez avec Chrome, Edge, Firefox ou Safari à jour.',
  insecure: () => 'Les notifications nécessitent une connexion sécurisée (adresse en https://).',
  denied: () => h('div', null,
    h('div.strong', null, 'Les notifications sont bloquées pour AideSoin'),
    isIos()
      ? 'Réglages du téléphone → Notifications → AideSoin → Autoriser les notifications.'
      : 'Cliquez sur le cadenas à gauche de l\'adresse (ou Paramètres du site) et autorisez les notifications, puis rechargez la page.'),
};

export function notificationsCard() {
  const body = h('div.card-body', null, h('div.center.p-m', null, spinner()));
  const el = h('section.card.notif-card', null,
    h('div.card-header', null, h('h2.card-title', null, icon('bell'), 'Notifications')),
    body);

  let cfg = null;
  let mySub = null;

  async function load() {
    try {
      await pushSynced();
      mySub = await currentSubscription();
      const qs = mySub ? `?endpoint=${encodeURIComponent(mySub.endpoint)}` : '';
      cfg = await api.get(`/push/config${qs}`);
      render();
    } catch (err) {
      mount(body, h('div.callout.callout-warning', null, icon('alert-triangle'), h('div', null, err.status === 0 ? 'Hors ligne : réglages indisponibles.' : err.message)));
    }
  }

  function render() {
    if (!cfg.enabled) {
      mount(body, h('p.muted', null, 'Les notifications ne sont pas activées sur ce serveur.'));
      return;
    }
    const support = pushSupport();
    // Actif seulement si l'abonnement du navigateur est bien enregistré au nom de l'utilisateur
    const active = !!mySub && cfg.this_device;

    // ── Statut et bouton principal ──
    let status;
    if (!support.ok) {
      status = h('div.callout.callout-warning', null, icon(support.reason === 'denied' ? 'bell-off' : 'info'), h('div.small', null, REASONS[support.reason]()));
    } else if (active) {
      status = h('div.callout.callout-success', null, icon('check-circle'), h('div', null,
        h('div.strong', null, 'Activées sur cet appareil'),
        h('div.small', null, 'Vous serez prévenu(e) même lorsque l\'application est fermée.')));
    } else {
      status = h('div.callout', null, icon('bell'), h('div', null,
        h('div.strong', null, 'Recevez les alertes importantes sur ce téléphone'),
        h('div.small', null, 'Alerte critique d\'un résident, message d\'un(e) collègue, échange de poste… même application fermée.')));
    }

    const actions = h('div.row.wrap.gap-s.mt-s');
    if (support.ok && !active) {
      actions.append(h('button.btn.btn-primary', {
        onClick: (e) => withLoading(e.currentTarget, async () => {
          try {
            await enablePush(cfg.public_key);
            ok('Notifications activées sur cet appareil');
            await load();
          } catch (err) { fail(err); await load(); }
        }),
      }, icon('bell'), 'Activer sur cet appareil'));
    }
    if (active) {
      actions.append(
        h('button.btn', {
          onClick: (e) => withLoading(e.currentTarget, async () => {
            try {
              const r = await api.post('/push/test');
              if (r.sent) toast('Notification de test envoyée : elle arrive dans quelques secondes.', 'success');
              else toast('Aucun appareil n\'a pu être joint. Désactivez puis réactivez les notifications.', 'warning');
              cfg.devices = r.devices;
            } catch (err) { fail(err); }
          }),
        }, icon('send'), 'Envoyer un test'),
        h('button.btn.btn-ghost', {
          onClick: (e) => withLoading(e.currentTarget, async () => {
            try { await disablePush(); ok('Notifications désactivées sur cet appareil'); await load(); } catch (err) { fail(err); }
          }),
        }, icon('bell-off'), 'Désactiver'));
    }

    // ── Préférences ──
    const savePrefs = async (patch) => {
      try {
        const r = await api.put('/push/prefs', patch);
        cfg.prefs = r.prefs;
        ok('Préférence enregistrée');
      } catch (err) { fail(err); }
    };
    const prefs = h('div.notif-prefs', null,
      cfg.categories.map((c) => h('div.notif-pref', null,
        switchInput(c.label, !!cfg.prefs.categories[c.key], (v) => savePrefs({ categories: { [c.key]: v } })),
        c.hint ? h('div.tiny.muted', null, c.hint) : null)),
      h('div.notif-pref.notif-duty', null,
        switchInput('Alertes et rappels de soins seulement pendant mes postes', !!cfg.prefs.on_duty_only, (v) => savePrefs({ on_duty_only: v })),
        h('div.tiny.muted', null, 'Droit à la déconnexion : hors de vos postes (d\'après le planning), vous ne recevez que les messages, annonces et changements de planning.')));

    // ── Appareils ──
    const devices = cfg.devices.length
      ? h('ul.device-list', null, cfg.devices.map((d) => h('li.device', null,
        icon('smartphone'),
        h('div.grow', null,
          h('div.strong', null, d.device_label || 'Appareil'),
          h('div.tiny.muted', null, `Activé le ${frDate(isoDay(d.created_at))}`,
            d.last_success_at ? ` · dernière notification ${relative(d.last_success_at)}` : '',
            d.last_error ? h('span.text-warning', null, ` · dernier envoi en échec`) : null)),
        h('button.btn.btn-sm.btn-ghost', {
          attrs: { 'aria-label': `Retirer ${d.device_label || 'cet appareil'}`, title: 'Retirer' },
          onClick: async () => {
            if (!(await confirm('Ne plus envoyer de notifications à cet appareil ?', { okLabel: 'Retirer' }))) return;
            try {
              const r = await api.del(`/push/subscriptions/${d.id}`);
              cfg.devices = r.devices;
              mySub = await currentSubscription();
              render();
            } catch (err) { fail(err); }
          },
        }, icon('trash', 'icon-sm')))))
      : h('p.small.muted', null, 'Aucun appareil enregistré.');

    mount(body,
      status, actions,
      h('div.divider'),
      h('h3.subhead', null, 'Me prévenir pour'),
      prefs,
      h('div.divider'),
      h('h3.subhead', null, 'Mes appareils'),
      devices,
      h('p.tiny.muted.mt-s', null, 'Par confidentialité, les notifications n\'affichent ni le nom des résidents ni d\'information médicale : seulement la chambre et le type d\'événement.'));
  }

  load();
  return el;
}

const BANNER_KEY = 'aidesoin.pushBanner';

/**
 * Bandeau d'invitation (accueil) : proposé une fois, tant que les notifications ne sont
 * ni activées ni refusées sur cet appareil.
 */
export function pushBanner() {
  const holder = h('div.notif-banner-holder');
  const dismiss = () => { try { localStorage.setItem(BANNER_KEY, 'dismissed'); } catch { /* ignore */ } holder.replaceChildren(); };
  (async () => {
    try { if (localStorage.getItem(BANNER_KEY) === 'dismissed') return; } catch { return; }
    const support = pushSupport();
    if (!support.ok && support.reason !== 'ios-install') return;
    let cfg = null;
    if (support.ok) {
      await pushSynced();
      if (await currentSubscription()) return;
      cfg = await api.get('/push/config').catch(() => null);
      if (!cfg?.enabled) return;
    }
    const closeBtn = h('button.btn.btn-ghost.btn-icon.btn-sm', { attrs: { 'aria-label': 'Ne plus proposer', title: 'Ne plus proposer' }, onClick: dismiss }, icon('x'));
    const action = support.ok
      ? h('button.btn.btn-primary.btn-sm', {
        onClick: (e) => withLoading(e.currentTarget, async () => {
          try {
            await enablePush(cfg.public_key);
            ok('Notifications activées sur cet appareil');
            holder.replaceChildren();
          } catch (err) { fail(err); }
        }),
      }, icon('bell'), 'Activer')
      : h('a.btn.btn-primary.btn-sm', { href: '#/profil' }, 'Comment faire ?');
    mount(holder, h('div.card.mb-m', null, h('div.card-body.notif-banner', null,
      h('span.notif-banner-icon', null, icon('bell')),
      h('div.grow', null,
        h('div.strong', null, 'Soyez prévenu(e) des alertes, même application fermée'),
        h('div.small.muted', null, support.ok
          ? 'Alertes critiques pendant vos postes, messages directs, échanges de poste.'
          : 'Sur iPhone, ajoutez d\'abord AideSoin à l\'écran d\'accueil.')),
      action, closeBtn)));
  })();
  return holder;
}
