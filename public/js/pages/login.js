// Écran de connexion et changement de mot de passe obligatoire.
import { h, icon, mount } from '../core/dom.js';
import { state } from '../core/store.js';
import { api } from '../core/api.js';
import { field, withLoading, toast } from '../core/ui.js';

const DEMO = [
  ['demo.as', 'Aide-soignante', 'Sophie Lefèvre'],
  ['demo.ide', 'Infirmier', 'Julien Bernard'],
  ['demo.cadre', 'Cadre de santé / IDEC', 'Claire Martin'],
  ['admin', 'Administrateur', 'Paramétrage'],
];

export default async function loginPage({ onSuccess, username = '', locked = false, mustChange = false, offline = false } = {}) {
  const appName = state.publicInfo?.app_name || 'AideSoin';
  const panel = h('div.auth-form');

  function loginForm() {
    const user = h('input.input', { name: 'username', autocomplete: 'username', value: username, required: true, autocapitalize: 'none', spellcheck: false });
    const pass = h('input.input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true });
    const error = h('div.callout.callout-danger', { hidden: true });
    const btn = h('button.btn.btn-primary.btn-lg.btn-block', { type: 'submit' }, 'Se connecter');
    const togglePw = h('button.btn.btn-ghost.btn-sm', { type: 'button', onClick: () => { pass.type = pass.type === 'password' ? 'text' : 'password'; } }, icon('eye', 'icon-sm'), 'Afficher');
    const form = h('form.stack', {
      onSubmit: (e) => {
        e.preventDefault();
        error.hidden = true;
        withLoading(btn, async () => {
          try {
            const res = await api.post('/auth/login', { username: user.value.trim(), password: pass.value });
            pass.value = '';
            if (res.user.must_change_password) {
              mount(panel, changeForm());
              return;
            }
            await onSuccess();
          } catch (err) {
            mount(error, icon('alert'), h('div', null, err.message));
            error.hidden = false;
            pass.select();
          }
        });
      },
    },
      h('div', null,
        h('img', { src: '/icons/icon.svg', alt: '', style: { width: '56px', height: '56px', marginBottom: '1rem' } }),
        h('h1', null, 'Connexion'),
        h('p.muted', null, state.publicInfo?.establishment_name || appName)),
      locked ? h('div.callout.callout-info', null, icon('lock'), h('div', null, 'Session verrouillée après inactivité pour protéger les données des résidents. Reconnectez-vous pour continuer.')) : null,
      offline ? h('div.callout.callout-warning', null, icon('cloud-off'), h('div', null, 'Le serveur est injoignable. Vérifiez la connexion réseau de l\'appareil.')) : null,
      error,
      field('Identifiant', user),
      h('div.field', null,
        h('div.row.between', null, h('label.field-label', { htmlFor: 'pw' }, 'Mot de passe'), togglePw),
        Object.assign(pass, { id: 'pw' })),
      btn,
      h('p.tiny.muted', null, 'Accès réservé au personnel de l\'établissement. Les connexions et consultations de dossiers sont tracées.'));

    const demo = state.publicInfo?.demo ? h('div.demo-accounts', null,
      h('div.strong', null, 'Comptes de démonstration'),
      h('div.muted.tiny', null, 'Mot de passe : Demo2026!'),
      DEMO.map(([u, role, name]) => h('button', {
        type: 'button',
        onClick: () => { user.value = u; pass.value = 'Demo2026!'; form.requestSubmit(); },
      }, h('span', null, h('strong', null, role), h('br'), h('span.muted', null, name)), h('span.muted', null, u)))) : null;
    // Ne vole pas le focus si la personne a déjà commencé à saisir (ou si un gestionnaire de mots de passe a rempli le champ)
    setTimeout(() => { if (!form.contains(document.activeElement)) (username ? pass : user).focus(); }, 50);
    // Sur téléphone, le panneau de présentation est masqué : lien discret vers la page /decouvrir/
    const discover = h('p.auth-more.only-mobile', null,
      h('a', { href: '/decouvrir/' }, icon('sparkles', 'icon-sm'), `Découvrir ${appName}`));
    return h('div', null, form, demo, discover);
  }

  function changeForm() {
    const current = h('input.input', { type: 'password', autocomplete: 'current-password', required: true });
    const next = h('input.input', { type: 'password', autocomplete: 'new-password', required: true, minLength: 10 });
    const confirmPw = h('input.input', { type: 'password', autocomplete: 'new-password', required: true });
    const error = h('div.callout.callout-danger', { hidden: true });
    const btn = h('button.btn.btn-primary.btn-lg.btn-block', { type: 'submit' }, 'Enregistrer mon mot de passe');
    return h('form.stack', {
      onSubmit: (e) => {
        e.preventDefault();
        error.hidden = true;
        if (next.value !== confirmPw.value) {
          mount(error, icon('alert'), h('div', null, 'Les deux mots de passe ne correspondent pas.'));
          error.hidden = false;
          return;
        }
        withLoading(btn, async () => {
          try {
            await api.post('/auth/change-password', { current: current.value, next: next.value });
            toast('Mot de passe modifié.', 'success');
            await onSuccess();
          } catch (err) {
            mount(error, icon('alert'), h('div', null, err.message));
            error.hidden = false;
          }
        });
      },
    },
      h('div', null, h('h1', null, 'Nouveau mot de passe'), h('p.muted', null, 'Pour sécuriser votre compte, choisissez un mot de passe personnel avant de continuer.')),
      error,
      field('Mot de passe actuel (temporaire)', current),
      field('Nouveau mot de passe', next, { hint: '10 caractères minimum, avec des lettres et des chiffres. Évitez votre nom.' }),
      field('Confirmation', confirmPw),
      btn,
      h('button.btn.btn-ghost.btn-block', { type: 'button', onClick: async () => { try { await api.post('/auth/logout'); } catch { /* ignore */ } mount(panel, loginForm()); } }, 'Annuler'));
  }

  mount(panel, mustChange ? changeForm() : loginForm());

  // Repères pour les lecteurs d'écran : présentation (aside) et formulaire (main)
  return h('div.auth', null,
    h('aside.auth-hero', { attrs: { 'aria-label': `Présentation de ${appName}` } },
      h('div', null,
        h('div.row', null, h('img', { src: '/icons/icon.svg', alt: '', style: { width: '44px', height: '44px' } }), h('strong', { style: { fontSize: '1.3rem' } }, appName)),
        h('h1', null, 'Moins de papier,', h('br'), 'plus de temps pour les résidents.'),
        h('ul', null,
          h('li', null, 'Tournée de soins et traçabilité en un geste'),
          h('li', null, 'Transmissions ciblées partagées en temps réel'),
          h('li', null, 'Surveillance : repas, hydratation, constantes, transit'),
          h('li', null, 'Alertes selon les seuils fixés par l\'établissement'),
          h('li', null, 'Check-list «\u00a0Avant de partir\u00a0» en fin de poste'),
          h('li', null, 'Planning, échanges de postes et messagerie d\'équipe'),
          h('li', null, 'Protocoles et formation toujours à portée de main')),
        h('a.auth-discover', { href: '/decouvrir/' }, 'Découvrir toutes les fonctions', icon('chevron-right', 'icon-sm'))),
      // Illustration décorative : masquée quand la hauteur manque (voir app.css)
      h('div.auth-art', { attrs: { 'aria-hidden': 'true' } },
        h('img', { src: '/img/soins-ensemble.webp', alt: '', width: 720, height: 709, loading: 'lazy', decoding: 'async' })),
      h('div.small', { style: { opacity: 0.8 } }, 'Fonctionne sur téléphone, tablette et ordinateur — même hors connexion.')),
    h('main.auth-panel', null, panel));
}
