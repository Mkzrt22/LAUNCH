// Mon profil : informations, préférences d'affichage, mot de passe, planning, formation, installation.
import { h, icon, mount } from '../core/dom.js';
import { state, sectorName, shiftDef } from '../core/store.js';
import { api } from '../core/api.js';
import {
  field, segmented, switchInput, withLoading, badge, avatar, pageHeader, ok, fail, toast, select, empty,
} from '../core/ui.js';
import {
  today, addDays, shortDate, dateTime, relative, userName, plural, dayLabel, isoDay, date as frDate, readableColors,
} from '../core/format.js';
import { applyPreferences, logout, setSector } from '../app.js';
import { notificationsCard } from '../components/notifications-card.js';
import { calendarCard } from '../components/calendar-card.js';

const APP_VERSION = '1.0.0';

// L'invitation d'installation (Chrome / Edge / Android) peut arriver avant l'ouverture de cette page :
// on la mémorise dès le chargement du module, et on lit aussi celle éventuellement mémorisée par l'application.
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
});
window.addEventListener('appinstalled', () => { deferredInstall = null; });

const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function card(title, ic, ...children) {
  return h('section.card', null,
    h('div.card-header', null, h('h2.card-title', null, icon(ic), title)),
    h('div.card-body', null, ...children));
}

function kv(pairs) {
  return h('dl.kv', null, pairs.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
}

export default async function profile(ctx) {
  const u = state.user;
  const prefs = { theme: 'auto', font_size: 'normal', high_contrast: false, default_sector: null, ...(u.preferences || {}) };

  // ── Préférences (appliquées immédiatement, enregistrées sur le serveur) ──
  async function savePref(patch, message = 'Préférence enregistrée') {
    Object.assign(prefs, patch);
    applyPreferences(prefs);
    try {
      const res = await api.patch('/auth/preferences', patch);
      state.user.preferences = res.preferences;
      ok(message);
    } catch (err) {
      // La préférence reste appliquée localement pour cette session
      state.user.preferences = { ...(state.user.preferences || {}), ...patch };
      if (err.status === 0) toast('Préférence appliquée sur cet appareil, mais non enregistrée (hors ligne).', 'warning');
      else fail(err);
    }
  }

  const prefCard = card('Affichage et confort de lecture', 'sliders',
    h('div.stack.gap-m', null,
      h('div.field', null, h('span.field-label', null, 'Thème'),
        segmented([['auto', 'Automatique'], ['clair', 'Clair'], ['sombre', 'Sombre']], prefs.theme, (v) => savePref({ theme: v })),
        h('div.hint', null, 'Le mode sombre repose les yeux la nuit. « Automatique » suit le réglage de l\'appareil.')),
      h('div.field', null, h('span.field-label', null, 'Taille du texte'),
        segmented([['normal', 'Normale'], ['grand', 'Grande'], ['tres_grand', 'Très grande']], prefs.font_size, (v) => savePref({ font_size: v }))),
      switchInput('Contraste élevé (textes et bordures renforcés)', !!prefs.high_contrast, (v) => savePref({ high_contrast: v })),
      'vibrate' in navigator ? switchInput('Vibration à chaque validation (soins, surveillance)', prefs.haptics !== false, (v) => savePref({ haptics: v })) : null,
      field('Mon secteur par défaut',
        select(state.sectors.map((s) => [s.id, s.name]), prefs.default_sector || '', {
          placeholder: 'Tous les secteurs',
          onChange: async (e) => {
            const v = e.target.value ? Number(e.target.value) : null;
            await savePref({ default_sector: v }, 'Secteur par défaut enregistré');
            setSector(v);
          },
        }),
        { hint: 'Filtre appliqué à l\'ouverture de l\'application (tournée, résidents, transmissions).' })));

  // ── Mot de passe ──
  const current = h('input.input', { type: 'password', autocomplete: 'current-password', required: true });
  const next = h('input.input', { type: 'password', autocomplete: 'new-password', required: true, minLength: 10 });
  const confirmPw = h('input.input', { type: 'password', autocomplete: 'new-password', required: true });
  const pwError = h('div.callout.callout-danger', { hidden: true, attrs: { role: 'alert' } });
  const rules = [
    ['len', 'Au moins 10 caractères', (p) => p.length >= 10],
    ['mix', 'Des lettres et des chiffres', (p) => /[a-zA-Z]/.test(p) && /\d/.test(p)],
    ['name', 'Ne contient ni votre nom ni votre identifiant', (p) => !!p && ![u.username, u.first_name, u.last_name].filter(Boolean).some((x) => p.toLowerCase().includes(String(x).toLowerCase()))],
    ['same', 'Les deux saisies sont identiques', (p) => !!p && p === confirmPw.value],
  ];
  const ruleList = h('ul.pw-rules');
  const renderRules = () => mount(ruleList, rules.map(([, text, test]) => {
    const good = test(next.value);
    return h('li', { class: { good } }, icon(good ? 'check-circle' : 'x-circle', 'icon-sm'), text);
  }));
  next.addEventListener('input', renderRules);
  confirmPw.addEventListener('input', renderRules);
  renderRules();
  const showPw = switchInput('Afficher les mots de passe', false, (v) => { [current, next, confirmPw].forEach((el) => { el.type = v ? 'text' : 'password'; }); });
  const pwBtn = h('button.btn.btn-primary', { type: 'submit' }, icon('key'), 'Changer mon mot de passe');
  const pwForm = h('form.stack', {
    onSubmit: (e) => {
      e.preventDefault();
      pwError.hidden = true;
      const failed = rules.find(([, , test]) => !test(next.value));
      if (!current.value) { pwError.hidden = false; mount(pwError, icon('alert'), h('div', null, 'Saisissez votre mot de passe actuel.')); return; }
      if (failed) { pwError.hidden = false; mount(pwError, icon('alert'), h('div', null, `Nouveau mot de passe : ${failed[1].toLowerCase()}.`)); return; }
      withLoading(pwBtn, async () => {
        try {
          await api.post('/auth/change-password', { current: current.value, next: next.value });
          [current, next, confirmPw].forEach((el) => { el.value = ''; });
          renderRules();
          ok('Mot de passe modifié. Vos autres sessions ouvertes ont été déconnectées.');
        } catch (err) {
          pwError.hidden = false;
          mount(pwError, icon('alert'), h('div', null, err.message));
        }
      });
    },
  },
  h('input', { type: 'text', name: 'username', autocomplete: 'username', value: u.username, hidden: true, readOnly: true }),
  h('div.form-grid', null,
    field('Mot de passe actuel', current, { required: true, cls: 'span-2' }),
    field('Nouveau mot de passe', next, { required: true }),
    field('Confirmation', confirmPw, { required: true })),
  ruleList, showPw, pwError, h('div', null, pwBtn));

  const pwCard = card('Mot de passe', 'lock',
    h('p.small.muted.mb-s', null, 'Personnel et confidentiel : ne le communiquez jamais, même à un collègue. Une phrase de passe (plusieurs mots et chiffres) est facile à retenir et difficile à deviner.'),
    pwForm);

  // ── Planning des 14 prochains jours ──
  const planningBody = h('div', null, h('div.spinner'));
  api.get('/schedule/mine').then((rows) => {
    if (!ctx.isActive()) return;
    const byDate = new Map(rows.map((r) => [r.date, r]));
    const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i));
    const worked = days.filter((d) => { const def = shiftDef(byDate.get(d)?.shift_code); return def?.kind === 'travail'; }).length;
    mount(planningBody,
      h('p.small.muted.mb-s', null, `${plural(worked, 'jour travaillé', 'jours travaillés')} sur les 14 prochains jours.`),
      h('div.my-shifts', null, days.map((d) => {
        const entry = byDate.get(d);
        const def = shiftDef(entry?.shift_code);
        const title = d === today() || d === addDays(today(), 1) ? dayLabel(d) : shortDate(d);
        if (!entry) return h('div.my-shift.unplanned', null, h('div.d', null, title), h('div.s', null, 'Non planifié'));
        return h('div.my-shift', { style: readableColors(def?.color || '#607d8b'), class: { today: d === today() } },
          h('div.d', null, title),
          h('div.s', null, def?.label || entry.shift_code),
          def?.start ? h('div.tiny', null, `${def.start} – ${def.end}`) : null,
          entry.note ? h('div.tiny', { attrs: { title: entry.note } }, entry.note) : null);
      })),
      h('a.btn.btn-sm.btn-ghost.mt-s', { href: '#/planning' }, icon('calendar', 'icon-sm'), 'Voir le planning de l\'équipe'));
  }).catch((err) => mount(planningBody, h('div.callout.callout-danger', null, icon('alert'), h('div', null, err.message))));

  // ── Résultats de quiz ──
  const quizBody = h('div', null, h('div.spinner'));
  api.get('/quizzes/results').then((rows) => {
    if (!ctx.isActive()) return;
    if (!rows.length) {
      mount(quizBody, empty('award', 'Aucun quiz réalisé', 'Testez vos connaissances sur les bonnes pratiques.', h('a.btn.btn-primary.btn-sm', { href: '#/formation' }, 'Découvrir les quiz')));
      return;
    }
    const best = new Map();
    for (const r of rows) {
      const p = Math.round((r.score / r.total) * 100);
      if (!best.has(r.quiz_id) || best.get(r.quiz_id) < p) best.set(r.quiz_id, p);
    }
    const avg = Math.round([...best.values()].reduce((s, v) => s + v, 0) / best.size);
    mount(quizBody,
      h('p.small.muted.mb-s', null, `${plural(best.size, 'quiz différent', 'quiz différents')} · ${plural(rows.length, 'tentative', 'tentatives')} · meilleure moyenne ${avg} %`),
      h('div.list.card-flat.quiz-results', null, rows.slice(0, 8).map((r) => {
        const p = Math.round((r.score / r.total) * 100);
        return h('a.list-item', { href: `#/formation/${encodeURIComponent(r.quiz_id)}` },
          icon('award'),
          h('div.list-item-main', null, h('div.list-item-title.truncate', null, r.quiz_title), h('div.list-item-meta', null, relative(r.created_at))),
          badge(`${r.score}/${r.total} · ${p} %`, p >= 80 ? 'success' : p >= 50 ? 'warning' : 'danger'));
      })),
      h('a.btn.btn-sm.btn-ghost.mt-s', { href: '#/formation' }, icon('award', 'icon-sm'), 'Tous les quiz'));
  }).catch((err) => mount(quizBody, h('div.callout.callout-danger', null, icon('alert'), h('div', null, err.message))));

  // ── Installation de l'application ──
  const installBody = h('div.stack');
  const renderInstall = () => {
    const prompt = deferredInstall || state.installPrompt || window.__aidesoinInstallPrompt || null;
    if (isStandalone()) {
      mount(installBody, h('div.callout.callout-success', null, icon('check-circle'), h('div', null, 'L\'application est installée sur cet appareil.')));
    } else if (prompt) {
      mount(installBody,
        h('p.small', null, 'Installez AideSoin comme une application : icône sur l\'écran d\'accueil, ouverture en plein écran et fonctionnement hors ligne.'),
        h('div', null, h('button.btn.btn-primary', {
          onClick: async () => {
            prompt.prompt();
            const choice = await prompt.userChoice.catch(() => null);
            deferredInstall = null;
            if (state.installPrompt) state.installPrompt = null;
            if (choice?.outcome === 'accepted') ok('Application installée');
            renderInstall();
          },
        }, icon('download'), 'Installer l\'application')));
    } else {
      mount(installBody,
        h('p.small', null, 'Ajoutez AideSoin à l\'écran d\'accueil pour l\'ouvrir en un geste, en plein écran, même avec un réseau instable.'),
        h('ul.install-steps', null,
          h('li', { class: { highlight: isIos() } }, h('strong', null, 'iPhone / iPad (Safari) : '), 'bouton Partager ', icon('upload', 'icon-sm'), ' puis « Sur l\'écran d\'accueil ».'),
          h('li', { class: { highlight: /android/i.test(navigator.userAgent) } }, h('strong', null, 'Android (Chrome) : '), 'menu ⋮ puis « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».'),
          h('li', null, h('strong', null, 'Ordinateur (Chrome, Edge) : '), 'icône d\'installation à droite de la barre d\'adresse.')));
    }
  };
  renderInstall();
  const onPrompt = () => renderInstall();
  window.addEventListener('beforeinstallprompt', onPrompt);
  ctx.onCleanup(() => window.removeEventListener('beforeinstallprompt', onPrompt));

  // ── Informations ──
  const e = state.settings?.establishment || {};
  const infoCard = h('section.card.profile-card', null,
    h('div.card-body', null,
      h('div.row.gap-m.profile-head', null,
        avatar(u.first_name, u.last_name, 'avatar-xl'),
        h('div', null,
          h('div.profile-name', null, userName(u)),
          h('div.muted', null, u.job_title || u.role_label),
          h('div.row.wrap.gap-xs.mt-s', null, badge(u.role_label, 'primary'), u.sector_id ? badge(sectorName(u.sector_id) || 'Secteur', 'neutral', 'layers') : null))),
      h('div.divider'),
      kv([
        ['Identifiant', h('span.tabular', null, u.username)],
        ['Rôle', u.role_label],
        ['Fonction', u.job_title],
        ['Secteur d\'affectation', u.sector_id ? sectorName(u.sector_id) : 'Tous les secteurs'],
        ['Téléphone', u.phone],
        ['E-mail', u.email],
        ['Dernière connexion', u.last_login_at ? dateTime(u.last_login_at) : null],
        ['Compte créé le', u.created_at ? frDate(isoDay(u.created_at)) : null],
      ]),
      h('p.tiny.muted.mt-s', null, 'Une information inexacte ? Demandez à votre cadre de santé de la corriger.')),
    h('div.card-footer', null,
      h('button.btn.btn-danger', { onClick: () => logout() }, icon('logout'), 'Se déconnecter')));

  const aboutCard = card('À propos', 'info',
    kv([
      ['Application', `${state.settings?.app_name || 'AideSoin'} — version ${APP_VERSION}`],
      ['Établissement', e.name],
      ['Adresse', e.address],
      ['Standard', e.phone ? h('a', { href: `tel:${e.phone.replace(/\s/g, '')}` }, e.phone) : null],
      ['Urgences', e.emergency_phone ? h('a.strong', { href: `tel:${e.emergency_phone.replace(/\s/g, '')}` }, e.emergency_phone) : null],
      ['Astreinte', e.on_call_phone ? h('a', { href: `tel:${e.on_call_phone.replace(/\s/g, '')}` }, e.on_call_phone) : null],
    ]),
    h('div.callout.mt-m', null, icon('shield'), h('div.small', null,
      h('div.strong', null, 'Données de santé — secret professionnel'),
      'Les informations des résidents sont couvertes par le secret professionnel et partagées uniquement au sein de l\'équipe de soins '
      + '(article L1110-4 du Code de la santé publique). Chaque consultation et modification est tracée à votre nom. '
      + 'Ne faites pas de capture d\'écran, verrouillez l\'écran en vous éloignant et ne prêtez jamais votre compte.')));

  return h('div.page.page-narrow', null,
    pageHeader('Mon profil', `Connecté(e) en tant que ${userName(u)}`),
    h('div.stack.gap-m', null,
      infoCard,
      notificationsCard(),
      prefCard,
      card('Mon planning — 14 prochains jours', 'calendar', planningBody),
      calendarCard(),
      card('Mes résultats de formation', 'award', quizBody),
      pwCard,
      card('Installer l\'application', 'download', installBody),
      aboutCard));
}
