// Dossier de Liaison d'Urgence (DLU) imprimable — à joindre lors d'un transfert aux urgences.
// Inspiré du modèle HAS (2015) : il ne remplace pas le DLU médical complété par l'IDE / le médecin
// (traitements en cours, antécédents), qui doit être joint.
import { h, icon } from '../core/dom.js';
import { state, label } from '../core/store.js';
import { api } from '../core/api.js';
import { residentName, date, dateTime, relative, userName, obsValue, num } from '../core/format.js';

const RISK = { 0: 'faible', 1: 'modéré', 2: 'élevé' };

export default async function printDluPage(ctx) {
  const id = Number(ctx.params.id);
  const rdvId = Number(ctx.query.rdv) || null;
  const [r, rdv] = await Promise.all([
    api.get(`/residents/${id}`),
    rdvId ? api.get(`/agenda/${rdvId}`).catch(() => null) : null,
  ]);
  ctx.setTitle(`DLU — ${residentName(r, { civility: false })}`);
  const RO = state.meta.resident_options;
  const T = state.meta.observation_types;
  const est = state.settings?.establishment || {};
  const opt = (g, k) => (k ? RO[g]?.[k] ?? k : '—');
  const s = r.summary;
  const printedAt = new Date().toISOString();

  const item = (lbl, value, cls) => h('div', null, h('div.label', null, lbl), h(`div.value${cls ? `.${cls}` : ''}`, null, value === null || value === undefined || value === '' ? '—' : value));

  const constantTypes = ['tension', 'pouls', 'temperature', 'spo2', 'frequence_respiratoire', 'glycemie', 'poids', 'douleur'];
  const latest = s.latest.filter((o) => constantTypes.includes(o.type))
    .sort((a, b) => constantTypes.indexOf(a.type) - constantTypes.indexOf(b.type));
  const devices = (r.devices || []).map((d) => opt('devices', d));

  const page = h('article.print-page.dlu', null,
    h('header.dlu-head', null,
      h('div', null,
        h('h1', null, 'Dossier de liaison d\'urgence'),
        h('div', null, 'Fiche de transfert — informations de soins et d\'autonomie'),
        h('div.confidential', null, 'Document confidentiel — secret médical')),
      h('div.estab', null,
        h('strong', null, est.name || state.settings?.app_name || ''),
        est.address ? h('div', null, est.address) : null,
        est.phone ? h('div', null, `Tél. : ${est.phone}`) : null,
        est.on_call_phone ? h('div', null, `Astreinte / IDE : ${est.on_call_phone}`) : null,
        est.finess ? h('div', null, `FINESS : ${est.finess}`) : null)),

    rdv && rdv.resident_id === id ? h('section.dlu-rdv', null,
      h('h2', null, 'Motif du déplacement'),
      h('div.print-grid', null,
        item('Rendez-vous', `${label('appointment_kinds', rdv.kind)} — ${rdv.title}`),
        item('Date et heure', `${date(rdv.date)}${rdv.time ? ` à ${rdv.time}` : ''}${rdv.end_date ? ` (retour prévu le ${date(rdv.end_date)})` : ''}`),
        item('Praticien / service', rdv.practitioner),
        item('Lieu', rdv.location),
        item('Transport', rdv.transport && rdv.transport !== 'aucun' ? label('appointment_transports', rdv.transport) : null),
        item('Accompagnant', rdv.escort),
        'a_jeun' in rdv.prep ? item('À jeun', 'OUI', 'warn') : null,
        rdv.notes ? item('Consignes', rdv.notes) : null)) : null,

    h('section', null,
      h('h2', null, 'Identité du résident'),
      h('div.print-grid', null,
        item('Nom d\'usage', (r.last_name || '').toUpperCase()),
        item('Prénom', r.first_name),
        item('Nom de naissance', r.birth_name),
        item('Sexe', r.sex === 'F' ? 'Femme' : r.sex === 'M' ? 'Homme' : null),
        item('Date de naissance', r.birth_date ? `${date(r.birth_date)} (${r.age} ans)` : null),
        item('Chambre / secteur', [r.room ? `Ch. ${r.room}` : null, r.sector_name].filter(Boolean).join(' — ')),
        item('Date d\'entrée dans l\'établissement', r.admission_date ? date(r.admission_date) : null),
        item('GIR', r.gir ? `GIR ${r.gir}` : null))),

    h('section', null,
      h('h2', null, 'Contacts'),
      h('div.print-grid', null,
        item('Médecin traitant', [r.doctor_name, r.doctor_phone].filter(Boolean).join(' — ')),
        item('Personne de confiance', [r.trusted_person_name, r.trusted_person_relation ? `(${r.trusted_person_relation})` : null, r.trusted_person_phone].filter(Boolean).join(' ')),
        item('Directives anticipées', r.advance_directives ? `OUI${r.advance_directives_place ? ` — ${r.advance_directives_place}` : ''}` : 'Non / non connues', r.advance_directives ? 'warn' : ''),
        item('Contact établissement', [est.phone, est.on_call_phone ? `astreinte ${est.on_call_phone}` : null].filter(Boolean).join(' — ')))),

    h('section', null,
      h('h2', null, 'Allergies'),
      r.allergies ? h('div.allergy-box', null, r.allergies) : h('div.allergy-box.none', null, 'Aucune allergie connue')),

    h('section', null,
      h('h2', null, 'Informations utiles aux soins'),
      r.medical_notes ? h('div.pre', null, r.medical_notes) : h('div', null, '—'),
      h('div.fill-box.mt-s', null, 'Traitements en cours, antécédents, motif du transfert : joindre la dernière prescription et la fiche médicale (à compléter par l\'IDE / le médecin).')),

    h('section', null,
      h('h2', null, 'Autonomie et risques'),
      h('div.print-grid', null,
        item('Mobilité', opt('mobility', r.mobility)),
        item('Aide aux transferts', opt('transfer_aid', r.transfer_aid)),
        item('Continence', opt('continence', r.continence)),
        item('Troubles cognitifs', opt('cognitive', r.cognitive), ['moderes', 'severes'].includes(r.cognitive) ? 'warn' : ''),
        item('Risque de chute', RISK[r.fall_risk], r.fall_risk >= 2 ? 'warn' : ''),
        item('Risque de fugue / déambulation', RISK[r.wandering_risk], r.wandering_risk >= 2 ? 'warn' : ''),
        item('Risque d\'escarre', RISK[r.pressure_risk], r.pressure_risk >= 2 ? 'warn' : ''),
        item('Chutes sur 90 jours', String(s.falls_90_days)))),

    h('section', null,
      h('h2', null, 'Alimentation'),
      h('div.print-grid', null,
        item('Régime', r.diet),
        item('Texture des repas', opt('texture', r.texture), r.texture && r.texture !== 'normale' ? 'warn' : ''),
        item('Texture des liquides', opt('hydration_texture', r.hydration_texture), r.hydration_texture && r.hydration_texture !== 'normale' ? 'warn' : ''),
        item('Risque de fausse route', RISK[r.swallowing_risk], r.swallowing_risk >= 1 ? 'warn' : ''),
        item('Objectif hydrique', `${num(r.hydration_target_ml, 0)} mL / jour`))),

    h('section', null,
      h('h2', null, 'Appareillages et effets personnels'),
      devices.length ? h('div.tags', null, devices.map((d) => h('span', null, `☐ ${d}`))) : h('div', null, 'Aucun appareillage renseigné.'),
      devices.length ? h('div.tiny.mt-s', null, 'Cocher les appareillages qui accompagnent le résident lors du transfert.') : null),

    h('section', null,
      h('h2', null, 'Dernières constantes'),
      latest.length ? h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Mesure'), h('th', null, 'Valeur'), h('th', null, 'Date'))),
        h('tbody', null, latest.map((o) => h('tr', null, h('td', null, T[o.type]?.label || o.type), h('td', null, h('strong', null, obsValue(o))), h('td', null, dateTime(o.measured_at))))))
        : h('div', null, 'Aucune mesure enregistrée.')),

    s.wounds.length ? h('section', null,
      h('h2', null, 'Plaies en cours'),
      h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Type'), h('th', null, 'Localisation'), h('th', null, 'Stade / taille'), h('th', null, 'Depuis'))),
        h('tbody', null, s.wounds.map((w) => h('tr', null,
          h('td', null, label('wound_types', w.type)), h('td', null, w.location),
          h('td', null, [w.stage ? `Stade ${w.stage}` : null, w.size].filter(Boolean).join(' — ') || '—'),
          h('td', null, date(w.opened_at))))))) : null,

    s.alerts.length ? h('section', null,
      h('h2', null, 'Points de vigilance en cours'),
      h('ul', null, s.alerts.map((a) => h('li', null, h('strong', null, a.title), a.message ? ` — ${a.message}` : '', ` (${relative(a.created_at)})`)))) : null,

    (r.habits || r.preferences) ? h('section', null,
      h('h2', null, 'Habitudes de vie et communication'),
      r.habits ? h('div.pre', null, r.habits) : null,
      r.preferences ? h('div.pre.mt-s', null, r.preferences) : null) : null,

    h('footer.dlu-foot', null,
      h('span', null, `Imprimé le ${dateTime(printedAt)} par ${userName(state.user)}`),
      h('span', null, `${state.settings?.app_name || 'AideSoin'} — ne remplace pas le dossier médical`)));

  const back = () => (history.length > 1 ? history.back() : (location.hash = `#/residents/${id}`));
  return h('div.page.print-dlu-page', null,
    h('div.print-toolbar.no-print', null,
      h('button.btn', { type: 'button', onClick: back }, icon('arrow-left'), 'Retour'),
      h('button.btn.btn-primary', { type: 'button', onClick: () => window.print() }, icon('printer'), 'Imprimer'),
      h('a.btn.btn-ghost', { href: `#/residents/${id}` }, icon('user'), 'Ouvrir le dossier')),
    h('div.callout.callout-warning.small.no-print.mb-m', null, icon('lock'), h('div', null,
      'Ce document contient des données de santé. Remettez-le uniquement à l\'équipe qui prend en charge le résident ; ne le laissez pas sans surveillance.')),
    page);
}
